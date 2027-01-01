import {randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CutError,cutPuppet,film,score,still} from '../../rendering/cartoon.ts';
import type {Scene} from '../../rendering/cartoon.ts';
import {converter,normalizeImage} from '../media/video.ts';
import {MediaError,providers} from '../media/providers.ts';
import type {Cloud,Credentials} from './cloud.ts';
import {stage} from './commands.ts';
import type {State} from './plan.ts';
import {animalPrompt,facesRight,findExtraParts,findGround,findParts,placePrompt,placing,Unsupported,writeStory} from './story.ts';

const drawings=3;
export async function produceCartoon(state:State,cloud:Cloud,keys:Credentials,signal:AbortSignal,save:()=>Promise<void>){
  const {chat}=state;
  const cartoon=state.cartoon??={};
  const url='/api/director/chats/'+chat.id+'/media/';
  const [account,token]=keys.visuals.split(':');
  const art=(width:number,height:number)=>providers({CLOUDFLARE_ACCOUNT_ID:account,CLOUDFLARE_API_TOKEN:token},cloud.send,{width,height}).art;
  async function store(ext:string,bytes:Buffer){
    const file=randomUUID()+'.'+ext;
    await cloud.put(file,bytes,signal);
    return file;
  }
  const report=async(task:number,name:string)=>{chat.tasks[task].name=name;await save();};

  if(state.pending.length){
    const before=cartoon.story;
    const story=await writeStory(cloud,keys.planning,signal,state.pending.map(p=>p.text),before).catch(error=>{
      // Forget a change that cannot be made, or it would block every later one.
      if(before&&error instanceof Unsupported)state.pending=[];
      throw error;
    });
    cartoon.story=story;
    state.pending=[];
    chat.title=story.title;
    chat.style='2D';
    chat.scenes=[{id:chat.scenes[0]?.id??randomUUID(),title:story.title,transcript:story.summary,seconds:story.seconds,
      appearance:{text:'',color:'#ffffff',x:50,y:50}}];
    chat.messages.push({role:'assistant',text:(before?'I updated the story. ':'I planned one cartoon scene. ')+story.summary+
      (state.render?' I’ll draw it, cut it into a puppet and animate it.':' Choose Export when the pictures look right.')});
  }
  const story=cartoon.story!;
  stage(chat,'illustrating');
  await save();
  const dir=await mkdtemp(join(tmpdir(),'veox-cartoon-'));
  let placed=Promise.resolve();
  try{
    const convert=await converter(dir,signal);
    const write=(name:string,data:Buffer|string)=>writeFile(join(dir,name),data);

    // The place does not depend on the animal, so it is painted at the same time. It has its own folder for its files.
    const where=placePrompt(story);
    async function paintPlace(){
      const folder=join(dir,'place');
      await mkdir(folder);
      if(cartoon.where?.prompt!==where){
        const drawn=await art(1024,576).generate(where,signal);
        cartoon.where={prompt:where,file:await store('png',await normalizeImage(folder,await converter(folder,signal),drawn.bytes,'where.png'))};
        await save();
      }
      const place=await cloud.get(cartoon.where.file,signal);
      await write('where.png',place);
      cartoon.where.feet??=await findGround(cloud,keys.planning,signal,place,story.water);
    }
    placed=paintPlace();
    placed.catch(()=>{});
    // 1. The animal. A drawing counts only when it can really be cut into a moving puppet.
    const who=animalPrompt(story);
    if(cartoon.who?.prompt!==who)delete cartoon.who;
    for(let attempt=1;;attempt++){
      let picture:Buffer;
      if(cartoon.who){
        picture=await cloud.get(cartoon.who.file,signal);
        await write('who.png',picture);
      }else{
        await report(1,'Drawing the animal'+(attempt>1?' · try '+attempt+' of '+drawings:''));
        const drawn=await art(1024,768).generate(who+(attempt>1?' Exactly one tail and four legs. Legs wide apart, plain white gaps between them.':''),signal);
        picture=await normalizeImage(dir,convert,drawn.bytes,'who.png');
        cartoon.who={prompt:who,file:await store('png',picture)};
      }
      await report(1,'Finding the joints');
      try{
        if(!cartoon.who.parts){
          const [parts,extra]=await Promise.all([findParts(cloud,keys.planning,signal,picture,story.trunk),
            findExtraParts(cloud,keys.planning,signal,picture)]);
          if(extra)throw new CutError(extra);
          cartoon.who.parts=parts;
        }
        if(!facesRight(cartoon.who.parts))throw new CutError('faces left');
        await write('points.json',JSON.stringify(cartoon.who.parts));
        await cutPuppet(dir,story.trunk,signal);
        break;
      }catch(error){
        if(!(error instanceof CutError))throw error;
        delete cartoon.who;
        if(attempt===drawings)throw new MediaError('Three drawings could not be cut into a puppet ('+error.message+
          '). Describe the animal more simply, or choose Export to draw again.');
      }
    }
    // 2. The place, and the row where the feet stand.
    await report(1,'Painting the place');
    await placed;
    const {seconds,water,mood,voice,actions}=story;
    const scene:Scene={seconds,water,mood,voice,actions,...placing(cartoon.where!.feet!,water)};
    // 3. One real frame of the film for the scene card.
    const card=chat.scenes[0];
    if(!card.preview){
      // The longest action that is not the walk in, or the end of the walk when nothing else happens.
      const main=actions.filter(a=>a.do!=='walk').sort((a,b)=>b.to-b.from-(a.to-a.from))[0];
      await write('still.jpg',await still(dir,scene,main?(main.from+main.to)/2+.3:seconds-.2,signal));
      await convert(['-f','image2','-c:v','mjpeg','-i','still.jpg','-vf','scale=1280:-2','-frames:v','1','-update','1','still.png']);
      card.preview=url+await store('png',await readFile(join(dir,'still.png')));
    }
    chat.tasks[1].name='Pictures';
    if(!state.render){
      stage(chat,'draft');
      chat.tasks.slice(0,2).forEach(t=>t.state='done');
      return;
    }
    stage(chat,'rendering');
    await save();
    // 4. Frames arrive from several browsers. Save progress one write at a time.
    const total=Math.round(seconds*30);
    let writing=false;
    await film(dir,scene,signal,async frames=>{
      if(writing||frames%15&&frames!==total)return;
      writing=true;
      try{await report(2,'Animating · '+Math.floor(100*frames/total)+'%');}finally{writing=false;}
    });
    stage(chat,'mixing');
    await save();
    await score(dir,scene,signal);
    await convert(['-i','silent.mp4','-i','sound.wav','-map','0:v','-map','1:a','-c:v','copy',
      '-af','loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000','-c:a','aac','-b:a','192k','-t',String(seconds),'-movflags','+faststart','film.mp4']);
    await convert(['-i','film.mp4','-map','0:v','-map','0:a','-f','null','-']);
    chat.video=url+await store('mp4',await readFile(join(dir,'film.mp4')));
    chat.editable=true;
    chat.messages.push({role:'assistant',text:'Your cartoon is ready. Describe a change below, such as another place or action, then choose Export.'});
    stage(chat,'complete');
  }finally{
    // A painted place is kept even when the animal failed, so Export does not pay for it again.
    await placed.catch(()=>{});
    await rm(dir,{recursive:true,force:true,maxRetries:4});
  }
}
