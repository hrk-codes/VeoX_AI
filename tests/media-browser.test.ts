import {signIn} from './sign-in.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {readConfig} from '../server/config.ts';
import {browserPath,mediaTool,runTool} from '../rendering/tools.ts';
import {inspectVideo} from '../rendering/verify.ts';
import {join} from 'node:path';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';

test('open soundtrack, edit voice lines, confirm privacy, play and decode a real Windows mix',{timeout:180000},async()=>{
  const browser=await chromium.launch({executablePath:browserPath(),chromiumSandbox:true});
  const page=await browser.newPage({viewport:{width:1440,height:960}});
  const root=await mkdtemp(join(tmpdir(),'media-ui-'));
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  try{
    await signIn(page.request);
    await page.goto(readConfig().origin+'/#classic');
    await button('2D studio').click();
    await page.getByLabel('2D direction').fill('A 10 second firefly story');
    await button('Plan film').click();
    await page.getByText(/300 frames/).waitFor();
    await page.locator('.mix-toggle').click();
    const render=button('Create narrated copy');
    await page.locator('.soundtrack select').selectOption('gemini');
    assert.ok(await render.isDisabled());
    await page.locator('.soundtrack select').selectOption('windows');
    for(const [i,text] of ['Dusk.','Dark.','Hello!','A light!','Home.'].entries()){
      await page.getByLabel('Narration '+(i+1)).fill(text);
    }
    const reply=page.waitForResponse(r=>r.url().endsWith('/api/media/mix'),{timeout:135000});
    await render.click();
    const response=await reply;
    if(response.status()!==200)throw new Error(await response.text());
    const preview=page.getByLabel('Narrated preview');
    await preview.waitFor();
    await preview.evaluate(async(v:HTMLVideoElement)=>{v.muted=true;v.playbackRate=3;await v.play()});
    await page.waitForFunction(()=>document.querySelector<HTMLVideoElement>('.mix-result video')?.ended);
    assert.equal(await preview.evaluate((v:HTMLVideoElement)=>v.textTracks[0].cues?.length),5);
    const download=page.waitForEvent('download');
    await page.getByRole('link',{name:'Save MP4'}).click();
    const file=join(root,'ui.mp4');
    await (await download).saveAs(file);
    await inspectVideo(file,{width:1280,height:720,frames:300,fps:30});
    const {stdout}=await runTool(await mediaTool('ffmpeg'),['-v','error','-i',file,'-map','0:s','-f','webvtt','pipe:1']);
    assert.ok(stdout.includes('Hello!'));
    await preview.evaluate((v:HTMLVideoElement)=>{v.currentTime=4.7});
    await page.locator('.mix-result').scrollIntoViewIfNeeded();
    if(process.env.VEOX_MEDIA_SHOT)await page.screenshot({path:process.env.VEOX_MEDIA_SHOT});
    for(const width of [390,320]){
      await page.setViewportSize({width,height:844});
      assert.ok(await page.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth));
    }
    await page.getByLabel('Narration 3').fill('Blink.');
    assert.equal(await preview.count(),0);
    assert.deepEqual(errors,[]);
  }finally{
    await browser.close();
    await rm(root,{recursive:true,force:true});
  }
});
