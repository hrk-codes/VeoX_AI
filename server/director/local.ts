import {randomUUID} from 'node:crypto';
import {mkdir,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {cartoonReady} from '../../rendering/cartoon.ts';
import {availability} from '../media/providers.ts';
import type {Cloud} from './cloud.ts';
import {publicModel} from './clips.ts';
import {localPreview} from './preview.ts';

export type LocalKeys={GEMINI_API_KEY?:string;CLOUDFLARE_ACCOUNT_ID?:string;CLOUDFLARE_API_TOKEN?:string;
  HF_TOKEN?:string;VEOX_VIDEO?:string;VEOX_VIDEO_URL?:string};

// VEOX_VIDEO=off keeps every film on this computer. VEOX_VIDEO_URL is your own server with the same open model.
function videoModel({HF_TOKEN:token='',VEOX_VIDEO:wish,VEOX_VIDEO_URL:own}:LocalKeys){
  if(wish==='off')return;
  const url=new URL(own?.trim()||publicModel);
  if(url.protocol!=='https:'&&url.hostname!=='127.0.0.1')throw new Error('VEOX_VIDEO_URL must start with https://');
  return {url:url.href.replace(/\/$/,''),token:token.trim()};
}

// The studio on the owner's own computer: keys from .env, private files beside the other assets,
// and the cartoon engine. It never exists in a hosted deployment.
export function localStudio(assetRoot:string,keys:LocalKeys,send:typeof fetch=fetch,ready=cartoonReady):Cloud|undefined{
  if(process.env.NODE_ENV==='production')return;
  const root=join(assetRoot,'director');
  const path=(name:string,folder=root)=>{
    if(!/^[a-z0-9-]+\.(png|mp4|vtt)$/.test(name))throw new Error('Invalid object name');
    return join(folder,name);
  };
  const {gemini,cloudflare}=availability(keys as NodeJS.ProcessEnv);
  return {master:Buffer.alloc(0),billing:false,freeOnly:true,send,video:videoModel(keys),
    local:{
      planning:gemini?keys.GEMINI_API_KEY!.trim():'',
      visuals:cloudflare?keys.CLOUDFLARE_ACCOUNT_ID+':'+keys.CLOUDFLARE_API_TOKEN!.trim():'',
      ready,
    },
    async put(name,data,signal){
      const target=path(name),draft=join(root,randomUUID()+'.tmp');
      await mkdir(root,{recursive:true,mode:0o700});
      try{
        await writeFile(draft,data,{flag:'wx',mode:0o600,signal});
        await rename(draft,target);
      }finally{await rm(draft,{force:true});}
    },
    async remove(name){await rm(path(name),{force:true});},
    async get(name,signal){
      try{return await readFile(path(name),{signal});}
      catch(error){
        // Videos from the earlier Stage 14 preview still play.
        if((error as NodeJS.ErrnoException).code!=='ENOENT')throw error;
        return readFile(path(name,join(assetRoot,'director-preview')),{signal});
      }
    },
  };
}
// The API and the worker must choose the same studio. VEOX_STUDIO=preview brings back the four-second Stage 14 preview.
export function developmentStudio(config:{databaseUrl:string;assetRoot:string},keys:LocalKeys,previewKey:string){
  return process.env.VEOX_STUDIO==='preview'?localPreview(config.databaseUrl,config.assetRoot,previewKey):
    localStudio(config.assetRoot,keys);
}
