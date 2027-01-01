import {randomUUID} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import {workerConfig,checkRole} from '../config.ts';
import {openPool} from '../db/pool.ts';
import {LocalStorage} from '../storage/local.ts';
import {runProductionStep} from './produce.ts';
import {canGenerate,cloudConfig} from '../director/cloud.ts';
import {localPreview} from '../director/preview.ts';
import {runDirector} from '../director/worker.ts';
import {heartbeat, runNextJob} from './queue.ts';

const config = workerConfig();
const hosted=process.env.NODE_ENV==='production'&&process.env.VEOX_DIRECTOR_ENABLED==='1';
const storage = new LocalStorage(config.assetRoot);
const pool = openPool(config.databaseUrl);
const controller = new AbortController();
const workerId = randomUUID();

function log(message: string, fields: object = {}, level = 'info') {
  if (config.logLevel === 'silent' || (level === 'info' && ['warn', 'error', 'fatal'].includes(config.logLevel))) return;
  console.log(JSON.stringify({time: new Date().toISOString(), level, service: 'worker', workerId, message, ...fields}));
}

pool.on('error', error => log('Idle PostgreSQL connection failed.', {code: (error as NodeJS.ErrnoException).code}, 'error'));
process.once('SIGINT', () => controller.abort());
process.once('SIGTERM', () => controller.abort());

async function produce() {
  while (!controller.signal.aborted) {
    try {
      const run = await runProductionStep(pool,storage,controller.signal);
      if (run) {
        log('Production checkpoint.',{run:run.id,phase:run.phase,state:run.state,event:run.events.at(-1)?.text});
        continue;
      }
    } catch (error) {
      log('Production loop failed.',{code:(error as NodeJS.ErrnoException).code},'error');
    }
    await sleep(450,undefined,{signal:controller.signal}).catch(()=>undefined);
  }
}

async function direct(){
  const cloud=cloudConfig()??localPreview(config.databaseUrl,config.assetRoot,config.geminiKey);
  if(!cloud||!canGenerate(cloud))return;
  while(!controller.signal.aborted){
    try{
      if(await runDirector(pool,cloud,controller.signal))continue;
    }catch{log('Director loop failed.',{},'error');}
    await sleep(750,undefined,{signal:controller.signal}).catch(()=>undefined);
  }
}
let directing:Promise<void>|undefined;
let producing:Promise<void>|undefined;
try {
  await checkRole(pool,true);
  await pool.query('SELECT payload FROM productions LIMIT 0');
  await heartbeat(pool, workerId);
  if(!hosted)producing = produce();
  else {
    if(!cloudConfig())throw new Error('Incomplete hosted configuration');
    await pool.query('SELECT payload FROM director_chats LIMIT 0');
  }
  directing = direct();
  log('Worker running.');
  process.send?.('ready');
  let nextHeartbeat = Date.now() + 2000;
  while (!controller.signal.aborted) {
    try {
      if (Date.now() >= nextHeartbeat) {
        await heartbeat(pool, workerId);
        nextHeartbeat = Date.now() + 2000;
      }
      const job = !hosted&&await runNextJob(pool, storage);
      if (job) log('Job attempt finished.', job, job.outcome === 'failed' ? 'error' : 'info');
    } catch (error) {
      log('Worker loop failed.', {code: (error as NodeJS.ErrnoException).code}, 'error');
    }
    await sleep(600, undefined, {signal: controller.signal}).catch(() => undefined);
  }
} catch (error) {
  log('Worker startup failed. Check the database and migrations.', {code: (error as NodeJS.ErrnoException).code}, 'error');
  process.exitCode = 1;
} finally {
  controller.abort();
  await Promise.all([producing,directing]);
  await pool.query('DELETE FROM worker_heartbeat WHERE id = $1', [workerId]).catch(() => undefined);
  await pool.end();
}
