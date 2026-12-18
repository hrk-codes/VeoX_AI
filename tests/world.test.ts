import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planWorld} from '../server/creative/world.ts';
import {worldDirections} from '../shared/world.ts';
import {validateFilm} from '../rendering/film.ts';
import {compileFilm} from '../rendering/template.ts';
import {planFilm} from '../server/creative/film.ts';
import {directions} from '../shared/film.ts';

test('product and landscape plans have continuous timing, true depth and independent title layers',()=>{
  for(const text of Object.values(worldDirections)){
    const film=planWorld(text);
    assert.deepEqual(film,planWorld(text));
    assert.equal(film.frames,360);
    for(const s of film.scenes){
      assert.ok(s.world);
      assert.ok(s.layers.some(l=>l.kind==='type'));
      const keys=s.world.camera.keys;
      assert.notDeepEqual(keys[0].eye,keys.at(-1)!.eye);
    }
  }
  const path=planWorld(worldDirections.journey).scenes[0].world!;
  assert.equal(path.objects.length,17);
  assert.ok(path.camera.keys[0].eye[2]>path.camera.keys.at(-1)!.eye[2]+30);
});

test('direction controls material, timing, shape, lighting and camera position',()=>{
  const film=planWorld('A 7.1 second smooth blue metallic torus, dim light, static camera');
  assert.equal(film.frames,213);
  const w=film.scenes[0].world!;
  assert.equal(w.objects[0].geometry.kind,'torus');
  assert.equal(w.objects[0].material.color,'#1961AB');
  assert.equal(w.objects[0].material.texture,'plain');
  assert.equal(w.objects[0].material.metalness,.88);
  assert.equal(w.lights.power,1.7);
  assert.deepEqual(w.camera.keys[0].eye,w.camera.keys[1].eye);
  assert.throws(()=>planWorld('A 31 second camera orbit'));
  assert.throws(()=>planWorld('A forest'));
});

test('invalid geometry, scripts, unbounded textures, lighting, camera and unordered keys are rejected',()=>{
  for(const patch of [
    {geometry:{kind:'script',size:[1,1,1]}},{script:'execute()'},{keys:[]},
    {geometry:{kind:'sphere',size:[0,1,1]}},
  ]){
    const film=planWorld(worldDirections.product);
    Object.assign(film.scenes[0].world!.objects[0],patch);
    assert.throws(()=>validateFilm(film));
  }
  for(const key of ['camera','asset','lighting','order','duplicate']){
    const film=planWorld(worldDirections.journey),w=film.scenes[0].world!;
    if(key==='camera')w.camera.keys[0].eye=w.camera.keys[0].target;
    if(key==='asset')Object.assign(w.objects[0].material,{texture:'https://invalid/'});
    if(key==='lighting')w.lights.power=1e6;
    if(key==='order')w.camera.keys[1].at=0;
    if(key==='duplicate')w.objects[1].name=w.objects[0].name;
    assert.throws(()=>validateFilm(film));
  }
});

test('trusted local bundle is used only for 3D and the sandbox stays offline',async()=>{
  const two=await compileFilm(await planFilm(directions.moon));
  const three=await compileFilm(planWorld(worldDirections.product));
  assert.ok(!two.includes('VeoXWorld.createStage('));
  assert.ok(three.includes('VeoXWorld.createStage(canvas.width,canvas.height)'));
  assert.match(three,/connect-src 'none'/);
  assert.doesNotMatch(three,/<script\s+src=/);
});
