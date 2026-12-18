import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {cp,mkdtemp,rm} from 'node:fs/promises';
import {once} from 'node:events';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {setTimeout as pause} from 'node:timers/promises';
import {readConfig} from '../server/config.ts';
import {migrate} from '../server/db/migrate.ts';
import {openPool} from '../server/db/pool.ts';
import {buildApp} from '../server/api/app.ts';
import {registerBuild} from '../server/api/static.ts';

const config=readConfig({test:true});
const db=openPool(config.databaseUrl);
const schema='ui_'+randomUUID().replaceAll('-','');
const scoped=new URL(config.databaseUrl);
scoped.searchParams.set('options','-c search_path='+schema);
const pool=openPool(scoped.toString());
for(const connection of [pool,db])connection.on('error',err=>console.error('Test database unavailable',(err as NodeJS.ErrnoException).code));
const root=await mkdtemp(join(tmpdir(),'veox-ui-'));
const settings={...config,databaseUrl:scoped.toString(),assetRoot:join(root,'private'),sessionSecret:randomBytes(32).toString('hex'),logLevel:'silent'};
const app=buildApp(settings,pool);
let worker:ReturnType<typeof spawn>|undefined;
let created=false;
try{
  assert.match((await db.query('SELECT current_database() AS name')).rows[0].name,/_test$/);
  await db.query('CREATE SCHEMA '+schema);created=true;
  await migrate(pool);
  // Keep one release intact through navigation even if Vite is rebuilt while tests run.
  await cp('dist/web',join(root,'public'),{recursive:true});
  registerBuild(app,join(root,'public'));
  settings.origin=await app.listen({host:'127.0.0.1',port:0});
  const port=new URL(settings.origin).port;
  const env={...process.env,WEB_PORT:port,ASSET_ROOT:settings.assetRoot,DATABASE_URL:scoped.toString(),
    SESSION_SECRET:settings.sessionSecret,LOG_LEVEL:'silent',GEMINI_API_KEY:'',CLOUDFLARE_API_TOKEN:'',CLOUDFLARE_ACCOUNT_ID:''};
  worker=spawn(process.execPath,['server/jobs/start.ts'],{env,windowsHide:true,stdio:'inherit'});
  for(let i=0;i<100;i++){
    if((await app.inject('/api/health')).json().worker==='online')break;
    await pause(200);
  }
  assert.equal((await app.inject('/api/health')).json().worker,'online');
  const suites=process.argv.slice(2);
  const files=suites.length?suites:['director-browser','accounts-browser','production','review','film-browser','world-browser',
    'media-browser','dashboard','browser','voice','studio-render'];
  for(const file of files)assert.match(file,/^[a-z-]+$/);
  const child=spawn(process.execPath,['--test','--test-concurrency=1',...files.map(f=>'tests/'+f+'.test.ts')],
    {env,windowsHide:true,stdio:'inherit'});
  const [status]=await once(child,'exit');
  process.exitCode=status??1;
}finally{
  if(worker&&worker.exitCode===null&&worker.signalCode===null){const done=once(worker,'exit');worker.kill();await done;}
  await app.close();await pool.end();
  try{if(created)await db.query('DROP SCHEMA '+schema+' CASCADE');}
  finally{await db.end();await rm(root,{recursive:true,force:true,maxRetries:4});}
}
