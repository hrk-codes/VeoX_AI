import assert from 'node:assert/strict';
import {execFile,spawn} from 'node:child_process';
import {once} from 'node:events';
import {existsSync} from 'node:fs';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {availableParallelism,tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import type {Browser} from 'playwright-core';
import {assertIsolation,isolatedContext,launchRenderBrowser,loadDocument} from './isolation.ts';
import {privateDocument} from './template.ts';
import {browserPath,mediaTool,minimalEnvironment} from './tools.ts';
import {inspectVideo} from './verify.ts';

export const actions={
  walk:'walks or runs forward to its place',
  stand:'stands, breathing, tail swaying',
  look_up:'raises its head',
  drink:'lowers its trunk to the water and draws water in (trunk and water only)',
  spray:'raises its trunk and sprays water high and all around (trunk only)',
  happy:'stays on the ground and sways with joy, ears flapping, tail wagging. This is not a jump',
  jump:'one high leap into the air, 1 to 2 seconds. Repeat it for several leaps',
  call:'raises its head and calls out loudly',
};
export type Action=keyof typeof actions;
// Everything the stage and the sound need besides the pictures. Plain data, never code.
export type Scene={
  seconds:number; water:boolean; ground:number; lift:number;
  mood:'happy'|'calm'|'tense'|'sad'; voice:'trumpet'|'bark'|'meow'|'none';
  actions:{do:Action;from:number;to:number}[];
};
// The drawing does not fit a puppet. A new drawing may, so the caller can ask for another.
export class CutError extends Error {}

const folder=fileURLToPath(new URL('./cartoon/',import.meta.url));
const environment=fileURLToPath(new URL('../.local/cartoon-venv/',import.meta.url));
const run=promisify(execFile);
const fps=30;

export const requirements=join(folder,'requirements.txt');
export const venv=environment;
export function python(){
  return process.env.VEOX_PYTHON_PATH??join(environment,...(process.platform==='win32'?['Scripts','python.exe']:['bin','python']));
}
export function cartoonReady(){
  if(!existsSync(python()))return false;
  try{browserPath();return true;}catch{return false;}
}
async function script(name:string,args:string[],dir:string,signal:AbortSignal){
  // Isolated mode, a private folder and no provider keys in the environment.
  await run(python(),['-I','-B',join(folder,name),...args],
    {cwd:dir,env:minimalEnvironment(dir),signal,timeout:120000,windowsHide:true});
}

// Reads who.png and points.json in dir. Writes layers/*.png and rig.json next to them.
export async function cutPuppet(dir:string,trunk:boolean,signal:AbortSignal){
  try{await script('rig.py',['who.png','points.json',trunk?'1':'0'],dir,signal);}
  catch(error){
    signal.throwIfAborted();
    const {code,stderr}=error as {code?:number;stderr?:string};
    if(code===3)throw new CutError(stderr?.trim().split('\n').at(-1)??'unknown shape');
    throw new Error('The puppet cutter failed. Run npm run cartoon:setup again.');
  }
}

async function openStage(dir:string,scene:Scene,browser:Browser,scratch:string,check:boolean){
  const picture=async(name:string)=>(await readFile(join(dir,name))).toString('base64');
  const context=await isolatedContext(browser,1920,1080);
  if(check)await assertIsolation(context,scratch);
  const {page,entry}=await loadDocument(context,
    privateDocument([await readFile(join(folder,'stage.js'),'utf8')],'<canvas id="artboard"></canvas>'));
  const failures:string[]=[];
  page.on('pageerror',e=>failures.push(e.message));
  await entry.contentFrame().locator('#artboard').waitFor();
  const frame=page.frame({name:'render'});
  assert.ok(frame);
  const layers:Record<string,string>={};
  for(const file of await readdir(join(dir,'layers')))layers[file.replace('.png','')]=await picture('layers/'+file);
  const rig=JSON.parse(await readFile(join(dir,'rig.json'),'utf8'));
  await frame.evaluate(data=>(window as unknown as {setup(d:unknown):Promise<void>}).setup(data),
    {plan:scene,rig,layers,place:await picture('where.png')});
  return async(time:number,quality:number)=>{
    const data=await frame.evaluate(([t,q])=>(window as unknown as {shoot(t:number,q:number):string}).shoot(t,q),[time,quality]);
    if(failures.length)throw new Error('Stage error: '+failures[0]);
    return Buffer.from(data,'base64');
  };
}
async function withStage<T>(dir:string,scene:Scene,signal:AbortSignal,check:boolean,
  use:(shoot:Awaited<ReturnType<typeof openStage>>,scratch:string)=>Promise<T>){
  const scratch=await mkdtemp(join(tmpdir(),'veox-stage-'));
  let browser:Browser|undefined;
  const interrupt=()=>void browser?.close().catch(()=>{});
  signal.addEventListener('abort',interrupt,{once:true});
  try{
    signal.throwIfAborted();
    browser=await launchRenderBrowser(scratch,true);
    signal.throwIfAborted();
    return await use(await openStage(dir,scene,browser,scratch,check),scratch);
  }finally{
    signal.removeEventListener('abort',interrupt);
    await browser?.close().catch(()=>{});
    await rm(scratch,{recursive:true,force:true,maxRetries:3});
  }
}

// One finished frame, for the scene card.
export async function still(dir:string,scene:Scene,time:number,signal:AbortSignal){
  return withStage(dir,scene,signal,true,shoot=>shoot(time,.9));
}

// A frame depends only on its own time, so several browsers can each draw one part of the film.
export async function film(dir:string,scene:Scene,signal:AbortSignal,progress:(frames:number)=>Promise<void>){
  const ffmpeg=await mediaTool('ffmpeg');
  const total=Math.round(scene.seconds*fps);
  const parts=Math.max(1,Math.min(4,availableParallelism()-1));
  const stop=new AbortController();
  const active=AbortSignal.any([signal,stop.signal]);
  let done=0;
  const work=Array.from({length:parts},(_,part)=>withStage(dir,scene,active,part===0,async(shoot,scratch)=>{
    const encoder=spawn(ffmpeg,['-nostdin','-hide_banner','-loglevel','error','-y',
      '-f','image2pipe','-framerate',String(fps),'-c:v','mjpeg','-i','pipe:0','-an','-c:v','libx264','-threads','2','-preset','medium','-crf','17',
      '-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p','-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
      '-bf','0','-video_track_timescale',String(fps),'part'+part+'.mp4'],
      {cwd:dir,env:minimalEnvironment(scratch),windowsHide:true,stdio:['pipe','ignore','ignore']});
    encoder.stdin.on('error',()=>{});
    const closed=once(encoder,'close').then(([code])=>{if(code!==0)throw new Error('FFmpeg could not encode the animation.');});
    closed.catch(()=>{});
    // FFmpeg answers a polite stop only after its next picture, which never comes.
    const kill=()=>{encoder.stdin.destroy();encoder.kill('SIGKILL');};
    active.addEventListener('abort',kill,{once:true});
    try{
      for(let i=Math.round(total*part/parts);i<Math.round(total*(part+1)/parts);i++){
        active.throwIfAborted();
        const image=await shoot(i/fps,.96);
        await Promise.race([closed,
          new Promise<void>((ok,fail)=>encoder.stdin.write(image,error=>error?fail(error):ok()))]);
        await progress(++done);
      }
      encoder.stdin.end();
      await closed;
    }finally{
      active.removeEventListener('abort',kill);
      if(encoder.exitCode===null&&encoder.signalCode===null)kill();
      await closed.catch(()=>{});
    }
  }));
  try{await Promise.all(work);}
  catch(error){stop.abort();await Promise.allSettled(work);signal.throwIfAborted();throw error;}
  await writeFile(join(dir,'parts.txt'),work.map((_,i)=>'file part'+i+'.mp4\n').join(''));
  await run(ffmpeg,['-nostdin','-v','error','-y','-f','concat','-safe','1','-i','parts.txt','-c','copy','silent.mp4'],
    {cwd:dir,env:minimalEnvironment(dir),signal,windowsHide:true,timeout:120000});
  await inspectVideo(join(dir,'silent.mp4'),{width:1920,height:1080,fps,frames:total});
}

// Effects follow the actions. The score follows the mood. Both are synthesised, so there is nothing to license.
export function cues(scene:Scene){
  const sounds:{at:number;name:string;for:number}[]=[];
  for(const {do:kind,from,to} of scene.actions){
    const length=to-from;
    const add=(name:string,at:number,duration=0)=>sounds.push({name,at:+(from+at).toFixed(2),for:+duration.toFixed(2)});
    if(kind==='walk')for(let t=.1;t<length-.2;t+=.42)add(scene.water?'wade':'step',t);
    if(kind==='drink')add('slurp',.9,Math.max(.6,length-1.3));
    if(kind==='spray'){add('trumpet',.35);add('spray',.6,length-.7);add('drops',1.2,length-1.2);}
    if(kind==='call'&&scene.voice!=='none')add(scene.voice,.3);
    if(kind==='jump'){add('jump',length*.3);add(scene.water?'splash':'thud',length*.8);}
    if(kind==='happy')for(let t=.2;t<length-.2;t+=.8)add('pop',t);
  }
  return sounds;
}
export async function score(dir:string,scene:Scene,signal:AbortSignal){
  await writeFile(join(dir,'sound.json'),JSON.stringify({mood:scene.mood,sounds:cues(scene)}));
  await script('sound.py',['sound.json',String(scene.seconds),'sound.wav'],dir,signal);
}
