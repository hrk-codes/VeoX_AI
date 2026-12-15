# Decision record

**15 December 2026 · Awaiting owner review**

Only the Stage 01 investigation was authorized. The entries below describe recommended decisions, with no adoption, purchase or implied permission to proceed. When approved, record the user's actual wording or scope, date, trade-offs and any conditions here. A later replacement should link back to the decision it changes.

## D01 · Proposed for Stage 02 — application structure

Use a TypeScript workspace, React with Vite for the local editor, Fastify on Node for the API and a separately started worker sharing domain code. This fits the proposed browser-rendering ecosystem and keeps the first project model in one language. A Python backend would work well for native ML libraries but adds a runtime boundary before we have a specific model requirement. Keep Python isolated to research for now.

**Approval covers** the local foundation and reversible development setup. Cloud deployment, AI providers and paid services remain outside it.

## D02 · Proposed for Stage 02 — project state and jobs

Use PostgreSQL with migrations for project and scene revisions, ownership, job state and leases. Keep media in a private local directory behind opaque IDs. A PostgreSQL job table keeps job creation transactional with the edit. It requires careful expiry, retry and cancellation tests. SQLite would reduce setup for a single-user demo but test a different concurrency model from the proposed shared service. A separate broker or remote object store should wait for evidence.

**Approval covers** local development data and a harmless worker test. Destructive changes to existing user data, remote storage and public access require separate consent.

## D03 · Proposed for Stage 02 — source of truth

Own a small, versioned structured scene model with integer frames, a rational project clock and immutable approved revisions. Generate engine-specific temporary inputs later. Own the approval checks, cost limits and dependency tracking independently. A renderer-native source document could accelerate the first demo but would tie editing and reuse to its executable format.

**Approval covers** the persistent model and module boundaries. A full editor, production cache and multiple rendering adapters are deferred.

## D04 · Candidate only for Stage 03 — 2D renderer

Evaluate `@hyperframes/producer@0.10.45` first, with original local templates, native Web Animations and a restricted Chrome job. Recheck the version and transitive packages before integration. Prove 300 frames, visual quality, repeatability, performance and isolation. A range test exposed capture-route limitations. Whole-scene reuse is a better first design assumption until benchmarks exist.

If unsuitable, bring measurements and review a direct Chromium adapter or a commercially cleared Remotion path. No silent fallback. Stage 02 approval does not authorize Stage 03 or a commercial license.

## D05 · Pending separate review — delivery, 3D and rights

- Evaluate approved FFmpeg and ffprobe binaries for media processing and independent validation. The host's GPL-enabled binary is a local finding. Distribution and codec rights remain unresolved.
- Consider pinned Three.js with explicit readiness for later 3D work. The real adapter missed a pending loader item in the focused probe. Require an in-browser readiness test before relying on it.
- Keep OpenMontage and Remotion as references. Do not incorporate AGPL source or assume free Remotion eligibility. Review fonts, stock assets, templates, GSAP, browser distribution and model rights per use.

See [source and licensing evidence](UPSTREAM_SOURCES.md). This is engineering risk analysis. Obtain qualified legal review before commercial distribution where terms or rights remain uncertain.

## Approval requested now

Approve or amend D01–D03 and authorize **Stage 02 only**. D04 and D05 remain candidates for later review. No application work begins until the user responds.
