# VeoX AI

VeoX AI is building a video-production workspace directed through text and voice. The local application creates projects with an opening scene and downloads a JSON manifest. A separate CLI renders and verifies a ten-second motion graphics composition. [Stage 02 walkthrough](docs/STAGE_02.md) · [Stage 03 video and complete flowchart](docs/STAGE_03.md)

## Start on Windows

Use Node.js 24, npm and Windows PowerShell 5.1 or PowerShell 7. From the project root run these commands in order.

```powershell
Set-Location -LiteralPath 'D:\VeoX AI'
npm.cmd ci
npm.cmd run setup:env
.\scripts\postgres.ps1 -Action Start
npm.cmd run db:migrate
npm.cmd run dev
```

Use `npm.cmd ci` for the first install or after the dependency lockfile changes. On Windows, stop the running app with **Ctrl+C** before reinstalling. Vite can hold a native module open and cause `EPERM` when npm replaces `node_modules`.

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). The API listens on port 3000. PostgreSQL listens on port 55432. The header should show **Database online** and **Worker online**. The [health endpoint](http://127.0.0.1:5173/api/health) returns those values as JSON.

`setup:env` creates `.env` with generated credentials on the first run and preserves an existing file. The Windows script can download the pinned portable PostgreSQL 17.12 build from EDB on first use (about 386 MB for the archive). It compares its SHA-256 with the pinned checksum and uses only workspace directories. The database, binaries, local project manifests and logs are under `.local`. [PostgreSQL Windows downloads](https://www.postgresql.org/download/windows/)

If your terminal reports that `pwsh` is unrecognized, run `.\scripts\postgres.ps1 -Action Start` directly in the PowerShell window you already have open. Read `.local/postgres.log` for server output. Piping startup through `Tee-Object` on Windows can keep the pipeline open after PostgreSQL is ready.

If PowerShell reports that script execution is disabled, run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy RemoteSigned` in the current terminal and retry. This setting applies only to that terminal's PowerShell process.

Stages 01–03 require zero external API keys. Keep the generated database URLs and session secret in the ignored `.env`. Add a provider key only after a later stage selects and implements that provider. Share variable names or error codes when troubleshooting, without sharing secret values.

On this workspace the database and environment are already initialized. Use the same browser profile and URL to retrieve its projects. A different browser profile starts a separate workspace.

### Stop or restart

Press **Ctrl+C** in the terminal running `npm.cmd run dev`. Stop the managed database separately with the following command.

```powershell
.\scripts\postgres.ps1 -Action Stop
```

Start the database and run `npm.cmd run dev` again to reopen saved projects. Run `npm.cmd run db:migrate` whenever a new migration is added. Reapplying the same migration is safe.

### Existing PostgreSQL or Docker

For an existing PostgreSQL instance, set `DATABASE_URL` in your ignored `.env` and create a dedicated development database. Set `TEST_DATABASE_URL` to a different local database whose name ends in `_test`. Run the migration and dev commands above. Using an existing server replaces the portable database commands.

The optional [Compose configuration](compose.yaml) starts PostgreSQL on the same port. With the portable database stopped, set `POSTGRES_PASSWORD` in the current shell to the password in your development URL, start with `docker compose up -d --wait`, and run the migration and dev commands. The Compose setup was supplied for Docker users and remains unverified on this machine. [PostgreSQL container documentation](https://hub.docker.com/_/postgres)

### Verification

```powershell
npm.cmd run build
npm.cmd test
npm.cmd run test:browser
```

The build type-checks the code and packages the web interface. The integration suite needs PostgreSQL and creates a disposable schema inside the test database. The browser test needs the running app and checks create, reload, download and delete in Chrome. It uses a fresh browser context. A custom browser binary can be set with `PLAYWRIGHT_CHROMIUM_EXECUTABLE` if Chrome or Edge is installed elsewhere.

The Python virtual environment under `.research` is for Stage 01 only. Stage 02 runs on Node.js. See [SECURITY.md](SECURITY.md) for local browser identity and storage behavior and [PLAN.md](PLAN.md) for the staged scope.

## Render the Stage 03 proof

With Chrome, FFmpeg and ffprobe installed, run these commands from the project root. Install dependencies first if they are missing. The output is `.local/stage-03/veox-stage-03.mp4`. The repeat command also compares the rendered frames and reports playback, resource and isolation checks.

```powershell
npm.cmd run test:render
npm.cmd run render:repeat
```

[Rendering walkthrough and saved video](docs/STAGE_03.md)
