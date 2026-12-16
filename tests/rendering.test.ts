import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {parseComposition} from '../rendering/composition.ts';
import {compileHyperFrames, privateDocument} from '../rendering/template.ts';

const input = JSON.parse(await readFile(new URL('../rendering/fixtures/stage-03.json', import.meta.url), 'utf8'));
const fixture = () => structuredClone(input);

test('Windows script line endings match the browser CSP hash and preserve literal escapes', () => {
  const source = 'const label = "\\r\\n";\r\nwindow.ready = true;\r';
  const parsed = 'const label = "\\r\\n";\nwindow.ready = true;\n';
  const html = privateDocument([source], '');
  const digest = createHash('sha256').update(parsed).digest('base64');
  assert.ok(html.includes("script-src 'sha256-" + digest + "';"));
  assert.ok(html.includes('<script>' + parsed + '</script>'));
});

test('the Stage 03 fixture describes a continuous 10-second composition', () => {
  const parsed = parseComposition(fixture());
  assert.equal(parsed.frames / parsed.fps, 10);
  assert.equal(parsed.width, 1920);
  assert.equal(parsed.height, 1080);
  assert.deepEqual(parsed.scenes.map(({startFrame, endFrame}) => [startFrame, endFrame]), [[0, 102], [102, 201], [201, 300]]);
});

test('missing, overlapping or unsupported timing fails before opening a browser', () => {
  const bad = fixture();
  bad.scenes[1].startFrame = 101;
  assert.throws(() => parseComposition(bad), /continuous timeline/);
  assert.throws(() => parseComposition({...fixture(), width: 1919}), /16:9 canvas/);
  assert.throws(() => parseComposition({...fixture(), frames: 301}), /composition boundary/);
});

test('the composition schema rejects executable fields and markup', () => {
  assert.throws(() => parseComposition({...fixture(), script: 'window.location = "/"'}), /Unexpected composition fields/);
  const bad = fixture();
  bad.scenes[0].title = '<script>console.log(1)</script>';
  assert.throws(() => parseComposition(bad), /plain text/);
  bad.scenes[0].title = 'Hello';
  bad.scenes[0].style = 'http://example.invalid';
  assert.throws(() => parseComposition(bad), /Unknown scene style/);
});

test('the adapter compiles local text and exact script hashes with outbound requests denied', async () => {
  const spec = fixture();
  spec.scenes[0].caption = 'Motion & typography';
  const html = await compileHyperFrames(parseComposition(spec));
  assert.match(html, /Motion & typography/);
  assert.match(html, /data-composition-id="veox-stage-03"/);
  assert.match(html, /data-duration="10"/);
  assert.match(html, /connect-src 'none'/);
  const hashes = html.slice(0, html.indexOf('</head>')).match(/sha256-[A-Za-z0-9+/]+=/g);
  assert.equal(hashes?.length, 2);
});
