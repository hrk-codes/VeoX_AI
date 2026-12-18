import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {access, mkdir, mkdtemp, rm, writeFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {after, before, beforeEach, test} from 'node:test';
import {setTimeout as delay} from 'node:timers/promises';
import type {Pool} from 'pg';
import {buildApp} from '../server/api/app.ts';
import {readConfig, rootDir} from '../server/config.ts';
import {migrate} from '../server/db/migrate.ts';
import {openPool} from '../server/db/pool.ts';
import {claimJob, finishJob, heartbeat, runNextJob} from '../server/jobs/queue.ts';
import {fixture,plan} from '../server/creative/planner.ts';
import {createStoryboard} from '../server/projects/repository.ts';
import {runProductionStep} from '../server/jobs/produce.ts';
import type {Production,ProductionView} from '../shared/production.ts';
import {LocalStorage} from '../server/storage/local.ts';
import type {Project} from '../shared/projects.ts';

const schema = 'stage2_' + randomUUID().replaceAll('-', '');
const config = {...readConfig({test: true}), logLevel: 'silent'};
const admin = openPool(config.databaseUrl);
const scopedUrl = new URL(config.databaseUrl);
scopedUrl.searchParams.set('options', '-c search_path=' + schema);
const url = scopedUrl.toString();
const db = openPool(url);
let app: ReturnType<typeof buildApp>;
let directory: string;
let storage: LocalStorage;
let schemaCreated = false;

const input = {name: 'Atlas Intro', sceneName: 'Opening shot', frames: 90};
const mutation = {'x-veox-request': '1'};
const health = async () => (await app.inject('/api/health')).json();

async function register(){
  const response=await app.inject({method:'POST',url:'/api/register',headers:mutation,
    payload:{email:randomUUID()+'@example.test',name:'Tester',password:randomUUID()}});
  assert.equal(response.statusCode,201,response.body);
  const header=String(response.headers['set-cookie']);
  assert.match(header,/HttpOnly; SameSite=Strict/);
  return header.split(';')[0];
}
async function create(cookie?: string) {
  cookie??=await register();
  const response = await app.inject({
    method: 'POST', url: '/api/projects', headers: {...mutation, ...(cookie ? {cookie} : {})}, payload: input,
  });
  assert.equal(response.statusCode, 201, response.body);
  return {project: response.json<Project>(),cookie};
}

async function count(table: 'projects' | 'jobs' | 'assets' | 'scene_revisions', projectId?: string) {
  const rows = await db.query<{total: number}>(projectId ?
    'SELECT count(*)::int AS total FROM ' + table + ' WHERE project_id = $1' :
    'SELECT count(*)::int AS total FROM ' + table, projectId ? [projectId] : []);
  return rows.rows[0].total;
}

before(async () => {
  const name = await admin.query<{name: string}>('SELECT current_database() AS name');
  assert.match(name.rows[0].name, /_test$/);
  await admin.query('CREATE SCHEMA ' + schema);
  schemaCreated = true;
  assert.deepEqual(await migrate(db), ['001_foundation.sql', '002_creative.sql', '003_previews.sql', '004_production.sql','005_accounts.sql','006_director.sql','007_pilot_music.sql']);
  directory = await mkdtemp(join(tmpdir(), 'veox-stage2-'));
  storage = new LocalStorage(join(directory, 'assets'));
  app = buildApp(config, db, storage);
});

beforeEach(async () => {
  // Only tables in the unique disposable test schema are visible here.
  await db.query('TRUNCATE projects CASCADE');
  await db.query('TRUNCATE worker_heartbeat');
});

after(async () => {
  await app?.close();
  await db.end();
  try {
    if (schemaCreated) await admin.query('DROP SCHEMA ' + schema + ' CASCADE');
  } finally {
    await admin.end();
    if (directory) await rm(directory, {recursive: true, force: true});
  }
});

test('study renderer rejects missing headers, other origins and custom inputs before launch', async () => {
  const url = '/api/study/render';
  assert.equal((await app.inject({method: 'POST', url})).statusCode, 403);
  assert.equal((await app.inject({method: 'POST', url, headers: {...mutation, origin: 'https://example.com'}})).statusCode, 403);
  assert.equal((await app.inject({method: 'POST', url, headers: {...mutation,cookie:await register()}, payload: {title: 'override'}})).statusCode, 400);
  assert.equal((await app.inject({method: 'POST', url: url + '?file=test', headers: {...mutation,cookie:await register()}})).statusCode, 400);
});

test('migrations are repeatable and health detects a fresh or stale worker', async () => {
  assert.deepEqual(await migrate(db), []);
  assert.deepEqual(await health(), {database: 'online', worker: 'offline'});
  await heartbeat(db, randomUUID());
  assert.deepEqual(await health(), {database: 'online', worker: 'online'});
  await db.query("UPDATE worker_heartbeat SET seen_at = now() - interval '16 seconds'");
  assert.deepEqual(await health(), {database: 'online', worker: 'offline'});
});

test('project and scene survive reconnect, manifest is verified, and deletion removes files and rows', async () => {
  const {project, cookie} = await create();
  assert.equal(project.revision, 1);
  assert.deepEqual(project.fps, {num: 30, den: 1});
  assert.equal(project.scenes[0].name, input.sceneName);
  assert.equal(project.scenes[0].frameCount, input.frames);
  assert.equal(project.manifest.status, 'queued');
  const path = '/api/projects/' + project.id;
  assert.equal((await app.inject({url: path + '/manifest', headers: {cookie}})).statusCode, 404);

  const reopenedPool = openPool(url);
  const reopened = buildApp(config, reopenedPool, storage);
  try {
    const retrieved = await reopened.inject({url: path, headers: {cookie}});
    assert.equal(retrieved.statusCode, 200);
    assert.deepEqual(retrieved.json(), project);
  } finally {
    await reopened.close();
    await reopenedPool.end();
  }

  assert.equal((await runNextJob(db, storage))?.outcome, 'succeeded');
  const updated = (await app.inject({url: path, headers: {cookie}})).json<Project>();
  const file = join(directory, 'assets', project.id, updated.manifest.assetId + '.json');
  await access(file);
  const result = await app.inject({url: path + '/manifest', headers: {cookie}});
  assert.equal(result.statusCode, 200);
  assert.equal(result.json().scenes[0].frameCount, 90);
  assert.match(String(result.headers['content-disposition']), /attachment/);

  const deleted = await app.inject({method: 'DELETE', url: path, headers: {...mutation, cookie}});
  assert.equal(deleted.statusCode, 204);
  assert.equal((await app.inject({url: path, headers: {cookie}})).statusCode, 404);
  assert.equal((await app.inject({url: path + '/manifest', headers: {cookie}})).statusCode, 404);
  assert.equal((await runNextJob(db, storage))?.kind, 'delete_assets');
  assert.equal(await count('projects'), 0);
  assert.equal(await count('scene_revisions'), 0);
  assert.equal(await count('assets'), 0);
  await assert.rejects(access(file), {code: 'ENOENT'});
});

test('a new API process retrieves the project written before restart', {timeout: 12000}, async () => {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const port = address.port;
  server.close();
  await once(server, 'close');

  const origin = 'http://127.0.0.1:' + port;
  async function runServer() {
    const child = spawn(process.execPath, [join(rootDir, 'server/api/start.ts')], {
      cwd: rootDir, stdio: 'ignore', windowsHide: true,
      env: {...process.env, DATABASE_URL: url, API_PORT: String(port), LOG_LEVEL: 'silent'},
    });
    const exited = once(child, 'exit');
    const stop = async () => {
      if (child.exitCode === null && child.signalCode === null) child.kill();
      await exited;
    };
    try {
      await Promise.race([once(child, 'spawn'), exited]);
      for (let attempt = 0; attempt < 36; attempt++) {
        if (child.exitCode !== null || child.signalCode !== null) break;
        const ready = await fetch(origin + '/api/health', {signal: AbortSignal.timeout(250)}).catch(() => null);
        if (ready?.ok) return {stop};
        await delay(75);
      }
      throw new Error('The isolated API did not start.');
    } catch (error) {
      await stop().catch(() => undefined);
      throw error;
    }
  }

  const first = await runServer();
  const saved = await (async () => {
    try {
      const cookie=await register();
      const response = await fetch(origin + '/api/projects', {
        method: 'POST', headers: {...mutation,cookie, 'content-type': 'application/json'}, body: JSON.stringify(input),
      });
      assert.equal(response.status, 201);
      return {cookie, project: await response.json() as Project};
    } finally {
      await first.stop();
    }
  })();

  const second = await runServer();
  try {
    const path = origin + '/api/projects/' + saved.project.id;
    const headers = {...mutation, cookie: saved.cookie};
    const retrieved = await fetch(path, {headers});
    assert.equal(retrieved.status, 200);
    assert.deepEqual(await retrieved.json(), saved.project);
    assert.equal((await fetch(path, {method: 'DELETE', headers})).status, 204);
    assert.equal((await fetch(path, {headers})).status, 404);
    assert.equal((await runNextJob(db, storage))?.kind, 'delete_assets');
  } finally {
    await second.stop();
  }
});

test('invalid project data and cross-origin mutations are blocked before writes', async () => {
  const cookie=await register();
  for (const invalid of [
    {...input, name: '  '}, {...input, frames: 0}, {...input, frames: '90'},
    {...input, frames: 2.5}, {...input, ownerId: randomUUID()},
  ]) {
    const result = await app.inject({method: 'POST', url: '/api/projects', headers: {...mutation,cookie}, payload: invalid});
    assert.equal(result.statusCode, 400, result.body);
  }
  for (const headers of [{}, {...mutation, origin: 'http://127.0.0.1:5174'}]) {
    const result = await app.inject({method: 'POST', url: '/api/projects', headers, payload: input});
    assert.equal(result.statusCode, 403);
  }
  assert.equal(await count('projects'), 0);
});

test('separate browser identities cannot read, list, download or delete another project', async () => {
  const first = await create();
  const second = await create();
  await runNextJob(db, storage);
  await runNextJob(db, storage);
  const path = '/api/projects/' + first.project.id;
  const tampered = first.cookie.slice(0, -1) + (first.cookie.endsWith('a') ? 'b' : 'a');
  assert.equal((await app.inject({url:path,headers:{cookie:tampered}})).statusCode,401);
  for (const cookie of [second.cookie]) {
    const output = await app.inject({url: path, headers: {cookie}});
    assert.equal(output.statusCode, 404);
    const listing = await app.inject({url: '/api/projects', headers: {cookie}});
    assert.equal(listing.json<Project[]>().some(project => project.id === first.project.id), false);
    const downloaded = await app.inject({url: path + '/manifest', headers: {cookie}});
    assert.equal(downloaded.statusCode, 404);
    const deleted = await app.inject({method: 'DELETE', url: path, headers: {...mutation, cookie}});
    assert.equal(deleted.statusCode, 404);
  }
  assert.equal((await app.inject({url: path, headers: {cookie: first.cookie}})).statusCode, 200);
});

test('only one worker can claim a job and an expired lease cannot publish after reassignment', async () => {
  await create();
  const claims = (await Promise.all([claimJob(db), claimJob(db)])).filter(claim => claim !== null);
  assert.equal(claims.length, 1);
  const original = claims[0];
  await db.query("UPDATE jobs SET lease_until = now() - interval '1 second' WHERE id = $1", [original.id]);
  const recovered = await claimJob(db);
  assert.ok(recovered);
  assert.equal(recovered.id, original.id);
  assert.equal(recovered.attempts, 2);
  assert.equal(await finishJob(db, storage, original), false);
  assert.equal(await finishJob(db, storage, recovered), true);
  assert.equal(await count('assets'), 1);
});

test('a real storage failure rolls back publication and retries after backoff', async () => {
  const {project} = await create();
  const obstruction = join(directory, 'blocked');
  await writeFile(obstruction, 'not a directory', {flag: 'wx'});
  assert.equal((await runNextJob(db, new LocalStorage(obstruction)))?.outcome, 'retry');
  assert.equal(await count('assets'), 0);
  assert.equal(await runNextJob(db, storage), null);
  await db.query('UPDATE jobs SET available_at = now() WHERE project_id = $1', [project.id]);
  const recovered = await runNextJob(db, storage);
  assert.equal(recovered?.outcome, 'succeeded');
  assert.equal(recovered?.attempts, 2);
  assert.equal(await count('assets'), 1);
});

test('persistently failing jobs stop after three tries and leave no published asset', async () => {
  const {project} = await create();
  const obstruction = join(directory, 'still-blocked');
  await writeFile(obstruction, 'not a directory', {flag: 'wx'});
  const blocked = new LocalStorage(obstruction);
  for (const outcome of ['retry', 'retry', 'failed']) {
    const result = await runNextJob(db, blocked);
    assert.equal(result?.outcome, outcome);
    await db.query('UPDATE jobs SET available_at = now() WHERE project_id = $1', [project.id]);
  }
  assert.equal(await runNextJob(db, storage), null);
  assert.equal(await count('assets'), 0);
});

test('deleting with a live lease cancels publication and cleans the domain records', async () => {
  const {project, cookie} = await create();
  const job = await claimJob(db);
  assert.ok(job);
  const result = await app.inject({
    method: 'DELETE', url: '/api/projects/' + project.id, headers: {...mutation, cookie},
  });
  assert.equal(result.statusCode, 204);
  assert.equal(await finishJob(db, storage, job), false);
  assert.equal(await count('assets'), 0);
  assert.equal(await count('jobs', project.id), 2);
  assert.equal((await runNextJob(db, storage))?.outcome, 'succeeded');
  assert.equal(await count('jobs', project.id), 0);
});

test('a changed manifest fails integrity checks', async () => {
  const {project, cookie} = await create();
  await runNextJob(db, storage);
  const {rows: [asset]} = await db.query<{id: string}>('SELECT id FROM assets');
  await mkdir(join(directory, 'assets', project.id), {recursive: true});
  await writeFile(join(directory, 'assets', project.id, asset.id + '.json'), 'changed');
  const response = await app.inject({url: '/api/projects/' + project.id + '/manifest', headers: {cookie}});
  assert.equal(response.statusCode, 500);
  assert.deepEqual(response.json(), {error: 'The request could not be completed.'});
});
test('creative request persists a new owned plan and verified manifest, then deletes both', async () => {
  const before = await create();
  await runNextJob(db,storage);
  const instruction = {prompt:'Explain the water cycle in 15 seconds for children.', source:'voice'};
  const created = await app.inject({method:'POST',url:'/api/storyboards',headers:{...mutation,cookie:before.cookie},payload:instruction});
  assert.equal(created.statusCode,201,created.body);
  const project = created.json<Project>();
  const path = '/api/projects/' + project.id;
  assert.notEqual(project.id,before.project.id);
  assert.deepEqual(project.creative?.instruction,instruction);
  assert.equal(project.creative?.usage.inputTokens,0);
  assert.deepEqual(project.scenes.map(s => [s.startFrame,s.frameCount]), [[0,150],[150,150],[300,150]]);
  assert.equal(await count('scene_revisions',before.project.id),1);
  assert.equal((await runNextJob(db,storage))?.outcome,'succeeded');
  const reopened = buildApp(config,db,storage);
  try {
    const headers = {cookie:before.cookie};
    const read = (await reopened.inject({url:path,headers})).json<Project>();
    assert.deepEqual(read.creative,project.creative);
    const manifest = (await reopened.inject({url:path+'/manifest',headers})).json();
    assert.deepEqual(manifest.creative,project.creative);
    assert.equal((await reopened.inject({url:path})).statusCode,401);
    assert.equal((await reopened.inject({url:path+'/manifest'})).statusCode,401);
    assert.equal((await reopened.inject({method:'DELETE',url:path,headers:{...headers,...mutation}})).statusCode,204);
    await runNextJob(db,storage);
    assert.equal(await count('scene_revisions',project.id),0);
    assert.equal((await reopened.inject({url:path,headers})).statusCode,404);
  } finally { await reopened.close(); }
});

test('review preserves scene identities, checks ownership and rejects stale, invalid and unpreviewed decisions', async () => {
  const {cookie} = await create();
  const headers = {...mutation,cookie};
  const board = (await app.inject({method:'POST',url:'/api/storyboards',headers,
    payload:{source:'text',prompt:'Explain the water cycle in 15 seconds.'}})).json<Project>();
  const path = '/api/projects/'+board.id;
  const url = path+'/scenes/'+board.scenes[1].id;
  const scene = {...board.creative!.storyboard.scenes[1], durationFrames:180};
  const edit = {action:'edit',scene,revision:1};
  const send = (payload:object) => app.inject({method:'POST',url,headers,payload});
  const other={...mutation,cookie:await register()};
  assert.equal((await app.inject({method:'POST',url,headers:other,payload:edit})).statusCode,404);
  assert.equal((await app.inject({url:url+'/history',headers:other})).statusCode,404);
  assert.equal((await app.inject({method:'POST',url:path+'/previews',headers:other,payload:{revision:1}})).statusCode,404);
  assert.equal((await send({...edit,approval:true})).statusCode,400);
  assert.equal((await send({...edit,scene:{...scene,durationFrames:18000}})).statusCode,422);
  assert.equal((await send({revision:1,action:'approve',digest:'f'.repeat(64)})).statusCode,409);
  const concurrent = await Promise.all([send(edit),send(edit)]);
  assert.deepEqual(concurrent.map(response=>response.statusCode).sort(),[200,409]);
  const next = concurrent.find(response=>response.statusCode===200)!.json<Project>();
  assert.equal(next.revision,2);
  assert.equal(next.scenes[1].spec.review?.version,2);
  assert.equal(next.scenes[2].startFrame,330);
  assert.deepEqual(next.scenes.map(scene=>scene.id),board.scenes.map(scene=>scene.id));
  assert.deepEqual(next.creative!.storyboard.scenes[2],board.creative!.storyboard.scenes[2]);
  const history = (await app.inject({url:url+'/history',headers})).json();
  assert.deepEqual(history.map((entry:{scene:{durationFrames:number}})=>entry.scene.durationFrames),[180,150]);
  assert.equal(history[0].key,history[1].key);
  // A cached database record alone must never allow approval after losing the PNG.
  const lostAsset = randomUUID();
  await db.query(`INSERT INTO scene_previews(project_id,scene_id,dependency_key,id,sha256,size_bytes)
    VALUES ($1,$2,$3,$4,$5,500)`,[board.id,board.scenes[1].id,history[0].key,lostAsset,'b'.repeat(64)]);
  const missing = await send({revision:2,action:'approve',digest:'b'.repeat(64)});
  assert.equal(missing.statusCode,409);
  assert.match(missing.json().error,/missing or damaged/);
  assert.equal((await send({revision:2,action:'feedback',feedback:'   '})).statusCode,422);
  assert.equal((await send({...edit,revision:2,action:'approve'})).statusCode,400);
  assert.equal((await send({revision:2,action:'unlock'})).statusCode,409);
  assert.equal((await send({revision:2,action:'produce'})).statusCode,400);
});

test('bad prompts, oversize audio and invalid PCM cause no project writes', async () => {
  const mutation={'x-veox-request':'1',cookie:await register()};
  for (const [prompt, status] of [['  ',400], ['A movie in 901 seconds',422], ['x'.repeat(1601),400]] as const) {
    const res = await app.inject({method:'POST',url:'/api/storyboards',headers:mutation,payload:{prompt,source:'text'}});
    assert.equal(res.statusCode,status);
  }
  for (const [length,status] of [[11,400],[3201,400],[1920002,413]]) {
    const res = await app.inject({method:'POST',url:'/api/transcribe',headers:{...mutation,
      'content-type':'application/octet-stream'},payload:Buffer.alloc(length)});
    assert.equal(res.statusCode,status);
  }
  assert.equal(await count('projects'),0);
});

test('concurrent submissions plan once and bind the request to the original owner and prompt',async ()=>{
  const instruction = {prompt:'Explain the water cycle in 6 seconds.',source:'text'} as const;
  const owner = randomUUID();
  const key = randomUUID();
  let plans = 0;
  const generate = ()=>{
    plans++;
    return plan(instruction,fixture);
  };
  const submit = ()=>createStoryboard(db,owner,instruction,generate,key);
  const [a,b] = await Promise.all([submit(),submit()]);
  assert.equal(a.id,b.id);
  await assert.rejects(createStoryboard(db,randomUUID(),instruction,generate,key),/already in use/);
  await assert.rejects(createStoryboard(db,owner,{...instruction,prompt:'Different prompt'},generate,key),/already in use/);
  assert.equal(plans,1);
  assert.equal(await count('projects'),1);
});

const step = ()=>runProductionStep(db,storage,new AbortController().signal);
async function productionCase() {
  const {cookie} = await create();
  const headers = {...mutation,cookie};
  const post = (url:string,payload:object)=>app.inject({method:'POST',headers,url,payload});
  const project = (await post('/api/storyboards',{prompt:'Show coffee in 1 scene for 0.5 seconds.',source:'text'})).json<Project>();
  const path = '/api/projects/'+project.id;
  const route = path+'/production';
  const scene = path+'/scenes/'+project.scenes[0].id;
  const start = (mode:string,revision=1,authorizeMotion=mode==='autonomous',budgetUSD=0)=>
    post(route,{mode,revision,authorizeMotion,budgetUSD});
  const control = (run:Production,action:string)=>
    post(route+'/control',{action,runId:run.id,revision:run.revision,sequence:run.sequence});
  const view = async ()=>(await app.inject({url:route,headers})).json<ProductionView>();
  return {headers,project,path,route,scene,post,start,control,view};
}

test('production rejects excess spending, unapproved or rejected scenes, stale revisions and unauthorized controls',async ()=>{
  const {post,start,scene,control,view,route} = await productionCase();
  assert.equal((await start('manual')).statusCode,409);
  assert.equal((await start('assisted')).statusCode,409);
  assert.equal((await start('autonomous',1,false)).statusCode,422);
  assert.equal((await start('autonomous',1,true,1)).statusCode,400);
  assert.equal((await view()).run,null);
  const runs = await Promise.all([start('autonomous'),start('autonomous')]);
  const run = runs[0].json<Production>();
  assert.ok(run.id);
  assert.equal(run.id,runs[1].json().id);
  const other={...mutation,cookie:await register()};
  assert.equal((await app.inject({url:route,headers:other})).statusCode,404);
  assert.equal((await app.inject({method:'POST',headers:other,url:route+'/control',
    payload:{action:'cancel',runId:run.id,revision:1,sequence:run.sequence}})).statusCode,404);
  assert.equal((await control(run,'release')).statusCode,409);
  assert.equal((await post(scene,{action:'reject',revision:1})).statusCode,200);
  assert.equal((await control(run,'resume')).statusCode,409);
  assert.equal((await start('autonomous',2)).statusCode,409);
  assert.equal((await view()).run,null);
  assert.equal(await step(),undefined);
  assert.equal((await db.query('SELECT payload FROM productions')).rows[0].payload.state,'cancelled');
});

for (const mode of ['manual','assisted']) {
  test(mode+' production preserves approval checkpoints through cancellation and releases verified video',async ()=>{
    const {post,start,path,scene,control,view,headers,route} = await productionCase();
    const [preview] = (await post(path+'/previews',{revision:1})).json();
    assert.equal((await post(scene,{action:'approve',digest:preview.digest,revision:1})).statusCode,200);
    assert.equal((await start(mode,2)).statusCode,200);
    await step();
    const motion = (await step())!;
    assert.equal(motion.checkpoint,'motion');
    assert.equal(await step(),undefined);
    const paused = (await control(motion,'cancel')).json<Production>();
    const resumed = (await control(paused,'resume')).json<Production>();
    assert.equal(resumed.checkpoint,'motion');
    assert.equal((await control(motion,'animate')).statusCode,409);
    assert.equal((await control(resumed,mode==='manual'?'hold':'animate')).statusCode,200);
    const timeline = (await step())!;
    assert.equal(timeline.motion,mode==='assisted');
    if (mode==='manual') {
      assert.equal(timeline.checkpoint,'render');
      assert.equal(await step(),undefined);
      assert.equal((await control(timeline,'confirm')).statusCode,200);
    } else assert.equal(timeline.state,'queued');
    const url = route+'/'+timeline.id+'/video';
    assert.equal((await step())?.phase,'assembly');
    assert.equal((await step())?.phase,'verification');
    assert.equal((await app.inject({url,headers})).statusCode,404);
    const checked = (await step())!;
    assert.equal(checked.phase,'export');
    if (mode==='manual') {
      assert.equal(checked.checkpoint,'release');
      assert.equal(await step(),undefined);
      assert.equal((await app.inject({url,headers})).statusCode,200);
      assert.equal((await control(checked,'release')).statusCode,200);
    } else assert.equal(checked.state,'queued');
    const finished = (await step())!;
    assert.equal(finished.state,'complete');
    console.log(mode,finished.events.map(e=>e.text));
    await post(scene,{action:'feedback',feedback:'Keep this framing.',revision:2});
    assert.deepEqual((await view()).previous,[{id:finished.id,revision:2}]);
    const stats=async()=> (await app.inject({url:'/api/evaluations',headers})).json();
    assert.equal((await stats()).completed,1);
    assert.equal((await app.inject({url:'/api/evaluations',headers:{cookie:await register()}})).json().runs,0);
    if(mode==='assisted'){
      await writeFile(join(directory,'assets',finished.projectId,finished.segments[0].file.id+'.mp4'),'damaged');
      assert.equal((await start('autonomous',3)).statusCode,200);
      for(let i=0;i<7;i++)await step();
      const fixed=(await view()).run!;
      assert.equal(fixed.state,'complete');
      assert.equal(fixed.segments[0].reused,false);
      assert.notEqual(fixed.segments[0].file.id,finished.segments[0].file.id);
      assert.equal((await stats()).completed,2);
    }
    assert.equal((await app.inject({url,headers})).statusCode,200);
    assert.equal((await app.inject({method:'DELETE',url:path,headers})).statusCode,204);
    assert.equal((await stats()).runs,0);
    assert.equal((await app.inject({url,headers})).statusCode,404);
  });
}

test('a killed worker is reclaimed and a missing PNG exhausts three attempts before owner recovery', {timeout:60000},async ()=>{
  const {start,project,view,control} = await productionCase();
  await start('autonomous');
  // Block preview generation while a separate worker acquires its real, time-limited lease.
  const blocker = await db.connect();
  await blocker.query('BEGIN');
  await blocker.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))',[project.id]);
  const child = spawn(process.execPath,['--input-type=module','-e',`
    import {openPool} from './server/db/pool.ts';
    import {LocalStorage} from './server/storage/local.ts';
    import {runProductionStep} from './server/jobs/produce.ts';
    const pool=openPool(process.env.TEST_SCOPE);
    await runProductionStep(pool,new LocalStorage(process.env.TEST_FILES),new AbortController().signal);
    await pool.end();
  `],{cwd:rootDir,windowsHide:true,env:{...process.env,TEST_SCOPE:url,TEST_FILES:join(directory,'assets')}});
  const stopped = once(child,'exit');
  try {
    const deadline = Date.now()+8000;
    while ((await view()).run?.state!=='running') {
      assert.ok(Date.now()<deadline && child.exitCode===null);
      await delay(80);
    }
    assert.equal(await step(),undefined);
  } finally {
    child.kill();
    await stopped;
    await blocker.query('ROLLBACK');
    blocker.release();
  }
  assert.equal(await step(),undefined);
  await delay(10100);
  const recovered = (await step())!;
  assert.equal(recovered.phase,'assets');
  assert.ok(recovered.events.some(e=>e.text.includes('Recovered expired worker lease')));
  const image = recovered.clips[0].image;
  const file = join(directory,'assets',project.id,image.id+'.png');
  const bytes = await storage.read(project.id,image,'png');
  await rm(file);
  for (const attempt of [1,2,3]) {
    const failure = (await step())!;
    assert.equal(failure.attempt,attempt);
    assert.equal(failure.state,attempt===3?'failed':'queued');
    assert.equal(await step(),undefined);
    if (attempt<3) await delay(2**attempt*1000+50);
  }
  const failed = (await view()).run!;
  await writeFile(file,bytes);
  assert.equal((await control(failed,'resume')).statusCode,200);
  for (let i=0;i<6;i++) await step();
  const finished = (await view()).run!;
  console.log('Crash and missing file recovery',finished.events.map(e=>e.text));
  assert.equal(finished.state,'complete');
  assert.deepEqual(finished.clips,recovered.clips);
});
