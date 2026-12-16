import {randomUUID} from 'node:crypto';
import {mkdir,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import type {Film} from '../../shared/film.ts';
import {validateFilm} from '../../rendering/film.ts';
import {compileFilm} from '../../rendering/template.ts';
import {digest,rendererIdentity} from '../../rendering/cache.ts';
import {HyperFramesRenderer} from '../../rendering/hyperframes.ts';

// One replaceable silent master per private study cache. A single atomically
// replaced file keeps the two fixed-width hex digests and movie together.
export async function silentBase(film:Film,output:string,signal:AbortSignal,cache:string){
  validateFilm(film);
  signal.throwIfAborted();
  const key=digest(await rendererIdentity()+await compileFilm(film));
  const path=join(cache,'last-film.bin');
  const saved=await readFile(path).catch(error=>{
    if(error.code!=='ENOENT')throw error;
  });
  if(saved&&saved.length>128&&saved.toString('ascii',0,64)===key){
    const movie=saved.subarray(128);
    if(digest(movie)===saved.toString('ascii',64,128)){
      signal.throwIfAborted();
      await writeFile(output,movie);
      return true;
    }
  }
  await new HyperFramesRenderer().renderFilm(film,output,signal);
  signal.throwIfAborted();
  const movie=await readFile(output);
  const tmp=join(cache,randomUUID()+'.tmp');
  await mkdir(cache,{recursive:true,mode:0o700});
  try{
    await writeFile(tmp,Buffer.concat([Buffer.from(key+digest(movie)),movie]),{flag:'wx',mode:0o600});
    await rename(tmp,path);
  }finally{await rm(tmp,{force:true});}
  return false;
}
