# Stage 13 · Direct a film in chat

17 December 2026 · Implementation review · [Open the preview](http://127.0.0.1:5173/)

The preview serves the new interface with email and password accounts. It deliberately leaves generation off. No managed database, storage bucket or provider account has been activated. The screenshots below come from isolated tests. The small animation uses a synthetic background and tones to test the renderer.

[Desktop home](stage-13/home.png) · [Mobile](stage-13/mobile.png) · [Voice direction during generation](stage-13/direction.png) · [Test playback](stage-13/film.png)

## The user journey

1. Start in a blank chat. Sign in or register with an email and password. A guest prompt and the selected style carry over within this tab. There is no automatic sign-up, email verification or paid subscription.
2. In a configured deployment, go to **API connections**. One Gemini key covers planning, transcription, narration and Lyria music. The other field takes a Cloudflare account ID and Workers AI token separated by a colon. Use Replace or Remove to manage them. Configured only means a credential has been saved. Model access is checked on use.
3. Pick Auto, 2D or 3D. Try “Animate how a seed becomes a sunflower in 20 seconds, with a warm English voice and gentle guitar.” Send once. The script arrives first. The cards fill with art one at a time. Production shows the running task, duration and transcript. The images are background illustrations. The final animation includes additional generated layers.
4. Select **Direct scene** or a transcript line. Type a change, or start and stop the microphone, review the transcript and send. To add a scene, clear the target and describe where the new scene belongs. A scene-specific request can only replace that scene. A whole-film request may restructure the film.
5. The first uninterrupted request renders through to MP4. A saved change invalidates the old job. After the updated plan and illustrations arrive, choose **Export** to start the new render. Stop also requires an explicit Export to resume. A provider that received an earlier request may still charge for it.
6. Play or download the completed MP4 and WebVTT. After completion, **Edit** can change each title, text color and position, plus 3D camera yaw. Save multiple draft adjustments before Export. The previous video remains available while the replacement is being made. Search chats or My videos to reopen work.

```mermaid
flowchart TD
  A[Blank chat and email session] --> B[One line or reviewed voice transcript]
  B --> C[Authenticated command and PostgreSQL revision]
  C --> D[Worker claims the current revision]
  D --> E[Gemini script and scene designs]
  E --> F[Cloudflare illustrations and scene updates]
  F --> G{Revised draft?}
  G -->|Yes| H[Wait for Export]
  G -->|No| I[Gemini narration and Canvas or Three.js]
  H --> I
  I --> J[Lyria music, captions and FFmpeg]
  J --> K[Private R2 video through the API]
  K --> L[Manual adjustments]
  L --> H
  F --> M[Text or voice direction]
  I --> M
  J --> M
  M --> C
```

## Trace the implementation

| Boundary | Source and behavior |
|---|---|
| Browser | [Shell](../../web/src/Accounts.tsx) opens [Director](../../web/src/Director.tsx). [VoiceInput](../../web/src/VoiceInput.tsx) collects up to 60 seconds after permission. [Panels](../../web/src/DirectorPanels.tsx) handles secrets and manual edits. The browser uses same-origin requests and session cookies. |
| API | [registerDirector](../../server/api/director.ts) checks the authenticated active workspace. The 2 MiB transcription route returns editable text. Media reads require session ownership and an exact asset reference. The API currently buffers the object before serving byte ranges. |
| Durable state | [Migration 006](../../server/db/migrations/006_director.sql) adds three tables and a restricted access view. [submit](../../server/director/commands.ts) serializes workspace commands, checks revision numbers and fingerprints requests to make a retry safe. Prior payloads are retained on the server. |
| Background execution | [runDirector](../../server/director/worker.ts) claims a job with a PostgreSQL row lock. A unique lease fences each write. The worker checks access and cancellation every two seconds, times out after 30 minutes and marks expired work failed without automatic provider retries. |
| AI and keys | [cloudConfig and credentials](../../server/director/cloud.ts) use a separate host key with AES-256-GCM, a random nonce and workspace and service as authenticated data. [plan](../../server/director/plan.ts) validates model JSON. [providers](../../server/media/providers.ts) handles FLUX and speech. No model-supplied script executes. |
| Render | [produce and composition](../../server/director/render.ts) create timed layers, generate narration, derive duration from the actual audio, render each shot, mix music and check decoding. [compileFilm](../../rendering/template.ts) embeds normalized artwork for an isolated Chrome session. [Canvas](../../shared/paint.js) and [Three.js](../../shared/world-render.js) use the existing trusted runtime. Temporary worker files are removed on normal success or exception. |

## Reproduce the checks

Use PowerShell from the repository root with Node 24, the existing npm dependencies, separate loopback test PostgreSQL, Chrome with WebGL 2 and FFmpeg. See [setup](../../README.md) and [host settings](../../deploy/README.md). Stop writers and take a verified backup before applying pending migrations. The development database here already has migration 006.

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd test
npm.cmd run test:accounts
npm.cmd run test:director
npm.cmd run test:studio
Invoke-RestMethod 'http://127.0.0.1:5173/api/health'
```

The health command expects the development server to be running. Use `npm.cmd run dev` in another terminal if it is stopped. For just the empty workspace browser check use `npm.cmd run test:studio -- director-browser`. [Integration test](../../tests/director.test.ts) uses a disposable PostgreSQL schema, in-memory object storage and injected provider responses. It tests real browser and renderer code. [Home test](../../tests/director-browser.test.ts) checks registration and the disabled state.

To inspect the hosted client bundle without launching a service or granting provider access, run this in a separate PowerShell session.

```powershell
$env:VEOX_DIRECTOR_ENABLED='1'
npm.cmd run build
Get-ChildItem dist/web -Recurse -File
```

Expect the app shell, JavaScript, styles, mark and license notices, with zero sample videos. Rebuild without this flag before running classic browser tests. The compatibility build supports `/#classic` for existing users and old test scenarios.

**Manual failure check.** In the local preview, sign in with a test account and submit a short prompt. Expect the connections panel to explain that generation is offline. The prompt must remain available, no key entry field should appear and no sample or mock film should start. Close it and choose New chat to clear the text.

## Observed on 17 December 2026

| Check | Result |
|---|---|
| Type checking and Vite | Both client builds passed. The hosted bundle included no MP4 files. The compatibility build warned about the Three.js chunk size. |
| Foundation and accounts | 19 of 19 and 6 of 6 passed. |
| Browser suite | 15 of 15 passed on the full rerun. Two classic sample playback timeouts on the first run were resolved by loading the old editor before mounting it. The old study rendered and decoded 300 frames, with a different file hash from the tracked reference. |
| Director integration | Passed. A synthetic microphone input with a test transcription selected the intended scene. The superseded worker could not publish. A real two-second 2D export played with captions. A pixel test checked the corrected camera offset. A two-scene WebGL render completed with both subtitle lines. A simulated 429 stopped without automatic retry. |
| Local release check | Six migrations, no configured secrets detected in text assets, Chrome present, FFmpeg and ffprobe 9.1. HTTP and the elevated development role hold public launch. |

## Limits and review boundary

- The animation format supports up to eight scenes and 60 seconds at 1280 × 720 and 30 fps. It uses keyframed graphic layers, simple 3D geometry, generated artwork and camera motion. It cannot promise articulated character acting, accurate models of arbitrary products or continuity across generated backgrounds.
- Speech currently uses one voice. Cue timing is per narration line. Music is an instrumental clip looped to fit. Matching artwork, narration and score can be reused. Video segments render again on Export. Requests to change voice identity or directly edit a mesh are outside the current controls.
- Provider billing, quality, model access, remote database roles, real R2 round trips, capacity, backup restoration in the cloud and independent security review remain unverified. No billing or hosting was enabled. Before a live pilot set cost and retention limits, verify rights and privacy settings, plan key rotation and clean up abandoned remote objects. A worker crash can leave temporary files.
- Stop here for owner review. A separately approved private pilot would provision infrastructure, run an authorized bounded provider test and review the resulting audio, animation and costs. Public release and payments require their own approval.
