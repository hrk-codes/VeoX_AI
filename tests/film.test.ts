import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planFilm,retime} from '../server/creative/film.ts';
import {validateFilm} from '../rendering/film.ts';
import {directions} from '../shared/film.ts';
import {compileFilm} from '../rendering/template.ts';
import {fixture} from '../server/creative/planner.ts';

test('three directions create repeatable timed plans and distinct artwork',async()=>{
  for(const [prompt,kinds] of [
    [directions.moon,['orbit','phases','plot']],
    [directions.zest,['slice','can','fizz']],
    [directions.glow,['fly','valley','swarm']],
  ] as const){
    const film=await planFilm(prompt);
    validateFilm(film);
    assert.equal(film.frames,900);
    assert.deepEqual(film,await planFilm(prompt));
    assert.deepEqual(film.scenes.map(s=>s.frames),Array(5).fill(180));
    const layers=film.scenes.flatMap(s=>s.layers);
    for(const kind of kinds)assert.ok(layers.some(l=>l.kind===kind));
    const html=await compileFilm(film);
    assert.match(html,/connect-src 'none'/);
    assert.match(html,/data-duration="30"/);
  }
});

test('scene retiming preserves coverage and rounded totals',async()=>{
  const film=await planFilm('Show the moon in 12.1 seconds');
  assert.equal(film.frames,363);
  const newScene=retime(film.scenes[0],30);
  assert.equal(newScene.layers[0].end,30);
  assert.equal(film.scenes[0].frames,73);
  await assert.rejects(planFilm('1 second film'));
  await assert.rejects(planFilm('61 second film'));
});

test('a separate planner can supply storyboard layers without executing its output',async()=>{
  let called=false;
  const film=await planFilm('A 12 second film about the ocean in four scenes',{...fixture,async generate(prompt) {
    called=true;
    return fixture.generate(prompt);
  }});
  assert.ok(called);
  assert.equal(film.scenes.length,4);
  assert.equal(film.frames,360);
  assert.ok(film.scenes.every(scene=>scene.layers.some(l=>l.kind==='type')));
});

test('reject extra properties, unsafe text, invalid ranges, durations and graph data',async()=>{
  const film=await planFilm(directions.moon);
  assert.throws(()=>validateFilm({...film,script:'x'}));
  assert.throws(()=>validateFilm({...film,frames:901}));
  for(const patch of [{text:'</script>'},{kind:'unknown'},{start:180},{end:181},{end:0},
    {color:'url(x)'},{to:{x:2}},{kind:'plot',values:[0,500]}]){
    const bad=structuredClone(film);
    Object.assign(bad.scenes[0].layers[0],patch);
    assert.throws(()=>validateFilm(bad));
  }
});
