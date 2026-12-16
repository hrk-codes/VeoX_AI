import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import type {Composition} from './composition.ts';
import type {Clip} from '../shared/production.ts';
import {palette} from '../shared/palette.ts';

const esc = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const json = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c');

export function privateDocument(script: string[], body: string, styles = '') {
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
  return privateDocument([script,runtime].map(text=>text.replaceAll('\\r\\n','\\n')),body,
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
  // CRLF normalization is necessary because HTML parsers normalize script text before hashing.
  return privateDocument([motion.replaceAll('\r\n', '\n'), runtime.replaceAll('\r\n', '\n')], body,
    'body{margin:0;overflow:hidden}main,canvas{display:block}');
}
