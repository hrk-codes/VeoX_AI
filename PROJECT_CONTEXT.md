# VeoX AI · Start here

**Stage 02 delivered for review · 15 December 2026**

The goal is a production tool where a person can describe a video by text or voice, direct the result scene by scene and approve what gets generated and delivered. A useful test of the design is “Change the title in the middle scene, keep my narration and don't touch the approved ending.”

## What is here today

The repository now has a local project workspace, Fastify API, PostgreSQL schema, background worker and private storage for generated JSON manifests. The original research, diagrams, sparse upstream checkouts and research-only virtual environment are available for reference. The foundation demonstrates creating, retrieving and deleting an opening scene and its project.

| If you want to… | Open |
|---|---|
| Start and check the local application | [Startup](README.md) and [Stage 02 walkthrough](docs/STAGE_02.md) |
| See who controls rendering and what an edit changes | [Architecture and both diagrams](ARCHITECTURE.md) |
| Learn what each upstream tool actually does | [Execution paths, permanent source links and license review](UPSTREAM_SOURCES.md) |
| Follow the source yourself | [PowerShell walkthrough](research/CHECKS.md) and [recorded terminal output](research/terminal.txt) |
| Evaluate behavior and quality | [Product requirements](PRODUCT_REQUIREMENTS.md) |
| Review proposed choices before approving | [Decisions](DECISIONS.md) |
| See completed work and stage boundaries | [Progress](PROGRESS.md) and [plan](PLAN.md) |
| Resume in a future coding session | [Engineering instructions](AGENTS.md) and [Claude entry point](CLAUDE.md) |

## How to read the proposal

A **project** is the ongoing production. A **revision** is an immutable snapshot of its edit. A **scene** is a timed unit with a stable identity. An **asset** is an input such as audio or a model. An **artifact** is a generated result such as scene frames. A **job** is an attempt to produce or check a result. The **renderer** converts planned content into pixels. The **encoder** compresses them. A **muxer** packages streams such as audio and video together.

The foundation uses TypeScript for the editor, API and worker, PostgreSQL for durable project state and jobs, and private local storage. HyperFrames is the first candidate for the separately authorized rendering experiment. Three.js is a later 3D option. The Python environment runs only the research checks.

## Assumptions to verify

- Licensing strategy, legal entity, target deployment, long-term storage and compute budget are undecided. The research leaves open the option of a proprietary service.
- The first quality target is the supplied Stage 03 motion-graphics test. Character animation, photorealism, professional audio mastering and other specialized pipelines need their own acceptance tests.
- Voice instructions control editing. Narration, cloning voices, choosing model providers and publishing externally are distinct actions. No consent, provider, expenditure or publishing authority is inferred.
