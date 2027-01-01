import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {setTimeout as wait} from 'node:timers/promises';
import {join} from 'node:path';
import {readFile,writeFile} from 'node:fs/promises';
import {rootDir} from '../config.ts';
import {minimalEnvironment} from '../../rendering/tools.ts';
import type {Availability,Track} from '../../shared/media.ts';
import {usesCloud} from '../../shared/media.ts';

export class MediaError extends Error {}

// Local pacing for the free-tier demo. Actual quotas vary by account and model.
export function voicePacer(now=()=>performance.now(),pause=(ms:number,signal:AbortSignal)=>wait(ms,undefined,{signal})){
  const starts:number[]=[];
  return async (signal:AbortSignal)=>{
    signal.throwIfAborted();
    while(starts.length>=4){
      const delay=starts[0]+62000-now();
      if(delay>0)await pause(Math.ceil(delay),signal);
      else starts.shift();
    }
    starts.push(now());
  };
}
const paceSpeech=voicePacer();
type Generated={bytes:Buffer;usage:Record<string,number>};
type Identity={model:string;rights:string};
export interface Illustration extends Identity {
  generate(prompt:string,signal:AbortSignal):Promise<Generated>;
  edit(prompt:string,references:Buffer|Buffer[],signal:AbortSignal,seed?:number):Promise<Generated>;
}
export interface Narrator extends Identity {
  speak(text:string,dir:string,signal:AbortSignal):Promise<Generated>;
}
export type Providers={art:Illustration;gemini:Narrator;windows:Narrator};

export function availability(env=process.env):Availability {
  return {windows:process.platform==='win32',
    cloudflare:/^[0-9a-f]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID??'')&&!!env.CLOUDFLARE_API_TOKEN?.trim(),
    gemini:!!env.GEMINI_API_KEY?.trim()};
}
export function checkSelection(track:Track,available:Availability){
  if(usesCloud(track)&&!track.freeOnly)throw new MediaError('Confirm the free plans and the data to send for this export.');
  if(track.artwork.trim()&&!available.cloudflare)throw new MediaError('Set the Cloudflare account ID and Workers AI token, then restart the API.');
  if(track.voice!=='none'&&!available[track.voice])throw new MediaError('The selected voice is unavailable. Check configuration and restart the API.');
}

export async function post(label:string,url:string,options:RequestInit,signal:AbortSignal,send:typeof fetch){
  const timeout=AbortSignal.timeout(90000);
  try{
    const response=await send(url,{...options,method:'POST',redirect:'error',signal:AbortSignal.any([signal,timeout])});
    if(!response.ok||!response.body){
      const seconds=Number(response.headers.get('retry-after'));
      await response.body?.cancel().catch(()=>{});
      throw new MediaError(label+' returned HTTP '+response.status+(response.status===429?
        '. Quota or rate limit reached. '+(Number.isFinite(seconds)&&seconds>0?'Try again in '+seconds+' seconds. ':'')+
        'Completed clips are cached. No automatic retry.':'. Check the key, plan and model availability.'));
    }
    const chunks:Uint8Array[]=[];
    let bytes=0;
    for await(const chunk of response.body){
      if((bytes+=chunk.length)>12*1024*1024){await response.body.cancel().catch(()=>{});throw new MediaError(label+' response too large.');}
      chunks.push(chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  }catch(error){
    signal.throwIfAborted();
    if(error instanceof MediaError)throw error;
    throw new MediaError(label+' request failed. Check connectivity or the response format.');
  }
}
export function decode(data:unknown){
  if(typeof data!=='string'||!data.length||/[^A-Za-z0-9+/=]/.test(data))throw new MediaError('Provider returned no usable media.');
  return Buffer.from(data,'base64');
}
export function providers(env=process.env,send:typeof fetch=fetch,artSize={width:1280,height:720}):Providers {
  const model='@cf/black-forest-labs/flux-2-klein-4b';
  async function draw(prompt:string,signal:AbortSignal,references:Buffer[]=[],seed?:number){
    const body=new FormData();
    body.set('prompt',prompt);body.set('width',String(artSize.width));body.set('height',String(artSize.height));
    if(seed!==undefined)body.set('seed',String(seed));
    references.forEach((r,i)=>body.set('input_image_'+i,new Blob([new Uint8Array(r)],{type:'image/png'}),'reference.png'));
    const response=await post('Cloudflare','https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID+'/ai/run/'+model,
      {headers:{Authorization:'Bearer '+env.CLOUDFLARE_API_TOKEN},body},signal,send);
    const bytes=decode(response?.result?.image);
    return {bytes,usage:{images:1,referenceImages:references.length,...artSize}};
  }
  return {
    art:{model,rights:'FLUX.2 klein 4B weights Apache-2.0. Cloudflare terms apply. Review output and reference rights.',
      generate:(prompt,signal)=>draw(prompt,signal),edit:(prompt,refs,signal,seed)=>draw(prompt,signal,[refs].flat(),seed)},
    gemini:{
      model:'gemini-3.8-flash-lite-tts',rights:'Gemini API terms. Free-tier data policies apply. Review synthesized speech before release.',
      async speak(text,_dir,signal){
        await paceSpeech(signal);
        const body={model:this.model,store:false,input:[{type:'user_input',content:[{type:'text',text,
          annotations:[{type:'speech_metadata',style:'Warm, clear storytelling. Speak at a natural pace.'}]}]}],
          response_format:{type:'audio'},generation_config:{speech_config:[{voice:'Kore'}]}};
        const response=await post('Gemini','https://generativelanguage.googleapis.com/v1beta/interactions',{
          headers:{'Content-Type':'application/json','x-goog-api-key':env.GEMINI_API_KEY!},body:JSON.stringify(body)
        },signal,send);
        const audio=response?.steps?.filter((s:{type:string})=>s.type==='model_output')
          .flatMap((s:{content:unknown[]})=>s.content).filter((c:{type:string})=>c?.type==='audio').at(-1);
        const bytes=decode(audio?.data);
        const usage:Record<string,number>={characters:text.length};
        for(const key of ['total_tokens','total_input_tokens','total_output_tokens']){
          if(Number.isSafeInteger(response.usage?.[key]))usage[key]=response.usage[key];
        }
        return {bytes,usage};
      },
    },
    windows:{
      model:'Microsoft Zira Desktop',rights:'Windows installed voice. Local development review only. Check rights before distribution.',
      async speak(text,dir,signal){
        await writeFile(join(dir,'line.txt'),text,'utf8');
        const exe=join(process.env.SystemRoot!,'System32','WindowsPowerShell','v1.0','powershell.exe');
        try{
          await promisify(execFile)(exe,['-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-File',
            join(rootDir,'scripts','narrate.ps1'),'-Folder',dir],{windowsHide:true,signal,timeout:30000,env:minimalEnvironment(dir)});
          return {bytes:await readFile(join(dir,'speech.wav')),usage:{characters:text.length}};
        }catch{
          signal.throwIfAborted();
          throw new MediaError('Windows narration unavailable. Check that Microsoft Zira Desktop is installed.');
        }
      },
    },
  };
}
