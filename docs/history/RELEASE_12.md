# Stage 12 · Deployment readiness report

**17 December 2026 · Local acceptance passed. Public launch remains on hold.**

[Manual guide and flowchart](STAGE_12.md) · [Registration](stage-12/register.png) · [Library](stage-12/library.png) · [Test billing](stage-12/usage.png) · [Terminal evidence](stage-12/checks.txt) · [Runbook](../../deploy/README.md)

## Delivered

- Local registration and password sign-in, session expiry and logout, password rotation, editable display name, up to three private workspaces, search and one-time import of earlier projects from the original browser.
- Authenticated project, preview, export, mix and usage access. An account must own the active workspace. Session and quota state persist in PostgreSQL. Offline Chrome rendering, byte verification, lease renewal and explicit approval controls continue to apply.
- Workspace project and daily export limits, a request limiter, per-account cloud permissions and an idempotent local test subscription simulator. No card data or Stripe account is involved.
- A compiled same-origin UI with security headers, a dedicated worker configuration, structured API and worker logs, migration checks, a private snapshot utility, restore rehearsal and release configuration templates.

## Verified results

| Command group | Passed | What it covers |
|---|---:|---|
| `npm.cmd test` | 19 | Transactions, migration replay, cross-owner reads and writes, cancellation, expired worker leases, failed assets, approval gates |
| `npm.cmd run test:accounts` | 6 | Private endpoints, secure-cookie configuration, session rotation and expiry, signed import, quota races, rate limits and test billing |
| `npm.cmd run test:studio` | 14 | Chrome against the built application with an isolated worker, temporary assets and PostgreSQL schema |
| `test:dev` and `test:creative` | 6 | Startup, planner, local synthetic speech |
| `test:2d`, `test:3d` and `test:render` | 13 | Composition, timing, schema bounds, capture isolation and renderer contracts |
| `test:media` and `test:optimization` | 7 | Provider mocks, pacing, media verification, cache invalidation and regeneration |
| **Total** | **65** | **Zero final failures, skips or cancellations across the listed suites** |

Run the shorthand entries with `npm.cmd run`. These are aggregated test results from this stage. The last complete browser run took 242.5 seconds. It used disposable test accounts and separate focused journeys. No live cloud use was necessary. Voice checks used synthesized input through Chrome and Windows, leaving physical microphone quality untested.

The resumed six-second storyboard export had 180 decoded H.264 frames at 960 × 540 and 30 fps. The browser cancelled at frame 75, retained the first 60 frames, reopened and completed the movie. Its SHA-256 matched the [existing sample](stage-07/demo.mp4) exactly, so the repository reuses that video. The browser also rendered an edited 2D film, a WebGL scene with a verified material change, a local narrated mix and the 300-frame motion study.

![Resumed storyboard export in Chrome](stage-12/playback.png)

- `npm.cmd run build` passed. Vite reported the existing 565.11 kB minified Three.js chunk. It is loaded separately. No new dependency was installed.
- `npm.cmd audit --json` reported zero known vulnerabilities at check time. The release check found all five migration names, built notices and no configured secret values in scanned browser text assets. It verified executable discovery for the browser, FFmpeg 9.1 and ffprobe 9.1. These checks do not establish absence of vulnerabilities.
- A separate loopback instance of the built server returned 200 for the UI, health and notices, 401 for anonymous project and usage reads and 404 for the environment file. Secure-cookie attributes were verified with an injected HTTPS origin. Real TLS termination has not been exercised.
- Local restore drills before and after migration 005 each verified 47 files and restored two projects and one production to a separate database. The second drill also checked that session rows were excluded. The earlier projects remain unclaimed until their owner chooses import.

## Failures encountered and resolved

Stopping the previous process group interrupted PostgreSQL, the initial backup attempt and a browser run. PostgreSQL was restarted independently and the backup and restore succeeded before migration. The first quota fixture supplied an extra production field and was correctly rejected with HTTP 400. After matching the schema, two starts competing for one slot produced 201 and 429. A rebuild interrupted a review reload. The runner now copies the compiled web files before testing and the final full suite passed.

## Operational costs and gates

Local tests and simulated plan changes generated $0 in external charges. CPU, GPU, disk, electricity, backups, operating staff, future hosting and network transfer are unpriced. [Cost model](../COST_MODEL.md) · [License findings and notices](../UPSTREAM_SOURCES.md)

Before any public use, obtain separate approval and complete these checks.

1. Provision restricted service identities and verify [database grants](../../deploy/roles.sql) against the actual host. The development database user has elevated privileges. The studio is currently bound to HTTP loopback only. Validate the proxy, HTTPS, updates, network controls and service supervision. Caddy and the production role templates were not deployed.
2. Decide on verified email, password recovery, MFA, registration abuse prevention, deletion and retention rules. Workspaces are private to one account. Team invitations, SSO and real payment processing are outside this local setup.
3. Deploy coordinated rate limiting before scaling beyond one API process. Establish render admission, CPU and memory budgets, storage limits and monitoring under realistic concurrent traffic. The renderer uses trusted templates in an offline browser. Standalone renders and mixing share the API host. No hostile executable upload or per-tenant VM isolation is provided.
4. Establish encrypted off-host backups with scheduled drills and recovery targets. Confirm commercial rights for FFmpeg builds, H.264, speech and other providers. The included notices are an engineering inventory.
5. Obtain creative acceptance. Local planning uses the existing deterministic fixture unless a local model is configured. No open-ended creative quality or competitive performance claim follows from these tests.

The operator has not authorized public deployment or real billing. Stop for final review.
