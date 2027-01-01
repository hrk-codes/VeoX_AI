# Stage 06 · Review one scene at a time

Select **New storyboard → Educational → Create storyboard** in the [local studio](http://127.0.0.1:5173). Wait for three illustrated cards. The center shows the selected still, its card shows the decision, and the timeline shows its duration. **Creative brief** opens the full written plan. A saved Stage 05 storyboard gains previews on first open.

![Edited middle scene with approved opening and closing cards](stage-06/after.png)

[Before editing](stage-06/before.png) · [Edit controls](stage-06/edit.png) · [Actual PNG](stage-06/preview.png) · [Cost and approval](stage-06/approval.png) · [Mobile](stage-06/mobile.png)

## Repeat the experiment

1. Select the opening card. Choose **Approve → Approve scene**. Repeat for the ending. Local preview and JSON export have an estimated $0.00 external charge. Final video pricing is unavailable. Approval applies to this scene’s content, duration and PNG.
2. Select the middle card and **Edit scene**. Try “Clouds at twilight”, a mountain lake at sunset, a hiker and three birds, a small sailboat, a wide shot, 180 frames and the second color #824785. Save the changes.
3. The middle version advances to v2. The timeline grows from 15 to 16 seconds. The final clip moves to frame 330. Both outer scenes stay approved. **Save PNG** downloads the current illustration.
4. Use **Reject** with a note, then **Regenerate** to get a new framing. Feedback records prose in history. Use the editor to apply changes. Approve, reload and open **History** to verify the saved versions. **Unlock scene** reopens a locked scene for changes.
5. **Export → Download JSON** becomes available after the current manifest job succeeds. Its scene IDs and review metadata correspond to the saved revision.

### Observed image reuse

The Chrome test read the three files and computed SHA-256. These prefixes summarize the [full terminal output](stage-06/terminal.txt). Only the middle image was generated for the edit and again for its explicit regeneration.

| Scene | Before | After edit | Decision at revision 4 |
|---|---|---|---|
| Opening | 764b0893180b | 764b0893180b | Approved |
| Middle | bdbccb71578c | 628768481c5f | Pending |
| Ending | 2e32901e929f | 2e32901e929f | Approved |

**Manual failure check.** Open the same disposable storyboard in two tabs. Open **Edit scene** in both. Save a different title in the first tab, then submit the second. Expect a conflict and a reload instruction. Reload the second tab and verify the first title survived. Approve it and confirm that editing and regeneration require **Unlock scene**.

## Trace the code

[Flowchart](../ARCHITECTURE.md#stage-06-scene-review) · [Shared review types](../../shared/review.ts) · [Database migration](../../server/db/migrations/003_previews.sql)

| Step | Source | What to inspect |
|---|---|---|
| Show the board | [Board and usePictures](../../web/src/Review.tsx) | The project revision requests image metadata. The browser must load the selected image before enabling approval. |
| Draw a still | [pictureInput and renderPictures](../../rendering/previews.ts) · [Canvas template](../../rendering/template/preview.js) | The template hash, title, beat, description, cast, setting, objects, camera, palette and variant determine a key. Audio, narration, duration and absolute position are independent of this still. |
| Reuse verified files | [previews](../../server/projects/review.ts) · [registerReview](../../server/api/review.ts) | Missing images render in one isolated browser batch. A project lock protects publication. PNG reads check the owner, file size and digest. |
| Commit changes | [changeScene and sceneHistory](../../server/projects/review.ts) | Scene UUIDs persist across project revisions. The API validates the scene and recomputes contiguous frame offsets. The latest manifest job runs in the [worker](../../server/jobs/queue.ts). |
| Reproduce | [Browser workflow](../../tests/review.test.ts) · [Database checks](../../tests/foundation.test.ts) | Verify stale writes, owner isolation, missing images, version history, file digests and approval locks. |

## Run from the workspace root

For an older checkout, follow the [upgrade steps](../../README.md#start-on-windows). In PowerShell, start the database and run the migration before launching the studio.

```powershell
.\scripts\postgres.ps1 -Action Start
npm.cmd run db:migrate
npm.cmd run dev
```

In another PowerShell terminal, use the following commands. The screenshot setting puts repeat captures in the ignored local directory.

```powershell
Invoke-RestMethod http://127.0.0.1:5173/api/health
npm.cmd run build
npm.cmd run test:dev
npm.cmd test
npm.cmd run eval:creative
npm.cmd run test:creative
npm.cmd run test:render
npm.cmd run test:browser
npm.cmd run test:voice
$env:VEOX_REVIEW_SHOTS = '.local/stage-06/repeat'
npm.cmd run test:review
npm.cmd run test:studio-render
```

| Check | Observed on 16 December 2026 |
|---|---|
| Migration and startup | Applied 003, repeat current, worker and database online |
| Build and local planning | TypeScript and Vite passed. Four fixture evaluations passed |
| Automated suites | 1 startup, 14 foundation, 5 creative, 4 rendering, 5 studio browser, 1 synthetic voice, 1 review, 1 sample export. All 32 passed |
| Review | Project revisions 1–9, versions 1–3 for the middle scene, reload, mobile selection and exported revision verified |
| Motion Study regression | H.264, 1920 × 1080, 30 fps, 300 decoded frames, 10 seconds. Playback passed. SHA-256 started with cfc50c7d12be, matching the earlier local run and differing from the tracked file. The source of the difference is unresolved. |

## Limits and next decision

The local 960 × 540 PNGs use original Canvas illustrations for the four example families and a graphic layout for other subjects. A limited set of visual cues drives objects, characters, sky and framing. Free-form descriptions remain available in scene details. Full generative imagery, live model quality, production quotes, energy costs and custom storyboard video are outside this demonstration. The fixed Motion Study remains the playable render. The voice check used synthetic audio.

Stop for creative review. Stage 07 would coordinate approved assets, composition, rendering, progress, retries, cancellation and recovery. It requires a separate go-ahead.
