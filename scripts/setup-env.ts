import {randomBytes} from 'node:crypto';
import {writeFileSync} from 'node:fs';

const password = randomBytes(24).toString('hex');
const secret = randomBytes(32).toString('hex');
const config = [
  '# Local VeoX AI development. Stages 01–09 require no provider API keys.',
  'DATABASE_URL=postgresql://veox:' + password + '@127.0.0.1:55432/veox_dev',
  'TEST_DATABASE_URL=postgresql://veox:' + password + '@127.0.0.1:55432/veox_test',
  'SESSION_SECRET=' + secret,
  'ASSET_ROOT=.local/assets',
  'API_PORT=3000',
  'WEB_PORT=5173',
  'LOG_LEVEL=info',
  '',
  '# Free services for the cartoon studio. Use free accounts with billing off.',
  'CLOUDFLARE_ACCOUNT_ID=',
  'CLOUDFLARE_API_TOKEN=',
  'GEMINI_API_KEY=',
  '# Optional. A free Hugging Face token gives more video clips a day.',
  'HF_TOKEN=',
  '# Optional. Your own LTX-2.5 server, or VEOX_VIDEO=off to keep every shot on this computer.',
  'VEOX_VIDEO_URL=',
  '',
].join('\n');

try {
  writeFileSync(new URL('../.env', import.meta.url), config, {flag: 'wx', mode: 0o600});
  console.log('Created .env with local development credentials.');
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  console.log('Using existing .env.');
}
