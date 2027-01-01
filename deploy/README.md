# Release and recovery runbook

For the current pilot, follow the [Oracle and Neon setup](../docs/history/STAGE_14.md). Migrate through 007. Supply a separate Oracle bucket request URL for each role. Keep billing at zero. Set the free-only flag after checking the plans. The following R2 and Lyria instructions describe the earlier profile and do not apply to this pilot.

## Stage 13 · Hosted chat profile

The following is configuration guidance for an approved pilot. No remote service or budget has been activated. The [review guide](../docs/history/STAGE_13.md) covers development and verification without any provider secrets.

1. Use the restricted database identities, HTTPS origin, API session secret, proxy and runtime tools below. Apply migration 006 on a backed-up managed PostgreSQL instance and apply [the grants](roles.sql). The `director_access` view exposes only workspace identifiers and cloud eligibility to the worker. The API and worker share the database and private object bucket. The shared local media volume requirement below applies to the older studio. The current config parser still requires an absolute private `ASSET_ROOT` in production. Keep temporary worker directories private and disposable.
2. Build with `VEOX_DIRECTOR_ENABLED=1` and run `npm.cmd run check:release` with the same flag. Verify that no sample videos are packaged. Set this flag on both production services with `NODE_ENV=production`. Never include storage tokens or production database secrets in the frontend build process.
3. Inject the same independent `VEOX_DIRECTOR_MASTER_KEY` into both services using a secret manager. Generate 32 random bytes represented by 64 hex characters. Keep an independently protected recovery copy. Changes require re-encryption of existing credential rows. Also inject `VEOX_R2_ACCOUNT_ID`, `VEOX_R2_BUCKET` and a least-privilege `VEOX_R2_TOKEN` for private reads and writes. These settings are separate from each user's Cloudflare Workers AI token.
4. Keep `VEOX_DIRECTOR_ALLOW_BILLING` unset or zero. A trusted administrator must separately enable the intended account with the existing cloud access process. This allows credential setup. Users add a Gemini key and a Cloudflare account ID and AI token through the authenticated connections panel. Do not request secrets over chat. No local speech or illustration fallback is active. Only after explicit authorization for billable use, verification of provider terms and spending controls would both services use a value of 1. One send can then start multiple provider requests automatically.
5. Check HTTPS sessions, tenant boundaries, worker heartbeat, one-shot cancellation, private playback ranges, provider access and logs on the target environment. The older subscription simulator does not cap these provider costs. Configure external quotas before enabling calls. Back up PostgreSQL and object storage together and verify restore using the separately held encryption key. Establish object retention and deletion, including unattached uploads after interruption. The local backup utility does not cover hosted objects.

## Stage 12 · Compatibility profile

## Local release rehearsal

Use Node 24, npm, a private PostgreSQL database, Chrome or Edge with sandbox support, and FFmpeg with libx264 plus ffprobe. Keep the pinned development dependencies on rendering hosts. The runtime uses Playwright Core, HyperFrames Core and Vite for trusted 3D compilation. Windows speech and Zira require Windows components. The [development setup](../README.md) initializes PostgreSQL. For an existing installation stop the old studio before changing dependencies or taking a snapshot.

```powershell
Set-Location "D:\VeoX AI"
.\scripts\postgres.ps1 -Action Start
npm.cmd run backup
npm.cmd run db:migrate
npm.cmd run build
npm.cmd run check:release
npm.cmd run worker
```

Run `npm.cmd ci` before the first build on a clean checkout with no dependencies. A first installation with no private assets yet can skip backup. On an upgrade, verify the printed backup name as described below before migrating. In a second terminal run `npm.cmd start` from the same directory. Without production variables this serves the compiled studio and API together at [http://127.0.0.1:3000](http://127.0.0.1:3000). Keep the Vite development stack stopped for this rehearsal. Both profiles use the API port. Verify `/api/health`. Use Ctrl+C in both terminals to stop.

## Production configuration for a controlled host

These are preparation steps. No remote infrastructure or public endpoint was created. Use an isolated environment and obtain launch approval first.

1. Build a reviewed checkout using `npm.cmd ci` and `npm.cmd run build`. Retain the lockfile, compiled UI, notices, application source, trusted templates, shared code and scripts. Never ship developer data or a local `.env`. Keep the executable directory read-only for services. Place the absolute asset directory on a separate private volume. The two services must see the same files.
2. Provision a dedicated PostgreSQL database and three separate identities through an administrator. Use a migration owner and restricted non-owner LOGIN roles `veox_api` and `veox_worker` without inherited administrator privileges. Run `npm.cmd run db:migrate` using the migration owner, then apply [roles.sql](roles.sql) to that database as administrator. The SQL assumes the public schema and fresh service roles. Verify effective grants before admitting traffic. The worker needs no access to password hashes or session tokens. Protect database traffic and restrict connections at the host.
3. Use separate OS service users. Inject secrets into each process from protected service settings. Use `NODE_ENV=production`, `DATABASE_URL` for the appropriate role, an absolute `ASSET_ROOT` outside the served tree and `LOG_LEVEL=info`. For migration and API supply `SESSION_SECRET` as 32 cryptographically random bytes encoded as 64 hex characters and `VEOX_ORIGIN` as the exact HTTPS origin without a trailing slash. These are deployment settings. Existing local values are enough for local review. Production skips dotenv loading. The worker needs neither session secret nor provider keys.
4. Start `node server/jobs/start.ts` and `node server/api/start.ts --built` as supervised services. Keep the API on loopback port 3000. Configure a private reverse proxy using the [Caddy template](Caddyfile) only after domain approval. Set `VEOX_DOMAIN` on that proxy. Preserve Origin, cookies, byte ranges and streaming. Require trusted TLS, source-aware edge limits, adequate render timeouts and host firewall rules. The API counts login traffic behind a proxy at the shared peer IP. Its in-memory rate counters are single-process safeguards. Do not scale to multiple API replicas without coordinated limits.
5. Run `npm.cmd run check:release` with API settings. Confirm the elevated role flag is false. Check that the worker cannot read the accounts table, the cookie has Secure, anonymous project calls return 401, cross-account projects return 404, playback ranges work, a new project survives restart and both heartbeats are healthy. Confirm the application and browser do not expose service credentials.
6. Forward redacted JSON logs to an approved private sink. Alert on worker offline for more than 15 seconds, persistent 5xx, repeated 429, stalled leases, renderer crashes and low disk. Set OS CPU, RAM, network and disk limits. The worker is separate, but standalone films and mixes still execute through the API process. This setup does not provide a VM boundary per job.
7. Before public use, resolve the remaining [release gates](../docs/history/RELEASE_12.md). These include proxy and role validation on the target host. Roll back by stopping writes and starting the previous compatible build against a separately restored snapshot. Never point old code at an incompatible database or edit applied migrations.

## Backup and recovery

Stop both processes and all writers first. Keep local PostgreSQL running. Wait at least 15 seconds after an abrupt stop. Ensure enough storage for a duplicate database and asset tree. The helper uses local PostgreSQL binaries under `.local\pgsql\bin` or the PATH, accepts loopback DB URLs and requires a maintenance role that can create a temporary database.

```powershell
npm.cmd run backup
$snapshot = (Get-ChildItem .local\backups -Directory | Where-Object Name -Match '^\d{4}-' | Sort-Object Name -Descending | Select-Object -First 1).Name
npm.cmd run backup:verify -- $snapshot
```

[Recovery helper](../scripts/recovery.ts) writes a custom PostgreSQL dump, private asset copy and SHA-256 manifest. It excludes session rows and heartbeats. The dump contains private project data and password hashes. The copy is local and unencrypted by the script. Restrict its ACL, encrypt the volume and maintain separate protected retention copies and secrets. Use only trusted archives. The [PostgreSQL backup reference](https://www.postgresql.org/docs/17/app-pgdump.html) describes dump formats and restore tooling.

Verification restores into a newly created random database, checks row counts and every copied file digest, checks for zero restored sessions, then removes only its temporary restore resources. It never overwrites the source. For actual recovery, stop services, verify the chosen backup, provision a fresh empty database and use `pg_restore --exit-on-error --no-owner --no-privileges --dbname=<new-database> <snapshot>\postgres.dump` with protected connection settings. Copy the backup's assets to a new private volume. Apply role grants and any reviewed forward migrations. Point both services at the new targets, use a rotated session secret and verify accounts, media and recovery in isolation before switching traffic. Keep the previous data available for rollback. Pre-account backups need the original signing secret if legacy import must still work.

## Optional cloud permission

All accounts start with hosted generation disabled. The test tier cannot change it. With explicit permission from the account owner, a trusted local administrator can use `npm.cmd run cloud:access -- allow <account-uuid>` or `npm.cmd run cloud:access -- deny <account-uuid>`. Replace the placeholder with the account ID shown under Account. This command requires administrative database access. Verify the user through a trusted channel first. Email ownership is not verified. No permission was granted by the Stage 12 build. Existing per-mix consent and free-only confirmation still apply.
