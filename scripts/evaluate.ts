import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {digest} from '../rendering/cache.ts';
import {decodeHashes,inspectVideo,verifyPlayback} from '../rendering/verify.ts';
import {mediaTool,runTool} from '../rendering/tools.ts';
import {fixture,plan} from '../server/creative/planner.ts';
import {videoProfile} from '../shared/production.ts';
import type {Benchmark} from '../shared/evaluations.ts';

const recorded='web/public/stage-11';
const fresh=process.argv.includes('--current');
const root=fresh?'.local/stage-11/current':recorded;
const read=async(file:string):Promise<Benchmark>=>JSON.parse(await readFile(file,'utf8'));
const before=await read(join(recorded,'before.json'));
const after=await read(join(root,fresh?'results.json':'after.json'));
assert.deepEqual(before.input,after.input);
const [original,edit,feedback]=after.rounds;
const spec={...videoProfile,frames:180};
const {storyboard:{brief,scenes}}=await plan(after.input,fixture);
const checks={subject:/water/i.test(brief.intent),audience:brief.audience==='children',
  style:/paper cutouts/i.test(brief.style),silence:scenes.every(s=>s.narration==='None'),
  palette:scenes.every(s=>['#438CC7','#F8D068'].every(c=>s.palette.includes(c))),
  timing:scenes.length===3&&scenes.every(s=>s.durationFrames===60)};
assert.ok(Object.values(checks).every(Boolean),JSON.stringify(checks));
assert.equal(brief.narrative,'Evaporation → condensation → precipitation');
console.log('Prompt constraints on fixture plan',checks,'Narrative sequence',brief.narrative);
assert.deepEqual(before.rounds.map(r=>r.rendered),[180,180]);
assert.deepEqual(after.rounds.map(r=>r.rendered),[180,60,0]);
assert.deepEqual(edit.reused,[true,false,true]);
assert.deepEqual(feedback.sceneHashes,edit.sceneHashes);
assert.deepEqual(edit.sceneHashes.map((h,i)=>h!==original.sceneHashes[i]),[false,true,false]);
const scratch=await mkdtemp(join(tmpdir(),'veox-play-'));
try{
  for(const [i,r] of after.rounds.entries()){
    // The recorded feedback master has the same full digest as edited.mp4.
    const path=join(root,(!fresh&&i===2?'edited':r.name)+'.mp4');
    assert.equal(digest(await readFile(path)),r.sha256);
    if(!fresh&&i<2)assert.equal(r.sha256,before.rounds[i].sha256);
    await inspectVideo(path,spec);
    const hashes=await decodeHashes(path);
    assert.equal(new Set(hashes).size,180);
    assert.equal(r.unique,180);
    assert.equal(r.frames,180);
    assert.equal(r.reusedFrames,180-r.rendered);
    assert.deepEqual([0,60,120].map(start=>digest(hashes.slice(start,start+60).join(','))),r.sceneHashes);
    const streams=await runTool(await mediaTool('ffprobe'),['-v','error','-select_streams','a','-show_entries','stream=index','-of','csv=p=0',path]);
    assert.equal(streams.stdout.trim(),'');
    if(i===1)await verifyPlayback(path,scratch,spec);
  }
}finally{await rm(scratch,{recursive:true,force:true,maxRetries:3});}
console.table([...before.rounds,...after.rounds].map((r,i)=>({
  build:i<2?'baseline':fresh?'current':'optimized',case:r.name,ms:r.elapsedMs,
  nodeCpuMs:r.nodeCpuMs,captured:r.rendered,hits:r.reusedFrames,hitRate:(100*r.reusedFrames/r.frames).toFixed(1)+'%',
})));
console.log('Edit wall time reduction vs recorded baseline',((1-edit.elapsedMs/before.rounds[1].elapsedMs)*100).toFixed(1)+'%');
assert.equal(after.planner.costUSD,0);
console.log('3/3 local exports verified. $0 external per video. Planner tokens',after.planner.inputTokens+after.planner.outputTokens);
console.log('Only scene 2 changed. 180 distinct frames. Chrome playback passed. Creative quality awaits human review.');
console.log('Checking separate narrated Stage 10 recording offline');
await import('./verify-media.ts');
