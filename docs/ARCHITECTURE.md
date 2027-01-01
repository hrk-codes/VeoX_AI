# Architecture proposal · VeoX AI

**Status · Stage 14 prepared for private setup. Live infrastructure pending.**

## Hosted chat path

The [Stage 13 diagram and source map](history/STAGE_13.md) cover the default interface. A browser holds a draft and captures audio in memory. Identity and media reads use the Stage 12 session. PostgreSQL stores commands, snapshots, plans, lease state and authenticated ciphertext for user credentials. Hosted workers use a restricted access view to check cloud permission. The [Stage 14 pilot](history/STAGE_14.md) uses Oracle Object Storage for private normalized art, narration, music, VTT and MP4 under opaque object names. The API resolves assets through the current chat and workspace. No browser filesystem API or user-supplied URL participates.

The Oracle profile requires an explicit free-only switch before processing. It rejects mixed storage and billing settings. Gemini supplies the scene plan and speech. Cloudflare supplies backgrounds. Freesound receives a single allowlisted music keyword. The worker checks license metadata and the preview host and attaches credit to the published film. The existing R2 and paid music configuration is separate. Migration 007 permits a third encrypted credential. Director renders a 1920 × 1080 backing surface for the existing 1280 × 720 design grid.

Only the first uninterrupted request proceeds automatically. A direction revokes the current lease and prepares a revised draft. Export issues a fresh attempt. A late worker can leave unreferenced objects but cannot publish its superseded result. A basic admin heartbeat reports connectivity, without checking model entitlements, configuration parity or playback. The hosted build excludes the classic UI and its media. The hosted API omits classic project and render routes. The worker skips legacy jobs when hosted mode is enabled.

## Account boundary

[Flowchart](history/STAGE_12.md) · [Migration 005](../server/db/migrations/005_accounts.sql) · [Authentication](../server/api/accounts.ts)

React checks `/api/account` before opening the editor. A Fastify hook authenticates private routes against an HMAC-indexed, expiring database session. A composite foreign key binds the active workspace to its account. Existing project owner filters receive this workspace UUID. A legacy cookie has no direct access. The import transaction requires both identities, locks the source projects and moves them only once.

Project writes and new storyboard productions enforce limits inside their database transactions. Standalone render and mix routes reserve a UTC-day slot before starting work. The test subscription endpoint locks the workspace and records a unique request ID. The simulator never accepts a card. Usage and settings reload on workspace changes. The worker, API and trusted offline render templates retain their existing boundaries. Release mode serves compiled assets from a fixed inventory alongside the API. [Process and role definitions](../deploy/README.md)

## Revision reuse and measurement

Each production is still owned by one project revision. The [worker](../server/jobs/produce.ts) looks up a matching segment from a completed earlier revision of the same active project and owner. The [key](../rendering/cache.ts) covers the PNG digest, effective motion, local offset, length, output profile and renderer identity. Renderer identity fingerprints the capture and template sources, runtime, browser installation metadata and encoder version once per process. Restart the worker and API after tool or code updates. Extend the key if clip rendering ever reads neighbours or global time.

Every hit rechecks byte count and SHA-256. The same lease and revision transaction commits hits and misses. Reuse shares an immutable project file reference, so independent deletion of segment files would be unsafe. Project cleanup is the unit of deletion. Existing payloads lack keys and remain usable. The worker still joins the ranges and verifies every frame before release. No new schema or service.

The [standalone cache](../server/media/base.ts) fingerprints compiled film HTML and runtime, including the Three.js bundle when used. An atomic private file holds the latest silent master with input and output hashes. The [mix](../server/media/produce.ts) preflights verified hosted misses and applies a second limit at generation. [Owner metrics](../server/api/evaluations.ts) and the [recorded demonstration](../web/public/stage-11/) have separate data sources. See [flowchart](history/STAGE_11.md).

The central design choice is to save the user's edit as structured, versioned data. An engine gets a temporary rendering input derived from that data. This lets someone change one scene, review the impact and reuse work even as rendering tools evolve.

[Source evidence](UPSTREAM_SOURCES.md) · [Decision record](DECISIONS.md) · [Verification guide](../research/CHECKS.md)

## Current stack and stage flow

### Stage 10 · Multimedia export

The [soundtrack panel](../web/src/Soundtrack.tsx) submits the film data or a completed project run ID with a separate [track specification](../shared/media.ts). The [API](../server/api/mixes.ts) checks permissions, active revision, consent and limits, then creates a private temporary folder. It shares the study render lock. A mix is a separate request and leaves the durable workflow and release approvals unchanged.

The [coordinator](../server/media/produce.ts) uses [image and voice adapters](../server/media/providers.ts), [camera motion and encoding](../server/media/video.ts) and [score and caption functions](../server/media/audio.ts). Asset keys include kind, model, input and reference digest. Completed assets retain origin, review notes, usage and SHA-256. A 30 fps timeline maps each frame to 1,600 stereo sample positions at 48 kHz. Capture runs offline. Network calls belong to the API process. Results return as an MP4, optional WebVTT and JSON in a multipart response. Browser downloads remain separate from the source plan. [Walkthrough](history/STAGE_10.md)

### Stage 09 · Hybrid film

An optional [World](../shared/world.ts) on each shot carries declarative scene data. The [local planner](../server/creative/world.ts) and [render endpoint](../server/api/study.ts) apply the same [schema](../rendering/film.ts). [FilmEditor](../web/src/FilmEditor.tsx) loads Three.js on demand. [createStage](../shared/world-render.js) constructs meshes, samples keys at the requested time and renders perspective, lighting and shadows. A two-entry cache reuses geometry across frames and disposes evicted scenes. [paintFilm](../shared/paint.js) composites the WebGL canvas, 2D layers and transitions at a common frame index.

The [template compiler](../rendering/template.ts) uses Vite in memory for a trusted, self-contained WebGL script only when needed. Each 3D shot draws and reads back once before capture. HyperFrames seeks the shared painter in offline Chrome. Existing FFmpeg encoding and verification stay in place. Studio and CLI installs need the development dependencies. There is no second rendering service, migration or change to durable storyboard approval. [Walkthrough and measurements](history/STAGE_09.md)

### Stage 08 · Advanced 2D

The [2D editor](../web/src/FilmEditor.tsx) opens an independent composition. [planFilm](../server/creative/film.ts) maps a direction to editable structured layers. The [contract](../shared/film.ts) uses integer frame intervals, local transforms, text and chart values. [Validation](../rendering/film.ts) runs before preview data is returned and again at render time. A shared [drawing function](../shared/paint.js) computes each pose from absolute time. The preview uses the browser clock. HyperFrames drives the same drawing code with explicit seeks inside the isolated capture process. The existing PNG pipe, H.264 encoder and stream inspector handle export.

The two [standalone endpoints](../server/api/study.ts) for planning and rendering never read a project ID. This protects earlier review decisions. The editor holds its own unsaved data until closed. Users can download a plan and render edits with the CLI. Standalone animations currently have no durable checkpoints. [Flow, examples and performance](history/STAGE_08.md)

### Stage 07 production

[Workflow, source and checks](history/STAGE_07.md) · [Database migration](../server/db/migrations/004_production.sql) · [Run contract](../shared/production.ts)

The [API](../server/api/production.ts) derives the owner from the session. A new automatic submission uses a request UUID and a transaction advisory lock before planning. Its authorized run, project, revision and manifest job commit together. Existing storyboards use a project row lock to start one run per revision. A run records the mode, $0 budget, state, phase, progress, review checkpoint, event sequence and artifact references. A new revision or deletion revokes unfinished work under the project lock. Prior completed videos remain available until deletion.

[Production controls](../server/jobs/production.ts) require the run ID and revision. Approvals and resumes check the exact sequence. Cancel can catch a moving worker but cannot cross a later resume. [The worker](../server/jobs/produce.ts) claims a queued or expired row using SKIP LOCKED, works outside the claim transaction and renews a ten-second lease every second. To commit, it locks the current project then checks the token and expiry under the run lock. Each successful phase or segment resets the attempt count. A failure delays retry by two then four seconds. A third failure requires owner intervention. Expired attempts also count.

The worker uses the verified scene PNGs as visual assets. HyperFrames seeks a trusted Canvas template at 30 fps with optional procedural accents. Each independent segment spans up to 240 frames within one scene. The media tool validates the segment before storage. Assembly verifies stored bytes and joins with stream copy. Verification inspects all frame timestamps and decodes the MP4. Export checks its digest. The studio receives event snapshots over an authenticated server-sent event stream, with a new database read every half second while open. Video requests support HTTP byte ranges. The worker buffers files locally, including the entire movie for verification and delivery.

### Stage 06 scene review

```mermaid
flowchart LR
    A[Saved creative plan] --> B[Compute per-scene visual keys]
    B --> C{Image indexed?}
    C -->|Yes| D[Read verified private PNG]
    C -->|No, unlocked| E[Offline Chrome and Canvas]
    E --> F[Private PNG and PostgreSQL index]
    F --> D
    D --> G[Review selected scene]
    G --> H[Check owner, revision and approval lock]
    H --> I[New immutable revision and manifest job]
    I --> B
```

[Review API](../server/api/review.ts) accepts the selected project revision and derives the owner from its cookie. The [preview service](../server/projects/review.ts) computes keys for visual dependencies and uses a project-specific advisory lock to coalesce duplicate batches before taking a project row lock. It rechecks the revision under the project lock before indexing files. The existing storage layer verifies size and SHA-256 before serving PNG bytes. An interrupted write may leave an unreferenced private file until project cleanup. The [template](../rendering/template/preview.js) runs in a sandboxed offline frame.

A scene action locks the project row and compares the expected revision. Each success copies a complete revision, keeps the scene UUIDs, rebuilds the timeline as needed and queues the current manifest. Scene versions advance for edits and explicit regeneration. Approval binds the scene revision to a visual key and verified digest. Its scope excludes absolute placement. A feedback note can coexist with an approval. The browser can inspect older versions and images. [Workflow and exclusions](history/STAGE_06.md)

### Stage 05 planning

![Stage 05 creative input, validation, persistence and studio display](history/stage-05/flow.png)

1. In React, enter text or explicitly send audio to Fastify at `POST /api/transcribe`. A replaceable Windows Speech adapter returns editable English text. The user controls submission.
2. `GET /api/creative` identifies the active adapters. `POST /api/storyboards` accepts a prompt and source. The [planner](../server/creative/planner.ts) uses a development fixture by default. An optional loopback adapter is contract-tested only.
3. [Ajv schemas](../server/creative/schema.ts) constrain the brief, 1–8 scenes, assets and usage. The server computes contiguous offsets at 30 fps and verifies the requested length, up to 18,000 frames. Validation errors prevent a write.
4. [createStoryboard](../server/projects/repository.ts) saves a new project, its revision with `creative_spec`, scene rows and a manifest job together in PostgreSQL. The worker includes that specification in the private JSON. Earlier revisions can omit the field.
5. The studio shares scene selection and the frame clock across the plan, inspector and timeline. The planned sound and visual assets remain descriptions. [Follow the code](history/STAGE_05.md) · [See evaluations](EVALS.md)

### Studio and sample rendering

![Project and rendering paths through the creative studio](history/stage-04/flow.png)

The [studio](history/STAGE_04.md) reads one of two sources. A saved project supplies revision metadata from the existing API. Motion Study supplies a trusted composition and the tracked Stage 03 MP4 through Vite. Both map to a frame-based view. The sample inspector shares palette values with the rendering template.

An explicit, input-free `POST /api/study/render` invokes the existing renderer once in a temporary directory, verifies stream properties and sends an MP4. The browser replaces only its in-memory sample URL on success. No project record changes. This local request has no persistent queue, recovery or cancellation contract. The manifest worker remains separate. Stage 06 handles storyboard changes separately. Stage 07 runs storyboard production through its own durable workflow. The optional model adapter remains unverified with a live model.

### Earlier stages

![Stages 01–03 from upstream source research through project persistence and the separate video rendering CLI](history/stage-03/architecture-through-stage-03.png)

The proof consumes bounded composition JSON. HyperFrames Core supplies timeline seeking inside sandboxed Chrome controlled by Playwright. An explicit capture loop pipes the painted frames to FFmpeg. ffprobe and Chrome verify the resulting MP4. The Stage 02 worker still produces project manifests. It can keep the same frame-based scene model while the rendering command runs separately. [Stage 03 video, stack and tests](history/STAGE_03.md)

## Implemented foundation

![Stage 02 flow through the project interface, API, PostgreSQL, worker and private storage](history/stage-02/flow.png)

The browser sends a project name, an opening scene and its duration. The API validates the data and records the project, revision, scene and job in one transaction. The worker leases the job, writes a private JSON manifest and records its checksum. Deletion removes access and queues file cleanup. Stage 12 supplies the workspace from the authenticated session. The worker uses a fixed 30-second lease for metadata and renewable leases for longer production jobs. [Stage 02 verification and source walkthrough](history/STAGE_02.md)

## System architecture

![System diagram showing the editor, API, PostgreSQL, worker, private files and isolated renderer](../research/system.png)

[Editable system diagram](../research/system.svg)

Read the upper row as the control path. The editor proposes a change. The API checks ownership and approval, then commits a revision and any authorized jobs together. The worker takes a job and stages only its inputs. In the bottom row an isolated process produces a candidate artifact. The worker accepts that artifact only after verification and a final check that the request is still current. The arrows to storage represent private reads and writes.

### Proposed stack

| Boundary | First choice | Why and when |
|---|---|---|
| Editor | React, TypeScript, Vite | A simple project screen first. Later add storyboard, change review, timeline and preview. Keep renderer-specific code outside the editor's project state. |
| API and domain | Node.js 24, TypeScript, Fastify and shared JSON schemas | One application with project, scene, revision and approval modules. Validate client and future model output identically. Verify exact supported releases during Stage 02. |
| Persistence | PostgreSQL, explicit SQL migrations and a small data access layer | Transactions protect concurrent edits, approvals and job insertion. JSONB can carry a versioned scene specification while ownership and relationships stay relational. |
| Orchestration | One background worker sharing the application modules, PostgreSQL job table | Local setup needs no second queue service. Reconsider a broker only after measuring backlog, lock contention and required scheduling features. |
| Storage | Private directory under a configurable development root, opaque asset IDs and hashes in PostgreSQL | Avoid database video blobs. Keep a small interface for later private object storage. Review location and retention before moving data. |
| Creative intelligence | Replaceable planning and speech adapters with server-side validation | Text and user-confirmed transcripts feed one planning path. Local development fixtures need no API credentials. |
| Rendering | Candidate HyperFrames producer and Chromium in an isolated job, Web Animations and CSS, optional Three.js later | Use trusted templates to control timing and art direction. Prove the 2D path separately in Stage 03. Do not install competing engines by default. |
| Delivery | Approved FFmpeg and ffprobe executables | Use the producer's encode when appropriate. Assemble or process additional tracks only when needed. Count decoded frames and inspect playback independently. |

This is a modular monolith with one separately started worker. It can share a repository, a release and a database. The rendering sandbox is a short-lived execution boundary. Its isolation serves a specific purpose even on one machine. A Python application server, GPU cluster, independent AI microservices and a distributed cache have no demonstrated need in the foundation.

### Durable records and state

Proposed relationships guide the first schema review. Stage 02 should implement only what its acceptance checks require.

- A **project** has an owner, a current revision and stable scene identities. Each **project revision** records its parent, ordered scene revision IDs, timeline and output profile. A **scene revision** records duration, layers, asset references, locked fields, style and animation. Updating a scene creates a new revision. An undo can reference older content.
- Keep **approval** separate from a draft. Bind actor, time, scope, revision digest, cost limit and tool choice. Compare the expected project revision on writes. A conflicting edit is returned for reconciliation. A model cannot grant its own approval.
- **Assets** carry content hash, size, type, origin, usage rights and scope. **Artifacts** record the exact inputs and software that made them. A candidate cannot become the approved export simply by appearing on disk.
- **Jobs** have a unique request key, revision, stage, attempt, lease expiry, cancellation state, progress and output reference. Keep request deduplication separate from artifact reuse. An intentional request for a fresh variant gets a new seed or generation identifier.

A draft can be revised, approved or rejected. An approved revision can be queued. A job goes from queued to leased to running to verifying, then succeeds, fails or is cancelled. A failed job leaves the previous approved result intact. Successful verification makes a candidate ready for review. The user's release decision is separate.

For the first worker, claim a short lease in a transaction using [PostgreSQL row locks and SKIP LOCKED](https://www.postgresql.org/docs/current/sql-select.html), then commit before doing expensive work. Renew the lease and require its token when publishing a result. Bound retries for transient errors. If an external charge might already have occurred, reconcile its provider request ID before any retry. On deletion, deny further reads, cancel outstanding work and collect only unreferenced private files under the approved retention policy.

## Production data flow

![Production flow showing a reviewed edit and the scene and audio work reused at fixed timing](../research/production.png)

[Editable production diagram](../research/production.svg)

1. **Capture intent.** Accept text or a corrected transcript. Distinguish a spoken editing command from recorded narration. Identify the project revision and requested scope.
2. **Propose a change.** Produce a structured patch and storyboard, missing assets, expected cost and impact on timing. Check scene locks, dimensions, ranges and asset access. Show changes before applying consequential work.
3. **Freeze approved inputs.** Resolve style, script, timing, renderer profile, model versions, seeds, fonts and asset digests. Never execute scripts supplied by a model or arbitrary upload. Approved provider work runs separately from the renderer.
4. **Find affected outputs.** Compare the input hashes for each scene, audio stem and transition. Retrieve verified reusable results. Queue only the missing work within the approved scope. Unexpected cost or conflict returns to review.
5. **Render and assemble.** Render scene masters where reusable. Treat cross-scene effects as dependencies. Mix audio against one project clock, assemble the picture and package delivery. Skip redundant encodes.
6. **Verify and review.** Check probe information, full decode, frame timing, audio where expected, representative frames, cuts and actual playback. Show the candidate, cost and change history. A revision routes back to step 2. Publication requires separate authorization.

### Composition contract for review

The following is a proposed shape, not a database migration or implemented API. The renderer receives a validated snapshot with resolved local inputs and an output profile. It reports progress, cancellation, artifact identity, measured metadata, warnings and timings. A capability mismatch fails visibly so the user can review alternatives.

| Input | Meaning | Example |
|---|---|---|
| Schema and identity | Stable project and revision references for traceability | Project P, revision 8, schema 1 |
| Clock and canvas | Rational fps, integer frame counts, pixels, working color space | 30/1, 300 frames, 1920 × 1080, SDR |
| Scene | Stable ID, local duration, placement and layer order | B starts at 90 and lasts 120 frames |
| Layer | Typed text, shape, media or future 3D asset with timed parameters | Headline fades in over local frames 0–11 |
| Assets and audio | Authorized content digests, local mapping, sample offsets and mix decisions | Unchanged narration with a separate music stem |
| Rendering profile | Template, engine, browser, fonts, quality, seeds, color and encoder settings | Low-resolution preview or final master |

Use half-open intervals. Frame 90 is the first frame of B. Frame 210 belongs to C. At 30 fps, the final sample of a ten-second timeline is frame 299 at 9.9667 seconds and its display interval ends at 10 seconds. Derive time from frame index rather than adding rounded milliseconds. For an illustrative 48 kHz soundtrack, 10 seconds spans 480,000 samples per channel. Compute boundaries from the common clock to avoid accumulated rounding.

### Selective regeneration

Hash canonicalized inputs for each operation, together with ordered upstream artifact digests and relevant tool versions. Scope access and reuse to authorized project or tenant data. Exclude unrelated state such as a new project revision ID from a scene's content hash. Include absolute time only where the visual depends on it. Store the revision-to-artifact association separately. Validate cached bytes and provenance before reuse.

| Edit | Recompute | Keep when unchanged |
|---|---|---|
| Change B's title, hard cuts and fixed local timing | B picture, assembly, final checks | A and C, narration, music, models |
| Add a dissolve from B into C | Transition and required overlap frames, assembly, checks | Scene interiors outside the overlap |
| Change speech length | Speech, dependent captions, timing, mix, any time-dependent pictures, assembly | Assets independent of speech and placement |
| Change only final bitrate | Delivery encode and checks from an adequate master | Visual masters and audio mix |
| Change a shared font or renderer | All dependent visual outputs and their downstream work | Unrelated tracks and original assets |

The diagram assumes no cross-scene effects. Reusing 180 of 300 visual frames does not imply a 60% time saving. Startup, decoding, disk, assembly and verification still cost time. Start with a whole-composition proof, then measure scene-level reuse against a clean full render. A shortcut is valid only if pixels, timing and audio meet the same checks. A clean global render may be cheaper for short clips.

### Quality and efficiency

- Resolve local font files and media before capture. Constrain templates by safe margins, text fit, contrast, typography and motion curves. Use explicit readiness for fonts and Three.js resources. Freeze the clock, random seeds, versions and render settings. Compare repeated frames on the same hardware before claiming determinism.
- For 3D, control camera, aspect, lighting, shadows, materials, color conversion and shader warm-up. Step animation from scene time. Review complex simulations separately. A browser canvas may be insufficient for a requested style.
- Use a small preview and separate final profile. Never reuse preview pixels for final output. Start with bounded concurrency and ordered writes. One uncompressed RGBA frame at 1080p is 8,294,400 bytes. Keeping 300 in memory would require about 2.32 GiB before browser and encoder overhead. Stream whole films where safe or spool bounded intermediate files.
- Prefer a single delivery encode. Reuse compressed segments directly only with verified compatible settings and clean boundaries. When transitions or filters require pixels, use appropriate quality intermediates and make the final encode once. Measure time, CPU, peak process-tree memory, scratch space, output size and quality before adding GPUs or parallel hosts.

### Isolation and rollout gates

Render code and media parsing are untrusted work. Use an ephemeral, non-root sandbox with a read-only runtime, read-only job inputs, isolated writable scratch, limited output, no secrets, no host sockets or home directories, and no unrestricted network. Allow only necessary job-local communication. Restrict system privileges, CPU, memory, disk, process count and wall time. Run validation of untrusted media within equivalent limits. The worker controls artifact promotion by expected path, file type, digest and validation results.

Lock the Chrome sandbox on and fail closed if the environment cannot support it. A container by itself does not establish a tenant boundary. Evaluate a stronger sandbox or VM for hostile multi-tenant workloads. Follow [Puppeteer's sandbox guidance](https://pptr.dev/troubleshooting) and [Docker's isolation caveats](https://docs.docker.com/engine/security/). Stage 03 must demonstrate denied access using harmless fixtures and an isolated test endpoint before accepting executable compositions. No such protection is claimed today.

### Alternatives and remaining uncertainty

Remotion provides a useful frame-driven React model but adds a separate licensing decision. A direct browser capture implementation gives more control while making timing, browser compatibility and retries our responsibility. FFmpeg alone suits conventional cuts and audio but would require extra layout and animation tooling for the requested editing experience. Evaluate alternatives only if HyperFrames fails licensing, isolation, performance or fidelity checks. Bring evidence and obtain approval before changing the selected engine.

## Local cartoon studio · Stage 16

`developmentStudio` in [local.ts](../server/director/local.ts) gives the API and the worker the same studio. It is absent in production. The chat, queue, leases, permission check and private media route are those of Stages 13 and 14. A chat is marked `cartoon` when it is created and then always uses [produceCartoon](../server/director/cartoon.ts).

```mermaid
flowchart LR
  Chat --> API --> Queue[(PostgreSQL)] --> Worker
  Worker --> Gemini[Gemini: script and checks]
  Worker --> FLUX[Cloudflare FLUX: drawings]
  Worker --> Model[LTX-2.5 Space or own server]
  Worker --> Engine[engine.py and RIFE]
  Model --> Encode[FFmpeg]
  Engine --> Encode
  Sound[sound.py] --> Encode
  Encode --> Private[(.local/assets/director)] --> Chat
```

Drawings are kept under a hash of their description, shots under a hash of everything visible in them. A change repeats only what differs and removes the files of the older version. [How the engine works](ENGINE.md)
