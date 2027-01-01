import {createHash,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {assemble,cues,prepare,shoot,still} from '../../rendering/cartoon.ts';
import type {Cue,Figure} from '../../rendering/cartoon.ts';
import {converter,normalizeImage} from '../media/video.ts';
import {MediaError,providers} from '../media/providers.ts';
import {clip,NoQuota} from './clips.ts';
import type {Cloud,Credentials} from './cloud.ts';
import {stage} from './commands.ts';
import type {State} from './plan.ts';
import {autoPoses,basePrompt,inspect,openingPrompt,placePrompt,posePrompt,settle,watch,writeScript} from './script.ts';
import type {Script} from './script.ts';

// What is kept between two versions of a film: the script, every accepted drawing by its prompt, and every finished shot.
export type Cartoon={script?:Script;pictures?:Record<string,string>;shots?:{key:string;file:string;by:Maker;preview:string}[]};
type Maker='video'|'engine';
type Drawing={name:string;prompt:string;wanted:string};
const tries=3;
const hash=(...parts:unknown[])=>createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0,32);
// The shared free video model refuses after a few clips a day. Do not ask it again for a while.
let pausedUntil=0;
export const resumeVideo=()=>{pausedUntil=0;};

export async function produceCartoon(state:State,cloud:Cloud,keys:Credentials,signal:AbortSignal,save:()=>Promise<void>){
  const {chat}=state;
  const film=state.cartoon??={};
  const url='/api/director/chats/'+chat.id+'/media/';
  const [account,token]=keys.visuals.split(':');
  const report=async(task:number,name:string)=>{chat.tasks[task].name=name;await save();};
  async function store(ext:string,bytes:Buffer){
    const file=randomUUID()+'.'+ext;
    await cloud.put(file,bytes,signal);
    return file;
  }

  // 1. The script. A change starts from the script of the film so far.
  if(state.pending.length||!film.script){
    const before=film.script;
    const words=before?state.pending.map(p=>{
      const scene=chat.scenes.findIndex(s=>s.id===p.sceneId);
      return p.text+(scene<0?'':' (about shot '+(scene+1)+' only)');
    }):chat.messages.filter(m=>m.role==='user').map(m=>m.text);
    const script=film.script=await writeScript(cloud,keys.planning,signal,words,before);
    state.pending=[];
    chat.title=script.title;
    chat.style='2D';
    chat.scenes=script.shots.map((s,i)=>({id:chat.scenes[i]?.id??randomUUID(),title:s.title,transcript:s.about,seconds:+s.seconds.toFixed(1),
      appearance:{text:'',color:'#ffffff',x:50,y:50}}));
    chat.messages.push({role:'assistant',text:(before?'Changed plan: ':'My plan: ')+script.summary+(script.missing?' One honest note: '+script.missing:'')});
  }
  const script=film.script;
  stage(chat,'illustrating');
  await save();
  const dir=await mkdtemp(join(tmpdir(),'veox-cartoon-'));
  const inDir=(name:string)=>join(dir,name);
  try{
    const convert=await converter(dir,signal);
    const old=film.pictures??{};
    const pictures:Record<string,string>=film.pictures={...old};
    const used=new Set<string>();
    const idOf=(prompt:string,references:{id:string}[],width:number)=>hash(prompt,references.map(r=>r.id),width);

    // Draws what is missing, looks at it with Gemini, and draws the faulty ones again.
    async function draw(items:Drawing[],references:{id:string;bytes:Buffer}[],width:number,height:number){
      const ids=items.map(i=>idOf(i.prompt,references,width));
      ids.forEach(id=>used.add(id));
      const result:Buffer[]=[],notes:string[]=[];
      let open=items.map((_,i)=>i).filter(i=>!pictures[ids[i]]);
      for(const [i,id] of ids.entries())if(pictures[id])result[i]=await cloud.get(pictures[id],signal);
      for(let attempt=1;open.length;attempt++){
        const fresh=await Promise.all(open.map(async i=>{
          const art=providers({CLOUDFLARE_ACCOUNT_ID:account,CLOUDFLARE_API_TOKEN:token},cloud.send,{width,height}).art;
          const prompt=items[i].prompt+(notes[i]?' Important: avoid this mistake: '+notes[i]:'');
          const sketch=()=>art.edit(prompt,references.map(r=>r.bytes),signal,attempt*7);
          // One more try for a short failure of the service. A used up day ends the film with an honest message.
          const drawn=await sketch().catch(error=>{signal.throwIfAborted();if(/HTTP 429/.test(error.message))throw usedUp();return sketch();});
          // Each picture is converted in its own folder, because several are made at the same time.
          const folder=inDir('draw-'+ids[i]+attempt);
          await mkdir(folder);
          return normalizeImage(folder,await converter(folder,signal),drawn.bytes,'picture.png');
        }));
        const faults=await inspect(cloud,keys.planning,signal,fresh,open.map(i=>items[i].wanted))
          .catch(error=>{signal.throwIfAborted();if(error instanceof MediaError)return fresh.map(()=>'');throw error;});
        const again:number[]=[];
        for(const [k,i] of open.entries()){
          result[i]=fresh[k];
          notes[i]=faults[k];
          if(faults[k]&&attempt<tries)again.push(i);
          else if(!faults[k]||items[i].name!=='opening')pictures[ids[i]]=await store('png',fresh[k]);
        }
        open=again;
      }
      return items.map((_,i)=>({id:ids[i],bytes:result[i],fault:notes[i]}));
    }

    // 2. The cast standing still, and the places. Everything later is drawn from these, so everybody keeps one face.
    const whos=[...new Set(script.shots.flatMap(s=>s.actors.map(a=>a.who)))];
    await report(1,'Drawing '+whos.map(w=>script.cast[w].name).join(', ').slice(0,80)+(whos.length?' and ':'')+'the place');
    const placing=Promise.all(script.places.map(async p=>(await draw([{name:'place',prompt:placePrompt(p),wanted:'an empty scenery without people or animals: '+p}],[],1344,768))[0]));
    placing.catch(()=>{});
    const bases=new Map(await Promise.all(whos.map(async who=>{
      const member=script.cast[who];
      const [base]=await draw([{name:'base',prompt:basePrompt(member),wanted:'exactly one '+member.name+' alone on a plain magenta background, whole body inside the picture. '+member.look}],[],768,768);
      return [who,base] as const;
    })));
    const places=await placing;
    await Promise.all(places.map((p,i)=>writeFile(inDir('place'+i+'.png'),p.bytes)));
    await save();

    const before=film.shots??[];
    const parts:{file:string;by:Maker;preview:string;key:string}[]=[];
    // Nothing that looks the same is made twice: a shot is known by its words, numbers and drawings.
    const keyOf=(i:number)=>{
      const shot=script.shots[i];
      return hash(shot,places[shot.place].id,[...new Set(shot.actors.map(a=>a.who))].map(w=>[bases.get(w)!.id,script.cast[w].size,script.cast[w].poses]));
    };
    for(const i of script.shots.keys()){
      const same=before.find(s=>s.key===keyOf(i));
      if(!same)continue;
      await writeFile(inDir('shot'+i+'.mp4'),await cloud.get(same.file,signal));
      parts[i]=same;
      chat.scenes[i].preview=url+same.preview;
    }
    async function finish(i:number,by:Maker,picture:Buffer){
      const folder=inDir('card'+i);
      await mkdir(folder,{recursive:true});
      const preview=await store('png',await normalizeImage(folder,await converter(folder,signal),picture,'card.png'));
      parts[i]={key:keyOf(i),by,preview,file:await store('mp4',await readFile(inDir('shot'+i+'.mp4')))};
      chat.scenes[i].preview=url+preview;
      await save();
    }
    const waiting=()=>[...script.shots.keys()].filter(i=>!parts[i]);

    // 3. A real video model, as long as its free time lasts. It starts from a drawn opening picture.
    async function opening(i:number){
      const shot=script.shots[i];
      const inside=[...new Set(shot.actors.filter(a=>a.x>-8&&a.x<108||a.steps.some(s=>s.x>0&&s.x<100)).map(a=>a.who))].slice(0,3);
      const prompt=openingPrompt(script,shot,[...inside.map(w=>'the '+script.cast[w].name),'the place']);
      const wanted=prompt.slice(prompt.indexOf('In the picture:'));
      return (await draw([{name:'opening',prompt,wanted}],[...inside.map(w=>bases.get(w)!),places[shot.place]],1024,576))[0];
    }
    if(cloud.video&&Date.now()>pausedUntil&&waiting().length){
      stage(chat,'rendering');
      try{
        let next:ReturnType<typeof opening>|undefined;
        const open=waiting();
        for(const [n,i] of open.entries()){
          await report(2,'Video model · shot '+(i+1)+' of '+script.shots.length);
          const {bytes:picture,fault:wrong}=await (next??opening(i));
          next=undefined;
          // An opening picture that is wrong three times would give a wrong clip. The engine below counts exactly.
          if(wrong)continue;
          const small=await jpeg(convert,dir,picture,i);
          const made=clip(cloud,cloud.video,small,script.shots[i].about,script.shots[i].seconds,signal);
          // The next opening picture is drawn meanwhile, but only after the model has accepted the first shot.
          next=n&&open[n+1]!==undefined?opening(open[n+1]):undefined;
          next?.catch(()=>{});
          await writeFile(inDir('shot'+i+'.mp4'),await made);
          // Look at three moments. A clip that lost somebody is replaced by the exact engine.
          await convert(['-i','shot'+i+'.mp4','-vf','fps='+(3/script.shots[i].seconds).toFixed(3)+',scale=640:-2','-frames:v','3','look'+i+'-%d.png']);
          const looks=await Promise.all([1,2,3].map(k=>readFile(inDir('look'+i+'-'+k+'.png')).catch(()=>undefined)));
          const fault=await watch(cloud,keys.planning,signal,looks.filter(b=>!!b),script.shots[i].about).catch(()=>{signal.throwIfAborted();return '';});
          if(!fault)await finish(i,'video',picture);
        }
      }catch(error){
        signal.throwIfAborted();
        if(!(error instanceof MediaError))throw error;
        // No quota or no answer: the engine on this computer makes the rest.
        pausedUntil=Date.now()+(error instanceof NoQuota?3600000:600000);
      }
    }

    // Names come from Gemini, so files get plain numbers. "~" marks the second moment of a pose.
    function posesOf(who:number,shots:number[]){
      const member=script.cast[who];
      const steps=shots.flatMap(i=>script.shots[i].actors.filter(a=>a.who===who).flatMap(a=>a.steps));
      const others=script.cast.filter(c=>c!==member&&c.size<25).map(c=>c.name);
      return [...member.poses.flatMap((p,k)=>steps.some(s=>s.pose===p.name)?[{name:'pose'+k,how:p.how},...(p.then?[{name:'pose'+k+'~',how:p.then}]:[])]:[]),
        ...autoPoses(member,new Set(steps.map(s=>s.do)))].map(p=>({...p,prompt:posePrompt(p.how,others)}));
    }
    // Poses of shots that stay as they are cost nothing to keep and save drawings at the next change.
    for(const who of whos)for(const p of posesOf(who,[...script.shots.keys()]))used.add(idOf(p.prompt,[bases.get(who)!],768));

    // 4. The VeoX engine. It can always make the shot, and it always shows the right number of everything.
    const rest=waiting();
    if(rest.length){
      stage(chat,'rendering');
      await report(2,'Drawing the poses');
      const settled=Promise.all(rest.map(i=>settle(cloud,keys.planning,signal,places[script.shots[i].place].bytes,script,script.shots[i])));
      settled.catch(()=>{});
      const needed=[...new Set(rest.flatMap(i=>script.shots[i].actors.map(a=>a.who)))];
      const figures:Figure[]=await Promise.all(needed.map(async who=>{
        const member=script.cast[who];
        const poses=posesOf(who,rest);
        const base=bases.get(who)!;
        const drawn=await draw(poses.map(p=>({name:p.name,prompt:p.prompt,
          wanted:'exactly one '+member.name+' alone on a plain magenta background, whole body inside the picture, '+p.how})),[base],768,768);
        const files:Record<string,string>={base:'who'+who+'.png'};
        await writeFile(inDir(files.base),base.bytes);
        for(const [k,{name}] of poses.entries()){
          files[name]='who'+who+'-'+k+'.png';
          await writeFile(inDir(files[name]),drawn[k].bytes);
        }
        return {who,size:member.size,moves:member.moves,pictures:files};
      }));
      const shots=(await settled).map(s=>({...s,actors:s.actors.map(a=>({...a,steps:a.steps.map(step=>{
        const k=script.cast[a.who].poses.findIndex(p=>p.name===step.pose);
        return {...step,pose:k<0?undefined:'pose'+k};
      })}))}));
      await report(2,'Drawing the frames between the poses');
      await prepare(dir,figures,shots,signal);
      let done=0;
      await report(2,'Animating · 0 of '+rest.length+' shots');
      await Promise.all(rest.map(async(i,n)=>{
        const place='place'+script.shots[i].place+'.png';
        await shoot(dir,shots[n],figures,place,'shot'+i+'.mp4',signal);
        await finish(i,'engine',await still(dir,shots[n],figures,place,shots[n].seconds*.55,'still'+i+'.jpg',signal));
        await report(2,'Animating · '+ ++done+' of '+rest.length+' shots');
      }));
    }

    // 5. Music, effects and the finished film.
    stage(chat,'mixing');
    await save();
    let start=0;
    const sounds:Cue[]=[];
    for(const [i,shot] of script.shots.entries()){
      if(parts[i].by==='engine')sounds.push(...cues(shot,start));
      start+=shot.seconds;
    }
    const bytes=await assemble(dir,script.shots.map((s,i)=>({file:'shot'+i+'.mp4',seconds:s.seconds,sound:parts[i].by==='video'})),script.mood,sounds,signal);
    const last=chat.video?.slice(url.length);
    chat.video=url+await store('mp4',bytes);
    chat.editable=true;
    const by=(maker:Maker)=>parts.flatMap((p,i)=>p.by===maker?[i+1]:[]);
    const made=[by('video').length?'the free video model LTX-2.5 (shot '+by('video').join(', ')+')':'',by('engine').length?'the VeoX engine on this computer (shot '+by('engine').join(', ')+')':''].filter(Boolean).join(' and ');
    chat.messages.push({role:'assistant',text:'Your film is ready: '+Math.round(start)+' seconds, '+parts.length+(parts.length===1?' shot':' shots')+', animated by '+made+
      '. Tell me what to change and I will make it again.'});
    // Only the files of this version stay. Older films, shots and drawings are deleted.
    film.pictures=Object.fromEntries(Object.entries(pictures).filter(([id])=>used.has(id)));
    film.shots=parts.map(({key,file,by,preview})=>({key,file,by,preview}));
    stage(chat,'complete');
    await save();
    const keep=new Set([...Object.values(film.pictures),...film.shots.flatMap(s=>[s.file,s.preview])]);
    const gone=[...Object.values(pictures),...before.flatMap(s=>[s.file,s.preview]),...(last?[last]:[])].filter(f=>!keep.has(f));
    await Promise.all(gone.map(f=>cloud.remove?.(f).catch(()=>{})));
  }finally{
    await rm(dir,{recursive:true,force:true,maxRetries:4});
  }
}
// Cloudflare gives 10,000 free units a day, about 80 drawings, and starts again at midnight UTC.
function usedUp(){
  const again=new Date();
  again.setUTCHours(24,0,0,0);
  return new MediaError('The free drawings of today are used up. They come back at '+again.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})+
    ' (this computer\'s time). Finished parts are kept, so press Try again then.');
}
async function jpeg(convert:(args:string[])=>Promise<void>,dir:string,picture:Buffer,i:number){
  await writeFile(join(dir,'open'+i+'.png'),picture);
  await convert(['-i','open'+i+'.png','-frames:v','1','-update','1','-q:v','2','open'+i+'.jpg']);
  return readFile(join(dir,'open'+i+'.jpg'));
}
