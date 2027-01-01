import {loadEnvFile} from 'node:process';
import {resolve,isAbsolute,relative,sep} from 'node:path';
import type {Pool} from 'pg';
import {fileURLToPath} from 'node:url';

export const rootDir = fileURLToPath(new URL('../', import.meta.url));
export const localHost = '127.0.0.1';

export function loadLocalEnv() {
  if(process.env.NODE_ENV==='production')return;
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

function assetDirectory(){
  const value=process.env.ASSET_ROOT;
  if(process.env.NODE_ENV==='production'&&(!value||!isAbsolute(value)))throw new Error('Use an absolute private ASSET_ROOT in production.');
  const path=resolve(rootDir,value??'.local/assets');
  for(const folder of ['web','dist','node_modules','shared']){
    const diff=relative(resolve(rootDir,folder),path);
    if(!isAbsolute(diff)&&diff!=='..'&&!diff.startsWith('..'+sep))throw new Error('Asset storage must be private.');
  }
  return path;
}

export async function checkRole(pool:Pool,worker:boolean){
  if(process.env.NODE_ENV!=='production')return;
  const {rows}=await pool.query(`SELECT rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls AS privileged,
    has_table_privilege(current_user,'accounts','SELECT') AS credentials
    FROM pg_roles WHERE rolname=current_user`);
  if(!rows.length||rows[0].privileged||(worker&&rows[0].credentials))throw new Error('Use a restricted service role.');
}

export function previewGeminiKey(){
  return process.env.NODE_ENV!=='production'&&process.env.VEOX_PREVIEW_GEMINI_FREE==='1'
    ?process.env.GEMINI_API_KEY?.trim()??'':'';
}

export function workerConfig(){
  loadLocalEnv();
  const connection=databaseUrl('DATABASE_URL');
  const geminiKey=previewGeminiKey();
  // The local cartoon studio receives the provider keys directly. Child processes never inherit them.
  const {GEMINI_API_KEY,CLOUDFLARE_ACCOUNT_ID,CLOUDFLARE_API_TOKEN,HF_TOKEN,VEOX_VIDEO,VEOX_VIDEO_URL}=process.env;
  for(const key of ['HF_TOKEN','CLOUDFLARE_ACCOUNT_ID','CLOUDFLARE_API_TOKEN','GEMINI_API_KEY','SESSION_SECRET','TEST_DATABASE_URL','DATABASE_URL'])
    delete process.env[key];
  return {databaseUrl:connection,assetRoot:assetDirectory(),logLevel:process.env.LOG_LEVEL??'info',geminiKey,
    keys:{GEMINI_API_KEY,CLOUDFLARE_ACCOUNT_ID,CLOUDFLARE_API_TOKEN,HF_TOKEN,VEOX_VIDEO,VEOX_VIDEO_URL}};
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
  const production=process.env.NODE_ENV==='production';
  const origin=production?process.env.VEOX_ORIGIN:process.argv.includes('--built')?
    'http://'+localHost+':'+apiPort:'http://'+localHost+':'+webPort;
  if(!origin||production&&(!origin.startsWith('https://')||new URL(origin).origin!==origin||/^(.)\1+$/.test(sessionSecret)))
    throw new Error('Production requires a canonical HTTPS VEOX_ORIGIN and a private session secret.');
  return {
    production,
    sessionSecret,
    logLevel,
    webPort,
    apiPort,
    origin,
    assetRoot:assetDirectory(),
    databaseUrl: databaseUrl(options.test ? 'TEST_DATABASE_URL' : 'DATABASE_URL'),
  };
}

export type Config = ReturnType<typeof readConfig>;
