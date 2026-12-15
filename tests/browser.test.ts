import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir, readFile} from 'node:fs/promises';
import {dirname} from 'node:path';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {readConfig} from '../server/config.ts';
import type {Project} from '../shared/projects.ts';

test('Chrome creates, reopens, downloads and deletes a project through the local UI', {timeout: 45000}, async () => {
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ?? [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ].find(candidate => existsSync(candidate));
  const browser = await chromium.launch({headless: true, executablePath, chromiumSandbox: true});
  const origin = readConfig().origin;
  const context = await browser.newContext({viewport: {width: 1440, height: 880}, acceptDownloads: true});
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const name = 'Atlas title sequence';
  let projectId: string | undefined;
  try {
    await page.goto(origin, {waitUntil: 'networkidle'});
    await page.getByRole('heading', {name: 'No projects yet'}).waitFor();
    await page.getByText('Worker online', {exact: true}).waitFor();
    await page.getByRole('button', {name: 'New project'}).click();
    await page.getByLabel('Project name').fill(name);
    await page.getByLabel('Opening scene', {exact: true}).fill('Opening typography');
    const saved = page.waitForResponse(response => response.url().endsWith('/api/projects') && response.request().method() === 'POST');
    await page.getByRole('button', {name: 'Create project', exact: true}).click();
    const result = await saved;
    assert.equal(result.status(), 201);
    projectId = ((await result.json()) as Project).id;

    const heading = page.getByRole('heading', {name, exact: true});
    await heading.waitFor();
    await page.getByText('Opening typography', {exact: true}).waitFor();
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

    await page.setViewportSize({width: 390, height: 844});
    await page.getByRole('button', {name: 'Delete project'}).click();
    const dialog = page.getByRole('dialog', {name: 'Delete project?'});
    await dialog.waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await dialog.getByRole('button', {name: 'Cancel'}).click();
    await heading.waitFor();
    await page.getByRole('button', {name: 'Delete project'}).click();
    await dialog.getByRole('button', {name: 'Delete project'}).click();
    await page.getByRole('heading', {name: 'No projects yet'}).waitFor();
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
