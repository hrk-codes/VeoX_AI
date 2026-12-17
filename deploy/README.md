# Release and recovery runbook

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
7. Before public use, resolve the remaining [release gates](../docs/RELEASE_12.md). These include proxy and role validation on the target host. Roll back by stopping writes and starting the previous compatible build against a separately restored snapshot. Never point old code at an incompatible database or edit applied migrations.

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
