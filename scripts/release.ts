import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {readConfig} from '../server/config.ts';
import {openPool} from '../server/db/pool.ts';
import {browserPath,mediaTool,runTool} from '../rendering/tools.ts';

const c=readConfig();
const db=openPool(c.databaseUrl);
try{
  const migrations=(await db.query('SELECT name FROM schema_migrations ORDER BY name')).rows.map(r=>r.name);
  assert.deepEqual(migrations,(await readdir('server/db/migrations')).filter(f=>f.endsWith('.sql')).sort());
  console.log('Verified migration list',migrations.length);
  const role=(await db.query('SELECT rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls AS elevated FROM pg_roles WHERE rolname=current_user')).rows[0];
  const files=await readdir('dist/web',{recursive:true});
  assert.ok(files.includes('index.html')&&files.includes('notices.txt'));
  if(process.env.VEOX_DIRECTOR_ENABLED==='1'){
    assert.ok(!files.some(file=>/\.(mp4|webm|mov)$/i.test(file)),'Rebuild the hosted client without sample videos.');
  }
  const secrets=[process.env.VEOX_OCI_BUCKET_URL,process.env.VEOX_OCI_BUCKET_URL?.split('/')[4],process.env.VEOX_R2_TOKEN,process.env.VEOX_DIRECTOR_MASTER_KEY,c.sessionSecret,new URL(c.databaseUrl).password,process.env.CLOUDFLARE_API_TOKEN,process.env.HF_TOKEN,process.env.GEMINI_API_KEY]
    .filter((s):s is string=>!!s&&s.length>7);
  for(const f of files){
    assert.ok(!/(^|[\\/])\.(env|local|git)/.test(f));
    if(!/\.(html|css|js|txt|json|svg)$/.test(f))continue;
    const text=await readFile(join('dist/web',f),'utf8');
    if(secrets.some(secret=>text.includes(secret)))throw new Error('A private value appears in the web build.');
  }
  console.log('Build and notices present. No configured secret values found in text assets.');
  for(const name of ['ffmpeg','ffprobe'] as const){
    const tool=await mediaTool(name);
    console.log((await runTool(tool,['-version'])).stdout.split('\n')[0]);
  }
  browserPath();
  console.log('Browser executable found. Start the studio and exercise playback separately.');
  console.log('Production profile',c.production,'HTTPS origin',c.origin.startsWith('https:'),'Elevated DB role',role.elevated);
  console.log('Public launch held. Verify TLS, service roles, operational limits, recovery and licensing with the operator.');
  if(c.production)assert.ok(!role.elevated);
}finally{await db.end();}
