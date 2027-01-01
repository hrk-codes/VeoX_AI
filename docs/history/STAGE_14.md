# VeoX · Private Full HD pilot

18 December 2026 · Implementation tested with isolated provider responses. Live activation waits for free accounts and credentials.

## Try a prompt locally

Sign in at [VeoX](http://127.0.0.1:5173/) and send “Animate a blue ball rising across the screen.” Open **Production** to see the storyboard, preview artwork, animation and export. The local template creates a silent four-second 1080p MP4 with captions. After a revision, choose **Export** to make the new clip.

For cloud storyboarding and microphone transcription, obtain a key from [Google AI Studio](https://aistudio.google.com/api-keys) on a project that has no billing attached. Set the following in the local `.env` and restart VeoX.

```dotenv
GEMINI_API_KEY=your_api_key
VEOX_PREVIEW_GEMINI_FREE=1
```

The app shows **Gemini planning + local render** when the key is configured. Start a new chat to use it. The preview uses local shapes and captions in both modes. The key's eligibility is checked by Gemini when the API is called. A rejected request shows the provider's HTTP status under the failed step.

The API binds to loopback and the preview requires a loopback database. The scene jobs use the existing queue and renderer, with media saved in the private local asset directory. Hosted jobs retain their separate provider and access requirements. To verify from the repository root, run `npm.cmd run build` and `npm.cmd run test:director` with the development test database available.

## What you need to do

1. Sign up for [Oracle Cloud Free Tier](https://www.oracle.com/cloud/free/). Choose a home region near you. [Card verification](https://www.oracle.com/cloud/free/faq/) can place a temporary hold. Stay on the free account. Skip paid upgrades and stop if the console shows a charge. Do not rely on trial credits.
2. Sign in to [Neon](https://console.neon.tech/) on the [Free plan](https://neon.com/pricing). Create one empty project named **veox-pilot** near the Oracle region. Leave database administration to the operator. Keep the connection string private.
3. Keep the two project names and regions handy. Those are safe to share. A signed-in session or secure operator access is still needed to provision the host. Do not paste account passwords, tokens, storage URLs, SSH keys, connection strings or card information in chat.
4. Once the private site is running, create your VeoX account. Open **Account** and give the operator the account ID so they can enable the pilot. Then open **API connections**, verify your plans and check the private-use box. Use only non-sensitive test inputs. Google’s free tier may use submitted content to improve its products. Check [current eligibility and pricing](https://ai.google.dev/gemini-api/docs/pricing).

| VeoX field | How to obtain the value | What it does |
|---|---|---|
| Planning | In [Google AI Studio](https://aistudio.google.com/api-keys), create a Gemini API key on a free project with billing disconnected. | Scene planning, spoken narration and voice commands |
| Visuals | In [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/get-started/rest-api/), use the REST API flow to create a Workers AI token. Combine the account ID and token as `ACCOUNT_ID:TOKEN`. Stay on [Workers Free](https://developers.cloudflare.com/workers-ai/platform/pricing/). | Scene artwork |
| Music | Create a [Freesound API credential](https://freesound.org/apiv2/apply/). Enter the API key. | Existing CC0 instrumental previews, selected by instrument or mood |

The [Freesound API terms](https://freesound.org/docs/api/terms_of_use.html) limit free API use to noncommercial purposes. Keep this pilot and its exports private and noncommercial. Check the linked track before reuse. The filter checks metadata and cannot guarantee the absence of vocals or verify the uploader’s rights. No commercial launch, monetized videos or distribution under these pilot settings.

**Configured** means a credential was saved. VeoX cannot determine free-tier eligibility or billing status from a key. Keep billing off in every provider dashboard. Quota errors stop the run. Do not upgrade if the free tier is unavailable.

## First film

Try **New chat → 3D** and send “Make a 15-second animation of three glass planets meeting at dawn. Give each planet a short line of English narration and use gentle piano.” One send starts the entire job.

```text
Prompt → Gemini script → illustrated scenes + transcripts → CC0 track
       → narration + animation → audio mix + captions → private MP4
                         ↓
        Send a change → revised draft → Export → replacement MP4
```

Open **Production** for real scene progress. Choose **Direct scene** to type or dictate a change. Review the transcription, then send. This invalidates the earlier attempt. A draft waits for **Export**. The last complete export remains playable. Manual editing unlocks after completion. Final videos have no app watermark.

The worker requests 1920 × 1080 backgrounds and captures Canvas or WebGL at 1920 × 1080, 30 fps. The planner targets 15–30 seconds by default. Speech can extend a scene. Jobs are limited to eight scenes, 60 seconds total, 30 minutes of worker time and 95 MiB per stored object. Motion comes from programmable layers and geometric 3D objects over illustrated backgrounds. Complex character acting, accurate physical interactions and consistent identity across scenes are unverified.

## Operator setup

1. In the Oracle home region use an [Always Free eligible A1 Flex](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) VM within the tenancy’s total free allowance, at most 2 OCPUs and 12 GB RAM for this pilot. Check boot storage, network, object quotas and available capacity. Use only free resources. If capacity is unavailable, wait. Keep access private. Restrict SSH to the operator. Keep the API on loopback behind a private trusted HTTPS proxy. Never expose the database or the development server.
2. Create a dedicated empty **private** Standard bucket, for example `veox-pilot`. Disable public access. Create two short-lived [bucket pre-authenticated requests](https://docs.oracle.com/en-us/iaas/Content/Object/Tasks/usingpreauthenticatedrequests_topic-To_create_a_preauthenticated_request_for_all_objects_in_a_bucket.htm) with listing enabled for preflight. Grant the API read access and the worker read/write. Keep each full URL ending in `/o/` in the corresponding service secret store. Anyone who obtains it has the granted access until expiration or revocation. Renew before expiration. Revoke after testing. Do not configure R2.
3. Install Node 24, npm, FFmpeg with libx264, ffprobe, fonts and sandbox-capable Chromium on the VM. Verify ARM64 browser isolation and WebGL 2 before accepting the host. Use separate non-root service users and private temporary directories. From a clean checkout run `npm ci` including development dependencies. In a build environment without secrets run `VEOX_DIRECTOR_ENABLED=1 npm run build` on Linux. Preserve the lockfile and notices.
4. Create `veox_api` and `veox_worker` as restricted LOGIN roles via [SQL in Neon](https://neon.com/docs/manage/roles). Roles made in the dashboard may inherit administrative privileges. Create each with `CREATE ROLE veox_api LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;` and the equivalent for the worker. Use the interactive psql command `\password veox_api`, then `\password veox_worker`. Use unique random credentials. Select direct Neon endpoints and set `sslmode=verify-full`.
5. With the separate migration owner's connection and the API origin, session and asset settings injected, review and run `npm run db:migrate` through [007](../../server/db/migrations/007_pilot_music.sql) on the new database. Back up first for an upgrade. Apply [roles.sql](../../deploy/roles.sql) as owner. Never run either service with owner credentials.

| Secret or setting | Placement |
|---|---|
| `NODE_ENV=production`, `VEOX_DIRECTOR_ENABLED=1`, `VEOX_DIRECTOR_ALLOW_BILLING=0` | Both services |
| `VEOX_DIRECTOR_FREE_ONLY=0` | Both services during setup. Change to 1 on both for the verified free pilot. Oracle rejects billing mode. |
| `DATABASE_URL`, `VEOX_OCI_BUCKET_URL` | The corresponding Neon role connection and Oracle request URL per service |
| `VEOX_DIRECTOR_MASTER_KEY` | Same cryptographically random 32-byte hex key in both service environments. Keep a separate protected recovery copy. |
| `ASSET_ROOT` | Absolute private server directory outside the source and web tree. The compatibility config requires it. Director persists media in Oracle. |
| `SESSION_SECRET`, `VEOX_ORIGIN` | API only. Use an independent 32-byte random hex value and exact private HTTPS origin without a trailing slash. |
| `VEOX_CHROME_PATH`, `VEOX_FFMPEG_PATH`, `VEOX_FFPROBE_PATH` | Absolute installed tool paths where automatic detection fails. The release check also needs access. |

6. Inject the corresponding environment separately for each command. Run `npm run check:hosted -- api` and `npm run check:hosted -- worker` for settings. Repeat each with `--connect` to verify restricted database access, migration and bucket listing. The worker also checks FFmpeg, ffprobe and isolated WebGL 2. A list cannot confirm upload permission. Run `npm run check:release` with the API environment.
7. Start supervised `npm start` and `npm run worker` with their respective settings. Check `/api/health` over private HTTPS for both online values and HTTP 401 on an anonymous `/api/director/chats` request. Grant only the pilot account with `npm run cloud:access -- allow <account-uuid>`. Enter keys in the site. Verify the free plans, enable free mode and restart the services. Use the first film to verify upload, playback, captions, audio, second-account denial, a mid-render edit and provider usage. If any check fails, stop generation and inspect the failed step.
8. Stop the worker and API between sessions. The worker heartbeat and polling keep Neon active. Monitor storage including abandoned files, requests, traffic and compute allowances. Revoke pilot access with `npm run cloud:access -- deny <account-uuid>`. Verify recovery of the database, bucket and separate master key before retaining valuable projects.

## Reproduce the isolated test

From the configured Windows development workspace root, use a separate loopback test database. No live secrets are required. These commands rebuild the hosted client and write test evidence under the ignored review directory.

```powershell
$env:VEOX_DIRECTOR_ENABLED='1'
$env:VEOX_DIRECTOR_REVIEW_DIR='.local/stage-14-hd'
$env:VEOX_DIRECTOR_SHOTS=$env:VEOX_DIRECTOR_REVIEW_DIR
$env:VEOX_DIRECTOR_LONG='1'
npm.cmd run build
npm.cmd run test:studio -- director-browser
npm.cmd run test:director
npm.cmd run test:2d
npm.cmd run test:3d
npm.cmd run test:media
npm.cmd test
```

The [Director test](../../tests/director.test.ts) exercises an isolated schema, synthetic microphone, generated test artwork, audio tones, in-memory storage and controlled HTTP responses. Actual Chromium, Canvas, Three.js and FFmpeg produce H.264 MP4s with AAC and timed text. The 2D check interrupts an active render, waits for Export and then plays the result. The longer one-click 3D check renders three scenes. Look for 60 and 450 decoded frames and the matching VTT files.

**Manual failure check.** In a fresh PowerShell window without host secrets, run `npm.cmd run check:hosted -- api`. Expect missing setting names and a nonzero exit without any network contact. In the development UI, sending a prompt opens setup and cannot start a live job. In pilot settings, enabling both billing and Oracle must fail preflight.

**Source map.** [Director](../../web/src/Director.tsx) sends commands. [submit](../../server/director/commands.ts) invalidates an old lease. [runDirector](../../server/director/worker.ts) guards publication. [plan](../../server/director/plan.ts) validates scenes. [soundtrack](../../server/director/freesound.ts) filters music and protects the token. [produce](../../server/director/render.ts) assembles the MP4. [cloudConfig](../../server/director/cloud.ts) selects storage and generation gates. [Host checks](../../scripts/check-hosted.ts) test the operator settings.

The live Oracle VM, Neon database, storage writes, provider access, actual audio and visual quality, and remote rendering speed are pending. There has been no deployment or paid request.
