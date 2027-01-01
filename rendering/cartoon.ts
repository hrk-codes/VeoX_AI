import {execFile} from 'node:child_process';
import {existsSync} from 'node:fs';
import {readFile,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {mediaTool,minimalEnvironment} from './tools.ts';
import {inspectVideo} from './verify.ts';

// Everything a shot can contain. Plain data: the script may only choose from these words and numbers.
export const moods=['happy','calm','tense','sad'] as const;
export const motions=['walk','fly','swim','float','ball','slide'] as const;
export const cameras=['still','in','out','left','right'] as const;
export const effects=['splash','dust','confetti','rain','snow','leaves','fireflies','sparkles','stars','hearts','bubbles','smoke'] as const;
export const sounds=['bark','meow','chirp','trumpet','roar','moo','laugh','splash','pop','whoosh','chime','thud','engine','rain','wind','flap','bounce','jump','step'] as const;
export type Step={do:string;pose?:string;from:number;to:number;x:number;y:number;by?:number};
export type Shot={
  seconds:number; camera:typeof cameras[number];
  actors:{who:number;x:number;y:number;faces?:'left'|'right';line?:number;steps:Step[]}[];
  effects:{do:typeof effects[number];at:number;for:number;x:number;y:number}[];
  sounds:{name:typeof sounds[number];at:number}[];
};
// "pictures" are the drawings of one cast member, by pose name. "base" is always there.
export type Figure={who:number;size:number;moves:typeof motions[number];pictures:Record<string,string>};
export type Cue={name:string;at:number;for:number};

const folder=fileURLToPath(new URL('./cartoon/',import.meta.url));
const run=promisify(execFile);
export const fps=24;
export const requirements=join(folder,'requirements.txt');
export const fetcher=join(folder,'fetch.py');
export const venv=fileURLToPath(new URL('../.local/cartoon-venv/',import.meta.url));
// RIFE draws the frames between two poses on any Vulkan graphics chip. Without it the engine changes pose at once.
export const rife=fileURLToPath(new URL('../.local/rife/',import.meta.url));
const rifeProgram=process.platform==='win32'?'rife-ncnn-vulkan.exe':'rife-ncnn-vulkan';
export const rifeModel='rife-v4.22-lite';
export const rifeReady=()=>existsSync(join(rife,rifeProgram));

export function python(){
  return process.env.VEOX_PYTHON_PATH??join(venv,...(process.platform==='win32'?['Scripts','python.exe']:['bin','python']));
}
export const cartoonReady=()=>existsSync(python());

async function script(name:string,args:string[],dir:string,signal:AbortSignal){
  // Isolated mode, a private folder and no provider keys in the environment.
  try{
    await run(python(),['-I','-B',join(folder,name),...args],
      {cwd:dir,env:minimalEnvironment(dir),signal,killSignal:'SIGKILL',timeout:240000,windowsHide:true});
  }catch(error){
    signal.throwIfAborted();
    const last=(error as {stderr?:string}).stderr?.trim().split('\n').at(-1);
    throw new Error('The cartoon engine stopped: '+(last||'no message')+'. Run npm run cartoon:setup again.');
  }
}
let number=0;
async function engine(command:string,job:object,dir:string,signal:AbortSignal){
  const file='job'+number+++'.json';
  await writeFile(join(dir,file),JSON.stringify(job));
  await script('engine.py',[command,file],dir,signal);
}
const named=(figures:Figure[])=>figures.map(f=>({...f,who:String(f.who)}));
const cast=(shot:Shot)=>({...shot,actors:shot.actors.map(a=>({...a,who:String(a.who)}))});

// The same rule as spans() in engine.py: every change from one drawing to another needs its frames in between.
export function pairs(shots:Shot[],figures:Figure[]){
  const found=new Map<string,[string,string,string]>();
  for(const {actors} of shots)for(const {who,steps} of actors){
    const pictures=figures.find(f=>f.who===who)!.pictures;
    let rest='base';
    const need=(a:string,b:string)=>{if(a!==b)found.set(who+a+'+'+b,[String(who),a,b]);};
    for(const step of steps){
      let first=step.pose&&pictures[step.pose]?step.pose:'base',second=first;
      if((step.do==='walk'||step.do==='run')&&pictures['~step'])[first,second]=['base','~step'];
      else if(step.do==='fly'&&pictures['~up']&&!step.pose)[first,second]=['~up','~down'];
      else if(pictures[first+'~'])second=first+'~';
      need(rest,first);
      need(first,second);
      rest=first;
    }
  }
  return [...found.values()];
}
// Cuts the drawings out and draws the in-betweens. Everything stays in dir/sprites.
export function prepare(dir:string,figures:Figure[],shots:Shot[],signal:AbortSignal){
  return engine('prepare',{members:named(figures),pairs:pairs(shots,figures),
    ...(rifeReady()?{rife:rife.replace(/[\\/]$/,''),program:rifeProgram,model:rifeModel}:{})},dir,signal);
}
export async function still(dir:string,shot:Shot,figures:Figure[],place:string,time:number,out:string,signal:AbortSignal){
  await engine('still',{shot:cast(shot),members:named(figures),place,time,out},dir,signal);
  return readFile(join(dir,out));
}
export async function shoot(dir:string,shot:Shot,figures:Figure[],place:string,out:string,signal:AbortSignal){
  await engine('shoot',{shot:cast(shot),members:named(figures),place,out,ffmpeg:await mediaTool('ffmpeg')},dir,signal);
}

// Sounds that follow from the movement, plus those the script asks for.
export function cues({actors,effects:shown,sounds:asked,seconds}:Shot,start=0):Cue[]{
  const found:Cue[]=asked.map(s=>({name:s.name,at:s.at,for:s.name==='rain'||s.name==='wind'||s.name==='engine'?seconds-s.at:0}));
  const add=(name:string,at:number,every=0,end=at)=>{for(let t=at;t<=end;t+=every||Infinity)found.push({name,at:t,for:0});};
  for(const {steps} of actors)for(const {do:kind,from,to} of steps){
    if(kind==='walk')add('step',from+.1,.5,to-.1);
    if(kind==='run')add('step',from+.1,.32,to-.1);
    if(kind==='fly')add('flap',from,.34,to-.1);
    if(kind==='hop')for(let n=Math.max(1,Math.round((to-from)/.6)),i=0;i<n;i++)add('jump',from+(to-from)*(i+.15)/n);
    if(kind==='arc')add('whoosh',from);
    if(kind==='bounce')add('bounce',from+(to-from)*.3);
  }
  for(const {do:kind,at,for:long} of shown){
    if(kind==='splash')add('splash',at);
    if(kind==='rain')found.push({name:'rain',at,for:long});
    if(kind==='hearts'||kind==='sparkles'||kind==='confetti')add('chime',at);
  }
  return found.sort((a,b)=>a.at-b.at).slice(0,70).map(s=>({name:s.name,at:+(start+s.at).toFixed(2),for:+s.for.toFixed(2)}));
}

// Joins the finished shots, adds music and sound, and checks every frame of the result.
// A part may bring its own sound, as the clips of a video model do.
export async function assemble(dir:string,parts:{file:string;seconds:number;sound:boolean}[],mood:string,sounds:Cue[],signal:AbortSignal){
  const ffmpeg=await mediaTool('ffmpeg');
  const tool=(args:string[])=>run(ffmpeg,['-nostdin','-v','error','-y',...args],{cwd:dir,env:minimalEnvironment(dir),signal,windowsHide:true,timeout:180000});
  const total=parts.reduce((n,p)=>n+p.seconds,0);
  const clips:{file:string;at:number}[]=[];
  let at=0;
  for(const [i,{file,seconds,sound}] of parts.entries()){
    if(sound){
      await tool(['-i',file,'-vn','-ac','2','-ar','48000','-c:a','pcm_s16le','-t',String(seconds),'own'+i+'.wav']);
      clips.push({file:'own'+i+'.wav',at});
    }
    at+=seconds;
  }
  await writeFile(join(dir,'sound.json'),JSON.stringify({mood,sounds,clips}));
  const end=(total-.5).toFixed(3);
  // Both must have ended before anything else happens to the folder, also when one of them fails.
  const work=await Promise.allSettled([
    script('sound.py',['sound.json',String(total),'sound.wav'],dir,signal),
    tool([...parts.flatMap(p=>['-i',p.file]),'-filter_complex',
      parts.map((p,i)=>`[${i}:v]scale=1920:1080:flags=lanczos,setsar=1,fps=${fps},tpad=stop_mode=clone:stop_duration=1,trim=end_frame=${Math.round(p.seconds*fps)},setpts=PTS-STARTPTS[v${i}];`).join('')+
      parts.map((_,i)=>`[v${i}]`).join('')+`concat=n=${parts.length}:v=1:a=0,fade=in:0:8,fade=out:st=${end}:d=0.5,format=yuv420p[out]`,
      '-map','[out]','-c:v','libx264','-preset','veryfast','-crf','18','-bf','0','-color_range','tv','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
      '-video_track_timescale',String(fps),'silent.mp4']),
  ]);
  for(const w of work)if(w.status==='rejected')throw w.reason;
  await tool(['-i','silent.mp4','-i','sound.wav','-map','0:v','-map','1:a','-c:v','copy','-af','loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000',
    '-c:a','aac','-b:a','192k','-t',String(total),'-movflags','+faststart','film.mp4']);
  await inspectVideo(join(dir,'silent.mp4'),{width:1920,height:1080,fps,frames:parts.reduce((n,p)=>n+Math.round(p.seconds*fps),0)});
  await tool(['-i','film.mp4','-map','0:v','-map','0:a','-f','null','-']);
  await rm(join(dir,'silent.mp4'));
  return readFile(join(dir,'film.mp4'));
}
