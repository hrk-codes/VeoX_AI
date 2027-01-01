# Stage plan

Phase A covers Stages 01–03. Phase B covers Stages 04–07. The owner authorizes one stage at a time. Review the [engineering rules](../AGENTS.md) before starting. Each stage ends with evidence, a teaching walkthrough, documentation updates and an explicit stop.

| Stage | State | What the owner should be able to verify |
|---|---|---|
| 01 · Research and reverse engineering | Complete | Inspect five checked-out source trees, reproduce targeted checks and explain both diagrams |
| 02 · Engineering foundation | Complete | Run the local project interface, exercise persistence and deletion, verify database and worker health |
| 03 · Rendering engine validation | Complete | Play the ten-second output and repeat the automated inspection and isolation tests |
| 04 · Professional creative workspace | Complete | Inspect the sample, timeline, assistant drafts, assets, saved projects and export in Chrome |
| 05 · Creative intelligence | Implemented with development fixture | Review structured storyboards, transcripts, evaluations and usage |
| 06 · Progressive visualization | Delivered for creative review | Review selective edits, preview generation, versioning and approvals |
| 07 · Production orchestration | Delivered for review | Verify authorized workflows, checkpoints, retries and recovery |
| 08 · Advanced 2D | Delivered for creative review | Play the three films, edit a layer, verify timing and export |
| 09 · 3D production | Delivered for visual review | Orbit a model, edit a shot and verify two hybrid videos |
| 10 · Multimedia and generative intelligence | Delivered for creative review | Local mix, Cloudflare images and edits, Gemini narration, timed captions and cost evidence |
| 11 · Optimization, cost intelligence and evaluations | Delivered for review | Verify one-scene regeneration, cost limits, cache integrity, dashboard and evaluation evidence |
| 12 · Production-grade SaaS | Local build delivered for final review | Verify registration, isolated libraries, simulated billing, quotas, exports and release gates |
| 13 · Chat-directed animation | Implementation ready for review | [Inspect the blank workspace, progressive scenes, voice and text direction, revision behavior and hosted configuration](history/STAGE_13.md) |
| 14 · Private hosted pilot | Local prompt preview available. Hosted accounts pending. | [Local preview and hosted setup](history/STAGE_14.md) |
| 15 · Cartoon engine in the local studio | Implemented locally on its own branch. Owner review pending | [One sentence to a drawn, moving cartoon with sound. Inspect frames, not only test results](history/STAGE_15.md) |
| 16 · Films from any sentence | In work on its own branch | [Type very different sentences. Everybody named is there in the right number, the story happens, and a change keeps the rest](ENGINE.md) |

## Stage 14 execution plan · 18 December

1. Keep the workspace empty for new users. Update the app mark. Show default duration, landscape format and quality before sending.
2. Use the existing planning, artwork and speech APIs. Generate a progressive storyboard and transcript, then render at 1920 × 1080 and 30 fps. Show actual frame progress. Protect the last completed film and pause for Export on a revision.
3. Configure private Oracle object reads and writes with expiring server credentials. Check Neon roles, service settings and rendering dependencies. Require free accounts, fail on quota errors and keep paid services disabled. Use the approved Freesound CC0 instrumental search for private, noncommercial testing only.
4. Exercise both styles using isolated responses, inspect decoded exports, browser flows, access and failure paths. Document the credentials, setup and evidence.
5. Live verification requires signed-in accounts, available free capacity, restricted database roles, a private HTTPS endpoint and free provider credentials. Check host readiness before one real test. Stop for review.

Stage 14 covers the private pilot. The owner approved preparation only. Paid hosting and billable generation remain outside the stage.

## Stage 01 · Review package

1. Read [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md), the [architecture](ARCHITECTURE.md) and [decision record](DECISIONS.md).
2. Walk the [actual execution paths](UPSTREAM_SOURCES.md). Compare branches, release tags, npm archives and local binaries. Separate source analysis from executed checks.
3. Follow [research/CHECKS.md](../research/CHECKS.md) to reproduce approval failures, frame-range behavior and the Three.js loading finding.
4. Decide whether to approve the proposed foundation. Research completion does not start implementation.

## Stage 02 · Engineering foundation

The owner authorized this stage on 15 December 2026. The [walkthrough](history/STAGE_02.md) contains the flowchart, screenshot, source references and manual checks.

**Inputs.** Re-read the standing instructions, current context, approved research, decisions, product requirements and architecture. Inspect local tool availability again. Resolve any amendment to D01–D03 before choosing dependencies.

**Work sequence.** Establish the approved frontend, API and worker boundaries. Introduce configuration validation, private asset storage, logs with request and job IDs and clear error handling. Add database migrations, project and scene persistence, a durable job path and tests. Keep creative and rendering boundaries small. The setup command creates the ignored local `.env`. See `README.md`, `docs/SECURITY.md` and local infrastructure configuration.

**Demonstration.** Start from the documented setup. Apply migrations. Open the actual URL, create a project with a scene, inspect the saved record, restart and retrieve it. Run a harmless background job and check health. Delete the disposable project and show it cannot be retrieved. Test invalid input, ownership isolation, a worker retry, and storage failure. Use test data for destructive checks.

**Evidence and stop.** Provide exact tested startup and shutdown commands, URL, terminal results, a screen capture, tests, source-to-database walkthrough and any missing prerequisites. Reconcile documentation and request review. No video rendering or creative AI.

## Stage 03 · Rendering validation

The owner authorized this stage on 15 December 2026. See the [rendered video, complete stack and source walkthrough](history/STAGE_03.md).

**Inputs.** Re-read approved results. Confirm the engine, exact packages, transitive licenses, Chrome build, codec configuration and isolation strategy. Prioritize HyperFrames if those checks support it.

**Work sequence.** Use an engine-independent structured composition and one approved adapter. Use restricted local resources and trusted templates. Demonstrate isolation from secrets, unrelated files and outbound network access with controlled fixtures. Fail closed if the isolation requirement cannot be met. Render animated typography, moving objects, background transitions and multiple timed scenes.

**Acceptance.** Deliver one playable 1920 × 1080, 30 fps, 10-second MP4. Verify 300 decoded frames, dimensions, timestamps, frame rate and duration. Run a full decode. Inspect the beginning, end, transitions and motion during playback. Repeat the test, compare representative frames and document discrepancies. Record progress, elapsed time, CPU, peak memory, disk usage, codec, browser, capture route and limitations. Separate measured values from estimates.

**Evidence and stop.** Attach the actual video, test, logs, source walkthrough, diagrams and repeat commands. Document failures and unresolved risks. Stop for review. No paid generation or premature AI work.

## Stage 04 · Professional creative workspace

The owner requested the start of Phase B on 15 December 2026. [Visual review](history/STAGE_04.md) covers the connected local editor and [design language](DESIGN.md).

## Stage 05 · Creative intelligence

The owner requested the next stage on 15 December 2026. Follow the [walkthrough](history/STAGE_05.md) from an instruction to a validated, saved plan. Review the four [fixture evaluations](EVALS.md), voice correction, timeline and JSON export. The default provider is a development fixture.

## Stage 06 · Progressive visualization and human control

On 16 December 2026 the owner requested one next step after assessing Stages 04–07. Stage 06 adds local illustrated previews, single-scene edits, revision history, feedback and approval locks. [Compare the PNGs and verify the workflow](history/STAGE_06.md).

## Stage 07 · Autonomous production orchestration

On 16 December 2026 the owner requested the next stage and continued the interrupted work. [Inspect the studio, real export and recovery tests](history/STAGE_07.md). The local worker serves three execution modes and validates a silent MP4.

## Stage 08 · Advanced 2D production

On 16 December 2026 the owner requested the next build. [Review the three films](history/STAGE_08.md), inspect the prompt and layer data, edit in the studio and verify a new export. Stop for creative approval. The other supplied briefs remain future work.

## Stage 09 · 3D video production

On 16 December 2026 the owner asked for the next stage after Stage 08. [Review the two videos and reproduce an edit](history/STAGE_09.md). The editor shares the existing film timeline and exporter. Stop for visual review. Leave provider credentials unset.

## Stage 10 · Multimedia and generative intelligence

The owner authorized Stage 10 on 16 December 2026 and selected free-tier Cloudflare images and edits plus Gemini narration. [Review the live demonstration and reproduce the checks](history/STAGE_10.md). Stop for creative review. Paid generation and Stage 11 remain outside this stage.

## Stage 11 · Optimization, cost intelligence and evaluations

Authorized on 16 December 2026. [Compare the two renders](history/STAGE_11.md) and verify the [measurement limits](COST_MODEL.md). Stop for human review before Stage 12.

## Stage 12 · Final local review

On 17 December 2026 the owner authorized Stage 12 with local authentication, private workspaces and simulated subscriptions. [Manual acceptance steps](history/STAGE_12.md) · [Release gates](history/RELEASE_12.md). Stop for final approval. No public release or real billing.

## Standing teaching format

For each delivered stage, explain the goal in plain language, map inputs to outputs, trace the relevant source symbols, show commands and observations side by side, include a safe negative test and list decisions the user still controls.
