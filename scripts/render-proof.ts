import assert from 'node:assert/strict';
import {mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {parseComposition} from '../rendering/composition.ts';
import {HyperFramesRenderer} from '../rendering/hyperframes.ts';
import {compareRepeat, decodeHashes, inspectVideo, makeContactSheet, verifyPlayback} from '../rendering/verify.ts';

const [mode = 'once', destination = '.local/stage-03'] = process.argv.slice(2);
if (mode !== 'once' && mode !== 'repeat') throw new Error('Use render-proof.ts once|repeat [output directory].');
const folder = resolve(destination);
const spec = parseComposition(JSON.parse(await readFile(new URL('../rendering/fixtures/stage-03.json', import.meta.url), 'utf8')));
await mkdir(folder, {recursive: true});
const output = join(folder, 'veox-stage-03.mp4');
const renderer = new HyperFramesRenderer();
const started = new Date();
const first = await renderer.render(spec, output);
const inspection = await inspectVideo(output, spec);
const firstHashes = await decodeHashes(output);
assert.equal(firstHashes.length, spec.frames);
const distinctFrames = new Set(firstHashes).size;
assert.ok(distinctFrames >= spec.frames * 0.9, 'Too many identical frames for this moving composition.');
const contactSheet = join(folder, 'scene-contact-sheet.png');
await makeContactSheet(output, contactSheet);

const playbackScratch = await mkdtemp(join(tmpdir(), 'veox-playback-'));
const playback = await (async () => {
  try {
    return await verifyPlayback(output, playbackScratch, spec);
  } finally {
    await rm(playbackScratch, {recursive: true, force: true, maxRetries: 2});
  }
})();

let repeat;
if (mode === 'repeat') {
  const tmp = await mkdtemp(join(folder, '.repeat-'));
  try {
    const second = await renderer.render(spec, join(tmp, 'second.mp4'));
    const secondHashes = await decodeHashes(second.output);
    const equalFrames = secondHashes.filter((hash, index) => hash === firstHashes[index]).length;
    assert.equal(secondHashes.length, firstHashes.length);
    const {output: _temporary, ...secondStats} = second;
    const comparison = equalFrames === spec.frames ? undefined : await compareRepeat(output, second.output, spec.frames);
    repeat = {equalFrames, comparedFrames: spec.frames, comparison, ...secondStats};
    console.log('Repeat decode: ' + equalFrames + '/' + spec.frames + ' identical frame hashes');
    console.log('Lossless capture hashes match: ' + String(first.captureSha256 === second.captureSha256));
    if (comparison) console.log('Repeat comparison: ' + JSON.stringify(comparison));
  } finally {
    await rm(tmp, {recursive: true, force: true, maxRetries: 2});
  }
}
const {output: _workingPath, ...renderStats} = first;
const evidence = {started, node: process.version, runtime: '@hyperframes/core@0.10.45',
  inspection, playback, distinctFrames, render: renderStats, repeat};
await writeFile(join(folder, 'verification.json'), JSON.stringify(evidence, null, 2) + '\n');
assert.ok(!repeat?.comparison || repeat.comparison.pass, 'Repeated render failed the visual comparison.');
console.log('Verified ' + inspection.width + '×' + inspection.height + ', ' + inspection.fps + ' fps, ' +
  inspection.decodedFrames + ' decoded frames, ' + inspection.durationSeconds + ' seconds, ' + inspection.codec);
console.log('Full FFmpeg decode and Chrome playback passed.');
console.log('Video: ' + output);
