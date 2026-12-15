import {loadEnvFile} from 'node:process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

export const rootDir = fileURLToPath(new URL('../', import.meta.url));
export const localHost = '127.0.0.1';

export function loadLocalEnv() {
  try {
    loadEnvFile(resolve(rootDir, '.env'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

function readPort(name: string, fallback: number) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1024 || value > 65535) {
    throw new Error(name + ' must be a port between 1024 and 65535.');
  }
  return value;
}

function databaseUrl(envKey: 'DATABASE_URL' | 'TEST_DATABASE_URL') {
  let url: URL;
  try {
    url = new URL(process.env[envKey] ?? '');
  } catch {
    throw new Error(envKey + ' is missing or invalid. Run npm run setup:env.');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.password || url.password === 'CHANGE_ME') {
    throw new Error(envKey + ' must be a PostgreSQL URL with a configured password.');
  }
  if (envKey === 'TEST_DATABASE_URL' &&
      (!['localhost', localHost].includes(url.hostname) || !url.pathname.endsWith('_test') ||
        url.pathname === new URL(process.env.DATABASE_URL ?? 'postgresql://localhost/').pathname ||
        url.search || url.hash)) {
    throw new Error('TEST_DATABASE_URL requires a separate loopback database with a name ending in _test.');
  }
  return url.toString();
}

export function readConfig(options: {test?: boolean} = {}) {
  loadLocalEnv();
  const sessionSecret = process.env.SESSION_SECRET ?? '';
  if (!/^[a-f0-9]{64}$/i.test(sessionSecret)) {
    throw new Error('SESSION_SECRET must be 64 hex digits. Run npm run setup:env.');
  }
  const logLevel = process.env.LOG_LEVEL ?? 'info';
  if (!['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'].includes(logLevel)) {
    throw new Error('LOG_LEVEL is invalid.');
  }
  const webPort = readPort('WEB_PORT', 5173);
  const apiPort = readPort('API_PORT', 3000);
  if (apiPort === webPort) throw new Error('API_PORT and WEB_PORT must differ.');
  return {
    sessionSecret,
    logLevel,
    webPort,
    apiPort,
    origin: 'http://' + localHost + ':' + webPort,
    assetRoot: resolve(rootDir, process.env.ASSET_ROOT ?? '.local/assets'),
    databaseUrl: databaseUrl(options.test ? 'TEST_DATABASE_URL' : 'DATABASE_URL'),
  };
}

export type Config = ReturnType<typeof readConfig>;
