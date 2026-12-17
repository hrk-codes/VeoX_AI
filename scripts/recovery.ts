import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createReadStream,existsSync} from 'node:fs';
import {cp,lstat,mkdir,readdir,readFile,writeFile,rm} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {readConfig} from '../server/config.ts';
import {openPool} from '../server/db/pool.ts';

const action=process.argv[2];
assert.ok(['backup','verify'].includes(action),'Use backup or verify');
const config=readConfig();
const url=new URL(config.databaseUrl);
assert.ok(['127.0.0.1','localhost'].includes(url.hostname)&&!url.search,'Only local PostgreSQL is supported.');
const database=decodeURIComponent(url.pathname.slice(1));
assert.match(database,/^[a-zA-Z0-9_]+$/);
const folder=resolve('.local','backups');
const name=action==='backup'?new Date().toISOString().replace(/[:.]/g,'-'):process.argv[3];
assert.match(name,/^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z$/);
const path=join(folder,name);
const archive=join(path,'postgres.dump');
const assets=join(path,'assets');
const run=promisify(execFile);
async function postgres(tool:string,args:string[]){
  const binary=join('.local','pgsql','bin',tool+'.exe');
  const env={...process.env,PGHOST:url.hostname,PGPORT:url.port||'5432',
    PGUSER:decodeURIComponent(url.username),PGPASSWORD:decodeURIComponent(url.password)};
  await run(existsSync(binary)?binary:tool,args,{env,windowsHide:true});
}
async function sha(file:string){
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(file))hash.update(chunk);
  return hash.digest('hex');
}
async function manifest(root:string){
  const files:Record<string,string>={};
  for(const file of (await readdir(root,{recursive:true})).sort()){
    const item=join(root,file);
    const stat=await lstat(item);
    assert.ok(!stat.isSymbolicLink(),'Refusing linked assets.');
    if(stat.isFile())files[file]=await sha(item);
  }
  return files;
}
const pool=openPool(config.databaseUrl);
try{
  if(action==='backup'){
    assert.ok(!path.startsWith(resolve(config.assetRoot)),'Backup must be outside asset storage.');
    const live=await pool.query("SELECT 1 FROM worker_heartbeat WHERE seen_at>now()-interval '15 seconds'");
    assert.equal(live.rowCount,0,'Stop the studio and worker before backup.');
    await mkdir(folder,{recursive:true,mode:0o700});
    await mkdir(path,{mode:0o700});
    await postgres('pg_dump',['--no-owner','--no-privileges','--format=custom','--exclude-table-data=public.account_sessions',
      '--exclude-table-data=public.worker_heartbeat','--file',archive,'--dbname',database]);
    const source=await manifest(config.assetRoot);
    await cp(config.assetRoot,assets,{recursive:true,errorOnExist:true,force:false});
    assert.deepEqual(await manifest(assets),source);
    const counts=(await pool.query('SELECT (SELECT count(*) FROM projects) AS projects,(SELECT count(*) FROM productions) AS runs,(SELECT count(*) FROM schema_migrations) AS migrations')).rows[0];
    await writeFile(join(path,'manifest.json'),JSON.stringify({counts,archive:await sha(archive),source},null,2),{mode:0o600});
    console.log('Private snapshot',name,'files',Object.keys(source).length);
  }else{
    const saved=JSON.parse(await readFile(join(path,'manifest.json'),'utf8'));
    assert.equal(await sha(archive),saved.archive);
    assert.deepEqual(await manifest(assets),saved.source);
    const fresh='restore_'+randomUUID().replaceAll('-','');
    const target=join(folder,fresh);
    await pool.query('CREATE DATABASE '+fresh);
    try{
      await postgres('pg_restore',['--exit-on-error','--no-owner','--no-privileges','--dbname',fresh,archive]);
      await cp(assets,target,{recursive:true,errorOnExist:true,force:false});
      assert.deepEqual(await manifest(target),saved.source);
      const restored=new URL(url);restored.pathname='/'+fresh;
      const check=openPool(restored.toString());
      try{
        const counts=(await check.query('SELECT (SELECT count(*) FROM projects) AS projects,(SELECT count(*) FROM productions) AS runs,(SELECT count(*) FROM schema_migrations) AS migrations')).rows[0];
        assert.deepEqual(counts,saved.counts);
        if((await check.query("SELECT to_regclass('public.account_sessions') AS t")).rows[0].t)
          assert.equal((await check.query('SELECT 1 FROM account_sessions')).rowCount,0);
        console.log('Restore drill passed',counts,'verified files',Object.keys(saved.source).length);
      }finally{await check.end();}
    }finally{
      await pool.query('DROP DATABASE '+fresh);
      if(/^restore_[a-f0-9]{32}$/.test(fresh)&&resolve(target)===join(folder,fresh))await rm(target,{recursive:true,force:true,maxRetries:3});
    }
  }
}finally{await pool.end();}
