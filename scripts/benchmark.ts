import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {readConfig} from '../server/config.ts';
import {openPool} from '../server/db/pool.ts';
import {migrate} from '../server/db/migrate.ts';
import {fixture,plan} from '../server/creative/planner.ts';
import {createStoryboard} from '../server/projects/repository.ts';
import {changeScene} from '../server/projects/review.ts';
import {startRun} from '../server/jobs/production.ts';
import {runProductionStep} from '../server/jobs/produce.ts';
import {LocalStorage} from '../server/storage/local.ts';
import type {Project} from '../shared/projects.ts';
import type {Production} from '../shared/production.ts';
import {decodeHashes,inspectVideo} from '../rendering/verify.ts';
import {videoProfile} from '../shared/production.ts';

const label=process.argv[2]??'current';
assert.match(label,/^[a-z0-9-]+$/);
const output=join('.local','stage-11',label);
await mkdir(output,{recursive:true});
const url=readConfig({test:true}).databaseUrl;
const admin=openPool(url);
const schema='bench_'+randomUUID().replaceAll('-','');
const scoped=new URL(url);
scoped.searchParams.set('options','-c search_path='+schema);
const db=openPool(scoped.toString());
const root=await mkdtemp(join(tmpdir(),'veox-eval-'));
const storage=new LocalStorage(root);
const owner=randomUUID();
const input={source:'text' as const,prompt:'Explain the water cycle to children in 6 seconds. Blue and gold paper cutouts. No narration.'};
const startDate=new Date().toISOString();
const rounds=[];
async function measure(name:string,project:Project,previous?:Production){
  const cpu=process.cpuUsage();
  const started=performance.now();
  let run=await startRun(db,owner,project,{authorizeMotion:true,budgetUSD:0,mode:'autonomous'});
  const phases:Record<string,number>={};
  const controller=new AbortController();
  for(let step=0;run.state!=='complete'&&step<24;step++){
    const phase=run.phase;
    const begin=performance.now();
    const next=await runProductionStep(db,storage,controller.signal);
    assert.ok(next&&next.state!=='failed','Unexpected production failure in '+phase);
    phases[phase]=(phases[phase]??0)+Math.round(performance.now()-begin);
    run=next;
  }
  const elapsedMs=Math.round(performance.now()-started);
  const usage=process.cpuUsage(cpu);
  assert.ok(run.candidate&&run.state==='complete');
  const file=join(output,name+'.mp4');
  await writeFile(file,await storage.read(project.id,run.candidate,'mp4'));
  const checked=await inspectVideo(file,{...videoProfile,frames:run.total});
  const hashes=await decodeHashes(file);
  const reused=run.segments.map(s=>!!previous?.segments.some(old=>old.file.id===s.file.id));
  const hits=run.segments.reduce((n,s,i)=>n+(reused[i]?s.frames:0),0);
  const result={name,elapsedMs,phases,nodeCpuMs:Math.round((usage.user+usage.system)/1000),
    frames:run.total,rendered:run.total-hits,reusedFrames:hits,reused,bytes:checked.bytes,
    unique:new Set(hashes).size,sha256:run.candidate.sha256,segments:run.segments.map(s=>s.file.sha256),
    previews:run.clips.map(c=>c.image.sha256),sceneHashes:run.clips.map(c=>createHash('sha256')
      .update(hashes.slice(c.start,c.start+c.frames).join(',')).digest('hex'))};
  console.log(name,elapsedMs+' ms,',result.rendered+' captured,',hits+' reused,',Math.round(hits/run.total*100)+'% frame hits, $0 external');
  return {run,result};
}
let created=false;
try{
  assert.match((await admin.query('SELECT current_database() AS db')).rows[0].db,/_test$/);
  await admin.query('CREATE SCHEMA '+schema);created=true;
  await migrate(db);
  const spec=await plan(input,fixture);
  let project=await createStoryboard(db,owner,input,async()=>spec);
  assert.equal(project.scenes.length,3);
  const first=await measure('original',project);
  rounds.push(first.result);
  for(const i of [0,2]){
    project=await changeScene(db,storage,owner,project.id,project.scenes[i].id,
      {action:'approve',revision:project.revision,digest:first.run.clips[i].image.sha256});
  }
  const middle=project.creative!.storyboard.scenes[1];
  project=await changeScene(db,storage,owner,project.id,project.scenes[1].id,
    {action:'edit',revision:project.revision,scene:{...middle,title:'Clouds over the lake'}});
  for(const i of [0,2])assert.equal(project.scenes[i].spec.review?.status,'approved');
  const edit=await measure('edited',project,first.run);
  rounds.push(edit.result);
  const changed=edit.result.sceneHashes.map((h,i)=>h!==first.result.sceneHashes[i]);
  assert.deepEqual(changed,[false,true,false]);
  if(label!=='before'){
    assert.deepEqual(edit.result.reused,[true,false,true]);
    project=await changeScene(db,storage,owner,project.id,project.scenes[1].id,
      {action:'feedback',revision:project.revision,feedback:'Keep this version.'});
    const repeat=await measure('feedback',project,edit.run);
    assert.deepEqual(repeat.result.sceneHashes,edit.result.sceneHashes);
    assert.equal(repeat.result.rendered,0);
    rounds.push(repeat.result);
  }
  await writeFile(join(output,'results.json'),JSON.stringify({startDate,input,planner:spec.usage,changed,rounds},null,2)+'\n');
}finally{
  await db.end();
  try{if(created)await admin.query('DROP SCHEMA '+schema+' CASCADE');}
  finally{await admin.end();await rm(root,{recursive:true,force:true,maxRetries:3});}
}
