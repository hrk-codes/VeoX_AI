import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
import type {Composition} from './composition.ts';
import {browserPath, mediaTool, minimalEnvironment, runTool} from './tools.ts';

type Stream = {
  codec_name: string; codec_type: string; width: number; height: number;
  pix_fmt: string; r_frame_rate: string; avg_frame_rate: string; nb_read_frames: string;
};
type Frame = {best_effort_timestamp_time: string; duration_time?: string};

export async function inspectVideo(file: string, spec: Pick<Composition,'width'|'height'|'fps'|'frames'>) {
  const ffprobe = await mediaTool('ffprobe');
  const fields = 'stream=codec_name,codec_type,width,height,pix_fmt,r_frame_rate,avg_frame_rate,nb_read_frames' +
    ':format=duration,format_name,size:frame=best_effort_timestamp_time,duration_time';
  const {stdout} = await runTool(ffprobe, [
    '-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_streams', '-show_format',
    '-show_frames', '-show_entries', fields, '-of', 'json', file,
  ]);
  const result = JSON.parse(stdout) as {
    streams: Stream[]; frames: Frame[]; format: {duration: string; format_name: string; size: string};
  };
  assert.equal(result.streams.length, 1);
  const stream = result.streams[0];
  assert.equal(stream.codec_name, 'h264');
  assert.equal(stream.pix_fmt, 'yuv420p');
  assert.equal(stream.width, spec.width);
  assert.equal(stream.height, spec.height);
  assert.equal(stream.r_frame_rate, spec.fps + '/1');
  assert.equal(stream.avg_frame_rate, spec.fps + '/1');
  assert.equal(Number(stream.nb_read_frames), spec.frames);
  assert.ok(result.format.format_name.split(',').includes('mp4'), 'Expected an MP4 container.');
  assert.ok(Math.abs(Number(result.format.duration) - spec.frames / spec.fps) < 0.001, 'Wrong video duration.');
  assert.equal(result.frames.length, spec.frames);
  result.frames.forEach((frame, index) => {
    assert.ok(Math.abs(Number(frame.best_effort_timestamp_time) - index / spec.fps) < 0.00001, 'Wrong timestamp at frame ' + index);
  });
  return {width: stream.width, height: stream.height, fps: spec.fps, decodedFrames: Number(stream.nb_read_frames),
    durationSeconds: Number(result.format.duration), codec: stream.codec_name, pixelFormat: stream.pix_fmt,
    firstPts: Number(result.frames[0].best_effort_timestamp_time),
    lastPts: Number(result.frames.at(-1)!.best_effort_timestamp_time), bytes: Number(result.format.size)};
}

export async function decodeHashes(file: string) {
  const ffmpeg = await mediaTool('ffmpeg');
  const {stdout} = await runTool(ffmpeg, [
    '-hide_banner', '-v', 'error', '-xerror', '-i', file, '-map', '0:v:0', '-an',
    '-vf', 'format=yuv420p', '-f', 'framemd5', 'pipe:1',
  ]);
  return stdout.split(/\r?\n/).filter(line => line.trim() && !line.startsWith('#'))
    .map(line => line.split(',').at(-1)!.trim());
}

export async function compareRepeat(first: string, second: string, frames: number) {
  const ffmpeg = await mediaTool('ffmpeg');
  const {stdout} = await runTool(ffmpeg, [
    '-hide_banner', '-v', 'error', '-xerror', '-i', first, '-i', second,
    '-filter_complex_threads', '1', '-lavfi', 'psnr=stats_file=-:shortest=1',
    '-an', '-f', 'null', '-',
  ]);
  const values = [...stdout.matchAll(/psnr_avg:([\d.]+|inf)/g)].map(match =>
    match[1] === 'inf' ? Infinity : Number(match[1]),
  );
  assert.equal(values.length, frames, 'Comparison missed decoded frames.');
  const minimum = Math.min(...values);
  // At 45 dB, global per-frame error is about 1.43 of 255 levels RMS.
  const minimumRequiredDb = 45;
  return {minimumDb: Number.isFinite(minimum) ? minimum : null, minimumRequiredDb, pass: minimum >= minimumRequiredDb};
}

export async function makeContactSheet(video: string, path: string) {
  const ffmpeg = await mediaTool('ffmpeg');
  const picks = [32, 110, 145, 195, 209, 270].map(frame => 'eq(n\\,' + frame + ')').join('+');
  await runTool(ffmpeg, [
    '-hide_banner', '-v', 'error', '-y', '-i', video, '-filter_threads', '1',
    '-vf', 'select=' + picks + ',scale=480:270,tile=3x2:padding=4:margin=4:color=0x101622',
    '-frames:v', '1', '-update', '1', path,
  ]);
}

export async function verifyPlayback(video: string, scratch: string, spec: Pick<Composition,'frames'|'fps'|'width'|'height'>) {
  const media = await readFile(video);
  const asset = 'https://veox-playback.invalid/video.mp4';
  const browser = await chromium.launch({
    executablePath: browserPath(), headless: true, chromiumSandbox: true, env: minimalEnvironment(scratch),
    args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND'],
  });
  try {
    const page = await browser.newPage({serviceWorkers: 'block'});
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', async route => {
      if (route.request().url() !== asset) return route.abort('blockedbyclient');
      const requested = route.request().headers().range;
      const range = requested?.match(/^bytes=(\d+)-(\d*)$/);
      const start = range ? Number(range[1]) : 0;
      const end = range && range[2] ? Math.min(Number(range[2]), media.length - 1) : media.length - 1;
      if (start > end) {
        return route.fulfill({status: 416, headers: {'content-range': 'bytes */' + media.length}});
      }
      return route.fulfill({
        status: range ? 206 : 200,
        headers: {
          'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'access-control-allow-origin': '*',
          ...(range ? {'content-range': 'bytes ' + start + '-' + end + '/' + media.length} : {}),
        },
        body: media.subarray(start, end + 1),
      });
    });
    await page.setContent('<video crossorigin="anonymous" muted playsinline preload="auto"></video>');
    await page.locator('video').evaluate((video: HTMLVideoElement, source) => { video.src = source; }, asset);
    await page.waitForFunction(() => {
      const video = document.querySelector('video')!;
      return video.readyState >= 2 && !video.error;
    }, null, {timeout: 10000});
    const observed = await page.locator('video').evaluate(async (video: HTMLVideoElement) => {
      const captured: {time: number; luma: number}[] = [];
      const canvas = document.createElement('canvas');
      canvas.width = 96;
      canvas.height = 54;
      const ctx = canvas.getContext('2d')!;
      for (const fraction of [0.012, 0.08, 0.367, 0.48, 0.697, 0.82, 0.98]) {
        const time = fraction * video.duration;
        await new Promise<void>((resolve, reject) => {
          const deadline = setTimeout(() => reject(new Error('Video seek timed out.')), 5000);
          video.addEventListener('seeked', () => { clearTimeout(deadline); resolve(); }, {once: true});
          video.currentTime = time;
        });
        ctx.drawImage(video, 0, 0, 96, 54);
        const pixels = ctx.getImageData(0, 0, 96, 54).data;
        let luma = 0;
        for (let i = 0; i < pixels.length; i += 4) luma += (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3;
        captured.push({time: video.currentTime, luma: luma / (96 * 54)});
      }
      video.currentTime = 0;
      video.playbackRate = 4;
      await video.play();
      return {duration: video.duration, width: video.videoWidth, height: video.videoHeight, captured};
    });
    await page.waitForFunction(() => document.querySelector('video')!.ended, null, {timeout: 10000+spec.frames/spec.fps*1000});
    assert.equal(observed.width, spec.width);
    assert.equal(observed.height, spec.height);
    assert.ok(Math.abs(observed.duration - spec.frames / spec.fps) < 0.001);
    assert.ok(observed.captured.every(frame => frame.luma > 15), 'A playback sample was empty.');
    assert.deepEqual(errors, []);
    return {...observed, ended: true, rate: 4};
  } finally {
    await browser.close();
  }
}
