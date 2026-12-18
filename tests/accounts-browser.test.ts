import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright-core';
import {readConfig} from '../server/config.ts';
import {browserPath} from '../rendering/tools.ts';

test('registration, library, workspace switch, simulated upgrade, sign out and return',{timeout:105000},async()=>{
  const browser=await chromium.launch({executablePath:browserPath(),chromiumSandbox:true});
  const page=await browser.newPage({viewport:{width:1440,height:920}});
  const origin=readConfig().origin;
  const email='asha.'+randomUUID().slice(0,5)+'@example.test';
  const password=randomUUID();
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  async function capture(name:string){
    if(process.env.VEOX_ACCOUNT_SHOTS)await page.screenshot({path:process.env.VEOX_ACCOUNT_SHOTS+'/'+name+'.png'});
  }
  try{
    await page.goto(origin+'/#classic');
    await button('Create account').click();
    await page.getByLabel('Display name').waitFor();
    await capture('register');
    await page.getByLabel('Display name').fill('Asha Rao');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await button('Create account').click();
    await button('New storyboard').click();
    await page.getByLabel('Video direction').fill('Explain the water cycle to children in 6 seconds. Blue and gold paper cutouts. No narration.');
    await button('Create storyboard').click();
    await page.locator('.card img').first().waitFor();
    await button('Workspace and account').click();
    const library=page.locator('.account-library button');
    await library.first().waitFor();
    assert.equal(await library.count(),1);
    const original=await page.getByLabel('Active workspace').inputValue();
    await capture('library');
    await button('Usage & plan').click();
    await button('Simulate Studio upgrade').click();
    await button('Cancel test subscription').waitFor();
    await page.getByText('Test subscription updated. Charged $0.').waitFor();
    await capture('usage');
    await button('Cancel test subscription').click();
    await button('Simulate Studio upgrade').waitFor();
    await button('Account').click();
    await page.getByLabel('New private workspace').fill('Documentaries');
    await button('Create workspace').click();
    await button('Workspace and account').click();
    await page.getByText('Create a storyboard to start your library.').waitFor();
    assert.equal(await library.count(),0);
    await page.getByLabel('Active workspace').selectOption(original);
    await button('Workspace and account').click();
    await library.first().waitFor();
    for(const width of [390,320]){
      await page.setViewportSize({width,height:844});
      for(const tab of ['Account','Usage & plan','Library']){
        await button(tab).click();
        assert.ok(await page.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth),tab+' overflow at '+width);
      }
    }
    await button('Sign out').click();
    await button('Sign in').waitFor();
    assert.equal((await page.request.get(origin+'/api/projects')).status(),401);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await button('Sign in').click();
    await button('Settings').click();
    await button('Workspace and account').click();
    await library.first().waitFor();
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
});
