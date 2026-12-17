import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import type {Account} from '../shared/accounts.ts';
import {buildApp} from '../server/api/app.ts';
import {registerBuild} from '../server/api/static.ts';
import {readConfig} from '../server/config.ts';
import {migrate} from '../server/db/migrate.ts';
import {openPool} from '../server/db/pool.ts';
import {createProject} from '../server/projects/repository.ts';
import {minimalEnvironment} from '../rendering/tools.ts';

const config={...readConfig({test:true}),logLevel:'silent'};
const admin=openPool(config.databaseUrl);
const schema='accounts_'+randomUUID().replaceAll('-','');
const url=new URL(config.databaseUrl);
url.searchParams.set('options','-c search_path='+schema);
const db=openPool(url.toString());
const app=buildApp(config,db);
let created=false;
before(async()=>{
  assert.match((await admin.query('SELECT current_database() AS db')).rows[0].db,/_test$/);
  await admin.query('CREATE SCHEMA '+schema);created=true;
  await migrate(db);
  registerBuild(app);
});
after(async()=>{
  await app.close();await db.end();
  try{if(created)await admin.query('DROP SCHEMA '+schema+' CASCADE');}
  finally{await admin.end();}
});
const input={name:'Private',sceneName:'First',frames:60};
const post=(path:string,cookie:string,data:object={})=>app.inject({method:'POST',url:'/api/'+path,
  headers:{cookie,'x-veox-request':'1'},payload:data});
const get=(path:string,cookie='')=>app.inject({url:'/api/'+path,headers:{cookie}});
const account=async(cookie:string)=>(await get('account',cookie)).json<Account>();
const session=(value:unknown)=>String(value).split(';')[0];
async function register(){
  const credentials={email:randomUUID()+'@example.test',password:randomUUID()};
  const result=await post('register','',{name:'Tester',...credentials});
  assert.equal(result.statusCode,201,result.body);
  const cookie=session(result.headers['set-cookie']);
  return {credentials,cookie,profile:await account(cookie)};
}

test('private API requires a live session, rejects unsafe writes and never serves private folders',async()=>{
  for(const path of ['projects','evaluations','media/providers','creative'])assert.equal((await get(path)).statusCode,401);
  for(const path of ['study/render','films/render','media/mix','transcribe','storyboards'])assert.equal((await post(path,'')).statusCode,401);
  for(const path of ['/.env','/.local/assets','/server/config.ts'])assert.equal((await app.inject(path)).statusCode,404);
  assert.match(String((await app.inject('/')).headers['content-security-policy']),/frame-ancestors 'none'/);
  assert.equal((await app.inject({method:'POST',url:'/api/register',payload:{}})).statusCode,403);
  assert.equal((await app.inject({method:'POST',url:'/api/register',payload:{},headers:{origin:'https://example.test','x-veox-request':'1'}})).statusCode,403);
  assert.equal((await post('register','',{name:'A',email:'a@example.test',password:'short'})).statusCode,400);
  for(const key of ['DATABASE_URL','SESSION_SECRET','GEMINI_API_KEY','CLOUDFLARE_API_TOKEN'])
    assert.equal(key in minimalEnvironment('tmp'),false);
});

test('password storage, session rotation, expiry, logout and account-only cloud permission',async()=>{
  const {credentials,cookie,profile}=await register();
  assert.equal(profile.cloud,false);
  assert.equal((await get('media/providers',cookie)).json().gemini,false);
  const stored=(await db.query('SELECT password_hash FROM accounts WHERE id=$1',[profile.id])).rows[0].password_hash;
  assert.ok(stored.startsWith('s1.')&&!stored.includes(credentials.password));
  assert.ok(!JSON.stringify(profile).includes(stored));
  assert.equal((await post('login','',{...credentials,password:randomUUID()})).statusCode,401);
  const other=await post('login','',credentials);
  assert.equal(other.statusCode,200);
  const changed=await post('password',cookie,{current:credentials.password,password:randomUUID()});
  assert.equal(changed.statusCode,200);
  assert.equal((await get('projects',session(other.headers['set-cookie']))).statusCode,401);
  assert.equal((await get('projects',cookie)).statusCode,401);
  const rotated=session(changed.headers['set-cookie']);
  assert.equal((await get('projects',rotated)).statusCode,200);
  assert.equal((await post('logout',rotated)).statusCode,200);
  assert.equal((await get('projects',rotated)).statusCode,401);
  const expired=await register();
  await db.query("UPDATE account_sessions SET expires_at=now()-interval '1 hour' WHERE account_id=$1",[expired.profile.id]);
  assert.equal((await get('projects',expired.cookie)).statusCode,401);
});

test('workspace ownership, subscription replay and parallel project and production limits',async()=>{
  const a=await register(),b=await register();
  assert.equal((await post('workspaces/select',b.cookie,{id:a.profile.active})).statusCode,404);
  const responses=await Promise.all(Array.from({length:22},()=>post('projects',a.cookie,input)));
  assert.equal(responses.filter(r=>r.statusCode===201).length,20);
  assert.equal(responses.filter(r=>r.statusCode===429).length,2);
  assert.equal((await get('projects/'+responses.find(r=>r.statusCode===201)!.json().id,b.cookie)).statusCode,404);
  const event={plan:'Studio',requestId:randomUUID()};
  assert.equal((await post('billing/simulate',a.cookie,event)).json().chargedUSD,0);
  assert.equal((await post('billing/simulate',a.cookie,event)).json().applied,false);
  assert.equal((await post('billing/simulate',a.cookie,{...event,plan:'Free'})).statusCode,409);
  assert.equal((await post('billing/simulate',a.cookie,{plan:'Free',requestId:randomUUID()})).statusCode,200);
  await post('billing/simulate',a.cookie,event);
  assert.equal((await account(a.cookie)).workspaces[0].plan,'Free');
  assert.equal((await post('workspaces',a.cookie,{name:'New'})).statusCode,200);
  assert.deepEqual((await get('projects',a.cookie)).json(),[]);
  const id=(await account(a.cookie)).active;
  await db.query('INSERT INTO daily_usage(workspace_id,exports) VALUES($1,9)',[id]);
  const start=()=>post('storyboards',a.cookie,{source:'text',prompt:'Water cycle in 6 seconds.',
    production:{budgetUSD:0,authorizeMotion:true,requestId:randomUUID()}});
  const runs=await Promise.all([start(),start()]);
  assert.deepEqual(runs.map(r=>r.statusCode).sort(),[201,429]);
  assert.equal((await get('projects',a.cookie)).json().length,1);
  assert.equal((await post('study/render',a.cookie)).statusCode,400);
  assert.equal((await app.inject({url:'/api/study/render',method:'POST',headers:{'x-veox-request':'1',cookie:a.cookie}})).statusCode,429);
  assert.equal((await account(a.cookie)).workspaces.find(w=>w.id===id)?.exports,10);
});

test('legacy import requires a signed cookie, explicit consent and can run once',async()=>{
  const old=randomUUID();
  const project=await createProject(db,old,input);
  const {cookie}=await register();
  const signature=createHmac('sha256',config.sessionSecret).update(old).digest('hex');
  const legacy=cookie+'; veox_owner='+old+'.'+signature;
  assert.equal((await get('projects/'+project.id,legacy)).statusCode,404);
  assert.equal((await post('workspaces/import',legacy+'x')).statusCode,404);
  assert.equal((await post('workspaces/import',legacy)).json().imported,1);
  assert.equal((await post('workspaces/import',legacy)).statusCode,409);
  assert.equal((await get('projects/'+project.id,cookie)).statusCode,200);
});

test('test subscriptions reject payment fields and authenticated writes are bounded',async()=>{
  const {cookie}=await register();
  assert.equal((await post('billing/simulate',cookie,{plan:'Studio',requestId:randomUUID(),card:'unexpected'})).statusCode,400);
  for(let i=0;i<99;i++)assert.equal((await post('profile',cookie,{name:'A'})).statusCode,200);
  assert.equal((await post('profile',cookie,{name:'B'})).statusCode,429);
});

test('production origin emits host-only secure sessions and blocks legacy imports',async()=>{
  const release=buildApp({...config,origin:'https://studio.example.test',production:true},db);
  try{
    const headers={'x-veox-request':'1',origin:'https://studio.example.test'};
    const signup=await release.inject({method:'POST',url:'/api/register',headers,
      payload:{name:'Sam',email:randomUUID()+'@example.test',password:randomUUID()}});
    const raw=String(signup.headers['set-cookie']);
    assert.match(raw,/^__Host-veox=[0-9a-f]{64}; HttpOnly; SameSite=Strict; Path=\/; Max-Age=43200; Secure$/);
    const owner=randomUUID();
    const signature=createHmac('sha256',config.sessionSecret).update(owner).digest('hex');
    const cookie=session(raw)+'; veox_owner='+owner+'.'+signature;
    const result=await release.inject({method:'POST',url:'/api/workspaces/import',headers:{...headers,cookie}});
    assert.equal(result.statusCode,404);
  }finally{await release.close();}
});
