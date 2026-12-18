import {signIn} from './sign-in.ts';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {readConfig} from '../server/config.ts';
import {browserPath} from '../rendering/tools.ts';

test('recorded comparison, isolated workspace and private review on desktop and mobile',{timeout:60000},async()=>{
  const browser=await chromium.launch({executablePath:browserPath(),chromiumSandbox:true});
  const page=await browser.newPage({viewport:{width:1440,height:960}});
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
  try{
    await signIn(page.request);
    await page.goto(readConfig().origin+'/#classic');
    await click('Provider costs');
    await page.getByText('66.7%',{exact:true}).waitFor();
    await page.waitForFunction(()=>[...document.querySelectorAll<HTMLImageElement>('.ev-strip img')].every(i=>i.naturalWidth===480));
    if(process.env.VEOX_DASHBOARD_SHOT)await page.screenshot({path:process.env.VEOX_DASHBOARD_SHOT});
    await click('Workspace');
    await page.getByText('0 saved storyboards',{exact:false}).waitFor();
    await click('Creative review');
    const video=page.getByLabel('Review movie');
    await video.evaluate(async(v:HTMLVideoElement)=>{v.muted=true;v.playbackRate=4;await v.play();});
    await page.waitForFunction(()=>document.querySelector<HTMLVideoElement>('.ev-review video')?.ended);
    await click('Show original version');
    assert.match((await video.getAttribute('src'))!,/original.mp4$/);
    await click('Show edited version');
    await page.getByLabel('Motion quality').selectOption('4');
    await page.getByLabel('Review notes').fill('Temporary review in isolated test browser.');
    await page.reload();
    await click('Provider costs');
    await click('Creative review');
    assert.equal(await page.getByLabel('Motion quality').inputValue(),'4');
    assert.equal(await page.getByLabel('Narrative clarity').inputValue(),'');
    assert.match(await page.getByLabel('Review notes').inputValue(),/Temporary/);
    for(const width of [390,320]){
      await page.setViewportSize({width,height:844});
      for(const tab of ['Creative review','Workspace','Benchmark']){
        await click(tab);
        await page.locator('.ev-review,.ev-metrics').first().waitFor();
        assert.ok(await page.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth),tab+' at '+width);
      }
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
});
