import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {directions} from '../shared/film.ts';
import {planWorld} from '../server/creative/world.ts';
import {worldDirections} from '../shared/world.ts';
import {planFilm} from '../server/creative/film.ts';
import {validateFilm} from '../rendering/film.ts';
import {HyperFramesRenderer} from '../rendering/hyperframes.ts';
import {decodeHashes,inspectVideo,verifyPlayback} from '../rendering/verify.ts';
import {mediaTool,runTool} from '../rendering/tools.ts';
import {compileFilm} from '../rendering/template.ts';
import {isolatedContext,launchRenderBrowser,loadDocument} from '../rendering/isolation.ts';

const three=process.argv[2]==='--3d';
const [arg='all',option] = process.argv.slice(three?3:2);
const dir=join(process.cwd(),'.local',three?'stage-09':'stage-08');
await mkdir(dir,{recursive:true});
const choices:Record<string,string>=three?worldDirections:directions;
const jobs=arg==='all'?Object.keys(choices):[arg];
for (const key of jobs) {
  const prompt=Object.hasOwn(choices,key)?choices[key]:null;
  const base=join(dir,prompt?key:'custom');
  const film=prompt?(three?planWorld(prompt):await planFilm(prompt)):JSON.parse((await readFile(key,'utf8')).replace(/^\uFEFF/,''));
  validateFilm(film);
  if (prompt) await writeFile(base+'.json',JSON.stringify(film,null,2)+'\n');
  console.log('Validated',film.title,film.scenes.length,'scenes',film.frames,'frames');
  if(option==='--check')continue;
  if(option==='--proof'){
    const browser=await launchRenderBrowser(dir,three);
    try{
      const ctx=await isolatedContext(browser,1280,720);
      const {page}=await loadDocument(ctx,await compileFilm(film));
      const errors=await page.pageErrors();
      if(errors.length)throw errors[0];
      const frame=page.frame({name:'render'})!;
      await frame.waitForFunction(()=>window.__renderReady && !!window.__player);
      const samples:number[]=[];
      let start=0;
      for(const scene of film.scenes){
        samples.push(start+Math.floor(scene.frames*.25),start+Math.floor(scene.frames*.81));
        start+=scene.frames;
      }
      if(three) samples.splice(0,samples.length,...[0,.15,.32,.42,.53,.65,.76,.995].map(t=>Math.floor(t*film.frames)));
      const sheet=await frame.evaluate(async samples=>{
        const sheet=document.createElement('canvas');
        sheet.width=960;sheet.height=samples.length*135;
        const ctx=sheet.getContext('2d')!;
        for(const [i,f] of samples.entries()){
          window.__player!.renderSeek(f/30);
          await window.__hfWaitForSeekCompletion?.();
          if(document.documentElement.dataset.paintedFrame!==String(f))throw new Error('Frame mismatch '+f);
          ctx.drawImage(document.querySelector('canvas')!,i%2*480,Math.floor(i/2)*270,480,270);
        }
        return sheet.toDataURL('image/png').split(',')[1];
      },samples);
      await writeFile(base+'-proof.png',Buffer.from(sheet,'base64'));
    }finally{await browser.close()}
    continue;
  }
  const file=base+'.mp4';
  const result=await new HyperFramesRenderer().renderFilm(film,file);
  const info=await inspectVideo(file,film);
  const hashes=await decodeHashes(file);
  assert.equal(hashes.length,film.frames);
  const unique=new Set(hashes).size;
  const playback=await verifyPlayback(file,dir,film);
  const sha256=createHash('sha256').update(await readFile(file)).digest('hex');
  const {output,...stats}=result;
  const metrics={prompt,info,unique,sha256,playback,...stats};
  await writeFile(base+'-metrics.json',JSON.stringify(metrics,null,2)+'\n');
  if (prompt) {
    assert.ok(unique>film.frames*.92,'Unexpected frozen frames');
    await runTool(await mediaTool('ffmpeg'),['-loglevel','error','-y','-i',output,'-vf',
      (three?'select=eq(mod(n\\,60)\\,30)':'select=eq(mod(n\\,180)\\,85)')+
      ',scale=640:360,tile=2x3:padding=4:color=0x131728','-frames:v','1','-update','1',base+'-frames.png']);
  }
  console.log(output,info,unique,'unique frames. Chrome ended:',playback.ended,'Render seconds:',result.elapsedMs/1000,sha256);
}
