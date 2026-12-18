import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright-core';
import {readConfig} from '../server/config.ts';
import {browserPath} from '../rendering/tools.ts';

test('empty chat, sign-in handoff, cloud gates, mobile sidebar and no demo requests',async()=>{
  const browser=await chromium.launch({executablePath:browserPath(),chromiumSandbox:true});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/\.mp4|\/api\/(projects|director\/commands|study|media|storyboards)/.test(r.url()))errors.push(r.url());});
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const box=page.getByLabel('Message VeoX');
  const shot=async(name:string)=>{
    if(process.env.VEOX_DIRECTOR_SHOTS)await page.screenshot({path:process.env.VEOX_DIRECTOR_SHOTS+'/'+name+'.png'});
  };
  try{
    await page.goto(readConfig().origin);
    await box.waitFor();
    assert.equal(await box.inputValue(),'');
    await shot('home');
    await button('Tell a story').click();
    const text=await box.inputValue();
    await button('Create video').click();
    await button('Create account').click();
    await page.getByLabel('Display name').fill('River');
    await page.getByLabel('Email').fill(randomUUID()+'@example.test');
    await page.getByLabel('Password').fill(randomUUID());
    await button('Create account').click();
    await button('Connections').waitFor();
    assert.equal(await box.inputValue(),text);
    await button('Create video').click();
    await page.getByText(/Cloud generation is offline/).waitFor();
    assert.equal(await page.locator('input[type=password]').count(),0);
    await button('Close').click();
    await button('New chat').click();
    assert.equal(await box.inputValue(),'');
    assert.equal(await page.locator('video, input[type=file], .vx-scene').count(),0);
    await page.setViewportSize({width:390,height:844});
    await page.reload();
    await button('Open sidebar').waitFor();
    await shot('mobile');
    await button('Open sidebar').click();
    await button('My videos').click();
    await page.getByText('Your finished videos will appear here.').waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390);
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
});
