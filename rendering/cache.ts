import {createHash} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {videoProfile} from '../shared/production.ts';
import type {Clip} from '../shared/production.ts';
import {browserPath,mediaTool,runTool} from './tools.ts';

export const digest=(value:string|Buffer)=>createHash('sha256').update(value).digest('hex');

async function identify(){
  const ffmpeg=await mediaTool('ffmpeg');
  const chrome=browserPath();
  const browser=await stat(chrome);
  const encoder=(await runTool(ffmpeg,['-version'])).stdout;
  const code=await Promise.all(['./hyperframes.ts','./isolation.ts','./template.ts','./template/clip.js',
    import.meta.resolve('@hyperframes/core/runtime')].map(async path=>
      digest(await readFile(new URL(path,import.meta.url)))));
  return digest(JSON.stringify([chrome,browser.size,browser.mtimeMs,encoder,code]));
}
let runtime:Promise<string>|undefined;
// Same lifetime as the worker's loaded code. Don't cache a transient tool failure.
export function rendererIdentity(){
  return runtime??=identify().catch(error=>{runtime=undefined;throw error;});
}

// clip.js uses local time. Moving a whole clip does not invalidate its pixels.
export function segmentKey(runtime:string,clip:Clip,offset:number,frames:number,motion:boolean){
  return digest(JSON.stringify(['clip-v1',runtime,videoProfile,clip.image.sha256,
    motion?clip.effect:'still',offset,frames]));
}
