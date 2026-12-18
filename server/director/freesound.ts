import {MediaError} from '../media/providers.ts';
import type {Cloud} from './cloud.ts';

// Keep the search independent of the script, names and private prompt.
const tags=['piano','guitar','strings','orchestral','ambient','cinematic','electronic','jazz','acoustic','synth','lofi','ukulele','drums','harp','violin','flute','bells','classical','upbeat','calm','relaxing','happy','dark'];
async function read(url:string,send:typeof fetch,signal:AbortSignal,token?:string){
  const response=await send(url,{signal,redirect:'error',headers:token?{Authorization:'Token '+token}:{}});
  if(!response.ok||!response.body){
    await response.body?.cancel();
    throw new MediaError('Freesound returned HTTP '+response.status+
      (response.status===429?'. Quota reached. No automatic retry.':'. Check Freesound access and the API key.'));
  }
  const chunks:Uint8Array[]=[];
  let size=0;
  for await(const chunk of response.body){
    if((size+=chunk.length)>(token?512*1024:6*1024*1024))throw new MediaError('Freesound response too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function soundtrack(cloud:Cloud,key:string,description:string,stop:AbortSignal){
  const signal=AbortSignal.any([stop,AbortSignal.timeout(45000)]);
  const words:string[]=description.toLowerCase().match(/[a-z]+/g)??[];
  const query=tags.find(t=>words.includes(t))??'instrumental';
  const params=new URLSearchParams({query,filter:'license:"Creative Commons 0" category:Music duration:[15 TO 180] -tag:vocals -tag:singing -tag:speech',
    fields:'id,name,username,license,previews',page_size:'20'});
  try{
    const list=await read('https://freesound.org/apiv2/search/?'+params,cloud.send,signal,key);
    const results=JSON.parse(list.toString()).results;
    if(!Array.isArray(results))throw new MediaError('Invalid Freesound search response.');
    for(const r of results){
      const url=r?.previews?.['preview-hq-mp3'];
      if(!Number.isSafeInteger(r?.id)||r.id<=0||typeof r.name!=='string'||typeof r.username!=='string'||
        !/^https?:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/?$/.test(r.license)||
        typeof url!=='string'||!/^https:\/\/(?:cdn\.freesound\.org\/previews|freesound\.org\/data\/previews)\/\d+\/[\w-]+\.mp3$/.test(url)||
        !url.split('/').pop()!.startsWith(r.id+'_'))continue;
      const bytes=await read(url,cloud.send,signal);
      if(!bytes.length)throw new MediaError('Empty Freesound preview.');
      return {bytes,credit:{id:r.id,name:r.name.slice(0,120),artist:r.username.slice(0,80)}};
    }
    throw new MediaError('No matching CC0 instrumental on Freesound. Try a different instrument or mood.');
  }catch(error){
    stop.throwIfAborted();
    if(error instanceof MediaError)throw error;
    throw new MediaError('Could not retrieve a Freesound preview. Check connectivity and access.');
  }
}
