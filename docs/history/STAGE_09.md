# Stage 09 · Make and direct a 3D shot

16 December 2026 · Local visual review · [Start the studio](../../README.md#start-on-windows) · [Test log](stage-09/verification.txt) · [Render log](stage-09/render.log)

Open [VeoX AI](http://127.0.0.1:5173) and choose **3D studio**. On smaller screens use the project name → **Open 3D studio**. No API keys, Python environment or new database migration are required. Keep the existing local `.env` private. The videos are silent.

| Watch | What to look for | Inspect |
|---|---|---|
| [Form 35](stage-09/product.mp4) | Three four-second shots. Watch the lens edge move across the body during the orbit, the close-up at 4 s and the reveal at 8 s. The title stays in screen coordinates. | [Shot data](stage-09/product.json) · [Decoded frames](stage-09/product-frames.png) · [Metrics](stage-09/product-metrics.json) |
| [The Sun Gate](stage-09/journey.mp4) | One continuous move. Near pillars pass faster than distant rocks. The camera rises toward the turning ring. The caption fades while the flight continues. | [Shot data](stage-09/journey.json) · [Decoded frames](stage-09/journey-frames.png) · [Metrics](stage-09/journey-metrics.json) |

![The Sun Gate preview with object controls, playhead and film export](stage-09/journey-studio.png)

## Try a controlled change

1. Choose **Form 35** and select **Orbit**. Drag the picture to see the sides of the camera. Use **Reset view** to return to its planned path. [Original view](stage-09/studio.png)
2. Set **Finish** to blue, for example `#1445eb`. Change **Roughness** and **Key light**. Select **Lens detail**. It should still be orange. Go back to **Orbit** to see the blue finish again. [Blue finish and changed viewing angle](stage-09/edited.png)
3. Open **Object keyframes**. Select **End**, adjust **Turn Y**, then scrub back. The change builds toward the end of this shot. Under **Camera and lighting** select a camera key and change **FOV** to adjust framing.
4. Switch to **2D layers**, change the first label to `BLUE EDITION`, then **Play film**. **Download JSON** preserves the planned shots and edits. Choose **Render MP4**, wait and **Download MP4**. View it outside the studio. The first shot should show the new finish and label.
5. **Check a failure** by entering `A 31 second camera orbit` in the direction field. Choose **Plan film**. If prompted, save your JSON before confirming replacement. Expect a 5–30 second duration message. The rejected plan should leave the existing picture intact.
6. Try `A 7.1 second smooth blue metallic torus, dim light, static camera`. Expect one shot with 213 frames. The torus rotates while the viewpoint stays fixed.

The planner uses local English rules. A camera or product selects an original rangefinder model. Desert, canyon or portal selects the valley. Box, sphere, cylinder and torus select primitive shapes. Modifiers include named colours, hex colours, smooth, woven, metallic, dim, static camera and close-up. Unsupported modifiers can be ignored. A completely unrecognized subject returns a suggestion. No external model receives your prompt.

## Where the pixels come from

```mermaid
flowchart TD
  A[React studio and TypeScript] --> B{Which workflow?}
  B -->|Saved storyboard| C[Fastify API and PostgreSQL]
  C --> D[Revision approvals and production worker]
  D --> E[Private previews and storyboard export]
  B -->|Standalone film| F[2D or 3D direction]
  F --> G[Local planner and Ajv validation]
  G --> H[Film timeline at 30 fps]
  H --> I[Shot time and camera keys]
  I --> J[Three.js WebGL 2 scene when present]
  J --> K[Canvas 2D titles and transitions]
  I -->|2D only| K
  K --> L[Interactive preview]
  L -->|Edit one shot| H
  L -->|Download JSON| M[Local editable file]
  L -->|Render MP4| N[Validate the edited film again]
  N --> O[Offline Chrome and HyperFrames seek each frame]
  O --> P[Same painter and PNG capture]
  P --> Q[FFmpeg H.264 MP4]
  Q --> R[CLI checks with ffprobe, FFmpeg and Chrome]
```

The film timeline is shared by Stage 08 and Stage 09. Saved projects use a different production route. These standalone edits stay in the current editor session and never change a saved scene or its approval. Download the JSON before closing. The CLI can render that file. The editor currently has no JSON import or project save action.

### Trace one frame in the source

| Step | Open this code | What to check |
|---|---|---|
| 1. Request | [FilmEditor](../../web/src/FilmEditor.tsx) and [registerStudy](../../server/api/study.ts) | The 3D editor sends `three: true` with the prompt to `POST /api/films/plan`. |
| 2. Plan | [planWorld](../../server/creative/world.ts), [World](../../shared/world.ts) and [Shot](../../shared/film.ts) | The product has 120 frames per shot. The desert has 17 objects and four camera keys. Its camera travels from Z = 7 to Z = −26. |
| 3. Validate | [validateFilm](../../rendering/film.ts) | A world has 1–32 named objects, built-in geometry and textures, and 2–16 keys per track. Keys increase from 0 to 1. Extra script fields and remote textures fail. |
| 4. Edit | [WorldControls](../../web/src/WorldControls.tsx) | A finish edit changes the selected object's material. A camera edit changes the active shot. The camera and object keys have separate selectors. |
| 5. Draw | [paintFilm](../../shared/paint.js) and [createStage](../../shared/world-render.js) | At frame 150, the product is in shot two at local frame 30. The painter samples the scene at that position, then draws the title over it. Seek backward to repeat the same pose. |
| 6. Export | [compileFilm](../../rendering/template.ts), [capture](../../rendering/hyperframes.ts) and [isolation](../../rendering/isolation.ts) | Vite bundles only the trusted local renderer. Initial draw and readback prepare each world. HyperFrames requests each frame in order from isolated Chrome. PNG pixels feed FFmpeg. |
| 7. Check | [Film CLI](../../scripts/film.ts), [media checks](../../rendering/verify.ts) and [browser test](../../tests/world-browser.test.ts) | Inspect timestamps, decode each frame, count distinct hashes and play through the end. The edit test separately checks the downloaded file. |

Three.js r187 builds meshes with actual depth, a perspective camera, environment reflections, procedural surface detail and shadows. The renderer samples positions and rotations from the requested time using cubic interpolation. It can revisit earlier frames without replaying the entire move. The preview follows elapsed time and can skip frames on slow devices. Export waits for each frame.

## Reproduce in PowerShell

On this initialized machine, use the current server or start it from the project root. For a fresh installation or upgrading an earlier checkout see [Windows setup](../../README.md#start-on-windows). Stop the studio before reinstalling dependencies on Windows.

```powershell
Set-Location 'D:\VeoX AI'
.\scripts\postgres.ps1 -Action Start
npm.cmd run dev
```

Keep that terminal open. Run these in a second PowerShell terminal. The browser suite needs the live server. The command-line renders can run independently.

```powershell
Set-Location 'D:\VeoX AI'
Invoke-RestMethod http://127.0.0.1:5173/api/health
npm.cmd ls three --depth=0
npm.cmd run build
npm.cmd run test:3d
npm.cmd run test:3d-browser
npm.cmd run render:3d -- product --check
npm.cmd run render:3d -- journey --proof
npm.cmd run render:3d
```

Expect Three.js 0.187.0, four planner and validation tests plus one browser test. The quick check validates the product. The proof produces an eight-frame contact sheet without encoding. The full command renders both films and prints the graphics device, progress, decoded frame count, playback status, elapsed seconds and SHA-256. Files go to `.local\stage-09`. The copies under `docs\stage-09` remain unchanged.

```powershell
Invoke-Item .\.local\stage-09\product.mp4
Invoke-Item .\.local\stage-09\journey.mp4
Get-Content .\.local\stage-09\product-metrics.json -Raw | ConvertFrom-Json | Select-Object -ExpandProperty graphics
npm.cmd run render:3d -- ".\docs\stage-09\product.json" --check
```

Replace the quoted path with the full path to a downloaded JSON file and remove `--check` to render your edit into `.local\stage-09\custom.mp4`. Each custom run replaces that local result.

## Measured results

Both files are 1280 × 720 H.264, yuv420p, 30 fps, 12 seconds. Each passed a full decode, 360 distinct frames, timestamp checks and Chrome playback to the end at 4× speed. The contact sheets use decoded frames 30, 90, 150, 210, 270 and 330.

| Observation | Form 35 | The Sun Gate |
|---|---:|---:|
| Render time | 31.05 s | 35.43 s |
| Cumulative frame capture time | 23.74 s | 28.29 s |
| Last sampled Chrome CPU time | 26.08 s | 31.49 s |
| Highest sampled Node resident memory | 397.79 MiB | 549.07 MiB |
| Highest sampled sum of Chrome working sets | 553.64 MiB | 578.48 MiB |
| Warm-up triangles / draw calls | 92,584 / 121 | 203,676 / 265 |
| MP4 bytes | 4,890,552 | 4,938,764 |

Chrome 158.0.8127.109 reported an NVIDIA GeForce GT 730 via ANGLE and Direct3D 11. FFmpeg 9.1 encoded with libx264. Render time excludes initial template compilation and subsequent verification. Capture overlaps encoding. Memory samples can miss peaks and Chrome processes can share pages. GPU utilization and VRAM were not measured. These are single local runs. Output hashes may change with browser, driver or font versions.

**Did the edit reach the MP4?** In a separate five-second camera test, frame 25 went from 6,152 to 68,585 blue-dominant preview pixels after changing the finish. FFmpeg independently decoded 68,302 such pixels from the edited MP4. The check counts pixels where blue exceeds red by more than 65. The test also verifies reverse seeking, drag orbit, a revised label in the submitted composition, switching from a late pillar to a new product plan, mobile layout and a 422 response for unrecognized geometry.

**Limits.** Hardware acceleration and WebGL 2 support matter. If preview initialization fails, check browser graphics acceleration and reopen the studio. Very close views can clip geometry. The supplied paths were reviewed visually. This version has no arbitrary mesh import, collision avoidance, audio or cloud generation. The WebGL chunk loads on demand and triggers Vite's size warning at 565.11 kB minified, 141.69 kB compressed. This stage stops for visual review. Stage 10 would introduce provider choices, usage tracking and synchronized media.
