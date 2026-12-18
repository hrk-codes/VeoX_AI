import {randomUUID} from 'node:crypto';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {checkRole, readConfig, workerConfig} from '../server/config.ts';
import {openPool} from '../server/db/pool.ts';
import {canGenerate,cloudConfig} from '../server/director/cloud.ts';
import {launchRenderBrowser, isolatedContext, assertIsolation} from '../rendering/isolation.ts';
import {mediaTool, runTool} from '../rendering/tools.ts';

const [service = 'api', connect, ...extra] = process.argv.slice(2);
if (!['api', 'worker'].includes(service) || (connect && connect !== '--connect') || extra.length) {
  console.error('Usage: npm run check:hosted -- <api|worker> [--connect]');
  process.exit(1);
}

let step = 'host configuration';
try {
  const par=process.env.VEOX_OCI_BUCKET_URL;
  const oracle=!!par||process.env.VEOX_DIRECTOR_FREE_ONLY==='1'||!process.env.VEOX_R2_ACCOUNT_ID;
  const required = ['DATABASE_URL', 'ASSET_ROOT', 'VEOX_DIRECTOR_MASTER_KEY',
    ...(oracle?['VEOX_OCI_BUCKET_URL']:['VEOX_R2_ACCOUNT_ID', 'VEOX_R2_BUCKET', 'VEOX_R2_TOKEN'])];
  if (service === 'api') required.push('VEOX_ORIGIN', 'SESSION_SECRET');
  const missing = required.filter(name => !process.env[name]?.trim());
  if (process.env.NODE_ENV !== 'production') missing.push('NODE_ENV=production');
  if (process.env.VEOX_DIRECTOR_ENABLED !== '1') missing.push('VEOX_DIRECTOR_ENABLED=1');
  if (missing.length) {
    console.error('Missing hosted settings: ' + missing.join(', '));
    process.exit(1);
  }

  const cloud=cloudConfig();
  if (!cloud) {
    step = 'storage settings, generation mode or the independent director encryption key';
    throw new Error();
  }
  const worker = service === 'worker';
  const config = worker ? workerConfig() : readConfig();
  if(oracle){
    step='Neon direct TLS connection for the restricted service role';
    const url=new URL(config.databaseUrl);
    if(!url.hostname.endsWith('.neon.tech')||url.hostname.split('.')[0].endsWith('-pooler')||url.searchParams.get('sslmode')!=='verify-full'||
      url.username!=='veox_'+service)throw new Error();
  }
  console.log(service+' hosted settings valid. Storage '+(oracle?'Oracle':'R2')+
    '. Generation '+(!canGenerate(cloud)?'disabled':cloud.freeOnly?'free pilot':'paid')+'.');

  if (connect) {
    step = service + ' PostgreSQL connection, role restrictions and migration grants';
    const db = openPool(config.databaseUrl);
    try {
      await checkRole(db, worker);
      const {rows: [role]} = await db.query<{
        is_owner: boolean; allowed: boolean; can_read_sessions: boolean;
      }>(`
        SELECT EXISTS (
          SELECT FROM pg_class WHERE oid IN ('public.director_chats'::regclass, 'public.accounts'::regclass)
          AND pg_has_role(current_user, relowner, 'MEMBER')
        ) AS is_owner,
        has_table_privilege('public.director_chats', 'SELECT') AND
        has_table_privilege('public.director_chats', 'UPDATE') AND
        has_table_privilege('public.director_keys', 'SELECT') AND
        CASE WHEN $1::boolean THEN
          has_table_privilege('public.director_access', 'SELECT') AND
          has_table_privilege('public.worker_heartbeat', 'INSERT') AND
          has_table_privilege('public.worker_heartbeat', 'UPDATE') AND
          has_table_privilege('public.worker_heartbeat', 'DELETE')
        ELSE
          has_table_privilege('public.director_chats', 'INSERT') AND
          has_table_privilege('public.director_requests', 'INSERT') AND
          has_table_privilege('public.director_keys', 'INSERT') AND
          has_table_privilege('public.director_keys', 'UPDATE') AND
          has_table_privilege('public.director_keys', 'DELETE')
        END AS allowed,
        has_any_column_privilege('public.account_sessions', 'SELECT') AS can_read_sessions
      `, [worker]);
      if(oracle){
        const membership=await db.query("SELECT pg_has_role(current_user, 'neon_superuser', 'MEMBER') AS elevated");
        if(membership.rows[0].elevated)throw new Error();
        const migrated=await db.query("SELECT 1 FROM pg_constraint WHERE conrelid='director_keys'::regclass AND conname='director_keys_service_check' AND pg_get_constraintdef(oid) LIKE '%music%'");
        if(!migrated.rowCount)throw new Error();
      }
      if (!role.allowed || role.is_owner || (worker && role.can_read_sessions)) throw new Error();
      console.log('PostgreSQL connectivity and Director grants verified for ' + service + '.');
    } finally {
      await db.end();
    }

    step = 'read-only bucket access';
    const {VEOX_R2_ACCOUNT_ID: account, VEOX_R2_BUCKET: bucket, VEOX_R2_TOKEN: token} = process.env;
    const objects = new URL(par||'https://api.cloudflare.com/client/v4/accounts/' + account + '/r2/buckets/' + bucket + '/objects');
    objects.searchParams.set('prefix', 'preflight-' + randomUUID());
    objects.searchParams.set('limit', '1');
    const response = await fetch(objects, {headers: par?{}:{Authorization: 'Bearer ' + token},
      signal: AbortSignal.timeout(12000), redirect: 'error'});
    if (!response.ok) {
      await response.body?.cancel();
      console.error('Storage returned HTTP ' + response.status + '.');
      throw new Error();
    }
    const listing=await response.json();
    if (par?!Array.isArray(listing.objects):!listing.success) throw new Error();
    console.log('Private object listing verified. Upload permissions still need a write test.');

    if (worker) {
      step = 'FFmpeg, ffprobe and sandboxed Chromium with WebGL 2';
      for (const tool of ['ffmpeg', 'ffprobe'] as const) await runTool(await mediaTool(tool), ['-version']);
      const scratch = await mkdtemp(join(tmpdir(), 'veox-host-check-'));
      try {
        const browser = await launchRenderBrowser(scratch, true);
        try {
          const context = await isolatedContext(browser, 640, 360);
          await assertIsolation(context, scratch);
          const page = await context.newPage();
          if (!await page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl2')))) throw new Error();
        } finally {
          await browser.close();
        }
      } finally {
        await rm(scratch, {recursive: true, force: true, maxRetries: 4});
      }
      console.log('FFmpeg, ffprobe, browser isolation and WebGL 2 available.');
    }
  } else {
    console.log('Add --connect to check PostgreSQL and storage using the configured services.');
  }
} catch {
  console.error('Hosted check stopped at ' + step + '. Check settings or permissions for that step.');
  process.exitCode = 1;
}
