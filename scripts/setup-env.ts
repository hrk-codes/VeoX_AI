import {randomBytes} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';

const sample = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
const password = randomBytes(24).toString('hex');
const secret = randomBytes(32).toString('hex');
const config = sample.replaceAll('veox:CHANGE_ME', 'veox:' + password)
  .replace('SESSION_SECRET=CHANGE_ME', 'SESSION_SECRET=' + secret);

try {
  writeFileSync(new URL('../.env', import.meta.url), config, {flag: 'wx', mode: 0o600});
  console.log('Created .env with local development credentials.');
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  console.log('Using existing .env.');
}
