import {MediaError} from '../media/providers.ts';
import type {Cloud} from './cloud.ts';

// The slot for a real video model: one opening picture and a description in, one moving clip out.
// LTX-2.5 is an open model. Its makers run a public demo on Hugging Face's shared free GPUs, and VeoX calls the demo's own API.
// The same code talks to a private copy of that Space on your own GPU server: set VEOX_VIDEO_URL.
export type VideoModel={url:string;token:string};
export const publicModel='https://lightricks-ltx-2-5.hf.space';
export class NoQuota extends MediaError {}

const limit=60*1024*1024;
async function bytes(response:Response){
  const chunks:Uint8Array[]=[];
  let size=0;
  for await(const chunk of response.body!){
    if((size+=chunk.length)>limit)throw new MediaError('The video model sent too much data.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
export async function clip(cloud:Cloud,model:VideoModel,picture:Buffer,about:string,seconds:number,signal:AbortSignal){
  const until=AbortSignal.any([signal,AbortSignal.timeout(150000)]);
  const call=async(path:string,init:RequestInit={})=>{
    const url=new URL(path,model.url+'/');
    // The token belongs to this one server and never follows a link elsewhere.
    if(url.origin!==new URL(model.url).origin)throw new MediaError('The video model answered with an unknown address.');
    const headers=new Headers(init.headers);
    if(model.token)headers.set('Authorization','Bearer '+model.token);
    const response=await cloud.send(url,{...init,headers,redirect:'error',signal:until});
    if(!response.ok||!response.body){await response.body?.cancel();throw new MediaError('The video model returned HTTP '+response.status+'.');}
    return response;
  };
  try{
    const form=new FormData();
    form.append('files',new Blob([new Uint8Array(picture)],{type:'image/jpeg'}),'opening.jpg');
    const [path]=JSON.parse((await bytes(await call('gradio_api/upload',{method:'POST',body:form}))).toString()) as string[];
    const config=JSON.parse((await bytes(await call('config'))).toString()) as {dependencies:{id:number;api_name:string}[]};
    const action=config.dependencies.find(d=>d.api_name==='run');
    if(typeof path!=='string'||!action)throw new MediaError('The video model changed its interface.');
    const session=crypto.randomUUID().replaceAll('-','').slice(0,12);
    const prompt=about.replace(/\.?$/,'.')+' Flat 2D storybook cartoon animation, smooth lively motion, every character keeps its design, one continuous shot. Natural sound effects, no music, no speech.';
    await call('gradio_api/queue/join',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({fn_index:action.id,session_hash:session,
      data:[prompt,{path,meta:{_type:'gradio.FileData'}},576,1024,Math.ceil(seconds*2)/2,42,'conv',false,true,false],trigger_id:null,event_data:null})});
    const events=await call('gradio_api/queue/data?session_hash='+session);
    let text='';
    for await(const chunk of events.body!){
      text+=Buffer.from(chunk).toString('utf8');
      if(text.length>2e6)throw new MediaError('The video model sent too much data.');
      const end=text.lastIndexOf('\n\n');
      if(end<0)continue;
      for(const line of text.slice(0,end).split('\n')){
        if(!line.startsWith('data:'))continue;
        const message=JSON.parse(line.slice(5)) as {msg:string;success?:boolean;output?:{error?:string;title?:string;data?:{url?:string}[]}};
        if(message.msg!=='process_completed')continue;
        const {error,title,data}=message.output??{};
        if(!message.success)throw /quota|limit/i.test(title+' '+error)?new NoQuota('The free video model has no time left today.'):new MediaError('The video model could not make this shot.');
        const url=data?.[0]?.url;
        if(typeof url!=='string')throw new MediaError('The video model returned no clip.');
        const film=await bytes(await call(url));
        if(film.subarray(4,8).toString()!=='ftyp')throw new MediaError('The video model returned no MP4.');
        return film;
      }
      text=text.slice(end+2);
    }
    throw new MediaError('The video model stopped without an answer.');
  }catch(error){
    signal.throwIfAborted();
    if(error instanceof MediaError)throw error;
    throw new MediaError('The video model could not be reached.');
  }
}
