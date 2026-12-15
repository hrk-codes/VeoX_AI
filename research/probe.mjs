// Stage 01 only. Exercise upstream helpers, without starting a browser or renderer.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {resolveFrameWindow, assertRangeSupported} from '../.research/sources/hyperframes/packages/producer/src/services/render/frameWindow.ts';
import {DefaultLoadingManager} from '../.research/sources/three.js/src/loaders/LoadingManager.js';

const fps = {num: 30, den: 1};
const range = resolveFrameWindow({startSeconds: 3, endSeconds: 7}, fps, 300);
assert.deepEqual(range, {startFrame: 90, endFrame: 210});
assert.equal(resolveFrameWindow({startSeconds: 9, endSeconds: 12}, fps, 300).endFrame, 300);
assert.throws(() => resolveFrameWindow({startSeconds: 10}, fps, 300), /holds no frame/);
for (const route of ['sdr_disk', 'hdr_layered']) assertRangeSupported(range, route);
for (const route of ['sdr_streaming', 'sdr_segmented']) {
  assert.throws(() => assertRangeSupported(range, route), /whole film only/);
}
console.log('PASS HyperFrames [3,7)s -> [90,210), 120 frames. End clamp and empty range checked.');
console.log('PASS Range allowed on sdr_disk, hdr_layered. Rejected on sdr_streaming, sdr_segmented.');

// Resolve the four unbuilt TS imports just as source files, without a bundler.
const aliases = new Map([['./seek-dispatch','./seek-dispatch.ts'], ['../wallClock','../wallClock.ts'],
  ['../diagnostics','../diagnostics.ts'], ['./globals.js','./globals.ts']]);
const hooks = registerHooks({resolve(specifier, context, next) {
  return next(aliases.get(specifier) ?? specifier, context);
}});
const {createThreeAdapter} = await import('../.research/sources/hyperframes/packages/core/src/runtime/adapters/three.ts');
hooks.deregister();

// The audit sends the exact r187 module from git show on stdin. It has no imports.
const source = readFileSync(0);
const release = await import('data:text/javascript;base64,' + source.toString('base64'));
for (const [revision, manager] of [['188dev', DefaultLoadingManager], ['187', release.DefaultLoadingManager]]) {
  globalThis.window = {THREE: {DefaultLoadingManager: manager}};
  let pending = false;
  manager.onStart = (url, done, total) => { pending = done < total; };
  manager.onLoad = () => { pending = false; };
  const adapter = createThreeAdapter();
  adapter.discover();
  manager.itemStart('local-fixture');
  assert.equal(pending, true);
  assert.equal(manager.itemsLoaded, undefined);
  assert.equal(manager.itemsTotal, undefined);
  assert.equal(adapter.getReadyPromise(), null);
  manager.itemEnd('local-fixture');
  assert.equal(pending, false);
  console.log('OBSERVED Three r' + revision + ': item pending, counters undefined, HyperFrames readiness promise null.');
}
delete globalThis.window;
