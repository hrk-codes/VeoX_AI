# Stage 12 · Accounts, private workspaces and test billing

**17 December 2026 · Local review build** · [Open VeoX](http://127.0.0.1:5173/) · [Release report](RELEASE_12.md) · [Operations](../../deploy/README.md)

![Local registration screen using the Stage 09 Sun Gate render](stage-12/register.png)

## Follow a video through the system

```mermaid
flowchart TD
  A[Register or sign in · React] --> B[Fastify · rate limit and scrypt verification]
  B --> C[HttpOnly session cookie]
  C --> D{Valid PostgreSQL session?}
  D -->|No| E[Sign in · protected API returns 401]
  D -->|Yes| F[Active private workspace]
  F --> L[Project library · search and open]
  F --> U[Usage and test subscription]
  U --> Q[Workspace limits in PostgreSQL]
  L --> P[Text or corrected Windows voice transcript]
  P --> I[Local planner · saved storyboard]
  I --> R[Preview, edit and approve scene revisions]
  R --> G{Permissions and quota available?}
  Q --> G
  F --> S[Standalone 2D or 3D studio]
  S --> G
  G -->|No| X[Stop and show reason]
  G -->|Storyboard| W[Node worker · lease and checkpoint]
  W --> H[Reuse verified clips or capture changed frames]
  G -->|Standalone| J[API render lock · reuse or render master]
  H --> K[HyperFrames, sandboxed Chrome and FFmpeg]
  J --> K
  K --> V[Verified MP4 · preview and download]
  V --> M[Optional separate soundtrack mix]
  M --> N[Check quota and per-mix consent before generation]
  N --> Y[MP4, captions and usage report]
```

**How isolation works.** The session selects a workspace on the server. The browser never supplies an owner ID for a new project. The API checks ownership again for each manifest, preview, revision and video. When you switch workspaces, the editor reloads the project list. Download standalone film JSON before closing it. Standalone drafts remain in the editor and do not populate the saved storyboard library.

## 1 · Start or verify

The local installation has migration 005. There is no new API key, Python environment or package requirement. If the studio is already running, open the link above. Otherwise use Windows PowerShell from the project root.

```powershell
Set-Location "D:\VeoX AI"
.\scripts\postgres.ps1 -Action Start
npm.cmd run dev
```

Wait for **VeoX AI ready**. In a second terminal run the following.

```powershell
Set-Location "D:\VeoX AI"
Invoke-RestMethod http://127.0.0.1:5173/api/health
curl.exe -s -o NUL -w "%{http_code}" http://127.0.0.1:5173/api/projects
```

Expect database and worker online, then **401**. The terminal has no browser cookie. This is a successful isolation check. Do not copy an actual cookie into your terminal.

## 2 · Register and check privacy

1. Click **Create account**. Enter a display name, email and unique password of 12–128 characters. The email identifies your local login. There is no email delivery, address verification or forgotten-password service. Keep your password safe.
2. Open your initial in the header or **Settings → Workspace and account**. The **Library** tab shows the active workspace. Use the **Account** tab to rename it, create up to two more, edit your name or change your password. Changing the password signs out other sessions. Signing back in opens the first workspace.
3. If this browser has an earlier valid VeoX ownership cookie, the library offers an import. Confirm the correct account and destination first. This is a one-time move of all projects owned by that cookie. Existing revisions, previews and MP4s keep their IDs. No projects are imported automatically. A different browser, expired legacy cookie or changed signing secret cannot establish earlier ownership.
4. Create a storyboard. Switch to another workspace. Its library should be empty. Switch back to recover your project. Open a private browser window, register a second account and confirm it cannot see the first library. Sign out after testing.

![Searchable workspace library](stage-12/library.png)

## 3 · Create, review and export

1. From **New storyboard**, enter “Explain the water cycle to children in 6 seconds. Blue and gold paper cutouts. No narration.” For voice, use the microphone, record a short English instruction, transcribe, then correct the text before submitting. Windows English speech components are needed for transcription.
2. Keep automatic production unchecked. Click **Create storyboard**. Select the middle card, choose **Edit scene**, change the on-screen title and save. Approve each scene after it looks right. A locked scene must be explicitly unlocked to edit.
3. Select **Export → assisted → Start production**, then **Animate**. Check progress, play the result and download the MP4. The example has three two-second clips, 180 frames at 30 fps and a 960 × 540 silent output. Try **Cancel production**, reload and **Resume production** during another render to inspect checkpoint recovery.
4. For 2D, open **2D studio**, enter “A 5 second firefly story”, click **Plan film**, edit a layer and render the MP4. For **3D studio**, choose a product or landscape, move the camera and render. Both use 1280 × 720. These are separate exports. The 3D viewport requires WebGL 2.
5. In **Soundtrack & AI visuals**, select **No voice** and music for a purely local test. Save the separate copy. Operator-controlled cloud generation is disabled on new accounts. Simulated upgrades do not enable it.

[Play the verified six-second export](stage-07/demo.mp4) · [See the Stage 12 export screen](stage-12/playback.png)

## 4 · Inspect usage and test billing

Open **Workspace and account → Usage & plan**. Compare the saved-project count and daily export counter. Click **Simulate Studio upgrade**, then **Cancel test subscription**. Both changes cost $0. Watch limits change while existing usage remains. Switch workspace to see separate counters. Choose **View costs & performance** for render measurements.

![Usage counters and test-only plan control](stage-12/usage.png)

| Test tier | Active projects | Daily export starts |
|---|---:|---:|
| Free | 20 | 10 |
| Studio | 100 | 60 |

Usage resets at 00:00 UTC, 05:30 India time. A new storyboard production, sample render, standalone render or mix uses one slot. An accepted job still counts if it fails, is cancelled or reuses cached media. Resume and repeat submission of the same storyboard run consume no additional slot. Downgrading preserves work and blocks further additions when over quota. No payment integration can charge a card.

## 5 · Run automated checks

```powershell
npm.cmd run build
npm.cmd run check:release
npm.cmd run test:accounts
npm.cmd test
npm.cmd run test:studio
npm.cmd run eval:production
```

The browser suite launches an isolated copy of the compiled UI, API, worker, temporary asset directory and test schema. Leave PostgreSQL running. Expect several minutes of Chrome and FFmpeg work. The release check reports local HTTP and an elevated development database role. Those are launch blockers. The missing-image recovery test prints deliberate retry failures. Look at the final pass and fail counts. [All commands and scope](RELEASE_12.md)

## 6 · Read the implementation

| Source | What to inspect |
|---|---|
| [Migration 005](../../server/db/migrations/005_accounts.sql) | The composite session foreign key prevents a workspace from belonging to another account. |
| [Account routes](../../server/api/accounts.ts) · [session](../../server/api/session.ts) | Follow registration, password verification, session lookup, legacy import and the replay-safe test event. |
| [Account UI](../../web/src/Accounts.tsx) · [editor](../../web/src/App.tsx) | Follow sign-in, active workspace selection and the account panel. |
| [Project limits](../../server/projects/limits.ts) · [production](../../server/jobs/production.ts) | Follow the workspace lock, UTC counter and transaction rollback on quota failure. |
| [Worker](../../server/jobs/start.ts) · [capture isolation](../../rendering/isolation.ts) | Follow heartbeats, cancellation, offline browser contexts and restricted subprocess environments. |
| [Release UI](../../server/api/static.ts) · [deployment checks](../../scripts/release.ts) | Inspect the built-file inventory and environment checks. |
| [Security tests](../../tests/accounts.test.ts) · [browser test](../../tests/accounts-browser.test.ts) | Compare two users, parallel quota claims, rejected tampering and the end-to-end account flow. |

Stop here for final product review. No public launch or real billing is authorized.
