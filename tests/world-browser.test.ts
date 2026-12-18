import {signIn} from './sign-in.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright-core';
import {readConfig} from '../server/config.ts';
import {mediaTool,runTool,browserPath} from '../rendering/tools.ts';
import {inspectVideo} from '../rendering/verify.ts';

test('WebGL preview, reverse seeks, material edits, orbit, hybrid layers, MP4 pixels and mobile layout',{timeout:180000},async()=>{
  const origin=readConfig().origin;
  const browser=await chromium.launch({executablePath:browserPath(),chromiumSandbox:true});
  const page=await browser.newPage({viewport:{width:1440,height:960}});
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  const temp=await mkdtemp(join(tmpdir(),'veox-world-test-'));
  const shots=process.env.VEOX_WORLD_SHOTS;
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const preview=page.locator('.world canvas');
  const capture=async (name:string)=>{
    if(shots)await page.screenshot({path:join(shots,name+'.png')});
  };
  async function sample(){
    return preview.evaluate((c:HTMLCanvasElement)=>{
      const pixels=c.getContext('2d')!.getImageData(0,0,1280,720).data;
      let blue=0,orange=0,hash=0;
      for(let i=0;i<pixels.length;i+=4){
        if(pixels[i+2]-pixels[i]>65)blue++;
        if(pixels[i]-pixels[i+2]>65)orange++;
        hash=(Math.imul(hash,31)+pixels[i]+pixels[i+1]*256+pixels[i+2]*65536)>>>0;
      }
      return {blue,orange,hash};
    });
  }
  try{
    if(shots)await mkdir(shots,{recursive:true});
    await signIn(page.request);
    await page.goto(origin+'/#classic');
    await button('3D studio').click();
    await page.getByText(/triangles/).waitFor();
    const shotsList=page.locator('.world .film-scenes button');
    await shotsList.first().click();
    const initial=await sample();
    assert.ok(initial.orange>10000);
    await capture('studio');
    await shotsList.nth(1).click();
    assert.notEqual(initial.hash,(await sample()).hash);
    await shotsList.first().click();
    assert.deepEqual(initial,await sample());
    await button('The Sun Gate').click();
    await page.getByText('Passage through the valley',{exact:true}).first().waitFor();
    await page.getByLabel('3D object').getByText('Sun gate',{exact:true}).waitFor({state:'attached'});
    await capture('journey-studio');
    const object=page.getByLabel('3D object');
    await object.selectOption({index:await object.locator('option').count()-1});
    assert.notEqual(await object.inputValue(),'0');
    await page.getByLabel('3D direction').fill('Show an orange camera for 5 seconds');
    await button('Plan film').click();
    await page.getByText(/150 frames/).waitFor();
    assert.equal(await object.inputValue(),'0');
    await shotsList.first().click();
    const before=await sample();
    await page.getByLabel('Finish',{exact:true}).fill('#1445eb');
    await page.waitForFunction(()=>document.querySelector<HTMLInputElement>('[aria-label="Finish"]')?.value==='#1445eb');
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const after=await sample();
    console.log({before,after});
    assert.ok(after.blue>before.blue+10000 && after.orange<before.orange*.35);
    const bounds=(await preview.boundingBox())!;
    await page.mouse.move(bounds.x+325,bounds.y+160);
    await page.mouse.down();await page.mouse.move(bounds.x+459,bounds.y+200,{steps:4});await page.mouse.up();
    assert.notEqual(await page.getByLabel('Orbit',{exact:true}).inputValue(),'0');
    assert.notEqual((await sample()).hash,after.hash);
    await capture('edited');
    await button('Reset view').click();
    await button('2D layers').click();
    await page.getByLabel('Text',{exact:true}).fill('BLUE EDITION');
    await button('3D scene').click();
    const response=page.waitForResponse(r=>r.url().endsWith('/api/films/render'),{timeout:130000});
    await button('Render MP4').click();
    const result=await response;
    assert.equal(result.status(),200);
    const spec=result.request().postDataJSON();
    assert.equal(spec.scenes[0].layers[0].text,'BLUE EDITION');
    assert.equal(spec.scenes[0].world.objects[0].material.color,'#1445eb');
    const download=page.waitForEvent('download');
    await page.getByRole('link',{name:'Download MP4'}).click();
    const file=join(temp,'edit.mp4');
    await (await download).saveAs(file);
    await inspectVideo(file,spec);
    // Decode the first shot's middle frame to measure its blue pixels independently of the preview.
    const raw=join(temp,'frame.rgb');
    await runTool(await mediaTool('ffmpeg'),['-v','error','-i',file,'-vf','select=eq(n\\,25)',
      '-frames:v','1','-pix_fmt','rgb24','-f','rawvideo',raw]);
    const pixels=await readFile(raw);
    let blue=0;
    for(let i=0;i<pixels.length;i+=3)if(pixels[i+2]-pixels[i]>65)blue++;
    console.log('Blue pixels in decoded edit',blue);
    assert.ok(blue>before.blue+10000);
    spec.scenes[0].world.objects[0].geometry.kind='untrusted';
    assert.equal((await page.request.post(origin+'/api/films/render',{headers:{'X-VeoX-Request':'1'},data:spec})).status(),422);
    for(const width of [390,320]){
      await page.setViewportSize({width,height:844});
      assert.ok(await page.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    await page.keyboard.press('Escape');
    await button('Projects').click();
    await button('Open 3D studio').click();
    await page.getByText(/triangles/).waitFor();
    assert.deepEqual(errors,[]);
  }finally{
    await browser.close();
    await rm(temp,{recursive:true,force:true});
  }
});
