import {spawn} from 'node:child_process';
import type {ChildProcess} from 'node:child_process';
import {resolve} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {readConfig, rootDir} from '../server/config.ts';
import {checkStartup, studioReady} from './dev-check.ts';

const config = readConfig();
const children: ChildProcess[] = [];
let stopping = false;

function stop(code: number) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) if (child.exitCode === null && !child.signalCode) child.kill();
}

function launch(label: string, entry: string, notify?: () => void) {
  const child = spawn(process.execPath, [resolve(rootDir, entry)], {
    cwd: rootDir, stdio: notify ? ['inherit', 'inherit', 'inherit', 'ipc'] : 'inherit',
  });
  children.push(child);
  if (notify) child.once('message', message => {
    if (!stopping && message === 'ready') notify();
  });
  child.once('error', error => {
    console.error(label + ' failed to launch: ' + error.message);
    stop(1);
  });
  child.once('exit', (code, signal) => {
    if (stopping) return;
    console.error(label + ' exited (' + (signal ?? code) + '). Stopping the development processes.');
    stop(code || 1);
  });
}

process.once('SIGINT', () => stop(0));
process.once('SIGTERM', () => stop(0));

const check = await checkStartup(config);
if (check.state === 'running') console.log(check.message);
else if (check.state === 'blocked') {
  console.error(check.message);
  process.exitCode = 1;
} else if (!stopping) {
  // The API must own its port before any worker can claim jobs. Wait for this
  // worker's first heartbeat, even if an old heartbeat is still fresh in PostgreSQL.
  console.log('Starting VeoX AI…');
  let webStarted = false;
  launch('API', 'server/api/start.ts', () => {
    launch('Worker', 'server/jobs/start.ts', () => {
      launch('Web', 'node_modules/vite/bin/vite.js');
      webStarted = true;
    });
  });
  const deadline = Date.now() + 30000;
  while (!stopping && !(webStarted && await studioReady(config))) {
    if (Date.now() >= deadline) {
      console.error('Startup timed out. Check PostgreSQL, migrations and the service logs above.');
      stop(1);
      break;
    }
    await sleep(250);
  }
  if (!stopping) console.log('VeoX AI ready. Open ' + config.origin + '\nDatabase and worker online. Press Ctrl+C here to stop.');
}
