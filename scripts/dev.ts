import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {readConfig, rootDir} from '../server/config.ts';

const config = readConfig();
const commands = [
  ['API', 'server/api/start.ts'],
  ['Worker', 'server/jobs/start.ts'],
  ['Web', 'node_modules/vite/bin/vite.js'],
] as const;
const children = commands.map(([label, entry]) => ({
  label,
  child: spawn(process.execPath, [resolve(rootDir, entry)], {cwd: rootDir, stdio: 'inherit'}),
}));

console.log('VeoX AI development workspace: ' + config.origin);

let stopping = false;
function stop(code: number) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const {child} of children) if (child.exitCode === null && !child.signalCode) child.kill();
}
for (const {child, label} of children) {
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
