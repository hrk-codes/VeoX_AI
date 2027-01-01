# Decision record

**18 December 2026 · Stage 14 · Free private pilot**

The owner approved preparing Oracle Always Free for the API, worker and private objects, with Neon Free for PostgreSQL. Keep total spend at zero. No paid calls, public deployment, account upgrades or new billing terms were approved. Keep the Canvas and Three.js renderer. Target landscape 1920 × 1080 at 30 fps and default to 15–30 seconds. Create a new app logo and export clean films. The owner subsequently selected Freesound CC0 instrumentals for private, noncommercial testing only and will add a Freesound key. This excludes commercial operation under the free API terms. Use Gemini and Cloudflare free projects. Neither hosting account exists yet. A saved mid-generation change still waits for Export.

**17 December 2026 · Stage 14 · Private hosted connection**

The owner asked to start connecting live infrastructure and requested exact instructions for adding API keys. The approved architecture from Stage 13 applies. The runtime account and managed database target have yet to be identified. New hosting commitments and paid generation remain pending. The development database and production secrets stay separate.

The owner then chose zero spend and asked to see the workflow before proceeding with paid setup. Keep live billing disabled. Use the existing isolated integration workflow for review. Oracle Always Free and Neon Free are recommendations, pending owner selection and target availability.

**17 December 2026 · Stage 13 · Chat workspace and hosted generation**

The owner explicitly approved implementing a hosted VeoX API and worker with managed PostgreSQL and object storage, the existing editable Canvas and Three.js renderer, Gemini for planning, speech and voice commands, Cloudflare artwork and a music API. The owner requested English UI and replies, a blank first chat, automatic first generation, scene directions during production and manual adjustments only after completion. The earlier explicit Export choice applies to revised renders. The screenshot supplies layout inspiration only.

Implementation choices within this scope are a private Cloudflare R2 adapter and Gemini API Lyria for instrumental music, keeping user credentials to two provider connections. New chats are separate from the prior studio. Neither live spending, external publication, provisioning, account enablement, a data transfer nor a public launch was approved. None was performed. No new package, subscription or provider agreement was added. [Stage 13 review](history/STAGE_13.md)

**15 December 2026 · Research, foundation and rendering proof**

On 15 December 2026 the user authorized “start stage 2 build with same simple flowchart and description”, then “start stage 3. after build this. give the whole flowchart till now ith appropriate tech stack”. This authorization covers local development and the rendering proof.

## D01 · Adopted in Stage 02 — application structure

Use a TypeScript workspace, React with Vite for the local editor, Fastify on Node for the API and a separately started worker sharing domain code. This fits the proposed browser-rendering ecosystem and keeps the first project model in one language. A Python backend would work well for native ML libraries but adds a runtime boundary before we have a specific model requirement. Keep Python isolated to research for now.

**Approval covers** the local foundation and reversible development setup. Cloud deployment, AI providers and paid services remain outside it.

## D02 · Adopted in Stage 02 — project state and jobs

Use PostgreSQL with migrations for project and scene revisions, ownership, job state and leases. Keep media in a private local directory behind opaque IDs. A PostgreSQL job table keeps job creation transactional with the edit. It requires careful expiry, retry and cancellation tests. SQLite would reduce setup for a single-user demo but test a different concurrency model from the proposed shared service. A separate broker or remote object store should wait for evidence.

**Approval covers** local development data and a harmless worker test. Destructive changes to existing user data, remote storage and public access require separate consent.

## D03 · Adopted in Stage 02 — source of truth

Own a small, versioned structured scene model with integer frames, a rational project clock and immutable approved revisions. Generate engine-specific temporary inputs later. Own the approval checks, cost limits and dependency tracking independently. A renderer-native source document could accelerate the first demo but would tie editing and reuse to its executable format.

**Approval covers** the persistent model and module boundaries. A full editor, production cache and multiple rendering adapters are deferred.

## D04 · Adopted for the Stage 03 proof — HyperFrames Core

Use the `@hyperframes/core@0.10.45` browser runtime for frame seeking and Playwright for explicit Chrome isolation and capture. The full Producer render path manages its own browser and page server, without the offline fulfillment and request denial controls needed for this proof. Core keeps HyperFrames' timeline behavior and allows the adapter to own those controls. The TypeScript composition contract keeps browser and encoder choices behind one interface. A JSON fixture launches the proof without changing the Stage 02 worker.

## D05 · Local encoding verified, distribution and 3D pending

- Use the installed FFmpeg and ffprobe 9.1 with libx264 for the local proof. The binary is GPL-enabled. Product distribution and codec rights remain unresolved.
- Consider pinned Three.js with explicit readiness for later 3D work. The real adapter missed a pending loader item in the focused probe. Require an in-browser readiness test before relying on it.
- Keep OpenMontage and Remotion as references. Do not incorporate AGPL source or assume free Remotion eligibility. Review fonts, stock assets, templates, GSAP, browser distribution and model rights per use.

See [source and licensing evidence](UPSTREAM_SOURCES.md). This is engineering risk analysis. Obtain qualified legal review before commercial distribution where terms or rights remain uncertain.

## Local Stage 02 implementation choices

- The verified Windows setup uses workspace-local PostgreSQL 17.12. The application and worker also accept a configured PostgreSQL connection.
- A signed browser cookie gives the local prototype a persistent owner ID. User accounts and recovery need a later product decision.
- A JSON manifest job exercises persistence, leases and storage without bringing media rendering into the foundation. The local default timeline is 30 fps, 1920 × 1080, with an opening scene of 90 frames. The project form supports custom frame counts.

## D06 · Stage 04 local studio scope

On 15 December 2026 the owner requested “now start to build phase B” with a one-stage review gate. This authorizes the professional creative workspace. The following reversible implementation choices are for visual review.

- Reuse the existing React, Fastify and HyperFrames stack. The studio starts with the checked-in [Stage 03 video](history/STAGE_03.md). A separate explicit action renders only its trusted fixture and returns a temporary MP4. A single in-process guard limits local concurrency. Durable production workflows remain deferred.
- Keep the sample distinct from saved projects. The current project schema has opening-scene metadata and an empty layer list. Substituting the demo for those scenes would misrepresent their content.
- Keep assistant text and microphone recordings local and temporary. No new package, AI provider, billing, hosted storage, publishing, schema migration or Stage 05 implementation was authorized or added.

## D07 · Stage 05 creative planning

On 15 December 2026 the owner requested “build next stage with proper understanding” after Stage 04. This authorizes Stage 05. The owner also explicitly requested shutdown of the previous local VeoX session for manual startup.

- With no configured model, use the permitted development fixture. Keep transcription and planning replaceable. Windows Speech handles English (US) locally. A loopback model adapter has contract tests only. Choosing a model, paid generation and hosted processing remain open decisions.
- Create a new project on explicit submission to preserve prior work. Save a versioned specification alongside existing revision data through a nullable JSONB column. Derive timing from scene lengths at 30 fps. Older projects still open.
- Record provider usage on successful plans. The current local paths have zero external cost. Hardware cost, budget enforcement and a billing ledger remain outside this stage. No change to the renderer or data hosting.

## D08 · Stage 06 local creative review

On 16 December 2026 the owner supplied the Stage 04–07 prompts and requested assessment followed by one next step. The existing studio and planning workflow placed that step at Stage 06. The scope covers local visual review, selective edits, persistent history and human decisions. Stage 07, external generation, spending, provider selection and publication await authorization.

Implementation choices use existing offline Chrome, Canvas 2D, Playwright, PostgreSQL and private storage. Local illustrations use a bounded drawing vocabulary. The fixed HyperFrames video path stays separate. Scene approval covers the current content, duration and preview. Its position on the timeline can shift with earlier edits. Feedback records a note. Editing or regenerating a locked scene requires an explicit unlock. External cost for the connected local actions is zero. Full production requires a separate quote and authority.

## D09 · Stage 07 local production orchestration

On 16 December 2026 the owner requested the next stage after Stage 06 and asked to continue building. This authorizes the supplied Stage 07 workflow and its local verification. Scope ends at review. There was no new authorization for a renderer change, model selection, external service, spending, hosting, licensing change or publication.

Implementation choices retain PostgreSQL, private files and the existing HyperFrames, Chrome and FFmpeg pipeline. A storyboard revision gets one production run. Manual and assisted modes require approval of every scene and a motion decision. Manual mode also requires composition and export approval. An explicit autonomous grant covers illustrated motion on one storyboard at a $0 external limit. Approval never transfers to a revised production. The first delivery uses silent 960 × 540 video, preserving the existing illustrated preview resolution. Sound directions stay in the plan. [Workflow and checks](history/STAGE_07.md)

## D10 · Stage 08 advanced 2D production

On 16 December 2026 the owner requested the next build and supplied the Stage 08 brief. This authorizes three 30-second films and local engine work through creative review. The later supplied prompts do not authorize another stage.

Reuse HyperFrames Core, Canvas 2D, Playwright and FFmpeg. The three examples use original procedural art, 1280 × 720 at 30 fps and no audio. The editor works with independent compositions and file downloads so existing project revisions and locks keep their meaning. This is a reversible local implementation choice. No new renderer, external service, spend, hosting, dependency or redistribution commitment was made.

## D11 · Stage 09 local 3D production

On 16 December 2026 the owner requested the next stage after Stage 08 and asked to continue it. The supplied Stage 09 brief specifies Three.js. Use version 0.187.0 inside the existing film timeline, HyperFrames capture and FFmpeg export. Retain the MIT notice. The two local demos use original procedural models, screen-space titles and the current 720p film format. This leaves saved projects, review locks, hosting and renderer selection unchanged.

The question about free API keys is a request for guidance. Provider selection, sharing inputs outside this machine, spending and Stage 10 remain pending. No keys or accounts were configured.

## D12 · Stage 10 provider selection

On 16 December 2026 the owner explicitly requested Stage 10 and chose “Cloudflare Free images and edits + Gemini free-tier narration”. The scope covers image directions, a generated reference for the closing edit and selected script lines for speech. It grants no paid usage, public distribution, model training, voice cloning or hosting change. Cloud actions require a free-plan confirmation per mix. The local CLI sample was tested with Windows speech and original procedural audio. This separate offline check makes no claim about either provider's results.

Use FLUX.2 Klein 4B for generation and reference editing and Gemini 3.8 Flash-Lite TTS with the prebuilt Kore voice. Preserve the current timeline and keep source renders immutable. Use FFmpeg for still motion, sound and container assembly. A separate hosted generative video model and commercial release remain undecided. [Provider evidence](UPSTREAM_SOURCES.md) · [Manual checks](history/STAGE_10.md)

On 16 December 2026 the owner confirmed billing disabled and explicitly requested completion using real generation. This authorized the Stage 10 demonstration with the two selected providers. Both returned usable assets. The 429 during generation prompted a local limit of four uncached voice requests per 62 seconds per process. This is a precaution and does not define a provider quota. No automatic retries, charges or distribution were authorized.

## Stage 11 · 16 December 2026

The owner requested completion of Stage 11 with optimization. Preserve existing rendering, storage, provider selection and review gates. Local storyboard clips depend on their own frame clocks, so the worker can reuse a verified range from an earlier completed revision of the same project. Standalone films may depend on neighbouring shots, so cache only a complete matching master there. Restart the worker after renderer changes. See [evaluation evidence](EVALS.md).

Keep the existing zero external production budget and explicit per-mix cloud consent. Add a per-mix request ceiling and count only fresh token usage. No new provider, paid plan, hosted benchmark or deployment was authorized. Creative ratings stay with the reviewer.

## Stage 12 · 17 December 2026

The owner approved local password accounts, private workspaces and the built-in subscription simulator with no new keys or external services. Retain PostgreSQL, loopback API, current renderer and private files. A browser owner becomes a workspace only through an explicit import of its signed legacy projects. Authentication is local. No hosting change, Stripe connection, public launch, paid API usage or real billing was approved.

For the rehearsal use three private workspaces per account, 12-hour sessions, Free and Studio test limits and a single API process. These are adjustable implementation defaults, not pricing decisions. New accounts have no right to use the operator's provider credentials. See [cost rules](COST_MODEL.md) and [remaining decisions](history/RELEASE_12.md).

## Stage 15 · 1 January 2027 · Picture puppet cartoons

The owner supplied a complete engine and authorized **Stage 15 · Cartoon engine in the local studio**. One sentence becomes a drawn, moving 2D cartoon with sound on the owner's own computer.

- **Picture puppet.** A free image model supplies the beauty, tested VeoX code supplies the motion. Rejected: video models (paid or need a GPU), a language model that writes animation code for each scene (slow, different every time, often broken), one fixed skeleton with changed faces.
- **Free services only.** Gemini for the story and body points, Cloudflare FLUX.2 klein for two pictures. Billing stays off. No paid plan, GPU, deployment or new npm package.
- **Python only for picture geometry and sound**, in a private environment under `.local`. It receives no key and runs in isolated mode.
- **Gemini returns data, never code.** VeoX counts the cast and the legs itself and refuses what the stage cannot play.
- **The Stage 14 preview stays in the code.** The cartoon studio is now the local default. `VEOX_STUDIO=preview` selects the older preview. Its finished videos still open.
- **Standing permission to test.** The owner asked agents to run tests, local servers and free installations without asking each time. The limits are in [AGENTS.md](../AGENTS.md).

## Stage 16 · 1 January 2027 · Films from any sentence

The Stage 15 puppet could only show one four-legged animal and left out a ball or a second elephant without saying so. The owner asked for accurate films of any subject, free of cost, close in feeling to studios such as Higgsfield, and gave a standing permission to research, install, test and build without questions in between.

- **Two roads for movement.** An open video model when its free time lasts, and VeoX's own engine in every other case. Rejected: only the free video model (two clips a day without an account), a video model on this laptop (no suitable graphics card), paid video services (cost).
- **LTX-2.5 through its makers' public Space.** Its weights are open, the clips have sound, and it follows a drawn first picture. The same code accepts an own server with `VEOX_VIDEO_URL`. Prompts and opening pictures now also go to Hugging Face. `VEOX_VIDEO=off` prevents that.
- **Drawn poses instead of bones.** FLUX.2 klein redraws a figure from its first drawing. That works for a person, a bird and a bicycle, where a four-legged skeleton does not. RIFE adds the frames in between. The puppet code was removed.
- **Count before drawing.** A plan without everything the sentence names is refused. What cannot be shown is said in the chat.
- **A change renders at once.** The Export step is gone for cartoons, and only the files of the newest version are kept.
- **No evasion of free limits.** One account for each service. A used-up allowance is reported.
