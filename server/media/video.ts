import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {mediaTool,minimalEnvironment} from '../../rendering/tools.ts';
import {HyperFramesRenderer} from '../../rendering/hyperframes.ts';
import type {Film} from '../../shared/film.ts';
import {openingFrames} from '../../shared/media.ts';
import {MediaError} from './providers.ts';

export type Convert=(args:string[])=>Promise<void>;
export async function converter(dir:string,signal:AbortSignal):Promise<Convert>{
  const ffmpeg=await mediaTool('ffmpeg');
  return async args=>{
    signal.throwIfAborted();
    try{
      await promisify(execFile)(ffmpeg,['-nostdin','-hide_banner','-v','error','-xerror','-y',...args],
        {signal,cwd:dir,env:minimalEnvironment(dir),windowsHide:true,timeout:120000});
    }catch{
      signal.throwIfAborted();
      throw new MediaError('FFmpeg could not process the selected media.');
    }
  };
}
export interface Motion {
  textPlanToVideo(film:Film,output:string,signal:AbortSignal):Promise<void>;
  imageToVideo(image:string,name:string,width:number,height:number,reverse:boolean):Promise<void>;
}
export function motion(convert:Convert):Motion{
  return {
    async textPlanToVideo(film,output,signal){
      await new HyperFramesRenderer().renderFilm(film,output,signal);
    },
    async imageToVideo(image,name,width,height,reverse){
      const zoom=reverse?'1.09-0.09*on/89':'1+0.09*on/89';
      const filter='scale=3840:2160:force_original_aspect_ratio=increase,crop=3840:2160,'+
        'zoompan=z='+zoom+':x=iw/2-iw/zoom/2:y=ih/2-ih/zoom/2:d='+openingFrames+':fps=30:s='+width+'x'+height+
        ',fade=t=in:st=0:d=0.25,fade=t=out:st=2.75:d=0.25,format=yuv420p';
      await convert(['-f','image2','-c:v','png','-i',image,'-vf',filter,'-frames:v',String(openingFrames),
        '-c:v','libx264','-threads','4','-crf','17','-an',name]);
    }
  };
}

export async function normalizeImage(dir:string,convert:Convert,bytes:Buffer,output:string){
  const png=bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'));
  const jpg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  if(!png&&!jpg)throw new MediaError('Expected a PNG or JPEG image.');
  await writeFile(join(dir,'incoming.bin'),bytes);
  await convert(['-max_pixels','4194304','-f','image2','-c:v',png?'png':'mjpeg','-i','incoming.bin',
    '-frames:v','1','-update','1',output]);
  return readFile(join(dir,output));
}

export async function mux(convert:Convert,cover:boolean,end:boolean,captions:boolean,frames:number){
  const inputs=['-i','base.mp4','-f','s16le','-ar','48000','-ac','2','-i','mix.pcm'];
  const video=['-map','0:v:0','-c:v','copy'];
  if(cover){
    inputs.push('-i','opening.mp4');
    if(end)inputs.push('-i','closing.mp4');
    const order=end?[2,0,3]:[2,0];
    const filter=order.map(i=>'['+i+':v]setsar=1,setpts=PTS-STARTPTS[v'+i+'];').join('')+
      order.map(i=>'[v'+i+']').join('')+'concat=n='+order.length+':v=1:a=0,fps=30[out]';
    video.splice(0,video.length,'-filter_complex',filter,'-map','[out]','-c:v','libx264','-crf','17','-threads','4','-pix_fmt','yuv420p');
  }
  const subIndex=cover?(end?4:3):2;
  if(captions)inputs.push('-f','webvtt','-i','captions.vtt');
  await convert([...inputs,...video,'-map','1:a:0','-c:a','aac','-b:a','192k',
    ...(captions?['-map',subIndex+':s:0','-c:s','mov_text','-metadata:s:s:0','language=eng','-disposition:s:0','default']:[]),
    '-t',String(frames/30),'-movflags','+faststart','mix.mp4']);
  await convert(['-i','mix.mp4','-map','0:v','-map','0:a','-f','null','-']);
}
