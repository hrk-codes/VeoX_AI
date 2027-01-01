# Stage 04 · Professional creative workspace

**15 December 2026 · Ready for visual review**

Open [the studio](http://127.0.0.1:5173). A fresh tab starts with **Motion Study**, the [Stage 03 render](stage-03/demo.mp4). Click the project name to open your own work.

![Studio with the first scene selected, assistant drafts, source palette and two tracks](stage-04/studio.png)

[Asset library and scene two](stage-04/assets.png) · [Mobile inspector](stage-04/mobile.png) · [Saved project](stage-04/project.png) · [Design tokens](../DESIGN.md) · [Terminal results](stage-04/terminal.txt)

## How it fits together

![Source checks, project storage, rendering and the studio](stage-04/flow.png)

[Editable diagram](stage-04/flow.svg) · [Earlier architecture](stage-03/architecture-through-stage-03.png)

**Saved projects** begin with a name, a scene and a frame count. Fastify saves the first revision and a job in PostgreSQL. The worker writes the JSON manifest on private disk. A new project has no rendered layers, so Preview says **No video rendered**. Export downloads its JSON once the job finishes.

**Motion Study** uses three timed scenes and their MP4. The browser decodes that file for playback and seeks a second offscreen video to capture the thumbnails. **Export → Render sample again** runs the trusted fixture through HyperFrames, sandboxed Chrome and FFmpeg. The API checks the stream before returning the MP4. The new sample lasts in this tab until reload. Download it to keep the file. Closing the export dialog leaves the request running. Check **Production activity** for status.

## Start in Windows PowerShell

For this initialized checkout, run these commands when the development server is stopped. If it is running, just open the URL. No Python activation or provider keys are needed. On a fresh checkout follow [first-time setup](../../README.md).

```powershell
Set-Location -LiteralPath 'D:\VeoX AI'
.\scripts\postgres.ps1 -Action Start
npm.cmd run dev
```

Leave that window running when it prints **VeoX AI ready**. If the launcher says **VeoX AI is already running**, open the displayed URL. The original terminal remains in control. In a second PowerShell window run the following.

```powershell
Set-Location -LiteralPath 'D:\VeoX AI'
Invoke-RestMethod http://127.0.0.1:5173/api/health
```

Expect database and worker online. The pulse icon opens **Production activity**. The gear controls playback. The cost indicator covers external provider charges. All current operations run locally.

### Trace the launcher

1. [checkStartup](../../scripts/dev-check.ts) checks the configured web and API ports before starting any child processes. If both ports are busy, it checks the studio HTML, the direct API and the Vite proxy. A healthy duplicate prints the URL and exits successfully. Partial or unrelated services produce a diagnostic and stay untouched.
2. On free ports [dev.ts](../../scripts/dev.ts) starts the [API](../../server/api/start.ts). After its database check and successful listen, the API signals readiness. The [worker](../../server/jobs/start.ts) then writes its first heartbeat. Only then does Vite start. The launcher checks both health paths and the studio page before printing its ready message.
3. Repeat `npm.cmd run dev` in the second terminal while the first is running. Expect the existing URL and `$LASTEXITCODE` equal to 0. The original process IDs should stay the same. Press Ctrl+C in the first terminal to stop the app. Confirm with Y if prompted. See [port diagnostics](../../README.md#if-the-web-or-api-port-is-unavailable).
4. Run `npm.cmd run test:dev` for [isolated checks](../../tests/dev.test.ts) with temporary ports. These include an unrelated page, an offline worker and a failed proxy. This check was added after the original Stage 04 terminal capture.

## Five-minute visual check

1. **Play and pause.** The opening pose is frame 42 at 1.4 seconds, after the title appears. Click the video or Play. Watch the playhead, selected card, timing, colors and caption change together. The clock displays minutes, seconds and frames. Space and arrow shortcuts work when focus is outside a control.
2. **Check a cut.** Click scene two. Its representative pose is frame 151, timecode `00:05:01`. Click **Start time** to reach frame 102, timecode `00:03:12`. The dissolve has just begun, so the outgoing image is still visible. Step back once to see scene one selected at frame 101. Drag across both tracks and try zoom and fit. Select a palette swatch to copy its hex value.
3. **Draft a change.** Choose a suggestion, add a sentence and press the bookmark button. Change the text and restore the draft. Switch scenes and back. Each scene has its own temporary draft. Reload clears all drafts. The microphone opens a local recorder. Start recording only if you want to grant microphone access. Stop, replay, then discard. Closing the dialog releases the recording. AI interpretation and transcription await Stage 05.
4. **Inspect export.** Assets offers the current MP4, a full-size PNG of the paused frame and three smaller WebP stills. Export offers the current file or a fresh sample render. No text or audio draft enters the composition.
5. **Check persistence and safe failure.** Click the project name → New project. Enter a name and set the length to 0. The browser should block creation. Change it to 90 and create a disposable project. Expect a 3-second scene, revision 1 and a downloadable manifest. Reload in the same tab and check the name. Delete only this disposable project via its project menu. Cancel once to verify it remains, then confirm. The sample should reopen.

## Follow the source

| Action | Start here | Check |
|---|---|---|
| Read the inputs | [studio.ts](../../web/src/studio.ts) · `sequence` and [fixture](../../rendering/fixtures/stage-03.json) | Scene boundaries are 0, 102, 201 and 300. End frames are exclusive. Saved projects use their own clock. |
| Synchronize the preview | [Studio.tsx](../../web/src/Studio.tsx) · `seek`, `sync` and `Inspector` | Frame index divided by fps gives player time. Playback uses the media clock. Frame 299 ends at ten seconds. |
| Seek the timeline | [Timeline.tsx](../../web/src/Timeline.tsx) · `Storyboard` and `Timeline` | Clip width follows frame count divided by total frames. Cards seek to the same pose as `useStills`. |
| Check colors | [palette.ts](../../shared/palette.ts) → [template](../../rendering/template.ts) → [motion.js](../../rendering/template/motion.js) | Inspector and Canvas drawing code use the same values. |
| Save a draft | [Assistant.tsx](../../web/src/Assistant.tsx) · `Assistant` and `Voice` | React state holds text. MediaRecorder creates a local audio Blob. No upload or model request occurs. |
| Create and reopen | [App.tsx](../../web/src/App.tsx) → [client](../../web/src/api.ts) → [API](../../server/api/app.ts) → [repository](../../server/projects/repository.ts) | In Chrome Network look for creation 201, list 200 and deletion 204. The [worker](../../server/jobs/queue.ts) handles manifests and cleanup. |
| Rerun the sample | [study.ts](../../server/api/study.ts) · `registerStudy` → [renderer](../../rendering/hyperframes.ts) → [verification](../../rendering/verify.ts) | The empty POST rejects custom inputs and overlapping runs. Temporary files are cleaned up. No durable recovery or cancellation is available. |

## Repeat the checks

Keep the application running. Wait for any active sample render to finish before the last command. It launches Chrome and the encoder and may take a minute or more.

```powershell
npm.cmd run build
npm.cmd run test:render
npm.cmd test
npm.cmd run test:browser
npm.cmd run test:studio-render
```

| Check | Observed on this Windows machine |
|---|---|
| TypeScript and Vite | Passed. The web output includes the original 2,797,975-byte MP4. |
| Rendering contracts | 4 passed |
| API, database and worker | 11 passed including unauthorized origins, missing headers and prohibited sample inputs |
| [Chrome interactions](../../tests/browser.test.ts) | 4 passed. Checked project lifecycle, player, fullscreen, end time, seek, zoom, drafts, downloads, synthetic voice recording and project API outage. Checked widths from 320 to 1440 px. |
| [Full studio render](../../tests/studio-render.test.ts) | 1 passed in 58.23 s including browser launch, HTTP render, download, probe, decode and playback. Concurrent request returned 409. The MP4 matched the original SHA-256 on this machine. |

To regenerate screenshots without replacing the review images, use a separate PowerShell session.

```powershell
$env:VEOX_STUDIO_SHOTS = '.local/stage-04/screens'
$env:VEOX_SCREENSHOT = '.local/stage-04/screens/stage-04-project.png'
npm.cmd run test:browser
```

**Review boundary.** Chrome used a synthetic microphone and emulated screen sizes. A physical microphone, touch device and other browsers remain unverified. The inspector is read-only. Video and title tracks describe one rendered clip. Custom project rendering, AI interpretation, transcription, scene revision tools, paid generation and autonomous production are outside this stage.
