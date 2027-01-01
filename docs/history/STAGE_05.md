# Stage 05 · Creative intelligence engine

**15 December 2026 · Ready for storyboard review**

Describe a video or correct a voice transcript. The studio creates a new project with a creative brief, ordered scenes, timing, palettes, camera moves, animation, sound direction and proposed assets. Each plan is saved in PostgreSQL and exported with its manifest. The sample video and previous projects remain separate.

![A Drop’s Journey with scene two selected and a corresponding five-second timeline interval](stage-05/educational.png)

[Emotional storyboard](stage-05/emotional.png) · [Commercial storyboard](stage-05/commercial.png) · [Technical storyboard](stage-05/technical.png) · [Phone layout](stage-05/mobile.png) · [Transcript correction](stage-05/voice.png)

## What ran

**Development fixture** means the planner used local templates and rules. No language model was installed or called for these results. The four examples in [EVALS.md](../EVALS.md) are reproducible. Other prompts receive a more limited response. Every plan records how it was made. Windows Speech performed real English (US) transcription using synthetic test audio. A physical microphone was not tested.

![Text or recorded speech reaches the human review step, a planner adapter, schema validation, the database and a private JSON file](stage-05/flow.png)

[Editable diagram](stage-05/flow.svg) · [Earlier stages](stage-04/flow.png) · [Terminal verification](stage-05/terminal.txt)

## Run manually

The existing workstation has the necessary packages and the new database column. For a fresh checkout follow [README](../../README.md). Start from Windows PowerShell.

```powershell
Set-Location -LiteralPath 'D:\VeoX AI'
.\scripts\postgres.ps1 -Action Start
npm.cmd run db:migrate
npm.cmd run dev
```

Expect the migration to report that it is current on a second run. Leave the development terminal open. Visit [the studio](http://127.0.0.1:5173). No API key or Python activation is required. If a Stage 04 process is still running on another installation, stop it with Ctrl+C before restarting. Accept Y if Windows prompts to terminate the batch job.

1. Click **New storyboard** in the assistant. Select **Educational**. Read the prompt and the provider label. Click **Create storyboard**.
2. Select **A cloud takes shape**. The clock should read `00:05:00`. That means 5 seconds and 0 frames. The second clip starts at frame 150 of 450. Inspect its palette, camera, motion and sound.
3. Open **Creative brief** for the submitted direction, audience, narrative, cast, environments, assets and usage. The cost button lists successful plans in saved projects. Local compute is excluded.
4. Reload. Open **Export → Download JSON** when the worker finishes. Compare `creative.timeline.clips[1]` with `scenes[1]`. Both refer to the same position, start and length. [Inspect the example specification](stage-05/educational.json).
5. For a safe failure check request `A 601 second video about a tree`. The service rejects it before saving. Confirm your existing project remains selected. To remove a test project, select its name in the header, then choose Delete project and confirm.
6. For voice, use the microphone button → Start recording → Stop recording → Transcribe. Check and edit the words before clicking Create storyboard. Alternatively choose **Try a sample transcript** for an explicitly labeled fixture without using a microphone.

## Follow a request in source

| Step | Source | What to look for |
|---|---|---|
| Enter direction | [Assistant.tsx](../../web/src/Assistant.tsx), [Creative.tsx](../../web/src/Creative.tsx) | New storyboard copies the current note. The bookmark saves only a temporary draft. Submission is explicit. |
| Transcribe locally | [api.ts](../../web/src/api.ts) → [creative.ts](../../server/api/creative.ts) → [speech.ts](../../server/creative/speech.ts) → [transcribe.ps1](../../scripts/transcribe.ps1) | The browser decodes audio to 16 kHz PCM. A bounded request sends the first channel to a local recognizer through standard input. Only the submitted transcript is saved. |
| Plan | [planner.ts](../../server/creative/planner.ts), [fixture.ts](../../server/creative/fixture.ts) | The planner interface returns unknown JSON and token counters. The default fixture selects a treatment and applies simple constraints. |
| Validate | [Types](../../shared/creative.ts) and [schema.ts](../../server/creative/schema.ts) | Ajv checks the brief, storyboard, scene, asset and timeline. The server derives frame offsets, validates continuity and checks requested timing. |
| Save | [002_creative.sql](../../server/db/migrations/002_creative.sql) → [createStoryboard](../../server/projects/repository.ts) | The transaction creates a project, revision, scene rows and manifest job. Old revisions can have a null creative specification. |
| Inspect and export | [Studio.tsx](../../web/src/Studio.tsx), [Timeline.tsx](../../web/src/Timeline.tsx) and [queue.ts](../../server/jobs/queue.ts) | The screen, inspector and timeline share one selection. The worker includes the creative specification in the private manifest. |

## Verify in a second terminal

```powershell
Set-Location -LiteralPath 'D:\VeoX AI'
Invoke-RestMethod http://127.0.0.1:5173/api/health
Invoke-RestMethod http://127.0.0.1:5173/api/creative
npm.cmd run eval:creative
npm.cmd run build
npm.cmd run test:dev
npm.cmd run test:creative
npm.cmd test
npm.cmd run test:render
npm.cmd run test:browser
npm.cmd run test:voice
npm.cmd run test:studio-render
```

The browser tests expect the default fixture and the running app. Voice tests use installed Windows English speech components. The full sample render needs Chrome, FFmpeg and ffprobe. Set `$env:VEOX_CREATIVE_SHOTS = '.local/stage-05/screens'` before the browser and voice tests to capture review images locally.

The build, four fixture evaluations and 30 automated tests passed. The full suite used an isolated PostgreSQL test schema and ports 5185 and 3105. The storyboard browser test also passed on the normal development ports 5173 and 3000. The Stage 03 MP4 still matched its recorded hash.

## Provider boundary

No change to the local environment file is needed. The optional local adapter accepts the server-only setting `VEOX_LOCAL_MODEL` for a separately reviewed offline model served on loopback. No model was downloaded or selected. A configuration error fails visibly. No silent fallback or cloud credentials are used. See [provider evidence](../UPSTREAM_SOURCES.md#stage-05--local-planning-and-voice) for scope.

Stop here for creative review. The colored strips represent scene palettes. The sound track describes a plan. Asset production, individual image previews, editable scenes and approval controls await Stage 06.
