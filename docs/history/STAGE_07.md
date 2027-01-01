# Stage 07 · From a prompt to a playable video

16 December 2026 · [Verified MP4](stage-07/demo.mp4) · [Rendering](stage-07/live.png) · [Playback](stage-07/playback.png) · [Recorded test output](stage-07/terminal.txt)

The studio turns a saved storyboard into a silent, illustrated H.264 video. The demonstration used the development planner, real PNG assets, HyperFrames, Chrome and FFmpeg. The only inputs to motion rendering are the source image, scene timing and a trusted local effect. No language model, paid generation or external publishing was used.

![Chrome during the second scene, with the first 60 frames saved](stage-07/live.png)

## Try the workflow

Open [the studio](http://127.0.0.1:5173). Choose **New storyboard**. Enter the exact demo prompt.

> Explain the water cycle to children in 6 seconds. Blue and gold paper cutouts. No narration.

Select **Produce automatically** and **Create video**. The checkbox grants permission for that storyboard only. Changing the input clears it. Watch the preview strip and history in **Production & export**. Close the panel any time and reopen it with **Export**. Playback and download appear after verification. The saved JSON includes the storyboard and sound directions.

For review before production, leave the checkbox clear and choose **Create storyboard**. Review and approve each scene, then open **Export**. The studio permits one production run per revision.

| Mode | Approval before rendering | Approval after rendering |
|---|---|---|
| Manual | Approve each saved image, choose animated details or still frames, then approve the timeline | Watch the verified candidate and approve local export |
| Assisted | Approve each saved image and choose motion | Export proceeds automatically |
| Autonomous | Explicit permission for one revision, including pending scenes, local motion and a $0 external spending limit | Export proceeds automatically |

A rejection blocks all modes until resolved. No choice removes an existing scene lock. Creating a new revision, including by recording feedback, supersedes an unfinished run. The old grant cannot trigger work on the new revision. Completed earlier MP4s remain accessible through Export. Project deletion removes access and queues private storage cleanup.

## Follow the implementation

```mermaid
flowchart TD
  P[Prompt or reviewed transcript] --> B[Validated brief and storyboard]
  B --> I[Generate or reuse private preview PNGs]
  I --> G{Authorized for this revision?}
  G -->|Review needed| H[Wait for scene approvals]
  H --> G
  G -->|Yes| A[Verify visual assets and choose motion]
  A --> T[Compose a continuous 30 fps timeline]
  T --> R[Render and verify one segment]
  R --> S[Save segment and digest]
  S -->|More frames| R
  S -->|Finished| J[Join MP4 segments and verify every frame]
  J -->|Manual| V[Review playback]
  V --> E[Approve export and download]
  J -->|Assisted or autonomous| D[Download verified video]
  R -->|Interrupted| C[Recover last committed checkpoint]
  C --> R
```

1. [PromptForm](../../web/src/Creative.tsx) sends the instruction and optional scoped permission. [registerCreative](../../server/api/creative.ts) validates the request. [createStoryboard](../../server/projects/repository.ts) serializes equal request IDs before planning. It persists the brief, timeline, manifest job and optional initial run together. A planning failure leaves no saved production.
2. [previews](../../server/projects/review.ts) shares a project lock across concurrent preview requests. It verifies approval digests before reusing images. [createRun and controlRun](../../server/jobs/production.ts) check rejection, approval, mode, scope and sequence. The [production table](../../server/db/migrations/004_production.sql) anchors state to a specific immutable project revision.
3. [runProductionStep](../../server/jobs/produce.ts) claims one phase or segment. A ten-second renewable ownership lease lets another worker recover abandoned work. Project and token checks guard each commit. Approval waits do not consume attempts. A phase gets at most three attempts before manual intervention. Retries wait two then four seconds.
4. [renderClip](../../rendering/hyperframes.ts) seeks [the trusted scene template](../../rendering/template/clip.js) at a scene-relative offset. Each segment covers at most 240 frames and ends at a scene boundary. Reported progress can include in-flight frames. Cancel discards only the uncommitted portion of a render. Resume restarts that segment or restores a pending approval. Assembly checks stored hashes and uses stream copy. [inspectVideo](../../rendering/verify.ts) checks timing, stream properties and frame count. A separate FFmpeg decode must also succeed.
5. [registerProduction](../../server/api/production.ts) serves the owner’s progress stream and private video with byte ranges. [ProductionPanel](../../web/src/Production.tsx) shows live images, rendered frames, checkpoints, controls and playback. SSE reconnection receives the full current state and recorded history.

## Reproduce from the workspace root

Use Node 24 and the existing local setup. For a new checkout follow [first install](../../README.md#first-install-on-a-fresh-checkout). Chrome or Edge, FFmpeg with libx264 and ffprobe are required. Set `VEOX_CHROME_PATH`, `VEOX_FFMPEG_PATH` and `VEOX_FFPROBE_PATH` in the ignored local environment when the programs are outside the normal search paths. This workspace already has the media tools configured.

With the studio stopped, run the following in PowerShell. Migration 004 adds the production table and queue indexes. Applying migrations a second time reported that the database was current.

```powershell
.\scripts\postgres.ps1 -Action Start
npm.cmd run db:migrate
npm.cmd run dev
```

Keep the server running. From a second PowerShell terminal in the same root, check health, build and run the checks.

```powershell
Invoke-RestMethod http://127.0.0.1:5173/api/health
npm.cmd run build
npm.cmd test
npm.cmd run test:production
npm.cmd run test:dev
npm.cmd run test:creative
npm.cmd run eval:creative
npm.cmd run test:render
npm.cmd run test:voice
npm.cmd run test:review
npm.cmd run test:browser
npm.cmd run test:studio-render
```

Both health values should read **online**. The build passed. Across nine test suites, 38 tests passed with zero skips. All four fixture evaluations passed. The independent Motion Study test decoded 300 frames and played successfully. Its fresh encode again had a different file hash from the tracked Stage 03 sample.

To save another demonstration without replacing the checked evidence, use a new local output folder.

```powershell
$env:VEOX_PRODUCTION_SHOTS = '.local/stage-07-check'
npm.cmd run test:production
Remove-Item Env:VEOX_PRODUCTION_SHOTS
Get-FileHash .\docs\stage-07-demo.mp4 -Algorithm SHA256
```

## Inspect the evidence

- [Chrome test](../../tests/production.test.ts) submitted the prompt, replayed the request, then interrupted scene two after observing 75 frames of progress. Only frames 1–60 had committed. After reload the owner resumed. The first segment retained its file ID and SHA-256. The remaining saves covered 61–120 and 121–180. All three source image references stayed identical. A second browser identity received HTTP 404. The test also checked byte ranges, playback to the end, frame variation in all scenes and dialog width at 390 pixels.
- [Database and API tests](../../tests/foundation.test.ts) used a unique disposable schema in the test database. The crash test killed a separate worker holding a real lease, waited for expiry, and checked recovery. The three ENOENT errors in the log come from deliberately removing a test PNG. The worker stopped retrying. Restoring the original bytes and resuming produced a verified video. Other checks exercise manual and assisted decisions, stale actions, conflicts, duplicate planning, permission failures and deletion.
- The [six-second file](stage-07/demo.mp4) is 736,460 bytes, 960 × 540, 30 fps, 180 decoded frames, H.264 yuv420p. Its SHA-256 is `bc1e6fdbcd5f5927d8ab8b30cc09b5f30d8b97730a2cbe747bf6145c69fb9b5a`. The digest identifies this saved artifact. Different local encoders may yield different bytes. A separate single-scene request of 8.033 seconds joined 240 frames and one trailing frame, then verified all 241.

![Chrome playing the verified export](stage-07/playback.png)

**Manual failure check.** Create a disposable storyboard with automatic production unchecked. Reject one scene. Open **Export** and select autonomous mode. Expect a rejection warning and a disabled start button. Resolve that scene through review. On a separate automatic run, cancel after one segment is saved, reload and reopen **Export**. Expect **Resume production** and the same saved segment count. Closing a dialog alone leaves the worker running.

**Review boundary.** Motion accents have a limited illustrated vocabulary. Planned audio remains text. The project canvas metadata stays at 1920 × 1080 while this export uses the native preview resolution. Files are buffered locally. Large jobs need adequate memory and disk. The 600-second planning ceiling has not been stress-tested. Storage recovery for a missing approved source requires restoring its exact bytes or deliberately revising the project. The supplied stages end here. Further output formats, audio, live models, spending and publication need separate scope and approval.
