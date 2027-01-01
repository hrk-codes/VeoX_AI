import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {Film,Layer} from '../../shared/film.ts';
import type {Cue} from '../../shared/media.ts';
import {HyperFramesRenderer} from '../../rendering/hyperframes.ts';
import {converter,normalizeImage} from '../media/video.ts';
import {MediaError,providers} from '../media/providers.ts';
import {makeTake,subtitles} from '../media/audio.ts';
import type {Cloud,Credentials} from './cloud.ts';
import {stage} from './commands.ts';
import {soundtrack} from './freesound.ts';
import {music,plan} from './plan.ts';
import type {Design,State} from './plan.ts';

const pose=(x:number,y:number,angle=0)=>({x,y,angle,scale:1});
export function composition(d:Design,three:boolean,frames:number):Film{
  const center=pose(0,0);
  const base={start:0,end:frames,face:'display',align:'center',values:[]} as const;
  const title=pose(d.x*12.8,d.y*7.2);
  const layers:Layer[]=three?[]:d.objects.map(o=>({...base,values:[],color:o.color,text:'',size:Math.max(12,o.size*3.6),
    kind:o.shape==='sphere'?'circle':o.shape==='torus'?'star':'bar',enter:'pop',
    from:pose(o.x*12.8,o.y*7.2),to:pose(o.endX*12.8,o.endY*7.2,o.rotation)}));
  if(d.text.trim())layers.push({...base,values:[],kind:'type',from:title,to:title,color:d.color,text:d.text,enter:'rise',size:58});
  if(!layers.length)layers.push({...base,values:[],kind:'circle',from:pose(-200,0),to:pose(-200,0),
    color:d.color,text:'',enter:'none',size:12});
  return {version:1,title:d.title,width:1280,height:720,fps:30,frames,scenes:[{
    frames,name:d.title,background:'#142435',camera:{from:center,to:center},transition:'cut',layers,
    world:three?{
      environment:{kind:'studio',sky:'#293441',ground:'#282732',fog:0},
      lights:{key:'#FFEBD8',position:[4,6,4],power:3,fill:1.1},
      camera:{yaw:d.camera,pitch:0,zoom:1,keys:[
        {at:0,eye:[-1,.65,6],target:[0,.2,0],fov:35},{at:1,eye:[1,.5,5.6],target:[0,.2,0],fov:35}]},
      objects:d.objects.map((o,i)=>{
        const size=o.size*.06;
        return {name:'part'+i,geometry:{kind:o.shape,size:[size,size,size]},
          material:{texture:'plain',color:o.color,metalness:.22,roughness:.35},
          keys:[0,1].map(at=>({at,rotation:[0,at*o.rotation,0],scale:1,
            position:[((at?o.endX:o.x)-50)*.05,Math.max(-1+size/2,(50-(at?o.endY:o.y))*.032),i*.035]}))};
      }),
    }:undefined,
  }]};
}

export async function produce(state:State,cloud:Cloud,keys:Credentials,signal:AbortSignal,save:()=>Promise<void>){
  const {chat}=state;
  const preview=chat.preview;
  const [account,token]=keys.visuals.split(':');
  const api=providers({GEMINI_API_KEY:keys.planning,CLOUDFLARE_ACCOUNT_ID:account,CLOUDFLARE_API_TOKEN:token},cloud.send,{width:1920,height:1080});
  const url='/api/director/chats/'+chat.id+'/media/';
  async function store(ext:string,bytes:Buffer){
    const file=randomUUID()+'.'+ext;
    await cloud.put(file,bytes,signal);
    return file;
  }
  if(state.pending.length)await plan(state,cloud,keys.planning,signal);
  stage(chat,'illustrating');
  await save();
  const dir=await mkdtemp(join(tmpdir(),'veox-director-'));
  const path=(name:string)=>join(dir,name);
  try{
    const convert=await converter(dir,signal);
    const pictures:Buffer[]=[];
    for(const [i,scene] of chat.scenes.entries()){
      signal.throwIfAborted();
      if(scene.preview){
        if(state.render)pictures.push(await cloud.get(scene.preview.slice(url.length),signal));
        continue;
      }
      let image:Buffer;
      if(preview){
        await convert(['-f','lavfi','-i','color=c=0x142438:s=1920x1080',
          '-vf','drawgrid=w=120:h=120:t=1:c=white@0.07','-frames:v','1','-threads','1','-update','1','plate.png']);
        image=await readFile(path('plate.png'));
      }else{
        const art=await api.art.generate(chat.style+' animated film frame, 16:9, no text. '+state.designs[i].art,signal);
        image=await normalizeImage(dir,convert,art.bytes,'plate.png');
      }
      scene.preview=url+await store('png',image);
      pictures.push(image);
      await save();
    }
    stage(chat,'rendering');
    if(!state.render){stage(chat,'draft');return;}
    await save();
    // Fetch the free track before spending compute on a Full HD render.
    let score:Buffer|undefined;
    if(cloud.freeOnly){
      if(!state.score||!state.scoreCredit){
        chat.tasks[2].name='Finding CC0 music on Freesound';
        await save();
        const track=await soundtrack(cloud,keys.music,state.music,signal);
        score=track.bytes;
        state.scoreCredit=track.credit;
        state.score=await store('mp3',score);
        await save();
      }else score=await cloud.get(state.score,signal);
    }
    const renderer=new HyperFramesRenderer();
    const cues:Cue[]=[],lines:string[]=[],audio:Buffer[]=[];
    let total=0;
    for(const [i,scene] of chat.scenes.entries()){
      signal.throwIfAborted();
      let frames=state.designs[i].seconds*30;
      if(preview){
        cues.push({line:scene.transcript,shot:i+1,startMs:Math.round(total/30*1000),
          endMs:Math.round((total+frames)/30*1000),originalMs:0,tempo:1});
      }else{
        chat.tasks[2].name='Narrating scene '+(i+1)+' of '+chat.scenes.length;
        await save();
        const voice=state.voices[scene.id];
        const bytes=voice?await cloud.get(voice,signal):(await api.gemini.speak(scene.transcript,dir,signal)).bytes;
        if(bytes.toString('ascii',0,4)!=='RIFF')throw new MediaError('The voice API did not return a WAV file.');
        await writeFile(path('voice.wav'),bytes);
        await convert(['-f','wav','-i','voice.wav','-t','61','-ac','1','-ar','48000','-f','s16le','voice.pcm']);
        const pcm=await readFile(path('voice.pcm'));
        frames=Math.max(frames,Math.ceil(pcm.length/3200)+12);
        if(total+frames>1800)throw new MediaError('Narration exceeds one minute. Shorten the scene transcript and export again.');
        const take=makeTake(scene.transcript,i+1,(total+6)*1600,frames*1600,pcm.length/2,1,pcm);
        if(!voice)state.voices[scene.id]=await store('wav',bytes);
        cues.push(take.cue);
        const padded=Buffer.alloc(frames*3200);
        pcm.copy(padded,6*3200);
        audio.push(padded);
      }
      scene.seconds=+(frames/30).toFixed(2);
      const animating='Animating scene '+(i+1)+' of '+chat.scenes.length;
      chat.tasks[2].name=animating;
      await save();
      const file='scene'+i+'.mp4';
      await renderer.renderFilm(composition(state.designs[i],chat.style==='3D',frames),path(file),signal,pictures[i],async count=>{
        chat.tasks[2].name=animating+' · '+Math.floor(100*count/frames)+'%';
        await save();
      });
      lines.push('file '+file);
      total+=frames;
    }
    stage(chat,'mixing');
    await save();
    const vtt=Buffer.from(subtitles(cues));
    await writeFile(path('scenes.txt'),lines.join('\n')+'\n');
    await writeFile(path('captions.vtt'),vtt);
    if(preview){
      await convert(['-f','concat','-safe','1','-i','scenes.txt','-f','webvtt','-i','captions.vtt',
        '-map','0:v','-map','1:s','-c:v','copy','-c:s','mov_text','-movflags','+faststart','film.mp4']);
      await convert(['-i','film.mp4','-map','0:v','-f','null','-']);
    }else{
      score??=state.score&&!state.scoreCredit?await cloud.get(state.score,signal):await music(cloud,keys.planning,state.music,signal);
      await writeFile(path('speech.pcm'),Buffer.concat(audio));
      await writeFile(path('music.mp3'),score);
      await convert(['-f','concat','-safe','1','-i','scenes.txt','-f','s16le','-ar','48000','-ac','1','-i','speech.pcm',
        '-stream_loop','-1','-protocol_whitelist','file','-f','mp3','-i','music.mp3','-f','webvtt','-i','captions.vtt',
        '-filter_complex','[2:a]volume=0.13,afade=t=out:st='+(total/30-.7)+':d=0.7[bg];[1:a][bg]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.96[a]',
        '-map','0:v','-map','[a]','-map','3:s','-c:v','copy','-c:a','aac','-b:a','192k','-c:s','mov_text','-movflags','+faststart',
        '-t',String(total/30),'film.mp4']);
      await convert(['-i','film.mp4','-map','0:v','-map','0:a','-f','null','-']);
      if(!cloud.freeOnly){
        if(!state.score||state.scoreCredit)state.score=await store('mp3',score);
        delete state.scoreCredit;
      }
      chat.musicCredit=state.scoreCredit;
    }
    const captions=await store('vtt',vtt);
    const video=await store('mp4',await readFile(path('film.mp4')));
    chat.captions=url+captions;
    chat.video=url+video;
    chat.editable=true;
    chat.messages.push({role:'assistant',text:preview?'Your silent preview is ready. Play it below, or open Edit on the scene.':
      'Your film is ready. Play it below or open Edit on a scene to fine-tune it.'});
    stage(chat,'complete');
  }finally{await rm(dir,{recursive:true,force:true,maxRetries:4});}
}
