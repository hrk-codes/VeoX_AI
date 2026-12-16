import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {loadLocalEnv} from '../server/config.ts';
import {planFilm} from '../server/creative/film.ts';
import {availability,providers} from '../server/media/providers.ts';
import {produceMedia} from '../server/media/produce.ts';
import {defaultLines,defaultTrack} from '../shared/media.ts';
import {verifyPlayback} from '../rendering/verify.ts';
import {mediaTool,runTool} from '../rendering/tools.ts';

loadLocalEnv();
const ready=availability();
console.log('Configured locally (presence only)',ready);
const action=process.argv[2]??'status';
if(action==='status')process.exit(0);
if(!['local','cloud'].includes(action))throw new Error('Choose status, local or cloud.');
const cloud=action==='cloud';
if(cloud&&process.argv[3]!=='--confirm-free')throw new Error('Confirm free plans and review the sample prompts before using --confirm-free.');
const film=await planFilm('Tell a 20 second firefly story');
const track=defaultTrack(defaultLines(film));
if(cloud)Object.assign(track,{voice:'gemini',freeOnly:true,
  artwork:'A tiny smiling firefly with two antennae, dark blue head and glowing golden belly, hovering over a midnight teal marsh. Paper cut illustration, soft amber light, cinematic wide composition. No lettering.',
  edit:'The firefly has returned to the reeds, surrounded by hundreds of warm pinpoints of light. Wide moonlit view, no text.'});
const root=join(process.cwd(),'.local','stage-10');
const output=join(root,action);
await mkdir(output,{recursive:true});
const dir=await mkdtemp(join(root,'render-'));
try{
  const {file,report,vtt}=await produceMedia({source:film,track,dir,cache:join(root,'cache'),
    providers:providers(),ready,signal:new AbortController().signal,log:console.log});
  const playback=await verifyPlayback(file,dir,{...film,frames:report.visual.decodedFrames});
  console.log(report.visual,report.sound,report.cues,'Chrome ended',playback.ended,'External calls',report.externalRequests,
    'Billed USD',report.billedUSD,'Time ms',report.elapsedMs);
  await writeFile(join(output,'firefly.mp4'),await readFile(file));
  await writeFile(join(output,'firefly.vtt'),vtt);
  await writeFile(join(output,'report.json'),JSON.stringify({...report,playback},null,2)+'\n');
  await runTool(await mediaTool('ffmpeg'),['-y','-v','error','-i',file,'-vf',
    'select=eq(mod(n\\,120)\\,52),scale=480:270,tile=2x3:padding=3:color=0x131728',
    '-frames:v','1','-update','1',join(output,'frames.png')]);
  console.log('Saved to',output);
}finally{await rm(dir,{recursive:true,force:true,maxRetries:3});}
