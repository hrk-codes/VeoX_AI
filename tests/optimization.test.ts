import {test} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {segmentKey} from '../rendering/cache.ts';
import {planFilm} from '../server/creative/film.ts';
import {silentBase} from '../server/media/base.ts';
import {retime} from '../server/creative/film.ts';
import type {Clip} from '../shared/production.ts';

test('local pixels depend on image, clock, motion and renderer, independent of timeline position',()=>{
  const a:Clip={start:0,frames:300,title:'Opening',sceneId:'scene',effect:'rise',image:{id:'x',sha256:'a',size_bytes:100}};
  const key=segmentKey('v1',a,0,240,true);
  assert.equal(key,segmentKey('v1',{...a,start:90,frames:400},0,240,true));
  for(const other of [segmentKey('v2',a,0,240,true),segmentKey('v1',a,240,60,true),
    segmentKey('v1',a,0,240,false),segmentKey('v1',a,0,60,true),
    segmentKey('v1',{...a,image:{...a.image,sha256:'b'}},0,240,true),
    segmentKey('v1',{...a,effect:'rain'},0,240,true)])assert.notEqual(key,other);
});

test('film cache checks digests and replaces the last master after damage or visual changes',{timeout:120000},async()=>{
  const dir=await mkdtemp(join(tmpdir(),'veox-base-'));
  const signal=new AbortController().signal;
  try{
    const film=await planFilm('A 5 second firefly story');
    film.scenes=[retime(film.scenes[0],30)];
    film.frames=30;
    const file=join(dir,'target.mp4');
    const measure=async()=>{
      const start=performance.now();
      const hit=await silentBase(film,file,signal,dir);
      console.log(hit?'reuse':'capture',Math.round(performance.now()-start),'ms');
      return hit;
    };
    assert.equal(await measure(),false);
    const bytes=await readFile(file);
    await rm(file);
    assert.equal(await measure(),true);
    assert.deepEqual(await readFile(file),bytes);
    const cached=join(dir,'last-film.bin');
    const corrupt=await readFile(cached);
    corrupt[150]^=1;
    await writeFile(cached,corrupt);
    assert.equal(await measure(),false);
    film.scenes[0].background='#335577';
    assert.equal(await measure(),false);
  }finally{await rm(dir,{recursive:true,force:true,maxRetries:3});}
});
