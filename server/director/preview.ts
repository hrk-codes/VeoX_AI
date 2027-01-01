import {mkdir,readFile,stat,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import type {Cloud} from './cloud.ts';

export function localPreview(databaseUrl:string,assetRoot:string,planningKey:string,send:typeof fetch=fetch):Cloud|undefined{
  if(process.env.NODE_ENV==='production'||!['127.0.0.1','localhost'].includes(new URL(databaseUrl).hostname))return;
  const folder=join(assetRoot,'director-preview');
  const maxBytes=95*1024*1024;
  function path(name:string){
    if(!/^[a-f0-9-]{36}\.(mp4|png|vtt)$/.test(name))throw new Error('Invalid preview file');
    return join(folder,name);
  }
  return {
    master:Buffer.alloc(0),billing:false,preview:{mode:planningKey?'gemini':'local',planningKey},
    async send(input,options){
      if(!planningKey||!/^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.5-flash-lite:generateContent$/.test(String(input)))
        throw new Error('Only Gemini prompt and voice processing is available in this preview');
      return send(input,{...options,redirect:'error'});
    },
    async put(name,data,signal){
      if(data.length>maxBytes)throw new Error('Preview file too large');
      await mkdir(folder,{recursive:true});
      await writeFile(path(name),data,{signal,flag:'wx'});
    },
    async get(name,signal){
      const file=path(name);
      if((await stat(file)).size>maxBytes)throw new Error('Preview file too large');
      return readFile(file,{signal});
    },
  };
}
