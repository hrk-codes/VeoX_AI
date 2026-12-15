# Progress · 15 December 2026

**Stage 02 delivered for review. Stage 03 awaits separate authorization.**

## Stage 02 · Engineering foundation

The local [project workspace](http://127.0.0.1:5173) uses React, Fastify, PostgreSQL and a separate worker. Creating a project writes its first revision, scene and JSON manifest job in one transaction. The job stores a private file and records its checksum. Project deletion hides the project immediately and queues file cleanup.

| Check | Result |
|---|---|
| Local database and migrations | PostgreSQL 17.12 started on port 55432. Migration applied on the first run and reported current on the next run. |
| Startup and liveness | Vite on 5173 and Fastify on 3000. The browser reported Database online and Worker online. |
| Type checks and web build | Passed. |
| PostgreSQL integration tests | 10 passed. Verified restart persistence, invalid input, ownership, manifest integrity, duplicate claim prevention, lease recovery, retry limits and deletion during a lease. |
| Chrome test | 1 passed. Created a project, reloaded it, downloaded its manifest, checked the mobile deletion dialog and verified HTTP 404 after deletion. |

[Flowchart, screenshot and source walkthrough](docs/STAGE_02.md) · [Terminal verification](docs/stage-02-verification.txt) · [Startup and stop commands](README.md)

The development setup uses a signed browser cookie for local ownership. The UI creates revision 1 with one scene. The optional Compose path is supplied for Docker users and was not run on this Windows host. Stage 03 remains the rendering proof.

## Stage 01 · Research evidence

| Check | Result | Evidence |
|---|---|---|
| Workspace inspection | Empty at entry, no root Git repository. No pre-existing application changed. | [Context](PROJECT_CONTEXT.md) |
| Upstream snapshots | Five inspected branch commits and four peeled release tags. Restored all five sparse checkouts in a separate temporary directory. | [Pins](research/pins.json) and [source report](UPSTREAM_SOURCES.md) |
| License and dependency inventory | Inspected repo licenses, direct requirements, seven npm archive manifests, local FFmpeg license and listed capabilities. SHA-512 matched recorded npm integrity for all seven archives. | [Registry snapshot](research/registry.json) and [terminal capture](research/terminal.txt) |
| OpenMontage | Manifest validated. Missing approval and missing prerequisites both rejected as expected. | [Python checks](research/audit.py) |
| HyperFrames | 3–7 s at 30 fps maps to [90, 210). End clamping and empty-range rejection worked. Two capture routes allowed the range and two rejected it. | [Node checks](research/probe.mjs) |
| Three.js integration risk | Real adapter returned no loading promise during a pending item on r187 and 188dev in the small Node test. No browser or GPU involved. | [Manual inspection](research/CHECKS.md) |
| Documentation | Nine requested Markdown files, two editable diagrams with rendered previews and repeatable source checks. Verified 109 pinned source references for commit, path and line bounds. | [System](research/system.png) and [production](research/production.png) |

## Limits of the Stage 01 result

The probes cover selected source functions. No full upstream test suite, application, database, worker service, Chrome capture, audio/video encode, playback test, sandbox validation, cost benchmark or 3D render ran. The preview diagrams are explanatory graphics. License findings require product-specific review. No paid services were invoked, no app dependencies were installed and no commercial license was purchased.

The research environment uses Python 3.12.10 with pinned packages in `.research/.venv` and the installed Node v24.22.1. The optional diagram conversion tool resvg-py 0.5.0 is in a separate ignored directory. [Run the checks](research/CHECKS.md) without activating the environment.

## Next stage

Review the Stage 02 workspace before authorizing [Stage 03 rendering validation](PLAN.md). The rendering engine, encoder build and isolation experiment still require their own review.
