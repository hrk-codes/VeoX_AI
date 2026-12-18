import {signIn} from './sign-in.ts';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, writeFile} from 'node:fs/promises';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {browserPath} from '../rendering/tools.ts';
import {readConfig} from '../server/config.ts';
import type {Project} from '../shared/projects.ts';
import type {Preview} from '../shared/review.ts';

test('Chrome edits only the middle preview and enforces scene decisions across reloads', {timeout:100000}, async () => {
  const browser = await chromium.launch({executablePath:browserPath(),chromiumSandbox:true});
  const page = await browser.newPage({viewport:{width:1440,height:960}});
  const origin = readConfig().origin;
  const shots = process.env.VEOX_REVIEW_SHOTS;
  const headers = {'X-VeoX-Request':'1'};
  const button = (name:string)=>page.getByRole('button',{name,exact:true});
  const dialog = page.getByRole('dialog');
  const errors:string[] = [];
  page.on('pageerror',e=>errors.push(e.message));
  const batch = () => page.waitForResponse(r=>r.url().endsWith('/previews') && r.request().method()==='POST');
  const loaded = async () => {
    await page.waitForFunction(()=>document.querySelector<HTMLImageElement>('.plate img')?.naturalWidth===960 &&
      document.querySelectorAll('.card img').length===3 &&
      [...document.querySelectorAll<HTMLImageElement>('.card img')].every(image=>image.naturalHeight===540));
  };
  const capture = async (name:string) => {
    if (!shots) return;
    await page.waitForFunction(()=>document.getAnimations().length===0);
    await page.screenshot({path:shots+'/stage-06-'+name+'.png',fullPage:true});
  };
  let path = '';
  try {
    if (shots) await mkdir(shots,{recursive:true});
    await signIn(page.request);
    await page.goto(origin+'/#classic');
    await button('New storyboard').click();
    await button('Educational').click();
    const created = page.waitForResponse(r=>r.url().endsWith('/api/storyboards'));
    const initial = batch();
    await button('Create storyboard').click();
    const project = await (await created).json() as Project;
    path = '/api/projects/'+project.id;
    const before = await (await initial).json() as Preview[];
    assert.deepEqual(before.map(p=>p.generated),[true,true,true]);
    await loaded();
    const cards = page.locator('.card');
    const route = (i:number) => path+'/scenes/'+project.scenes[i].id;
    const change = async (name:string, expected:boolean[]) => {
      const posting = page.waitForResponse(r=>r.url().includes('/scenes/') && r.request().method()==='POST');
      const ready = batch();
      await dialog.getByRole('button',{name,exact:true}).click();
      const response = await posting;
      assert.equal(response.status(),200,await response.text());
      const next = await response.json() as Project;
      const pictures = await (await ready).json() as Preview[];
      assert.deepEqual(pictures.map(p=>p.generated),expected);
      await loaded();
      console.log(name,'rev',next.revision,'versions',next.scenes.map(s=>s.spec.review?.version ?? 1),
        'decisions',next.scenes.map(s=>s.spec.review?.status ?? 'pending'),'generated',expected);
      return {next,pictures};
    };
    const cached = [false,false,false];
    for (const index of [0,2]) {
      await cards.nth(index).click();
      await button('Approve').click();
      await dialog.getByText('Estimated external cost · $0.00').waitFor();
      await change('Approve scene',cached);
    }
    const blocked = await page.request.post(origin+route(2),{headers,data:{action:'regenerate',revision:3}});
    assert.equal(blocked.status(),409);
    assert.equal((await page.request.post(origin+route(1),{headers,data:{action:'approve',revision:3,digest:before[0].digest}})).status(),409);
    await cards.nth(1).click();
    await capture('before');
    await button('Edit scene').click();
    await dialog.getByLabel('On-screen title').fill('Clouds at twilight');
    await dialog.getByLabel('Background',{exact:true}).fill('A mountain lake at sunset');
    await dialog.getByLabel('Characters').fill('A hiker and three birds');
    await dialog.getByLabel('Object',{exact:true}).fill('A small sailboat');
    await dialog.getByLabel('Color 2',{exact:true}).fill('#824785');
    await dialog.getByLabel('Camera direction').fill('Wide shot across the water');
    await dialog.getByLabel('Duration in frames').fill('180');
    await dialog.getByLabel('Feedback').fill('Keep the reflection below the cloud.');
    await capture('edit');
    const {next,pictures} = await change('Save changes',[false,true,false]);
    assert.deepEqual(next.scenes.map(s=>s.id),project.scenes.map(s=>s.id));
    assert.deepEqual(next.scenes.map(s=>s.startFrame),[0,150,330]);
    assert.equal(next.creative!.timeline.totalFrames,480);
    assert.equal(next.creative!.storyboard.scenes[1].palette[1],'#824785');
    for (const i of [0,2]) {
      assert.deepEqual(next.creative!.storyboard.scenes[i],project.creative!.storyboard.scenes[i]);
      assert.equal(next.scenes[i].spec.review?.status,'approved');
      assert.equal(before[i].image,pictures[i].image);
    }
    for (const [i,item] of pictures.entries()) {
      const file = await page.request.get(origin+item.image);
      assert.equal(file.status(),200);
      const data = await file.body();
      assert.equal(createHash('sha256').update(data).digest('hex'),item.digest);
      assert.equal(item.digest===before[i].digest,i!==1);
      console.log('Scene',i+1,'before',before[i].digest,'after',item.digest);
      if (shots && i===1) await writeFile(shots+'/stage-06-preview.png',data);
    }
    const stranger = await browser.newContext();
    await signIn(stranger.request);
    assert.equal((await stranger.request.get(origin+pictures[1].image)).status(),404);
    await stranger.close();
    await capture('after');
    await button('Reject').click();
    await dialog.getByLabel('Feedback').fill('Try a closer framing.');
    await change('Reject scene',cached);
    await button('Regenerate').click();
    const alternate = await change('Regenerate preview',[false,true,false]);
    assert.notEqual(alternate.pictures[1].digest,pictures[1].digest);
    await button('Feedback').click();
    await dialog.getByLabel('Feedback').fill('This is the framing to keep.');
    await change('Save feedback',cached);
    await button('Approve').click();
    await capture('approval');
    await change('Approve scene',cached);
    const reopened = batch();
    await page.reload();
    assert.deepEqual((await (await reopened).json() as Preview[]).map(item=>item.generated),cached);
    await loaded();
    await cards.nth(1).click();
    await page.getByText('3 of 3 approved').waitFor();
    assert.equal(await button('Edit scene').count(),0);
    await button('History · v3').click();
    await dialog.getByText('This is the framing to keep.').waitFor({state:'attached'});
    assert.equal(await dialog.locator('details').count(),6);
    await page.keyboard.press('Escape');
    await page.setViewportSize({width:390,height:844});
    await button('Unlock scene').click();
    await change('Unlock scene',cached);
    await page.waitForFunction(()=>{
      const rect = document.querySelector('.card[aria-pressed=true]')!.getBoundingClientRect();
      return rect.left>=0 && rect.right<=innerWidth;
    });
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await capture('mobile');
    await button('Export').click();
    const download = page.waitForEvent('download');
    await dialog.getByText('Download JSON').click();
    const stream = await (await download).createReadStream();
    let manifest = '';
    stream.setEncoding('utf8');
    for await (const chunk of stream) manifest += chunk;
    const exported = JSON.parse(manifest);
    assert.equal(exported.revision,9);
    assert.equal(exported.scenes[1].spec.review.status,'pending');
    assert.equal(exported.creative.storyboard.scenes[1].title,'Clouds at twilight');
    assert.deepEqual(errors,[]);
  } finally {
    try {
      if (path) await page.request.delete(origin+path,{headers});
    } finally { await browser.close(); }
  }
});
