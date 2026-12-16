import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import type {Browser, BrowserContext, Page} from 'playwright-core';
import {chromium} from 'playwright-core';
import {privateDocument} from './template.ts';
import {browserPath, minimalEnvironment} from './tools.ts';

export async function launchRenderBrowser(scratch: string, webgl=false) {
  return chromium.launch({
    executablePath: browserPath(), chromiumSandbox: true, headless: true,
    env: minimalEnvironment(scratch),
    args: [
      '--disable-background-networking',
      ...(webgl?[]:['--disable-gpu']),
      '--disable-lcd-text',
      '--force-color-profile=srgb',
      '--host-resolver-rules=MAP * ~NOTFOUND',
      '--proxy-server=http://127.0.0.1:1',
      '--proxy-bypass-list=<-loopback>',
      '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
    ],
    timeout: 15000,
  });
}

export async function isolatedContext(browser: Browser, width: number, height: number) {
  const context = await browser.newContext({
    viewport: {width, height}, deviceScaleFactor: 1, serviceWorkers: 'block',
    offline: true, acceptDownloads: false,
  });
  await context.route('**/*', route => route.abort('blockedbyclient'));
  await context.routeWebSocket('**/*', route => route.close());
  return context;
}

export async function loadDocument(context: BrowserContext, html: string) {
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const ticket = randomUUID();
  const shell = 'https://shell.veox-render.invalid/' + ticket;
  const content = 'https://content.veox-render.invalid/' + ticket;
  await page.route(shell, route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><body style="margin:0;overflow:hidden">' +
      '<iframe title="Isolated render" name="render" sandbox="allow-scripts" src="' + content + '" ' +
      'style="display:block;border:0;width:100vw;height:100vh"></iframe></body>',
  }), {times: 1});
  await page.route(content, route => route.fulfill({
    headers: {'content-type': 'text/html; charset=utf-8', 'content-security-policy': 'sandbox allow-scripts'},
    body: html,
  }), {times: 1});
  await page.goto(shell, {waitUntil: 'load'});
  const entry = page.locator('iframe[name=render]');
  return {page, entry};
}

function readFrame(page: Page) {
  const frame = page.frame({name: 'render'});
  if (!frame) throw new Error('Isolated frame is unavailable.');
  return frame;
}

export async function assertIsolation(context: BrowserContext, scratch: string) {
  const canaryPath = join(scratch, 'private-canary.txt');
  await writeFile(canaryPath, 'render-isolation-canary', {flag: 'wx'});
  let requests = 0;
  const canary = createServer((_req, response) => {
    requests++;
    response.end('unexpected network access');
  });
  await new Promise<void>((resolve, reject) => {
    canary.once('error', reject);
    canary.listen(0, '127.0.0.1', resolve);
  });
  const address = canary.address();
  assert.ok(address && typeof address !== 'string');
  const endpoints = [
    'http://127.0.0.1:' + address.port + '/canary',
    'https://veox-render-probe.invalid/canary',
    pathToFileURL(canaryPath).href,
  ];
  const script = `
    (async () => {
      const blocked = action => { try { action(); return false; } catch { return true; } };
      const attempts = await Promise.all(${JSON.stringify(endpoints)}.map(async endpoint => {
        try { await fetch(endpoint, {mode: 'no-cors'}); return false; } catch { return true; }
      }));
      document.querySelector('output').textContent = JSON.stringify({
        opaque: window.origin === 'null',
        parent: blocked(() => parent.document.body),
        cookie: blocked(() => document.cookie),
        storage: blocked(() => localStorage.length),
        node: typeof process === 'undefined' && typeof require === 'undefined',
        attempts
      });
    })();`;
  try {
    const {page, entry} = await loadDocument(context, privateDocument([script], '<output></output>'));
    try {
      await entry.contentFrame().locator('output').filter({hasText: /opaque/}).waitFor();
      const observed = JSON.parse(await readFrame(page).locator('output').innerText());
      assert.deepEqual(observed, {
        opaque: true, parent: true, cookie: true, storage: true, node: true, attempts: [true, true, true],
      });
      assert.equal(requests, 0, 'The host loopback canary received a request.');
      return ['opaque browser origin', 'parent DOM denied', 'cookies and storage denied',
        'no Node or OS environment API', 'host file denied', 'loopback and outbound fetch denied'];
    } finally {
      await page.close();
    }
  } finally {
    await new Promise<void>(resolve => canary.close(() => resolve()));
  }
}
