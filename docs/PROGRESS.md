# Progress · 1 January 2027

**Stage 16 · Films from any sentence. Built, final live films pending.**

VeoX now writes a script for any subject, draws the cast, checks the drawings, and moves each shot with a video model or its own engine. [How it works](ENGINE.md) · [Why two engines](DECISIONS.md)

| Checked on 1 January 2027 | Result |
|---|---|
| Typecheck, build | Passed |
| Tests: 7 cartoon, 6 account, 19 foundation, 4 Director, 1 development, 5 media, 2 browser | Passed. Outside services are stand-ins in these tests |
| Real scripts for eleven different sentences in Bengali, Banglish and English | All accepted, each answered in 3 to 6 seconds |
| LTX-2.5 with real drawings | Two clips of 4 seconds in 11 and 25 seconds. Then the free quota of the day was used up |
| A ten-second fishing film from real drawings, VeoX engine | 34 seconds on the owner's laptop, without the time for drawing. The fishing line was switched on by hand in this test |
| A whole film from a new sentence, live | **Pending.** The free drawings of the day were used up by tests |
| FLUX.2 klein on the laptop's own graphics chip, as a way around the daily limit | Rejected. 80 seconds for a new drawing, and more than 7 minutes for one step of a pose |

## Stage 15 · Cartoon engine in the local studio

One sentence in the chat becomes a drawn, moving cartoon with sound, made by VeoX's own engine with free Gemini and Cloudflare requests. Live films of a cat, an elephant, a cow, a lion, a horse and a rabbit took 31 to 62 seconds on the owner's computer. Frame inspection found faults that the tests had missed. They were repaired in the engine, not in the videos. [Walkthrough, results, limits and mistakes already found](history/STAGE_15.md) · [Guardrails for agents](../AGENTS.md)

Passed on 1 January 2027, after the last code change: typecheck, build, 6 cartoon, 6 account, 19 foundation, 4 Director, 1 development and 2 browser tests. The automated tests use stand-ins for both providers. The films used the real services.

The cutter handles one four-legged animal seen from the side. People, birds, several characters, several scenes and voice need the owner's approval first. No paid plan, deployment or production data was used.

## 26 December 2026

**Stage 14 · Local prompt preview**

The local server accepts a simple prompt after sign-in. The visible stages cover the storyboard, artwork, animation and export. A browser test completed a four-second 1080p preview with captions, checked access to its video and verified a simulated Gemini quota failure at the storyboard step. Real Gemini planning requires a user-supplied key and free-tier opt-in. No host or paid provider was enabled.

An operator test with the supplied Gemini configuration initially returned HTTP 400 because the structured-output constraints were too complex. The revised request sends a simpler structure to Gemini and keeps strict validation in VeoX. The live retry returned HTTP 200. VeoX rendered one four-second H.264 scene at 1920 × 1080 and 30 fps, with a caption track. The test used an isolated workspace and exercised local rendering. The hosted pilot still awaits verification.

## 18 December 2026

**Stage 14 · Ready for private account setup. Live verification pending.**

The owner selected Oracle Always Free, Neon Free, Gemini, Cloudflare and Freesound for private noncommercial testing. [Setup, source map and reproduction](history/STAGE_14.md). Implemented the Oracle adapter, free-only activation, encrypted music credentials via migration 007, CC0 search and track credit, Full HD art requests, 1080p capture, frame progress and app-only logo. The migration ran only in isolated tests. No external credentials, live migration, deployment or generation calls were used.

Hosted build and typecheck passed. The browser check, 3 Director checks, 4 film checks, 4 world checks, 5 media checks and 19 foundation checks passed. Updated an outdated 3D stage call assertion and enabled development FFmpeg path loading for media tests after initial failures. The hosted bundle excluded sample video. FFprobe decoded 60 and 450 frames at 1920 × 1080 and 30 fps, with AAC and one or three caption cues. Simulated providers supplied the content. The renderer used this machine’s Intel GPU. Interrupted worker output was discarded and explicit Export was required. Dry API and worker settings passed with placeholders. Mixed billing and missing settings failed as intended. Development health returned both services online. Live accounts have not been created. Remote performance, provider output and free entitlement are unverified.

## 17 December 2026

**Stage 14 started. Hosted connection pending.**

## Stage 14 · Private cloud pilot

The owner authorized starting cloud connection work. The workspace currently has a loopback PostgreSQL connection and no hosted runtime or R2 credentials available. [Setup and API key steps](history/STAGE_14.md) are ready. The new hosted preflight passed dry configuration checks and reported deliberate connection failures without revealing secrets. The development API and worker are online. No live migration, storage write or billable call has run.

## Stage 13 · Chat-directed video

[Walkthrough, source map, tests and screenshots](history/STAGE_13.md) · [Hosted configuration](../deploy/README.md)

The new default route opens a blank composer. Email sessions scope chats, new provider connections and private media. The worker plans scenes, publishes illustrations progressively and renders the first video automatically. Voice and text changes supersede pending work. Revised renders wait for Export. Manual controls unlock after completion. The earlier workspace remains at `/#classic` in the compatibility build only.

The 17 December 2026 development snapshot `2026-12-17T16-19-42-902Z` passed a restore check with five migrations, zero projects, zero production runs and zero asset files. Migration 006 was then applied. The restarted preview returned HTTP 200 at the root, HTTP 401 for anonymous chats and online database and worker status.

Verification passed for both builds, 19 foundation checks, 6 account checks, 15 browser checks and the Director integration test. The latter used test doubles for providers and storage with real PostgreSQL, Chrome, WebGL and FFmpeg. Two earlier classic playback timeouts cleared after removing the Suspense boundary from the classic editor. Visual review caught a camera offset, now covered by a decoded pixel assertion. The older study export played successfully but differed from its tracked MP4 at the byte level. The compatibility build retains its large Three.js chunk warning.

The hosted bundle contains no sample video. Release checks found six migrations and no configured secret values in text assets. Development still uses HTTP and an elevated PostgreSQL role. No paid provider calls, hosting, data transfer to a production environment, GitHub push or public release. Stop for review before any pilot.

## Stage 12 · Production SaaS preparation

[Manual flowchart and steps](history/STAGE_12.md) · [Release report](history/RELEASE_12.md) · [Operations](../deploy/README.md)

The owner chose local accounts, private workspaces and a subscription simulator on 17 December 2026. Migration 005 added accounts, sessions, quotas and test plan events without changing existing project ownership. Both pre- and post-migration snapshots passed a separate restore drill with two projects, one production and 47 files. No original project was claimed or moved. Hosted access defaults off.

The compiled app passed type checking and build. [All 65 checks passed across the recorded suites](history/stage-12/checks.txt). Browser checks cover registration, library, usage, login, scene approval and editing, recovery, 2D, 3D, voice and downloadable video. The release check flagged the elevated local database role and HTTP development origin. Production role and proxy templates await target-host validation. The owner authorized the GitHub push. No external generation, card payment or public deployment occurred in this stage.

## Stage 11 · Optimization, cost intelligence and evaluations

[Walkthrough](history/STAGE_11.md) · [Dashboard](history/stage-11/dashboard.png) · [Measured performance](EVALS.md) · [Cost model](COST_MODEL.md)

The worker reuses verified project segments from completed revisions. Standalone soundtrack edits can reuse the last silent master. Hosted mixes now have a request cap and exclude reused assets from new token counts. No new dependencies, migration, paid service or hosted generation was required.

On 16 December the one-scene edit went from 17.933 s to 7.314 s with 120 of 180 frames reused. A repeat took 7.192 s. Both optimized runs passed the offline checks. The original and edited recordings matched their baseline files byte for byte. All 58 tests across 17 suites passed, including desktop and narrow-screen dashboard checks, recovery, private usage and media limits. On 17 December the production build passed with the existing Vite warning for the 565.11 kB Three.js chunk. The local web app and evaluation endpoint returned HTTP 200 with PostgreSQL and the worker online.

Human creative ratings remain pending. Measurements cover a small local fixture. New standalone visual edits still render the full film. Session mix counters reset on API restart. Provider invoices and hardware costs are outside these measurements.

## Stage 10 · Multimedia and generative intelligence

[Setup and flowchart](history/STAGE_10.md) · [Local narrated test](history/stage-10/firefly.mp4) · [Usage and timing](history/stage-10/report.json) · [Build and test results](history/stage-10/verification.txt)

**Live generation, 16 December 2026.** The owner confirmed billing was disabled and requested real generation. Removed a pasted label from the local account ID and restarted the idle server. Gemini returned four WAV clips before a 429. The resumed export reused all four and generated the fifth line. Cloudflare generated an opening and a reference-based ending. The [hybrid MP4](history/stage-10/cloud/firefly.mp4) passed 780 distinct frames, timestamp, subtitle, voice placement and playback checks. The seven successful assets included 363 reported Gemini tokens and two generated images. Free-plan estimate $0. No independent invoice total was available.

Added per-process speech pacing and a regression test. The [post-generation build, five media tests, browser mix and offline verification](history/stage-10/cloud/tests.txt) passed. [Compare the seven shots](history/stage-10/cloud/frames.png). The character design differs between the generated illustrations and the scarf-wearing animated character.

Implemented an optional separate mix for the 2D editor, 3D editor and completed storyboard productions. Verified local narration, original music and effects, five embedded and downloadable subtitle cues, 600 decoded frames, 20 seconds of stereo audio and Chrome playback. The local demo made zero cloud requests. The build passed with the existing Three.js chunk warning. All 26 tests across nine suites passed. Simulated provider responses exercised the request formats, reference editing, camera motion, rate-limit failure and cache reuse. Production checks included denial to another browser and preservation of the completed source.

Local credentials remain in the ignored environment. The Stage 10 authorization excluded spending and later stages.

## Stage 09 · 3D video production

Open [3D studio](http://127.0.0.1:5173) from the header. Follow the [walkthrough and flowchart](history/STAGE_09.md) to change a material, move the camera and check the exported pixels. The [product showcase](history/stage-09/product.mp4) and [cinematic flight](history/stage-09/journey.mp4) each passed 360 distinct decoded frames and Chrome playback to the end. The [render log](history/stage-09/render.log) records 31.05 s and 35.43 s on the local GT 730. Both use the existing 720p timeline at 30 fps.

Adjusted the camera framing, terrain and caption contrast after reviewing early previews. Reset object selection when changing plans. An initial browser regression failed at 320 px because both studio shortcuts remained visible. Corrected the mobile CSS and tested reopening the 3D editor from Projects. The final [build and seven test suites](history/stage-09/verification.txt) passed 21 tests, including 2D and production recovery. Vite reports one size warning for the on-demand Three.js chunk. The MIT notice is included in the build. Existing local credentials and migrations are unchanged.

## Stage 08 · Advanced 2D production

The [2D studio](history/STAGE_08.md) uses one frame-based drawing implementation for browser previews and HyperFrames export. Each of three silent 1280 × 720 films passed FFmpeg decoding, timestamp checks and Chrome playback. Each contained 900 distinct frames over 30 seconds. The [files and measurements](history/stage-08) include prompt data, source compositions, performance logs and decoded frames.

The first ad proof placed fruit behind the lettering. Revised the fruit positions and final spacing before encoding. A browser test initially timed out looking for the Layer selector. The explicit accessible name and role-based check resolved this. Existing project and production tests still passed. The active studio was restarted after confirming zero running or queued productions. No migration or dependency change was needed.

## Stage 07 · Autonomous production orchestration

**Windows startup verification, 16 December 2026.** The local checkout advanced from Stage 05 to `783dc74` and applied migrations 003 and 004. The build passed, but the first production test exhausted three render attempts. The clip script retained Windows line endings when its hash was computed. [privateDocument](../rendering/template.ts) now normalizes line endings before hashing and embedding trusted scripts. All five [render checks](../tests/rendering.test.ts) and the [production test](../tests/production.test.ts) passed after restart. Cancelling at frame 75 preserved frames 1–60. The resumed 180-frame MP4 played to the end and matched the tracked demo's SHA-256.

[Walkthrough](history/STAGE_07.md) · [Live progress](history/stage-07/live.png) · [Verified playback](history/stage-07/playback.png) · [MP4](history/stage-07/demo.mp4) · [Terminal evidence](history/stage-07/terminal.txt)

The studio supports manual, assisted and explicitly authorized autonomous production. Migration 004 applied once and the second run reported current. Chrome interrupted a 180-frame run in the second scene. Reload and resume preserved the first 60 frames with the same file ID and digest. Chrome played the result through the end. The download matched storage and passed full decode. A separate 241-frame scene crossed the segment boundary and passed verification.

In a disposable schema, a separate worker was killed while holding a lease. Recovery after expiry succeeded. A deliberately missing PNG caused three failed attempts. Restoring the original bytes and resuming completed the export. Checks also covered stale controls, scene decisions, request deduplication, private video access and deletion. While the new panel was being written, Vite reported a missing component import. The finished source built and served successfully after restart.

This is a silent illustrated video workflow with the development planner. The user controls scope after this review.

## Stage 06 · Progressive visualization

The local studio creates private PNGs, shows them on the cards and timeline, and supports edits, feedback, rejection, approval, unlock and version history. Migration 003 added a preview index. A second migration run reported current. [Run and inspect the workflow](history/STAGE_06.md) · [Before](history/stage-06/before.png) · [After](history/stage-06/after.png) · [Terminal evidence](history/stage-06/terminal.txt)

The build, four fixture evaluations and 32 automated tests passed with zero skips. Chrome verified identical PNG hashes and asset IDs for the approved opening and ending after a middle-scene edit. Changing its duration shifted the final start from frame 300 to 330. On resizing to mobile the selected card could leave the scroll area. A resize observer now keeps it visible. The first capture ran before the images loaded. The browser test now checks all three decoded image dimensions. During development Vite reported a transient missing Board export as the component moved. A fresh launch, type check, build and browser suite passed.

The fixed Motion Study encoded, decoded and played all 300 frames. The fresh MP4 matched this machine’s earlier hash and differed from the tracked sample. The local illustration vocabulary is limited. Production pricing and custom video execution remain open.

## Stage 05 · Creative intelligence

The [walkthrough](history/STAGE_05.md) shows how text or a corrected transcript creates a new project. Applied migration 002 and verified that a second run was current. The studio reads the saved specification and downloads it through the existing manifest worker. [Flowchart](history/stage-05/flow.png) · [Review all four storyboards](EVALS.md)

The build, four development examples and 30 automated tests passed with zero skips. The checks include project isolation, persistence, timing, Chrome voice correction and a fresh render of the unchanged sample. Windows Speech recognized synthesized English through a simulated microphone. An initial speech test used a non-seekable stream. Buffering the test audio in memory resolved that failure. No physical microphone or live language model was tested. [Terminal evidence](history/stage-05/terminal.txt)

The owner requested shutdown of the previous studio. After stopping it, verified a clean start on 5173 and 3000, a duplicate launch, and the storyboard browser check. Stopped the development servers for manual startup. The managed PostgreSQL instance remains available.

## Stage 04 · Professional creative workspace

**Manual startup follow-up.** A preview left running after review occupied both app ports. Starting a second copy reached Vite's command lock after spawning another worker. The [launcher](../scripts/dev.ts) now checks for a healthy studio first and waits for API and worker readiness before starting Vite. Verified clean start, duplicate exit 0 with unchanged process IDs, Ctrl+C, restart, partial port conflicts and unavailable database handling in Windows PowerShell. [Manual checks](history/STAGE_04.md#trace-the-launcher)

The [studio](history/STAGE_04.md) connects the project API and the Stage 03 sample to the preview, storyboard, timeline, inspector, asset library, activity and export. Text drafts and voice recordings remain temporary. The [design guide](DESIGN.md) describes the responsive layout and interactions.

The production frontend build and 20 tests passed. These include 11 API and database checks, four rendering checks, four browser interactions and a full render through Export. The 300-frame download matched the tracked sample byte for byte. A browser assertion originally matched both end clocks and now verifies each one separately. [Terminal output](history/stage-04/terminal.txt) · [Flowchart](history/stage-04/flow.png) · [Screenshot](history/stage-04/studio.png)

## Stage 03 · Rendering validation

A separate TypeScript CLI creates the [motion graphics MP4](history/stage-03/demo.mp4) from a structured three-scene fixture. HyperFrames Core drives frame time in offline Chrome. Playwright captures each pose and FFmpeg encodes H.264. ffprobe verifies the stream and Chrome verifies playback. The local project workspace continues to handle project and manifest jobs through its existing database worker.

| Check | Result |
|---|---|
| Format | 10 seconds, 1920 × 1080, 30 fps, 300 decoded frames, H.264 in MP4 |
| Browser isolation | Opaque frame, private files and browser state denied, loopback canary untouched, outbound fetch denied |
| Playback | Full FFmpeg decode, Chrome seek and end-of-playback, and inspection of both scene transitions |
| Repeatability and performance | 300/300 identical decoded frames, matching lossless capture hashes and render times of 39.35 s and 39.13 s. [Recorded measurements](history/stage-03/verification.json) |
| Regressions | 4 rendering contract tests, 10 PostgreSQL integration tests, 1 workspace browser test and web type checks passed |
| Environment setup | Removed the example file at the user's request. Fresh setup creates one ignored `.env` and an existing workspace file retained its original hash. The tested rendering flow requires zero API keys. |

[Whole stack and source walkthrough](history/STAGE_03.md) · [Terminal capture](history/stage-03/terminal.txt)

## Stage 02 · Engineering foundation

The local [project workspace](http://127.0.0.1:5173) uses React, Fastify, PostgreSQL and a separate worker. Creating a project writes its first revision, scene and JSON manifest job in one transaction. The job stores a private file and records its checksum. Project deletion hides the project immediately and queues file cleanup.

| Check | Result |
|---|---|
| Local database and migrations | PostgreSQL 17.12 started on port 55432. Migration applied on the first run and reported current on the next run. |
| Startup and liveness | Vite on 5173 and Fastify on 3000. The browser reported Database online and Worker online. |
| Type checks and web build | Passed. |
| PostgreSQL integration tests | 10 passed. Verified restart persistence, invalid input, ownership, manifest integrity, duplicate claim prevention, lease recovery, retry limits and deletion during a lease. |
| Chrome test | 1 passed. Created a project, reloaded it, downloaded its manifest, checked the mobile deletion dialog and verified HTTP 404 after deletion. |

[Flowchart, screenshot and source walkthrough](history/STAGE_02.md) · [Terminal verification](history/stage-02/verification.txt) · [Startup and stop commands](../README.md)

The development setup uses a signed browser cookie for local ownership. The UI creates revision 1 with one scene. The optional Compose path is supplied for Docker users and was not run on this Windows host. Stage 03 remains the rendering proof.

## Stage 01 · Research evidence

| Check | Result | Evidence |
|---|---|---|
| Workspace inspection | Empty at entry, no root Git repository. No pre-existing application changed. | [Context](PROJECT_CONTEXT.md) |
| Upstream snapshots | Five inspected branch commits and four peeled release tags. Restored all five sparse checkouts in a separate temporary directory. | [Pins](../research/pins.json) and [source report](UPSTREAM_SOURCES.md) |
| License and dependency inventory | Inspected repo licenses, direct requirements, seven npm archive manifests, local FFmpeg license and listed capabilities. SHA-512 matched recorded npm integrity for all seven archives. | [Registry snapshot](../research/registry.json) and [terminal capture](../research/terminal.txt) |
| OpenMontage | Manifest validated. Missing approval and missing prerequisites both rejected as expected. | [Python checks](../research/audit.py) |
| HyperFrames | 3–7 s at 30 fps maps to [90, 210). End clamping and empty-range rejection worked. Two capture routes allowed the range and two rejected it. | [Node checks](../research/probe.mjs) |
| Three.js integration risk | Real adapter returned no loading promise during a pending item on r187 and 188dev in the small Node test. No browser or GPU involved. | [Manual inspection](../research/CHECKS.md) |
| Documentation | Nine requested Markdown files, two editable diagrams with rendered previews and repeatable source checks. Verified 109 pinned source references for commit, path and line bounds. | [System](../research/system.png) and [production](../research/production.png) |

## Limits of the Stage 01 result

The probes cover selected source functions. No full upstream test suite, application, database, worker service, Chrome capture, audio/video encode, playback test, sandbox validation, cost benchmark or 3D render ran. The preview diagrams are explanatory graphics. License findings require product-specific review. No paid services were invoked, no app dependencies were installed and no commercial license was purchased.

The research environment uses Python 3.12.10 with pinned packages in `.research/.venv` and the installed Node v24.22.1. The optional diagram conversion tool resvg-py 0.5.0 is in a separate ignored directory. [Run the checks](../research/CHECKS.md) without activating the environment.

## Next stage

Stop for final product review. Public deployment and real billing require separate authorization.
