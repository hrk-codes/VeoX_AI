import {signIn} from './sign-in.ts';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {readConfig} from '../server/config.ts';
import {browserPath} from '../rendering/tools.ts';
import {parseComposition} from '../rendering/composition.ts';
import {inspectVideo, decodeHashes} from '../rendering/verify.ts';

// Explicit opt-in because this exercises all 300 captures on the local machine.
test('Export renders the trusted study through Fastify, downloads it and plays the result', {timeout: 270000}, async () => {
  const browser = await chromium.launch({executablePath: browserPath(), chromiumSandbox: true});
  try {
    const page = await browser.newPage();
    const origin = readConfig().origin;
    await signIn(page.request);
    await page.goto(origin+'/#classic');
    await page.getByRole('button', {name: 'Export'}).click();
    const response = page.waitForResponse(r => r.url().endsWith('/api/study/render'), {timeout: 220000});
    await page.getByText('Render sample again').click();
    await page.getByText('Rendering locally…').waitFor();
    const busy = await page.request.post(origin + '/api/study/render', {headers: {'X-VeoX-Request': '1'}});
    assert.equal(busy.status(), 409);
    const rendered = await response;
    assert.equal(rendered.status(), 200);
    assert.equal(rendered.headers()['content-type'], 'video/mp4');
    const saving = page.waitForEvent('download');
    await page.getByText('Download local MP4').click();
    const file = await (await saving).path();
    const source = await readFile('rendering/fixtures/stage-03.json', 'utf8');
    const spec = parseComposition(JSON.parse(source));
    const info = await inspectVideo(file, spec);
    assert.equal((await decodeHashes(file)).length, spec.frames);
    const bytes = await readFile(file);
    console.log(info, 'SHA-256', createHash('sha256').update(bytes).digest('hex'));
    console.log('Matches tracked MP4 on this machine:', bytes.equals(await readFile('docs/history/stage-03/demo.mp4')));
    await page.keyboard.press('Escape');
    await page.getByRole('button', {name: 'Play', exact: true}).click();
    await page.waitForFunction(() => {
      const video = document.querySelector('video')!;
      return video.src.startsWith('blob:') && video.currentTime > 2 && !video.paused;
    });
  } finally { await browser.close(); }
});
