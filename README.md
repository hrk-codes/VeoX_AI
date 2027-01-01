# VeoX AI

**Stage 15 · Cartoon engine** · Type one sentence, get a drawn, moving 2D cartoon with sound. [How it works, limits and evidence](docs/history/STAGE_15.md) · [Rules for coding agents](AGENTS.md)

```powershell
.\scripts\postgres.ps1 -Action Start
npm.cmd run dev
```

Open http://127.0.0.1:5173. The `.env` file needs `GEMINI_API_KEY`, `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. Run `npm.cmd run cartoon:setup` once. It says which of them is missing and prints no key. Today the engine animates one four-legged animal for 4 to 15 seconds.

**Stage 14 · [Free private pilot setup](docs/history/STAGE_14.md)** · Oracle Always Free, Neon Free and the three credential fields. The 1080p export workflow passed isolated checks. Account setup and live generation are pending. Use migration 007 for hosted music keys. Private noncommercial use only.

**Stage 13 · Chat-first animation** · [Open the development preview](http://127.0.0.1:5173/) · [Flowchart, screenshots, checks and limitations](docs/history/STAGE_13.md) · [Hosted configuration](deploy/README.md)

New accounts open a blank workspace. Use **Sign in → Create account** and **API connections**. The development preview blocks generation and accepts no real keys. Migration 006 adds separate chat state without importing older media. The initial request can generate a full film when configured. Sending changes during generation creates a revision that waits for Export. Provider spending, live deployment and subscriptions remain disabled.

## Earlier studio releases

The instructions below describe the compatibility studio at `/#classic` in development and the default test build.

**Stage 12 ready for local review** · [Sign in, verify and follow the flowchart](docs/history/STAGE_12.md) · [Release report](docs/history/RELEASE_12.md) · [Deployment and recovery](deploy/README.md)

New accounts use private workspaces. Click the initial in the header or open **Settings → Workspace and account**. Billing is simulated. No new credentials are required for local work. On a Stage 11 upgrade, stop the API and worker, back up local data and run `npm.cmd run db:migrate` before starting. Migration 005 was applied to this development installation.

**Stage 11** · [Walkthrough and flowchart](docs/history/STAGE_11.md) · [Dashboard](docs/history/stage-11/dashboard.png) · [Costs](docs/COST_MODEL.md) · [Evaluations](docs/EVALS.md)

Open **Settings → Costs & performance** for the measured example, your workspace counters and creative review. Run `npm.cmd run eval:production` offline to verify the evidence or `npm.cmd run bench:production` with PostgreSQL running to repeat the experiment. No new environment settings or dependencies since Stage 10.

**Stage 10** · [Play the Cloudflare and Gemini film](docs/history/stage-10/cloud/firefly.mp4) · [Provider setup, flowchart and verification](docs/history/STAGE_10.md) · [Local narrated sample](docs/history/stage-10/firefly.mp4)

Run `npm.cmd run verify:media` to verify the delivered video offline, including audio, timestamps and captions.

Open **Soundtrack & AI visuals** under a film or a completed storyboard export. Select a voice, edit each narration line and choose music, effects or subtitles. Create a separate mix and save its video, captions and usage report. Local testing requires Windows Zira and FFmpeg. Run `npm.cmd run media:status` to check provider settings without printing secrets. Credentials alone do not start generation.

Open **3D studio** in the header or **Projects → Open 3D studio** on a phone. Drag the preview to orbit a model, select **2D layers** to edit titles, then **Render MP4**. Download JSON before closing to keep the editable data. This local editor requires WebGL 2 and uses a limited English planner.

[Stage 09 walkthrough and flowchart](docs/history/STAGE_09.md) · [Form 35](docs/history/stage-09/product.mp4) · [The Sun Gate](docs/history/stage-09/journey.mp4)

Open **2D studio** from the header, or **Projects → Open 2D studio** on a phone. Pick a film, select a scene and layer, and preview the changes. **Render MP4** produces a local silent 1280 × 720 video. **Download JSON** keeps a copy of your editable composition. Closing the editor discards its in-memory edits.

[Stage 08 walkthrough](docs/history/STAGE_08.md) · [Moon phases](docs/history/stage-08/moon.mp4) · [ZEST](docs/history/stage-08/zest.mp4) · [Little hellos](docs/history/stage-08/glow.mp4)

Choose **New storyboard → Educational → Create storyboard** to turn a prompt into a saved scene plan. You can also transcribe a short recording locally and correct the text first. The default planner is a labeled development fixture. Open a scene card to edit its direction, save a PNG, regenerate, or approve it. **History** shows prior versions and feedback. Use **Export** for JSON or a local, silent MP4. Manual and assisted production require approved previews. For a new project, **Produce automatically → Create video** explicitly authorizes illustrated motion and export for that storyboard at a $0 external limit.

[Stage 07 production and recovery walkthrough](docs/history/STAGE_07.md) · [Play the verified export](docs/history/stage-07/demo.mp4) · [See live progress](docs/history/stage-07/live.png)

[Stage 06 review walkthrough](docs/history/STAGE_06.md) · [Compare the verified previews](docs/history/stage-06/after.png)

[Stage 05 walkthrough and flowchart](docs/history/STAGE_05.md) · [Four example storyboards](docs/EVALS.md) · [Studio tour](docs/history/STAGE_04.md) · [Design](docs/DESIGN.md) · [Foundation](docs/history/STAGE_02.md) · [Renderer](docs/history/STAGE_03.md)

![One edited preview between approved scenes](docs/history/stage-06/after.png)

## Start on Windows

Upgrading a Stage 08 installation? Stop that studio with **Ctrl+C**, then run `npm.cmd ci` once for Three.js. Stage 09 has no new migration or environment setting. Skip the install if dependencies are already current.

Use Node.js 24, npm and Windows PowerShell 5.1 or PowerShell 7. Run the commands below from the repository root. For an initialized checkout, start the studio in one terminal.

```powershell
.\scripts\postgres.ps1 -Action Start
npm.cmd run dev
```

Wait for **VeoX AI ready** and open [the studio](http://127.0.0.1:5173). Keep that terminal open. If you see **VeoX AI is already running**, the existing studio passed the checks. The second terminal returns to its prompt. Use the displayed URL. The original terminal still owns the processes.

When upgrading from Stage 04, 05 or 06, stop the old studio and start PostgreSQL. Run `npm.cmd ci` if the lockfile changed, then `npm.cmd run db:migrate` before launching. Migration 003 adds a private preview index. Migration 004 adds production checkpoints and leases. Local illustrations require Chrome or Edge. Video production and the integration suite also require FFmpeg with libx264 and ffprobe. See [media setup](docs/history/STAGE_07.md).

### First install on a fresh checkout

```powershell
npm.cmd ci
npm.cmd run setup:env
.\scripts\postgres.ps1 -Action Start
npm.cmd run db:migrate
npm.cmd run dev
```

Use `npm.cmd ci` for the first install or after the dependency lockfile changes. On Windows, stop the running app with **Ctrl+C** before reinstalling. Vite can hold a native module open and cause `EPERM` when npm replaces `node_modules`.

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). The API listens on port 3000. PostgreSQL listens on port 55432. Open **Production activity** using the pulse icon to see **Database online** and **Worker online**. The [health endpoint](http://127.0.0.1:5173/api/health) returns those values as JSON. Click the project name for **New project** and saved work.

`setup:env` creates `.env` with generated credentials on the first run and preserves an existing file. The Windows script can download the pinned portable PostgreSQL 17.12 build from EDB on first use (about 386 MB for the archive). It compares its SHA-256 with the pinned checksum and uses only workspace directories. The database, binaries, local project manifests and logs are under `.local`. [PostgreSQL Windows downloads](https://www.postgresql.org/download/windows/)

If your terminal reports that `pwsh` is unrecognized, run `.\scripts\postgres.ps1 -Action Start` directly in the PowerShell window you already have open. Read `.local/postgres.log` for server output. Piping startup through `Tee-Object` on Windows can keep the pipeline open after PostgreSQL is ready.

If PowerShell reports that script execution is disabled, run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy RemoteSigned` in the current terminal and retry. This setting applies only to that terminal's PowerShell process.

Stages 01–09 require zero external API keys. Keep the generated database URLs and session secret in the ignored `.env`. The voice feature uses Windows PowerShell and installed English (US) speech recognition. Text and the sample transcript also work without speech components. See [input handling](docs/SECURITY.md#creative-inputs).

On this machine the database and environment are initialized. Sign in from any browser to access your account. For earlier cookie-owned projects use the original browser and URL, open Library and explicitly import into the chosen workspace.

### Stop or restart

Press **Ctrl+C** in the original terminal running `npm.cmd run dev`. If Windows asks `Terminate batch job (Y/N)?`, enter **Y** and press Enter. After the prompt returns, start the app again with `npm.cmd run dev`. Stop the managed database separately with the following command.

```powershell
.\scripts\postgres.ps1 -Action Stop
```

Start the database and run `npm.cmd run dev` again to reopen saved projects. Run `npm.cmd run db:migrate` whenever a new migration is added. Reapplying the same migration is safe.

### If the web or API port is unavailable

Wait a few seconds if another window is starting the app. Run the following in a second PowerShell terminal to inspect the default ports and health.

```powershell
Get-NetTCPConnection -State Listen -LocalPort 5173,3000,55432 -ErrorAction SilentlyContinue |
    Select-Object LocalPort,OwningProcess
Invoke-RestMethod http://127.0.0.1:5173/api/health
```

Port 5173 serves Vite, 3000 serves Fastify and 55432 serves PostgreSQL. With only the database running, the HTTP check will fail until you start the app. For an occupied port, use its current process ID in Task Manager to identify the owner. Stop a previous VeoX session in its own terminal. Leave unrelated applications alone. Keep Vite's lock and strict port checks enabled. The Python virtual environment does not affect this startup path.

### Existing PostgreSQL or Docker

For an existing PostgreSQL instance, set `DATABASE_URL` in your ignored `.env` and create a dedicated development database. Set `TEST_DATABASE_URL` to a different local database whose name ends in `_test`. Run the migration and dev commands above. Using an existing server replaces the portable database commands.

The optional [Compose configuration](compose.yaml) starts PostgreSQL on the same port. With the portable database stopped, set `POSTGRES_PASSWORD` in the current shell to the password in your development URL, start with `docker compose up -d --wait`, and run the migration and dev commands. The Compose setup was supplied for Docker users and remains unverified on this machine. [PostgreSQL container documentation](https://hub.docker.com/_/postgres)

### Verification

```powershell
npm.cmd run build
npm.cmd run check:release
npm.cmd run test:accounts
npm.cmd run test:studio
npm.cmd run test:dev
npm.cmd run eval:creative
npm.cmd run test:creative
npm.cmd test
npm.cmd run test:browser
npm.cmd run test:voice
npm.cmd run test:review
npm.cmd run test:production
npm.cmd run test:render
npm.cmd run test:studio-render
```

The build type-checks and packages the web interface. The integration suite uses a disposable schema in the test database. Browser checks start an isolated built app and worker. The full `test:studio` command includes the individual browser commands listed for targeted reruns. Keep PostgreSQL online and allow several minutes with Chrome, FFmpeg and ffprobe installed. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` if Chrome or Edge is installed elsewhere.

The Python virtual environment under `.research` is for Stage 01 only. Stage 02 runs on Node.js. See [SECURITY.md](docs/SECURITY.md) for local browser identity and storage behavior and [PLAN.md](docs/PLAN.md) for the staged scope.

## Render the Stage 03 proof

With Chrome, FFmpeg and ffprobe installed, run these commands from the project root. Install dependencies first if they are missing. The output is `.local/stage-03/veox-stage-03.mp4`. The repeat command also compares the rendered frames and reports playback, resource and isolation checks.

```powershell
npm.cmd run test:render
npm.cmd run render:repeat
```

[Rendering walkthrough and saved video](docs/history/STAGE_03.md)
