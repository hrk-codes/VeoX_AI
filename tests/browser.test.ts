import {signIn} from './sign-in.ts';
import assert from 'node:assert/strict';
import {browserPath} from '../rendering/tools.ts';
import {mkdir, readFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {readConfig} from '../server/config.ts';
import type {Project} from '../shared/projects.ts';

test('Chrome creates, reopens, downloads and deletes a project through the local UI', {timeout: 45000}, async () => {
  const executablePath = browserPath();
  const browser = await chromium.launch({headless: true, executablePath, chromiumSandbox: true});
  const origin = readConfig().origin;
  const context = await browser.newContext({viewport: {width: 1440, height: 880}, acceptDownloads: true});
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const name = 'Atlas title sequence';
  let projectId: string | undefined;
  try {
    await signIn(page.request);
    await page.goto(origin+'/#classic', {waitUntil: 'networkidle'});
    const projects = page.getByRole('button', {name: 'Projects', exact: true});
    await page.getByRole('button', {name: 'Production activity'}).click();
    await page.getByText('Worker online', {exact: true}).waitFor();
    await page.keyboard.press('Escape');
    await projects.click();
    await page.getByText('No projects yet').waitFor();
    await page.getByRole('button', {name: 'New project'}).click();
    await page.getByLabel('Project name').fill(name);
    await page.getByLabel('Opening scene', {exact: true}).fill('Opening typography');
    await page.getByLabel('Scene length in frames').fill('0');
    await page.getByRole('button', {name: 'Create project', exact: true}).click();
    assert.equal(await page.locator('input:invalid').count(), 1);
    await page.getByLabel('Scene length in frames').fill('90');
    const saved = page.waitForResponse(response => response.url().endsWith('/api/projects') && response.request().method() === 'POST');
    await page.getByRole('button', {name: 'Create project', exact: true}).click();
    const result = await saved;
    assert.equal(result.status(), 201);
    projectId = ((await result.json()) as Project).id;

    const heading = projects.filter({hasText: name});
    await heading.waitFor();
    await page.getByRole('heading', {name: 'Opening typography', exact: true}).waitFor();
    await page.getByText('No video rendered').waitFor();
    assert.equal(await page.locator('video').count(), 0);
    const downloadLink = page.getByRole('link', {name: 'Download JSON'});
    await downloadLink.waitFor();
    await page.reload({waitUntil: 'networkidle'});
    await heading.waitFor();
    await downloadLink.waitFor();
    const screenshot = process.env.VEOX_SCREENSHOT;
    if (screenshot) {
      await mkdir(dirname(screenshot), {recursive: true});
      await page.screenshot({path: screenshot, fullPage: true});
    }

    const downloading = page.waitForEvent('download');
    await downloadLink.click();
    const download = await downloading;
    assert.equal(download.suggestedFilename(), 'project-manifest.json');
    const manifest = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.equal(manifest.name, name);
    assert.equal(manifest.scenes[0].frameCount, 90);

    await page.getByRole('button', {name: 'Open sample', exact: true}).click();
    await page.locator('video').waitFor();
    await projects.click();
    await page.getByRole('button', {name: new RegExp(name)}).click();
    await heading.waitFor();
    await page.setViewportSize({width: 390, height: 844});
    await projects.click();
    await page.getByRole('button', {name: 'Delete project'}).click();
    const dialog = page.getByRole('dialog', {name: 'Delete project?'});
    await dialog.waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await dialog.getByRole('button', {name: 'Cancel'}).click();
    await heading.waitFor();
    await projects.click();
    await page.getByRole('button', {name: 'Delete project'}).click();
    await dialog.getByRole('button', {name: 'Delete project'}).click();
    await page.locator('video').waitFor();
    await projects.click();
    await page.getByText('No projects yet').waitFor();
    assert.equal((await context.request.get(origin + '/api/projects/' + projectId)).status(), 404);
    assert.deepEqual(errors, []);
  } finally {
    try {
      if (projectId) {
        // Scoped to the disposable browser's cookie and the project created by this test.
        const check = await context.request.get(origin + '/api/projects/' + projectId);
        if (check.ok()) await context.request.delete(origin + '/api/projects/' + projectId, {headers: {'X-VeoX-Request': '1'}});
      }
    } finally {
      await browser.close();
    }
  }
});
test('studio plays the shipped MP4 and synchronizes scene selection, seeking, drafts and downloads', {timeout: 60000}, async () => {
  const browser = await chromium.launch({executablePath: browserPath(), headless: true, chromiumSandbox: true});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 900}});
    page.setDefaultTimeout(10000);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const button = (name: string) => page.getByRole('button', {name, exact: true});
    const video = page.locator('video');
    const settled = () => page.waitForFunction(() => {
      const player = document.querySelector('video')!;
      return player.readyState >= 2 && !player.seeking && player.currentTime > 0;
    });
    const screenshot = async (name: string) => {
      const path = process.env.VEOX_STUDIO_SHOTS;
      if (!path) return;
      await mkdir(path, {recursive: true});
      await page.screenshot({path: path + '/stage-04-' + name + '.png', fullPage: true});
    };
    const slider = page.getByLabel('Seek frame');
    await signIn(page.request);
    await page.goto(readConfig().origin+'/#classic');
    await page.locator('.card img').nth(2).waitFor();
    await settled();
    assert.deepEqual(await video.evaluate((v: HTMLVideoElement) => [v.videoWidth, v.videoHeight, v.duration]), [1920,1080,10]);
    assert.equal(await slider.inputValue(), '42');
    await screenshot('studio');
    await button('Play').click();
    await page.waitForFunction(() => document.querySelector('video')!.currentTime > 1.8);
    await button('Pause').click();
    assert.equal(await video.evaluate((v: HTMLVideoElement) => v.paused), true);
    await button('Fullscreen').click();
    await page.waitForFunction(() => !!document.fullscreenElement);
    await button('Fullscreen').click();
    await page.waitForFunction(() => !document.fullscreenElement);
    await page.locator('.card').nth(1).click();
    await settled();
    assert.equal(await slider.inputValue(), '151');
    assert.equal(await video.evaluate((v: HTMLVideoElement) => Math.round(v.currentTime * 30)), 151);
    await page.getByRole('heading', {name: 'Build The Motion'}).waitFor();
    await button('Assets').click();
    await screenshot('assets');
    const png = page.waitForEvent('download');
    await button('Save current frame as PNG').click();
    const pixels = await readFile(await (await png).path());
    assert.deepEqual([pixels.readUInt32BE(16),pixels.readUInt32BE(20)], [1920,1080]);
    await button('Jump to scene start').click();
    assert.equal(await slider.inputValue(), '102');
    await button('Previous frame').click();
    await page.getByRole('heading', {name: 'The Shape of Time'}).waitFor();
    await button('Next frame').click();
    assert.equal(await slider.inputValue(), '102');
    await slider.focus();
    await page.keyboard.press('End');
    assert.equal(await slider.inputValue(), '299');
    await button('Play').click();
    await page.waitForFunction(() => document.querySelector('video')!.ended);
    for (const name of ['Video preview', 'Production timeline']) {
      await page.getByRole('region', {name}).getByText('00:10:00', {exact: true}).waitFor();
    }
    await page.locator('.card').nth(1).click();
    await button('Assistant').click();
    await button('Rewrite the title').click();
    const draft = page.getByLabel('Scene prompt');
    await draft.fill('Use shorter words');
    await button('Save draft').click();
    await draft.fill('Other version');
    await button('Restore draft').click();
    assert.equal(await draft.inputValue(), 'Use shorter words');
    const box = (await slider.boundingBox())!;
    await page.mouse.move(box.x + box.width * .5, box.y + 24);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * .86, box.y + 35, {steps: 5});
    await page.mouse.up();
    assert.ok(Math.abs(Number(await slider.inputValue()) - 257) <= 1);
    await page.getByRole('heading', {name: 'Every Frame Counts'}).waitFor();
    assert.equal(await draft.inputValue(), '');
    await button('Zoom in').click();
    assert.equal(await page.getByLabel('Timeline zoom').inputValue(), '1.5');
    await button('Fit timeline').click();
    assert.equal(await page.getByLabel('Timeline zoom').inputValue(), '1');
    await button('Loop video').click();
    assert.equal(await video.evaluate((v: HTMLVideoElement) => v.loop), true);
    await button('Settings').click();
    await page.getByRole('dialog').getByLabel('Playback speed').selectOption('2');
    await page.keyboard.press('Escape');
    assert.equal(await video.evaluate((v: HTMLVideoElement) => v.playbackRate), 2);
    await button('Export').click();
    const mp4 = page.waitForEvent('download');
    await page.getByText('Download sample MP4').click();
    assert.ok((await readFile(await (await mp4).path())).equals(await readFile('docs/history/stage-03/demo.mp4')));
    await page.keyboard.press('Escape');
    await page.locator('.card').nth(0).click();
    await settled();
    for (const [width,height] of [[1280,720], [1024,768], [820,1000], [320,680], [390,844]]) {
      await page.setViewportSize({width,height});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow at ' + width);
      if (width >= 1024) assert.ok(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight));
    }
    await button('Properties').click();
    await page.getByRole('heading', {name: 'The Shape of Time'}).waitFor();
    await screenshot('mobile');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('voice prompt records synthetic audio, plays locally and discards it', {timeout: 30000}, async () => {
  const browser = await chromium.launch({executablePath: browserPath(), headless: true, chromiumSandbox: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(8000);
    const mutations: string[] = [];
    page.on('request', request => { if (request.method() === 'POST') mutations.push(request.url()); });
    await signIn(page.request);
    await page.goto(readConfig().origin+'/#classic');
    await page.getByLabel('Record a voice prompt').click();
    await page.getByText('Start recording').click();
    await page.getByText('Stop recording').waitFor();
    await page.waitForTimeout(800);
    await page.getByText('Stop recording').click();
    const audio = page.locator('audio');
    await audio.evaluate((element: HTMLAudioElement) => element.play());
    await page.waitForFunction(() => document.querySelector('audio')!.currentTime > .1);
    await page.getByText('Discard', {exact: true}).click();
    assert.equal(await audio.count(), 0);
    assert.deepEqual(mutations, []);
  } finally { await browser.close(); }
});

test('sample stays usable on API failure and retries can restore project access', {timeout: 30000}, async () => {
  const browser = await chromium.launch({executablePath: browserPath(), headless: true, chromiumSandbox: true});
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(8000);
    await page.route('**/api/projects', route => route.abort());
    await signIn(page.request);
    await page.goto(readConfig().origin+'/#classic');
    await page.getByRole('alert').waitFor();
    await page.getByRole('button', {name: 'Play', exact: true}).click();
    await page.getByRole('button', {name: 'Pause', exact: true}).waitFor();
    await page.unroute('**/api/projects');
    await page.getByText('Try again').click();
    await page.getByLabel('Projects', {exact: true}).click();
    await page.getByText('No projects yet').waitFor();
  } finally { await browser.close(); }
});
test('storyboards open as saved projects, follow the timeline, export and preserve corrected text',
  {timeout: 90000}, async () => {
    const browser = await chromium.launch({executablePath: browserPath(), chromiumSandbox: true});
    const page = await browser.newPage({viewport:{width:1440,height:960}});
    const origin = readConfig().origin;
    const ids: string[] = [];
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const button = (name: string) => page.getByRole('button',{name,exact:true});
    const capture = async (name: string) => {
      const path = process.env.VEOX_CREATIVE_SHOTS;
      if (!path) return;
      await mkdir(path,{recursive:true});
      await page.waitForFunction(() => document.getAnimations().length === 0);
      await page.waitForFunction(() => {
        const selected = document.querySelector('.card[aria-pressed=true]')!.getBoundingClientRect();
        return selected.left >= 0 && selected.right <= innerWidth;
      });
      await page.screenshot({path:path+'/stage-05-'+name+'.png',fullPage:true});
    };
    async function submit() {
      const posted = page.waitForResponse(res => res.url().endsWith('/api/storyboards'));
      await button('Create storyboard').click();
      const res = await posted;
      assert.equal(res.status(),201);
      const project = await res.json() as Project;
      ids.push(project.id);
      await page.locator('.board h1').filter({hasText:project.name}).waitFor();
      await page.waitForFunction(() => {
        const images = document.querySelectorAll<HTMLImageElement>('.card .still img');
        return images.length === 3 && [...images].every(image=>image.naturalWidth === 960 && image.naturalHeight === 540);
      });
      assert.equal(project.creative?.usage.provider,'fixture');
      assert.equal(await page.locator('video').count(),0);
      return project;
    }
    try {
      await signIn(page.request);
      await page.goto(origin+'/#classic');
      for (const [category, frames] of [['Educational',450],['Emotional',720],['Commercial',360],['Technical',540]] as const) {
        await button('New storyboard').click();
        await button(category).click();
        const project = await submit();
        assert.equal(project.creative?.timeline.totalFrames,frames);
        await page.locator('.card').nth(1).click();
        assert.equal(await page.getByLabel('Seek frame').inputValue(),String(frames/3));
        await capture(category.toLowerCase());
        await button('Creative brief').click();
        await page.getByText('0 in / 0 out tokens',{exact:false}).waitFor();
        await page.keyboard.press('Escape');
        await page.reload();
        await page.locator('.board h1').filter({hasText:project.name}).waitFor();
        await button('Export').click();
        const download = page.waitForEvent('download');
        await page.getByRole('dialog').getByText('Download JSON').click();
        const exported = JSON.parse(await readFile(await (await download).path(),'utf8'));
        assert.deepEqual(exported.creative,project.creative);
        await page.keyboard.press('Escape');
      }
      await button('Record a voice prompt').click();
      await page.getByText('Try a sample transcript').click();
      await page.getByLabel('Review transcript').fill('A silent 9 second movie about a fox.');
      const corrected = await submit();
      assert.equal(corrected.creative?.instruction.source,'sample-transcript');
      assert.equal(corrected.creative?.timeline.totalFrames,270);
      await page.setViewportSize({width:390,height:844});
      await button('Properties').click();
      await page.locator('.card').last().click();
      await page.getByText('Silence',{exact:true}).last().waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
      await capture('mobile');
      assert.deepEqual(errors,[]);
    } finally {
      try {
        for (const id of ids) await page.request.delete(origin+'/api/projects/'+id,{headers:{'X-VeoX-Request':'1'}});
      } finally {await browser.close();}
    }
  });
