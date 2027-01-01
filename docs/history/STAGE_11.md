# Stage 11 · Change one scene, keep the other two

[Open the local studio](http://127.0.0.1:5173/) · [Original](../../web/public/stage-11/original.mp4) · [Edited](../../web/public/stage-11/edited.mp4) · [Costs](../COST_MODEL.md) · [Evaluations](../EVALS.md)

![Three illustrated shots, measured times and verification results](stage-11/dashboard.png)

## How the pieces fit together

```mermaid
flowchart TD
  A["Text or corrected Windows transcript"] --> B["Local planner · typed storyboard"]
  B --> C["PostgreSQL · revision, decisions, timeline"]
  C --> D["Review PNGs · verify approvals and owner"]
  D --> E["User authorizes this revision at $0"]
  E --> F["Worker · compile local frame ranges"]
  F --> G{"Same render inputs and verified bytes?"}
  G -->|Yes| H["Reference saved segment"]
  G -->|No| I["HyperFrames + Chrome → FFmpeg H.264"]
  H --> J["Commit checkpoint under live lease"]
  I --> J
  J -->|More ranges| F
  J -->|All complete| K["FFmpeg join, decode and verify"]
  K --> L["Private storyboard video"]
  S["2D Canvas or Three.js study"] --> T["Reuse or render silent master"]
  T --> M["Optional soundtrack and artwork"]
  L --> M
  M --> N{"Confirmed cloud misses within limit?"}
  N -->|Over limit| O["Stop before new requests"]
  N -->|Allowed or local| P["Reuse assets or generate selected inputs"]
  P --> Q["FFmpeg mix + captions + report"]
  J --> R["Owner metrics · Fastify + React"]
  Q --> R
  V["Offline benchmark + decoded comparisons"] --> W["Recorded dashboard and human review"]
```

A saved preview is like a background plate. Moving that plate on the timeline need not change its pixels. Each clip animates from its own local clock. A new middle title changes one plate and the MP4 segments built from it. The final movie is assembled again so its timestamps and frame count can be checked. Standalone layered studies use a whole-film cache because transitions and camera motion can cross shot boundaries.

## Run from PowerShell

For an initialized Stage 10 installation, keep the existing server if it already runs Stage 11. When starting from a stopped studio use one terminal.

```powershell
Set-Location "D:\VeoX AI"
.\scripts\postgres.ps1 -Action Start
npm.cmd run dev
```

Wait for the ready message. In a second terminal run the following. Node 24, Chrome or Edge, FFmpeg and ffprobe are required. No Python environment, new keys or reinstall is needed. The benchmark also requires the configured local PostgreSQL test database.

```powershell
Set-Location "D:\VeoX AI"
Invoke-RestMethod http://127.0.0.1:5173/api/health
npm.cmd run eval:production
npm.cmd run bench:production
npm.cmd run eval:production -- --current
npm.cmd run test:optimization
npm.cmd run test:media
npm.cmd run test:dashboard
```

The first evaluation reads recorded evidence. The benchmark creates and drops a dedicated random schema in the test database, writes local videos and results under `.local\stage-11\current` and leaves the recorded dashboard unchanged. Expect 180, 60 and 0 captured frames. Times vary. `--current` validates the new files against their own recorded hashes and compares time with the historical baseline. The dashboard browser test requires the running studio. No command above makes a provider call.

## Inspect manually

1. Click the amount in the header or **Settings → Costs & performance**. Compare the recorded run times. The orange middle label indicates a new render. Open **Creative review**, alternate between versions and pause at 2 to 4 seconds. Confirm “A cloud takes shape” changed to “Clouds over the lake”. Rate only the edited version. Ratings stay in this browser and never unlock or approve scenes.
2. To see your own data, open **Workspace**. The recorded example is separate. Create an educational storyboard with “Explain the water cycle to children in 6 seconds. Blue and gold paper cutouts. No narration.” Choose automatic local production and explicitly authorize it. Wait for the private export. Edit only the second title, save and start a new autonomous export with the same motion setting. Check **Production history** for reused frames 1–60 and 121–180. Reopen Workspace to refresh its totals.
3. For a safe failure check, run `npm.cmd run test:media`. Its simulated service expects three distinct calls. With a cap of two the server must reject the job before the first call. At three it succeeds. At zero the same mix succeeds entirely from cache. A changed closing edit then fails. No real key is used.
4. Use `npm.cmd test` for the damaged-segment, ownership and lease checks. The missing-PNG case deliberately prints three failures before recovery. Use `npm.cmd run test:production` to reproduce interruption and resume in Chrome. Do not delete a real project file to test recovery.

## Trace the code

| Start here | Follow the data |
|---|---|
| [Benchmark](../../scripts/benchmark.ts) | `measure` runs the real worker. It locks the outer shots before the edit, verifies previous file IDs and compares decoded shot hashes. |
| [Render identity](../../rendering/cache.ts) · [clip animation](../../rendering/template/clip.js) | `segmentKey` hashes only the dependencies relevant to local frame playback plus renderer identity. |
| [Worker](../../server/jobs/produce.ts) | `lookup` verifies an earlier completed segment. `advance` renders misses. `finish` checks the current revision and lease before saving either result. |
| [Standalone base](../../server/media/base.ts) | `silentBase` hashes the compiled film and stores one verified master with an atomic rename. |
| [Mix](../../server/media/produce.ts) · [controls](../../web/src/Soundtrack.tsx) | `produceMedia` reserves unique misses, verifies bytes, enforces the cap and records fresh token usage. |
| [Evaluation](../../scripts/evaluate.ts) · [audio](../../scripts/verify-media.ts) | Test storyboard constraints, real frame hashes, playback, timestamps, AAC duration and caption cues. |
| [API](../../server/api/evaluations.ts) · [dashboard](../../web/src/Evaluations.tsx) | `GET /api/evaluations` provides private counters. Recorded examples come only from [public demo files](../../web/public/stage-11/). |

Stage 11 ends with review. Stage 12 would address production SaaS readiness and requires separate authorization.
