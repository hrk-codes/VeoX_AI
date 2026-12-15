import {createHash} from 'node:crypto';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {Scene} from '../shared/creative.ts';
import {isolatedContext, launchRenderBrowser, loadDocument} from './isolation.ts';
import {privateDocument} from './template.ts';

const template = (await readFile(new URL('./template/preview.js', import.meta.url), 'utf8')).replaceAll('\r\n', '\n');
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const templateVersion = hash(template);

export function pictureInput(scene: Scene, variant: number) {
  const {title, beat, description, characters, environment, camera, palette, assets} = scene;
  const objects = assets.filter(asset => asset.kind === 'object').map(asset => asset.description);
  return {title, beat, description, characters, environment, camera, palette, objects, variant};
}
type Picture = ReturnType<typeof pictureInput>;
export const pictureKey = (input: Picture) => hash(JSON.stringify([templateVersion, input]));

export async function renderPictures(inputs: Picture[]) {
  const scratch = await mkdtemp(join(tmpdir(), 'veox-preview-'));
  try {
    const browser = await launchRenderBrowser(scratch);
    try {
      const context = await isolatedContext(browser, 960, 540);
      const data = JSON.stringify(inputs).replaceAll('<', '\\u003c');
      const body = '<script type="application/json" id="shots">' + data + '</script>';
      const {page} = await loadDocument(context, privateDocument([template], body));
      const frame = page.frame({name: 'render'});
      if (!frame) throw new Error('Preview frame unavailable.');
      const urls = await frame.locator('canvas').evaluateAll(nodes =>
        nodes.map(node => (node as HTMLCanvasElement).toDataURL('image/png')));
      if (urls.length !== inputs.length) throw new Error('Incomplete preview batch.');
      return urls.map(url => Buffer.from(url.split(',')[1], 'base64'));
    } finally { await browser.close(); }
  } finally { await rm(scratch, {recursive: true, force: true, maxRetries: 2}); }
}
