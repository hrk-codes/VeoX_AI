import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {Ajv} from 'ajv';
import type {Film} from '../../shared/film.ts';
import {maximumRequests,openingFrames} from '../../shared/media.ts';
import type {Availability,Track} from '../../shared/media.ts';
import {validateFilm} from '../../rendering/film.ts';
import {mediaTool,runTool} from '../../rendering/tools.ts';
import {inspectVideo} from '../../rendering/verify.ts';
import {checkSelection,MediaError} from './providers.ts';
import type {Providers} from './providers.ts';
import {converter,motion,mux,normalizeImage} from './video.ts';
import {cueWindow,makeTake,mix,subtitles,tempoFor} from './audio.ts';
import type {Take} from './audio.ts';

const hash=(data:Buffer|string)=>createHash('sha256').update(data).digest('hex');
const bool={type:'boolean'};
const plain=(maxLength:number)=>({type:'string',maxLength,pattern:'^[^\\x00-\\x1f]*$'});
const fields={voice:{enum:['none','windows','gemini']},music:bool,effects:bool,captions:bool,freeOnly:bool,
  lines:{type:'array',items:plain(180),minItems:1,maxItems:12},artwork:plain(800),edit:plain(500)};
const valid=new Ajv({strict:true}).compile<Track>({type:'object',
  properties:{...fields,maxRequests:{type:'integer',minimum:0,maximum:14}},
  required:Object.keys(fields),additionalProperties:false});
export function validateTrack(t:unknown,lengths:number[],ready:Availability):asserts t is Track{
  if(!valid(t)||t.lines.length!==lengths.length)throw new MediaError('Check the soundtrack fields and include one line per shot.');
  if(t.edit.trim()&&!t.artwork.trim())throw new MediaError('Provide an opening image direction before editing it.');
  if(t.voice!=='none'&&!t.lines.some(l=>l.trim()))throw new MediaError('Enter at least one line of narration or turn voice off.');
  if(!t.music&&!t.effects&&t.voice==='none')throw new MediaError('Choose a voice, music or effects to create a soundtrack.');
  if(lengths.reduce((n,x)=>n+x,0)>1800)throw new MediaError('Mixes currently support up to 60 seconds of source video.');
  if(t.voice!=='none')t.lines.forEach((line,i)=>{
    if(line.trim()&&lengths[i]<30)throw new MediaError('Allow at least one second for narration in scene '+(i+1)+'.');
  });
  checkSelection(t,ready);
}
type Asset={kind:string;model:string;rights:string;sourceHash:string;sha256:string;created:string;
  usage:Record<string,number>;referenceHash?:string};
type Usage=Asset & {reused:boolean;elapsedMs:number;external:boolean};
type Media={bytes:Buffer;usage:Record<string,number>};
const assetKey=(kind:string,model:string,input:string,referenceHash?:string)=>
  hash(JSON.stringify([kind,model,input,referenceHash,'v1']));

async function cached(cache:string,sourceHash:string){
  const path=join(cache,sourceHash);
  try{
    const info:Asset=JSON.parse(await readFile(join(path,'asset.json'),'utf8'));
    const bytes=await readFile(join(path,'asset.bin'));
    if(info.sha256!==hash(bytes)||info.sourceHash!==sourceHash)throw new MediaError('Asset integrity check failed.');
    return {info,bytes};
  }catch(error){
    if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;
  }
}
type SourceVideo={bytes:Buffer;lengths:number[];width:number;height:number;sourceId:string};
type Job={
  source:Film|SourceVideo;track:Track;dir:string;cache:string;providers:Providers;ready:Availability;
  signal:AbortSignal;log?:(event:Record<string,unknown>)=>void;
  reserve?:()=>Promise<void>;
};

export async function produceMedia(job:Job){
  const {dir,track:t,providers:p,cache,signal,source}=job;
  const start=performance.now();
  const {width,height}=source;
  if('scenes' in source)validateFilm(source);
  const lengths='scenes' in source?source.scenes.map(s=>s.frames):source.lengths;
  validateTrack(t,lengths,job.ready);
  const cover=!!t.artwork.trim(),end=!!t.edit.trim();
  const instruction='Preserve the same character identity, proportions, palette and visual style. '+t.edit.trim();
  const limit=Math.min(t.maxRequests??maximumRequests(t),maximumRequests(t));
  // Count unique, verified misses before transmitting anything. A new reference
  // has no known digest yet, so reserve an edit even if it might later hit.
  let required=0;
  if(t.voice==='gemini'){
    for(const line of new Set(t.lines.map(l=>l.trim()).filter(Boolean))){
      signal.throwIfAborted();
      if(!await cached(cache,assetKey('speech',p.gemini.model,line)))required++;
    }
  }
  if(cover){
    const opening=await cached(cache,assetKey('text-to-image',p.art.model,t.artwork.trim()));
    if(!opening)required++;
    if(end&&(!opening||!await cached(cache,assetKey('image-edit',p.art.model,instruction,opening.info.sha256))))required++;
  }
  if(required>limit)throw new MediaError('Request limit exceeded. Reserve '+required+' requests or reduce the mix. Nothing sent.');
  await job.reserve?.();
  let attempts=0;
  const convert=await converter(dir,signal);
  const video=motion(convert);
  const requests:Usage[]=[];
  async function asset(kind:string,provider:{model:string;rights:string},input:string,make:()=>Promise<Media>,referenceHash?:string){
    signal.throwIfAborted();
    const started=performance.now();
    const sourceHash=assetKey(kind,provider.model,input,referenceHash);
    const path=join(cache,sourceHash);
    let bytes:Buffer,info:Asset,reused=true;
    const external=provider!==p.windows;
    const found=await cached(cache,sourceHash);
    if(found){
      ({info,bytes}=found);
    }else{
      if(external&&++attempts>limit)throw new MediaError('Request limit reached. Recheck cached inputs.');
      reused=false;
      job.log?.({action:'request',kind,model:provider.model,external});
      const result=await make();
      bytes=result.bytes;
      info={kind,model:provider.model,rights:provider.rights,sourceHash,sha256:hash(bytes),
        created:new Date().toISOString(),usage:result.usage,referenceHash};
      await mkdir(cache,{recursive:true,mode:0o700});
      const tmp=join(cache,randomUUID());
      await mkdir(tmp,{mode:0o700});
      try{
        await writeFile(join(tmp,'asset.bin'),bytes,{mode:0o600});
        await writeFile(join(tmp,'asset.json'),JSON.stringify(info,null,2),{mode:0o600});
        await rename(tmp,path);
      }finally{await rm(tmp,{recursive:true,force:true});}
    }
    const elapsedMs=Math.round(performance.now()-started);
    requests.push({...info,reused,elapsedMs,external});
    job.log?.({action:reused?'reuse':'generated',kind,model:info.model,elapsedMs,external,
      tokens:reused?0:info.usage.total_tokens,characters:reused?0:input.length});
    return bytes;
  }
  const cuts:number[]=[];
  const takes:Take[]=[];
  let frames=cover?openingFrames:0;
  if(cover)cuts.push(0);
  for(const [i,count] of lengths.entries()){
    signal.throwIfAborted();
    cuts.push(frames);
    const {start,available}=cueWindow(frames,count);
    frames+=count;
    const line=t.lines[i].trim();
    if(!line||t.voice==='none')continue;
    const voice=p[t.voice];
    const audio=await asset('speech',voice,line,async()=>{
      const generated=await voice.speak(line,dir,signal);
      const b=generated.bytes;
      if(b.toString('ascii',0,4)!=='RIFF'||b.toString('ascii',8,12)!=='WAVE'||b.length<1024)
        throw new MediaError('Expected a WAV recording from the selected voice.');
      return generated;
    });
    await writeFile(join(dir,'voice.wav'),audio);
    const decode=async(tempo:number)=>{
      await convert(['-f','wav','-i','voice.wav','-af','aresample=48000,atempo='+tempo+
        ',dynaudnorm=f=100:g=3:p=0.84:m=5:b=1','-ac','1','-ar','48000','-f','s16le','voice.pcm']);
      return readFile(join(dir,'voice.pcm'));
    };
    const original=await decode(1);
    const tempo=tempoFor(original.length/2,available,i+1);
    const pcm=tempo===1?original:await decode(tempo);
    let peak=0;
    for(let j=0;j<pcm.length;j+=2)peak=Math.max(peak,Math.abs(pcm.readInt16LE(j)));
    if(peak<128)throw new MediaError('Silent voice response for scene '+(i+1)+'.');
    takes.push(makeTake(line,i+1,start,available,original.length/2,tempo,pcm));
  }
  if(cover){
    const intro=await asset('text-to-image',p.art,t.artwork.trim(),async()=>{
      const result=await p.art.generate(t.artwork.trim(),signal);
      return {...result,bytes:await normalizeImage(dir,convert,result.bytes,'normalized.png')};
    });
    await writeFile(join(dir,'cover.png'),intro);
    await video.imageToVideo('cover.png','opening.mp4',width,height,false);
    if(end){
      cuts.push(frames);frames+=openingFrames;
      const outro=await asset('image-edit',p.art,instruction,async()=>{
        await convert(['-i','cover.png','-vf','scale=480:270','-frames:v','1','-update','1','reference.png']);
        const result=await p.art.edit(instruction,await readFile(join(dir,'reference.png')),signal);
        return {...result,bytes:await normalizeImage(dir,convert,result.bytes,'normalized.png')};
      },hash(intro));
      await writeFile(join(dir,'edited.png'),outro);
      await video.imageToVideo('edited.png','closing.mp4',width,height,true);
    }
  }
  const base=join(dir,'base.mp4');
  let baseReused=true;
  if('scenes' in source)baseReused=await video.textPlanToVideo(source,base,signal,cache);
  else await writeFile(base,source.bytes);
  const cues=takes.map(take=>take.cue);
  const captions=t.captions&&cues.length>0;
  const vtt=captions?subtitles(cues):'';
  if(captions)await writeFile(join(dir,'captions.vtt'),vtt);
  await writeFile(join(dir,'mix.pcm'),mix(frames,cuts,takes,t));
  await mux(convert,cover,end,captions,frames);
  const file=join(dir,'mix.mp4');
  const visual=await inspectVideo(file,{width,height,frames,fps:30});
  const result=await runTool(await mediaTool('ffprobe'),['-v','error','-show_entries',
    'stream=codec_name,sample_rate,channels,duration','-of','json',file]);
  const streams=JSON.parse(result.stdout).streams as {codec_name:string;sample_rate?:string;channels?:number;duration:string}[];
  const sound=streams.find(s=>s.codec_name==='aac');
  if(!sound||sound.sample_rate!=='48000'||sound.channels!==2||Math.abs(Number(sound.duration)-frames/30)>.024||
    (captions&&!streams.some(s=>s.codec_name==='mov_text')))throw new MediaError('Audio or subtitle verification failed.');
  const externalRequests=requests.filter(r=>r.external&&!r.reused).length;
  const report={source:'scenes' in source?hash(JSON.stringify(source)):source.sourceId,
    sha256:hash(await readFile(file)),visual,sound,cuts,cues,captions,requests,
    externalRequests,requestLimit:limit,reserved:required,baseReused,
    reportedTokens:requests.reduce((n,r)=>n+(r.reused?0:r.usage.total_tokens??0),0),
    unmeteredSpeech:requests.filter(r=>r.external&&!r.reused&&r.kind==='speech'&&r.usage.total_tokens===undefined).length,
    estimatedUSD:0,billedUSD:externalRequests?null:0,
    costBasis:externalRequests?'Free plan confirmed by operator. Verify quota and actual billing on the provider dashboards.':'No external requests.',
    music:t.music,effects:t.effects,scoreRights:'Original VeoX procedural audio',elapsedMs:Math.round(performance.now()-start)};
  await writeFile(join(dir,'report.json'),JSON.stringify(report,null,2)+'\n');
  return {file,vtt,report};
}
