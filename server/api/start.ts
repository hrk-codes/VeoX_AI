import {localHost, readConfig,checkRole,previewGeminiKey} from '../config.ts';
import {openPool} from '../db/pool.ts';
import {cloudConfig} from '../director/cloud.ts';
import {localPreview} from '../director/preview.ts';
import {buildApp} from './app.ts';
import {registerBuild} from './static.ts';

const config = readConfig();
const pool = openPool(config.databaseUrl);
const app = buildApp(config,pool,undefined,cloudConfig()??localPreview(config.databaseUrl,config.assetRoot,previewGeminiKey()));
pool.on('error', error => app.log.error({code: (error as NodeJS.ErrnoException).code}, 'idle PostgreSQL connection failed'));

async function stop() {
  await app.close();
  await pool.end();
}

process.once('SIGINT', () => void stop());
process.once('SIGTERM', () => void stop());

try {
  if(config.production&&process.env.VEOX_DIRECTOR_ENABLED==='1'&&!cloudConfig())
    throw new Error('Incomplete hosted configuration');
  await checkRole(pool,false);
  await pool.query('SELECT 1 FROM worker_heartbeat LIMIT 1');
  await pool.query('SELECT creative_spec FROM project_revisions LIMIT 0');
  await pool.query('SELECT dependency_key FROM scene_previews LIMIT 0');
  await pool.query('SELECT payload FROM productions LIMIT 0');
  await pool.query('SELECT digest FROM account_sessions LIMIT 0');
  await pool.query('SELECT payload FROM director_chats LIMIT 0');
  if(process.argv.includes('--built')||config.production)registerBuild(app);
  await app.listen({host: localHost, port: config.apiPort});
  process.send?.('ready');
} catch (error) {
  const code = (error as NodeJS.ErrnoException).code;
  app.log.error({code}, 'API startup failed. Check PostgreSQL, migrations and the API port.');
  await stop();
  process.exitCode = 1;
}
