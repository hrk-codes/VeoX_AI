# VeoX AI · Start here

**Stage 15 · Cartoon engine in the local studio · 1 January 2027**

The local app now turns one sentence into a drawn, moving cartoon with sound. [Walkthrough and evidence](history/STAGE_15.md) · [Engine map and guardrails for agents](../AGENTS.md) · [Why a picture puppet](DECISIONS.md). Live Gemini and Cloudflare made cat, elephant, cow, lion, horse and rabbit films in 31 to 62 seconds. Stage 14 hosting is unchanged and still waits for accounts.

## Earlier context

**Stage 14 · Free private pilot preparation · 18 December 2026**

[Setup and evidence](history/STAGE_14.md) covers Oracle Always Free, Neon Free, three workspace credentials and noncommercial use. The new app mark stays out of the 1080p output. Hosted jobs use Oracle private storage, Gemini planning and speech, Cloudflare art and Freesound CC0 previews. The live host and keys are pending. Enable only the free pilot profile once verified. Keep billing disabled. The next task is remote verification within Stage 14.

Open `/` for the chat-first experience. Local accounts can submit a prompt for a four-second preview using geometric shapes and captions. Gemini storyboarding is optional on an eligible free project. [Stage 13](history/STAGE_13.md) documents the API, worker, provider gates, commands and test screenshots. The owner approved the hosted architecture, with live deployment and provider spending held. The compatibility build preserves the earlier studio at `/#classic`. The hosted client excludes it. Review the [decision](DECISIONS.md) before any additional work.

The goal is a production tool where a person can describe a video by text or voice, direct the result scene by scene and approve what gets generated and delivered. A useful test of the design is “Change the title in the middle scene, keep my narration and don't touch the approved ending.”

## Earlier studio and account system

[Stage 12](history/STAGE_12.md) uses local password accounts and server-side sessions. Projects, usage, plan and private media belong to the active workspace. A signed older browser cookie can be used for explicit one-time import. The built-in subscription simulator charges nothing. Operator permission and per-mix confirmation are required for hosted generation. [Release limitations](history/RELEASE_12.md) · [Operations](../deploy/README.md). Public deployment, real billing and final approval remain pending.

Stage 11 reuses verified MP4 segments on new storyboard revisions, keeps the latest silent standalone master for soundtrack changes, and limits new hosted requests per mix. **Settings → Costs & performance** separates a fixed local example from private workspace counters and manual ratings. [Run the experiment](history/STAGE_11.md) · [Read the cost model](COST_MODEL.md) · [Check the evidence](EVALS.md).

The local studio turns submitted text or corrected English voice transcripts into new storyboard projects. Planning uses a labeled development fixture. Transcription runs locally on Windows by explicit request. The creative specification, timing and usage persist in PostgreSQL and the worker’s private JSON manifest. Motion Study remains available as a separate rendering sample. The studio now generates 960 × 540 illustrated PNGs in offline Chrome. Scene edits, feedback, versions and approvals persist by scene ID. Opening an existing storyboard generates missing previews. Export now runs silent 960 × 540 storyboard production with explicit manual, assisted or autonomous permissions. The worker tracks checkpoints, bounded retries, cancellation and recovery by revision. The production panel shows live updates and verified playback.

Open **2D studio** for layered animation or **3D studio** for an editable product, landscape or basic shape. Both use local rules, a common 1280 × 720 film timeline and silent base export. The 3D preview requires WebGL 2. Save a JSON copy before closing either editor. These standalone films do not modify saved storyboards or their approval history.

Stage 10 adds an optional soundtrack and illustrated opening and closing shots to a separate copy. The owner chose Cloudflare Free for artwork and Gemini Free for narration. Both providers produced live assets for the [26-second hybrid film](history/stage-10/cloud/firefly.mp4). See [the walkthrough](history/STAGE_10.md) and use `npm.cmd run verify:media` for an offline check. Further hosted exports need their own free-plan confirmation.

| If you want to… | Open |
|---|---|
| Orbit the camera model, fly through the desert and export an edit | [Stage 09 guide and videos](history/STAGE_09.md) |
| Play the three 30-second films or edit a layer | [Stage 08 guide and results](history/STAGE_08.md) |
| Render a storyboard, interrupt it and check the downloaded MP4 | [Stage 07 walkthrough](history/STAGE_07.md) and [verified video](history/stage-07/demo.mp4) |
| Inspect a preview, edit one scene and check what was reused | [Stage 06 walkthrough](history/STAGE_06.md) and [verified studio](history/stage-06/after.png) |
| Create a storyboard, inspect each scene and check usage | [Stage 05 walkthrough](history/STAGE_05.md) and [example results](EVALS.md) |
| Check the creative studio and follow a scene from source to preview | [Stage 04 walkthrough](history/STAGE_04.md) and [design conventions](DESIGN.md) |
| Play and verify the rendered video or see the complete stack | [Stage 03 walkthrough](history/STAGE_03.md) |
| Start and check the local application | [Startup](../README.md) and [Stage 02 walkthrough](history/STAGE_02.md) |
| See who controls rendering and what an edit changes | [Architecture and both diagrams](ARCHITECTURE.md) |
| Learn what each upstream tool actually does | [Execution paths, permanent source links and license review](UPSTREAM_SOURCES.md) |
| Follow the source yourself | [PowerShell walkthrough](../research/CHECKS.md) and [recorded terminal output](../research/terminal.txt) |
| Evaluate behavior and quality | [Product requirements](PRODUCT_REQUIREMENTS.md) |
| Review proposed choices before approving | [Decisions](DECISIONS.md) |
| See completed work and stage boundaries | [Progress](PROGRESS.md) and [plan](PLAN.md) |
| Resume in a future coding session | [Engineering instructions](../AGENTS.md) and [Claude entry point](../CLAUDE.md) |

## How to read the proposal

A **project** is the ongoing production. A **revision** is an immutable snapshot of its edit. A **scene** is a timed unit with a stable identity. An **asset** is an input such as audio or a model. An **artifact** is a generated result such as scene frames. A **job** is an attempt to produce or check a result. The **renderer** converts planned content into pixels. The **encoder** compresses them. A **muxer** packages streams such as audio and video together.

The foundation uses TypeScript for the editor, API and worker, PostgreSQL for durable state, and private local storage. Stage 03 uses HyperFrames Core, Playwright, Chrome, FFmpeg and ffprobe. Stage 09 adds Three.js r187 as an optional layer within a shot. The Python environment runs the research checks.

## Assumptions to verify

- Licensing strategy, legal entity, target deployment, long-term storage and compute budget are undecided. The research leaves open the option of a proprietary service.
- The first quality target is the supplied Stage 03 motion-graphics test. Character animation, photorealism, professional audio mastering and other specialized pipelines need their own acceptance tests.
- Voice instructions control editing. Narration, cloning voices, choosing model providers and publishing externally are distinct actions. No consent, provider, expenditure or publishing authority is inferred.
