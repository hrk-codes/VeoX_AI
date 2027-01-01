import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdir, mkdtemp, rename, rm, stat} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, dirname, join, resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import type {Browser, CDPSession} from 'playwright-core';
import type {Composition, Renderer, RenderResult, Sample} from './composition.ts';
import {parseComposition} from './composition.ts';
import {assertIsolation, isolatedContext, launchRenderBrowser, loadDocument} from './isolation.ts';
import {videoProfile} from '../shared/production.ts';
import type {Clip} from '../shared/production.ts';
import {compileClip, compileFilm, compileHyperFrames} from './template.ts';
import {validateFilm} from './film.ts';
import {mediaTool, minimalEnvironment, runTool} from './tools.ts';

declare global {
  interface Window {
    __renderReady?: boolean;
    __worldInfo?:RenderResult['graphics'];
    __player?: {renderSeek(time: number): void};
    __hfWaitForSeekCompletion?: () => Promise<unknown>;
  }
}

async function sampleResources(cdp: CDPSession, frame: number): Promise<Sample> {
  const {processInfo} = await cdp.send('SystemInfo.getProcessInfo') as {
    processInfo: {id: number; cpuTime: number}[];
  };
  const sample: Sample = {
    frame, nodeRssMiB: process.memoryUsage.rss() / 1048576,
    browserCpuSeconds: processInfo.reduce((sum, process) => sum + process.cpuTime, 0),
  };
  if (process.platform === 'win32' && process.env.SystemRoot) {
    const exe = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const ids = [...new Set(processInfo.map(process => process.id))].filter(id => Number.isSafeInteger(id) && id > 0);
    if (ids.length && existsSync(exe)) {
      // Only numeric process IDs returned by the launched browser enter this read-only command.
      const cmd = '(Get-Process -Id ' + ids.join(',') +
        ' -ErrorAction SilentlyContinue | Measure-Object -Property WorkingSet64 -Sum).Sum';
      const {stdout} = await runTool(exe, ['-NoProfile', '-NonInteractive', '-Command', cmd], 64000);
      const bytes = Number(stdout.trim());
      if (Number.isFinite(bytes) && bytes > 0) sample.browserWorkingSetMiB = bytes / 1048576;
    }
  }
  return sample;
}

function encoderProcess(spec: {fps:number}, tool: string, scratch: string, candidate: string, segment:boolean) {
  const child = spawn(tool, [
    '-hide_banner', '-loglevel', 'info', '-benchmark', '-nostdin', '-n',
    '-f', 'image2pipe', '-framerate', String(spec.fps), '-c:v', 'png', '-i', 'pipe:0',
    '-an', '-c:v', 'libx264', '-threads', '4', '-preset', 'fast', '-crf', '18',
    '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p',
    '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    ...(segment ? ['-bf','0','-video_track_timescale','30'] : []),
    '-movflags', '+faststart', candidate,
  ], {windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'], cwd: scratch, env: minimalEnvironment(scratch)});
  let diagnostic = '';
  child.stderr.on('data', chunk => { diagnostic = (diagnostic + chunk.toString()).slice(-24576); });
  // An encoder failure can close stdin between the capture and the next write.
  child.stdin.on('error', () => {});
  const finished = once(child, 'close').then(([code]) => {
    if (code !== 0) throw new Error('FFmpeg encode failed: ' + diagnostic.slice(-2200));
    return diagnostic.replaceAll('\r', '\n').split('\n')
      .filter(line => /^(bench:|frame=|\[libx264.*kb\/s:)/.test(line.trim())).slice(-6);
  });
  void finished.catch(() => {});
  return {child, finished};
}

export class HyperFramesRenderer implements Renderer {
  async renderFilm(input:unknown, output:string, signal?:AbortSignal,picture?:Buffer,
    onFrames:(count:number)=>Promise<void>=async()=>{}) {
    validateFilm(input);
    // Director scenes retain the editor's coordinate system at a higher backing resolution.
    const size=picture?{...input,width:1920,height:1080}:input;
    return this.capture(size,await compileFilm(input,picture,size),output,signal,picture?onFrames:undefined,input.scenes.some(s=>!!s.world));
  }

  async render(composition: Composition, output: string): Promise<RenderResult> {
    const spec = parseComposition(composition);
    return this.capture(spec,await compileHyperFrames(spec),output);
  }

  async renderClip(clip:Clip, picture:Buffer, offset:number, frames:number, motion:boolean, output:string,
    signal:AbortSignal, progress:(count:number)=>Promise<void>) {
    const html = await compileClip(clip,picture,offset,frames,motion);
    return this.capture({...videoProfile,frames},html,output,signal,progress);
  }

  private async capture(spec:Pick<Composition,'width'|'height'|'fps'|'frames'>, html:string, output:string,
    signal?:AbortSignal, progress?:(count:number)=>Promise<void>,webgl=false):Promise<RenderResult> {
    signal?.throwIfAborted();
    const destination = resolve(output);
    if (!basename(destination).endsWith('.mp4')) throw new Error('Expected an .mp4 output path.');
    await mkdir(dirname(destination), {recursive: true});
    // Work under the destination parent for atomic publication. No project files go into the browser.
    const workspace = await mkdtemp(join(dirname(destination), '.render-'));
    const scratch = await mkdtemp(join(tmpdir(), 'veox-offline-'));
    const candidate = join(workspace, 'candidate.mp4');
    let browser: Browser | undefined;
    let encoder: ReturnType<typeof encoderProcess> | undefined;
    let timedOut = false;
    const started = performance.now();
    const interrupt = () => {
      // FFmpeg answers a polite stop only after its next picture, which never comes.
      encoder?.child.kill('SIGKILL');
      void browser?.close().catch(() => {});
    };
    signal?.addEventListener('abort',interrupt,{once:true});
    const deadline = setTimeout(() => {
      timedOut = true;
      interrupt();
    }, Math.max(180000,spec.frames*500));
    try {
      const ffmpeg = await mediaTool('ffmpeg');
      const version = (await runTool(ffmpeg, ['-version'])).stdout.split(/\r?\n/)[0];
      browser = await launchRenderBrowser(scratch,webgl);
      signal?.throwIfAborted();
      const context = await isolatedContext(browser, spec.width, spec.height);
      const isolationChecks = await assertIsolation(context, scratch);
      const {page, entry} = await loadDocument(context, html);
      const failures: string[] = [];
      page.on('pageerror', error => failures.push(error.message));
      page.on('console', message => failures.push(...(message.type() === 'error' ? [message.text()] : [])));
      await entry.contentFrame().locator('#artboard').waitFor();
      const frame = page.frame({name: 'render'});
      assert.ok(frame);
      await frame.waitForFunction(() => window.__renderReady === true && typeof window.__player?.renderSeek === 'function');
      if (progress) await frame.waitForFunction(() => document.documentElement.dataset.loaded === 'yes');
      await frame.evaluate(() => document.fonts.ready.then(() => true));
      const graphics=webgl?await frame.evaluate(()=>window.__worldInfo):undefined;
      if(webgl&&!graphics)throw new Error('Unable to prepare the 3D scene. Check WebGL 2 support.');
      if(graphics)console.log('3D scene ready',graphics);

      const cdp = await browser.newBrowserCDPSession();
      const versionInfo = await cdp.send('Browser.getVersion') as {product: string};
      const resources: Sample[] = [];
      const captureHash = createHash('sha256');
      encoder = encoderProcess(spec, ffmpeg, scratch, candidate, !!progress);
      let captureMs = 0;
      for (let i = 0; i < spec.frames; i++) {
        signal?.throwIfAborted();
        if (timedOut) throw new Error('Render deadline exceeded.');
        const next = performance.now();
        const capture: {painted: number; data: string} = await frame.evaluate(async ({index, fps}) => {
          window.__player!.renderSeek(index / fps);
          await window.__hfWaitForSeekCompletion?.();
          const canvas = document.querySelector<HTMLCanvasElement>('#artboard')!;
          // Reading the backing buffer flushes the canvas commands for this exact seek.
          return {painted: Number(document.documentElement.dataset.paintedFrame), data: canvas.toDataURL('image/png')};
        }, {index: i, fps: spec.fps});
        assert.equal(capture.painted, i, 'HyperFrames did not advance to the requested frame.');
        assert.ok(capture.data.startsWith('data:image/png;base64,'), 'Canvas did not produce a PNG frame.');
        const image = Buffer.from(capture.data.slice('data:image/png;base64,'.length), 'base64');
        captureHash.update(image);
        if (failures.length) throw new Error('Composition error: ' + failures[0]);
        await Promise.race([
          new Promise<void>((ok, fail) => encoder!.child.stdin.write(image, error => error ? fail(error) : ok())),
          encoder.finished.then(() => { throw new Error('Encoder exited before capture completed.'); }),
        ]);
        captureMs += performance.now() - next;
        if (progress) {
          if ((i+1)%15===0 || i+1===spec.frames) await progress(i+1);
        } else if (i === 0 || (i + 1) % (spec.fps * 2) === 0 || i + 1 === spec.frames) {
          resources.push(await sampleResources(cdp, i));
          console.log('Captured ' + (i + 1) + '/' + spec.frames + ' frames');
        }
      }
      encoder.child.stdin.end();
      const encodeStats = await encoder.finished;
      const outputBytes = (await stat(candidate)).size;
      // Independent stream validation happens before the candidate becomes the requested output.
      const {inspectVideo} = await import('./verify.ts');
      await inspectVideo(candidate, spec);
      await rename(candidate, destination);
      return {output: destination, capturedFrames: spec.frames, browser: versionInfo.product,graphics,
        elapsedMs: performance.now() - started, captureMs, encoder: version, encodeStats,
        resources, outputBytes, captureSha256: captureHash.digest('hex'), isolationChecks};
    } finally {
      signal?.removeEventListener('abort',interrupt);
      clearTimeout(deadline);
      if (encoder?.child.exitCode === null && encoder.child.signalCode === null) encoder.child.kill('SIGKILL');
      await browser?.close().catch(() => {});
      await encoder?.finished.catch(() => {});
      await Promise.all([
        rm(workspace, {recursive: true, force: true, maxRetries: 2}),
        rm(scratch, {recursive: true, force: true, maxRetries: 2}),
      ]);
    }
  }
}
