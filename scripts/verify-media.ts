// Verify the delivered hybrid demo locally without running any providers or loading .env.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {inspectVideo,decodeHashes} from '../rendering/verify.ts';
import {mediaTool,runTool} from '../rendering/tools.ts';
import type {Cue} from '../shared/media.ts';
import {subtitles} from '../server/media/audio.ts';

const dir=join(process.cwd(),'docs','stage-10','cloud');
const video=join(dir,'firefly.mp4');
const report=JSON.parse(await readFile(join(dir,'report.json'),'utf8'));
const evidence=JSON.parse(await readFile(join(dir,'verification.json'),'utf8'));
assert.equal(createHash('sha256').update(await readFile(video)).digest('hex'),report.sha256);
assert.equal(evidence.sha256,report.sha256);
const visual=await inspectVideo(video,{width:1280,height:720,frames:780,fps:30});
assert.deepEqual(visual,report.visual);
const frames=await decodeHashes(video);
assert.equal(new Set(frames).size,780);
assert.deepEqual(report.cuts,[0,90,210,330,450,570,690]);
const cues:Cue[]=report.cues;
assert.equal(cues.length,5);
for(const [i,cue] of cues.entries()){
  assert.ok(cue.startMs>=3000+4000*i&&cue.endMs<=7000+4000*i&&cue.endMs>cue.startMs);
  assert.equal(report.requests[i].kind,'speech');
}
assert.equal(report.requests[5].kind,'text-to-image');
assert.equal(report.requests[6].kind,'image-edit');
assert.equal(report.requests[6].referenceHash,report.requests[5].sha256);
const ffmpeg=await mediaTool('ffmpeg');
const captions=await runTool(ffmpeg,['-v','error','-i',video,'-map','0:s:0','-f','webvtt','pipe:1']);
const normalize=(v:string)=>v.trim().replaceAll('\r','').replace(/\b00:(\d\d:\d\d\.\d\d\d)/g,'$1');
assert.equal(normalize(captions.stdout),normalize(subtitles(cues)));
assert.equal(normalize(captions.stdout),normalize(await readFile(join(dir,'firefly.vtt'),'utf8')));
const probe=await runTool(await mediaTool('ffprobe'),['-v','error','-select_streams','a:0',
  '-show_entries','stream=codec_name,sample_rate,channels,duration','-of','json',video]);
assert.deepEqual(JSON.parse(probe.stdout).streams[0],report.sound);
assert.equal(Number(report.sound.duration),visual.durationSeconds);
const audio=await runTool(ffmpeg,['-hide_banner','-xerror','-i',video,'-map','0:a:0','-af','volumedetect','-f','null','-']);
const peak=Number(audio.stderr.match(/max_volume: ([-.0-9]+) dB/)?.[1]);
assert.ok(peak>-30&&peak<0);
console.log('PASS · 780 distinct frames at 30 fps, 26 seconds, five embedded and sidecar cues.');
console.log('Audio',report.sound,'Peak dB',peak);
console.log('Recorded successful requests across both runs',evidence.gemini,evidence.cloudflare);
console.log('SHA-256',report.sha256);
