import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import type {Composition} from './composition.ts';
import type {Clip} from '../shared/production.ts';
import {palette} from '../shared/palette.ts';

const esc = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const json = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c');

export function privateDocument(sources: string[], body: string, styles = '') {
  // Match the HTML parser's newline normalization before computing CSP hashes.
  const script = sources.map(source => source.replace(/\r\n?/g, '\n'));
  const hashes = script.map(source => "'sha256-" + createHash('sha256').update(source).digest('base64') + "'").join(' ');
  const policy = "default-src 'none'; script-src " + hashes +
    "; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; object-src 'none'; worker-src 'none'";
  if (script.some(source => /<\/script/i.test(source))) throw new Error('Script delimiter in trusted runtime.');
  return '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
    esc(policy) + '"><style>' + styles + '</style></head><body>' + body +
    script.map(source => '<script>' + source + '</script>').join('') + '</body></html>';
}

export async function compileClip(clip:Clip, picture:Buffer, offset:number, frames:number, motion:boolean) {
  const [script,runtime] = await Promise.all([
    readFile(new URL('./template/clip.js',import.meta.url),'utf8'),
    readFile(new URL(import.meta.resolve('@hyperframes/core/runtime')),'utf8'),
  ]);
  const info = {offset, effect:clip.effect, motion, image:picture.toString('base64')};
  const body = '<main data-composition-id="scene" data-width="960" data-height="540" data-start="0" data-duration="'+
    frames/30+'"><canvas id="artboard" width="960" height="540"></canvas></main>'+
    '<script type="application/json" id="input">'+json(info)+'</script>';
  return privateDocument([script,runtime],body,
    'body{margin:0;overflow:hidden}main,canvas{display:block}');
}

export async function compileHyperFrames(spec: Composition) {
  const [motion, runtime] = await Promise.all([
    readFile(new URL('./template/motion.js', import.meta.url), 'utf8'),
    readFile(new URL(import.meta.resolve('@hyperframes/core/runtime')), 'utf8'),
  ]);
  const body = '<main class="artboard" data-composition-id="veox-stage-03" data-start="0" ' +
    'data-width="' + spec.width + '" data-height="' + spec.height + '" data-fps="' + spec.fps +
    '" data-duration="' + spec.frames / spec.fps + '"><canvas id="artboard" width="' + spec.width +
    '" height="' + spec.height + '" aria-label="Motion graphics composition"></canvas>' +
    '</main><script type="application/json" id="composition-data">' + json(spec) + '</script>' +
    '<script type="application/json" id="palette">' + json(palette) + '</script>';
  return privateDocument([motion, runtime], body,
    'body{margin:0;overflow:hidden}main,canvas{display:block}');
}

export async function compileFilm(film:import('../shared/film.ts').Film,picture?:Buffer,size:{width:number;height:number}=film) {
  const three=film.scenes.some(s=>s.world);
  const bundle=three?await worldBundle():'';
  const [paint,runtime] = await Promise.all([
    readFile(new URL('../shared/paint.js',import.meta.url),'utf8'),
    readFile(new URL(import.meta.resolve('@hyperframes/core/runtime')),'utf8'),
  ]);
  const body = '<main data-composition-id="film" data-width="'+size.width+'" data-height="'+size.height+'" data-start="0" data-duration="'+
    film.frames/film.fps+'"><canvas id="artboard" width="'+size.width+'" height="'+size.height+'"></canvas></main>'+
    '<script type="application/json" id="film">'+json(film)+'</script>';
  const script = paint.replace('export function paintFilm','function paintFilm') + `
    (async () => {
      window.__HF_RENDER_CAPTURE_MODE=true;
      window.__HF_EXPORT_RENDER_SEEK_CONFIG={fps:30,fpsSource:'render-options'};
      const data=JSON.parse(document.getElementById('film').textContent);
      const canvas=document.getElementById('artboard');
      const stage=${three?'VeoXWorld.createStage(canvas.width,canvas.height)':'null'};
      ${picture?`const raw=Uint8Array.from(atob('${picture.toString('base64')}'),c=>c.charCodeAt(0));
      const plate=await createImageBitmap(new Blob([raw],{type:'image/png'}),{imageOrientation:'flipY'});
      if(stage)data.scenes[0].world.plate=plate;
      else data.scenes[0].plate=plate;`:''}
      if(stage){
        // All geometry and textures are generated locally. Force readback before the first seek.
        for(const s of data.scenes)if(s.world)stage.draw(s.world,0).toDataURL();
        window.__worldInfo=stage.info();
      }
      function seek(seconds) {
        const frame=Math.round(seconds*data.fps);
        paintFilm(canvas,data,frame,stage?.draw);
        document.documentElement.dataset.paintedFrame=String(frame);
      }
      window.addEventListener('hf-seek',event=>seek(event.detail.time));
      seek(0);
      document.documentElement.dataset.loaded='yes';
    })();
  `;
  return privateDocument([bundle,script,runtime].filter(Boolean),body,'body{margin:0;overflow:hidden}main,canvas{display:block}');
}

async function worldBundle(){
  const {build}=await import('vite');
  const {fileURLToPath}=await import('node:url');
  const output=await build({configFile:false,envFile:false,publicDir:false,logLevel:'silent',
    build:{write:false,lib:{entry:fileURLToPath(new URL('../shared/world-render.js',import.meta.url)),
      formats:['iife'],name:'VeoXWorld'}}});
  const chunk=(Array.isArray(output)?output:[output]).flatMap(o=>'output' in o?o.output:[])
    .find(c=>c.type==='chunk');
  if(!chunk)throw new Error('No local Three.js runtime');
  return chunk.code;
}
