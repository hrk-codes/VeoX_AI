import {randomUUID} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import {readConfig} from '../config.ts';
import {openPool} from '../db/pool.ts';
import {LocalStorage} from '../storage/local.ts';
import {heartbeat, runNextJob} from './queue.ts';

const config = readConfig();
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

try {
  await heartbeat(pool, workerId);
  log('Worker running.');
  process.send?.('ready');
  let nextHeartbeat = Date.now() + 2000;
  while (!controller.signal.aborted) {
    try {
      if (Date.now() >= nextHeartbeat) {
        await heartbeat(pool, workerId);
        nextHeartbeat = Date.now() + 2000;
      }
      const job = await runNextJob(pool, storage);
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
  await pool.query('DELETE FROM worker_heartbeat WHERE id = $1', [workerId]).catch(() => undefined);
  await pool.end();
}
