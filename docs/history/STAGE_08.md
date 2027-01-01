# Stage 08 · Advanced 2D production

16 December 2026 · [Studio](http://127.0.0.1:5173) · [Build and new tests](stage-08/verification.txt) · [Regression log](stage-08/regression.txt)

Each film has five six-second scenes. Select an MP4 to play it, a composition to inspect its editable layer data, or measurements for its direction, encoder, frame samples, playback checks and hashes.

| Film | Composition | Decoded stills | Measurements |
|---|---|---|---|
| [Moon phases · education](stage-08/moon.mp4) | [Moon JSON](stage-08/moon.json) | [Five scenes](stage-08/moon-frames.png) | [Moon results](stage-08/moon-metrics.json) |
| [ZEST · commercial](stage-08/zest.mp4) | [ZEST JSON](stage-08/zest.json) | [Five scenes](stage-08/zest-frames.png) | [ZEST results](stage-08/zest-metrics.json) |
| [Little hellos · storytelling](stage-08/glow.mp4) | [Story JSON](stage-08/glow.json) | [Five scenes](stage-08/glow-frames.png) | [Story results](stage-08/glow-metrics.json) |

![Studio with the first Moon scene, layer inspector and five timed scene buttons](stage-08/editor.png)

## Try an edit

1. On this workstation open the [studio](http://127.0.0.1:5173) and choose **2D studio**. On mobile, choose the project name, then **Open 2D studio**. If the header is stale after an upgrade, reload once.
2. Choose **ZEST**. Select **Crack of citrus**. The playhead moves to the middle of this scene. Pause playback before editing.
3. Choose the **ZEST** text layer. Change the word or its colour. Expand **Position and timing** to edit size, start and end positions and the visible frame interval. Preview the opening again. **Undo** restores the previous single edit.
4. Try **The peel** and change the iris to a sweep. Drag the timeline to six seconds to see how the next scene enters. The clock reads seconds and frames. At 30 fps, 06:00 is frame 180.
5. Choose **Download JSON** to keep an editable copy. **Render MP4** explicitly starts a local capture. Keep the dialog open. **Download MP4** appears after validation. Editing again clears the prior download link.
6. For a safe failure check, enter `Explain Moon phases in 61 seconds` and choose **Plan film**. Confirm replacement only on a disposable edit. The planner should reject the duration and leave the last composition available.

This is a standalone editor with temporary browser state. Save downloads before closing. Editing here leaves every existing project revision, lock and approval intact. The durable worker still handles the Stage 07 project export flow. Standalone 2D renders start over after cancellation. The 2D planner uses the development fixture and has no external cost or API key requirement.

## Production flow

```mermaid
flowchart TD
  A[Prompt or example] --> B[TypeScript creative planner]
  B --> C[Ajv validates scenes and layers]
  C --> D[React editor and Canvas 2D preview]
  D -->|Change text, motion, camera or timing| D
  D -->|Download JSON| E[Editable file]
  E --> F[Node CLI]
  D -->|Render MP4| G[Fastify local render request]
  G --> H[Validate bounded composition]
  F --> H
  H --> I[HyperFrames seeks offline Chrome at 30 fps]
  I --> J[Draw vectors, characters and type]
  J --> K[PNG stream into FFmpeg H.264]
  K --> L[ffprobe checks timestamps and decoded frames]
  L --> M[MP4 download or local file]
  M -->|Demo verification| N[FFmpeg hashes and Chrome playback]
```

## Trace the code

| Step | Inspect | What happens |
|---|---|---|
| Direction | [directions](../../shared/film.ts) → [planFilm](../../server/creative/film.ts) | The local planner matches a subject, constructs ordered layers, and fits timing to 5–60 seconds. Other subjects use a text-and-shape treatment from the storyboard planner. |
| Data | [validateFilm](../../rendering/film.ts) | Enforce a fixed 1280 × 720, 30 fps surface, up to 12 scenes and 24 layers per scene, a 60-second ceiling, valid colours, plain text, chart ranges and known properties. |
| Preview | [FilmEditor](../../web/src/FilmEditor.tsx) → [paintFilm](../../shared/paint.js) | Compute the scene and local frame. Apply camera, layer poses, easing, type entrances, vector paths, chart or character motion. The screen repaints from the frame number, so a backward seek needs no simulation replay. |
| Timing | [retime](../../server/creative/film.ts) and [paintFilm](../../shared/paint.js) | The interval includes start and excludes end. A 180-frame scene covers 0–179. Global frame 225 maps to local frame 45 in scene two. Incoming transitions use the first 20 frames or one third of a short shot, whichever is shorter. |
| Capture | [registerStudy](../../server/api/study.ts) → [compileFilm](../../rendering/template.ts) → [renderFilm](../../rendering/hyperframes.ts) | Validate data again, embed escaped JSON with trusted code, seek one frame, verify the painted index, then feed its PNG to the encoder. |
| Verification | [CLI](../../scripts/film.ts) → [inspectVideo, decodeHashes and verifyPlayback](../../rendering/verify.ts) | Check stream properties and every timestamp, decode all frames, compare frame hashes, seek to seven playback samples and wait for Chrome to reach the end at 4×. |

## Reproduce in Windows PowerShell

For a fresh installation read the [setup instructions](../../README.md). For this initialized machine use Node 24, Chrome, FFmpeg with libx264 and ffprobe. No Python environment, migration or new package is needed for this stage.

```powershell
Set-Location -LiteralPath 'D:\VeoX AI'
.\scripts\postgres.ps1 -Action Start
npm.cmd run dev
```

Keep the server running for the browser checks. In a second terminal use the following commands.

```powershell
Set-Location -LiteralPath 'D:\VeoX AI'
Invoke-RestMethod http://127.0.0.1:5173/api/health
npm.cmd run build
npm.cmd run test:2d
npm.cmd run test:2d-browser
npm.cmd run render:2d -- all --check
npm.cmd run render:2d -- moon --proof
npm.cmd run render:2d
```

The CLI works independently of the server. The last command renders all three films into `.local\stage-08` and replaces the previous local demonstration outputs. To render only one, append `-- moon`, `-- zest` or `-- glow`. The supplied examples under `docs\stage-08` remain unchanged. For your own downloaded JSON use the following commands, adjusting the path if your browser saved elsewhere.

```powershell
npm.cmd run render:2d -- "$HOME\Downloads\composition.json" --check
npm.cmd run render:2d -- "$HOME\Downloads\composition.json"
Start-Process -FilePath '.\.local\stage-08\custom.mp4'
```

For the earlier project flows run `npm.cmd run test:render`, `npm.cmd run test:browser`, `npm.cmd run test:review`, `npm.cmd run test:production` and `npm.cmd run test:studio-render`. The browser suites use temporary test projects or samples.

## Measurements and creative review

All three exports are silent H.264 yuv420p MP4s. Each decoded to 900 distinct frames over 30.000 seconds with the last presentation timestamp at 29.966667 seconds. Frame uniqueness detects freezes in these continuously animated examples. It cannot judge artistic quality.

| Film | Render time | Frame capture loop | MP4 bytes | Peak sampled Node RSS | Peak sampled Chrome working set |
|---|---:|---:|---:|---:|---:|
| Moon phases | 74.01 s | 60.82 s | 3,096,384 | 899 MiB | 487 MiB |
| ZEST | 58.97 s | 46.72 s | 10,219,098 | 618 MiB | 527 MiB |
| Little hellos | 59.28 s | 49.28 s | 7,793,389 | 679 MiB | 515 MiB |

One local run per film on an Intel Core i5-7400 with four logical processors. Render time includes setup, capture, encoding and initial stream inspection. The independent playback and hash checks follow it. Memory samples are taken at the first frame and every two seconds. They can miss short peaks. Browser working set sums browser processes and may count shared pages more than once. The numbers exclude FFmpeg memory. Browser versions, installed fonts and host load can affect results.

- **Moon phases** uses a dark field, cream type and gold light. Check the orbital view at 12 seconds, phase comparison at 18 and the moving graph at 24. The graph uses idealized samples and the diagram compresses distances. The phase order represents a Northern Hemisphere view.
- **ZEST** uses a fictional sparkling orange brand, kinetic letters, rotating fruit, bubbles and an illustrated metallic can. At 12 seconds the moving can crosses the repeated background word. At 18 seconds the close crop is intentional. The final pack shot restores the full silhouette. The first proof showed competing type and fruit. The final composition moves the slice clear of the product copy.
- **Little hellos** follows a firefly from dusk to a reunion. Check the face and moving wing joints, the pulse at 12 seconds, the answering light at 18 and the widening final shot. The scarf colours distinguish the characters. The forest uses stylized depth layers and repeating reeds.

The three authored treatments are a limited vocabulary. A matched topic does not ensure every adjective or exclusion in a custom prompt is understood. Long replacement text, extreme zoom or overlapping layers need a human framing check. The ad’s product artwork has its own fixed wordmark. Editing a title changes the title layer only. Narration, music, unrestricted generative imagery and 3D remain outside Stage 08.

**Review gate** · Please review pacing, visual clarity and character expression in the three films. Stage 09 requires separate authorization.
