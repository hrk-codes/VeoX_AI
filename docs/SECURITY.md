# Security · VeoX AI

**Stage 14.** Store each expiring Oracle pre-authenticated URL as a bearer secret. Scope it to a dedicated private bucket. Separate read-only API access from worker read/write access. Never include these URLs in client builds, browser responses or diagnostics. Revoke compromised grants immediately. The free profile blocks Lyria. Verify free provider accounts independently. Credentials cannot prove billing status. Keep test data non-sensitive. Freesound receives a selected music tag and its key. Preview downloads have a host allowlist, no token forwarding and no redirects. See the [pilot setup](history/STAGE_14.md).

**Stage 13.** [Operating requirements](../deploy/README.md) apply before any live use. Hosted requests require authenticated workspace access. Provider use also requires operator permission, hosted configuration and the billing gate. Store the separate AES-256-GCM master key outside PostgreSQL, backups and browser assets. Protect service credentials and worker scratch space. The API accepts microphone audio up to 2 MiB. A submitted instruction or generated script can leave the host only through the configured provider path. Never paste credentials into chat. Removing a key stops new use after the current job releases its in-memory copy. Revoke compromised credentials at the provider.

Review pending production risks including verified account ownership, denial-of-service limits, API object buffering, retention of old revisions and orphaned objects, tenant egress controls, key rotation, billing caps and recovery. A local backup excludes Oracle objects and R2. A matching storage and master-key recovery procedure is necessary before a pilot.

**Local acceptance only.** The existing development PostgreSQL role is elevated. Production startup rejects elevated roles and a worker with direct access to account records. See [release gates](history/RELEASE_12.md) and [service roles](../deploy/roles.sql). No live payment processing is present.

Segment reuse never crosses project or owner boundaries. An old segment requires a completed source revision, matching dependencies and verified bytes. The lease and approval gates remain active. Keep local cache metadata and files private and trusted. Digests detect accidental damage but cannot defend against a writer who replaces both.

The most recent standalone silent master persists under the private owner mix cache or CLI cache until replacement or manual cleanup. The public dashboard assets contain only the fixed water-cycle fixture. `GET /api/evaluations` returns counters for the signed browser owner. Session mix counters expire on API restart or eviction. Review notes stay in browser local storage until cleared, independently of project storage. Avoid sensitive review text. The per-mix request ceiling complements explicit consent and cannot enforce a provider account budget.

The optional mix endpoint requires the existing mutation header and origin checks. Only completed current productions are eligible for storyboard mixing. The API checks ownership and run identity before reading the source and again before returning the copy. Standalone film inputs use the existing schema. Source video, API keys and project identifiers are excluded from cloud request bodies.

Keep credentials in the ignored local `.env`. No client-side key or `VITE_` prefix. Cloudflare receives an image prompt and, for an edit, the generated reference and edit direction. Google receives selected narration lines. Use non-sensitive inputs only. Per-mix confirmation is required. It cannot detect whether the provider account has billing enabled. Confirm free-only account settings before sending. No automatic retry or redirect. Cancellation cannot undo a request already sent.

Provider media and hash metadata persist in the private local asset directory. Project caches live under the project directory. Standalone caches are scoped by browser owner, and CLI examples use `.local/stage-10/cache`. No automatic expiry. Keep those private. The downloaded report includes caption text. Mixes are local development features. Before hosting, review authorization, quotas, media decoder isolation and retention.

The 3D studio shares the standalone film routes, request limits and render lock. Only the 3D path enables WebGL in capture. It submits typed values for built-in geometry, lighting, texture names and keyframes. The server rejects unknown properties, external texture URLs and script fields. Only trusted local code is bundled. The preview runs in the editor, while export runs offline in the isolated Chrome frame. A GPU driver and WebGL implementation are part of the trusted environment. Schema limits reduce load but do not guarantee a memory budget. No external API keys are needed.

The development UI, API and managed PostgreSQL listen on loopback. Keep the development server on this machine. Production use requires user authentication, authorization, TLS, appropriate database roles, deployment hardening, operational monitoring and an approved data-retention policy.

## Browser identity

An account uses a normalized email and a salted, versioned Node scrypt password hash with N=32768, r=8 and p=3. Hashing concurrency is capped at three per API process. See [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Registration uses a 12–128 character password. Email verification, MFA and account recovery remain launch gates.

The browser receives an opaque 32-byte random token in an HttpOnly, SameSite=Strict cookie for 12 hours. Production requires HTTPS, the __Host- prefix, Secure and root scope. PostgreSQL stores an HMAC of the token, the account and active workspace. Logout removes the session. Password changes revoke all sessions and issue a replacement. The API checks workspace ownership for data reads and writes and rechecks live production streams. The previous signed cookie grants only an explicit, one-time localhost import. See [OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

The API accepts up to 60 registration and sign-in requests per peer IP and 10 login attempts per email in 15 minutes. Each account has a fixed-window budget of 600 reads and 100 mutations per minute. The process also bounds password changes. These limits reset on restart. Edge enforcement and coordination across replicas remain deployment work. Workspace quotas are persisted. Hosted generation is disabled on new accounts and requires a separate operator decision.

Protect the built release directory against writes. The server registers known built files only and denies framing. Each browser can retain downloaded media and local review notes. Session storage for project selection and review keys is scoped by workspace. Clear site data on a shared device after use. Browser storage is accessible to someone controlling that profile.

The API rejects a browser origin outside the configured local UI and requires a custom header on mutations. Request schemas bound text and frame lengths, and the API limits request bodies. Domain queries use parameters. Logs record request and job IDs, status codes and error categories. Keep request bodies, cookies and connection strings out of logs.

## Credentials and files

Store database connection strings and the session secret in the ignored `.env` file. `npm run setup:env` creates a development configuration with random values. The portable Windows cluster uses password authentication restricted to loopback and a workspace-owned data directory. Use a dedicated development database. Test execution uses a distinct loopback database and creates and removes its own schema.

The worker writes a manifest under an opaque project and asset ID. Downloads pass through an ownership check and verify the stored byte count and SHA-256. Keep `ASSET_ROOT` private and under your control. Deletion removes API access immediately and a durable cleanup job removes its project files and rows. Failed jobs remain visible in PostgreSQL. Repeated cleanup failure requires correcting the storage issue and requeueing the failed cleanup through local maintenance. A process interruption before the database commit may leave a private candidate file. The same job ID is reused on retry and project cleanup removes its directory.

## Creative inputs

The selected project identifier stays in tab session storage. Bookmarked scene notes live in React memory. **Start recording** requests microphone access for up to 60 seconds. **Transcribe** sends mono 16 kHz PCM to the local API, which limits input to 1,920,000 bytes and runs one recognition at a time. A fixed Windows PowerShell script receives the samples through standard input. VeoX does not save the recording. Closing the dialog releases tracks and the audio URL.

Review and correct the text before **Create storyboard**. The submitted prompt, input source, plan and usage are stored in the project revision and its private JSON manifest. Exported copies are under the user's control. Keep secrets out of prompts. The API logs provider and timing information without the prompt or audio. Returned plans are validated as data and never executed.

The default fixture runs in the API. Setting `VEOX_LOCAL_MODEL` would send prompts to a separate process at 127.0.0.1:11434. A loopback address alone cannot ensure that process stays offline. Review the server, model, permissions, data handling and network isolation before enabling it. No model is bundled.

## Scene review

Scene edits, feedback and approval decisions persist in immutable project revisions. Feedback may appear in exported JSON. The API checks ownership, revision and lock state. Only the server derives scene versions, preview keys and decisions from allowed actions. A private PNG is served through an owner-checked route with byte-count and SHA-256 verification. Approval also requires the current image digest and a successful read. A locked scene needs an explicit unlock before another version. The local owner identity provides prototype-level attribution.

The image template reads validated strings from a JSON data block, with script delimiters escaped. Canvas paints text directly in an isolated offline Chrome frame. Local preview calls have zero external charges. Scene approval grants no production spending or publishing authority.

## Production permissions

The automatic submission checkbox starts unchecked. Its grant covers the submitted storyboard only, including unreviewed scenes, local motion and a private silent video at a $0 external limit. Rejected scenes must be resolved. Approved artwork remains locked. Every new project revision needs a fresh production start. Controls check the current project, owner, run and sequence. The worker cannot commit with a revoked or expired token. Session ownership also gates progress streams, previews, previous exports and range requests. A manual review stream exposes playable bytes to its owner before the final export decision. The download control appears after release. This is a workflow checkpoint. The owner can copy playable bytes.

Only UUID-based private assets, trusted template code and server-generated numeric segment names enter the compositor and concat list. Normal runs remove scratch directories. An abrupt shutdown can leave temporary files or private unreferenced files. Project deletion purges its storage directory. Files downloaded or copied out of the studio must be managed separately. Keep disk and memory available for both the segments and the final video.

## Render isolation

The 2D studio sends prompt text to `POST /api/films/plan` using local fixtures. `POST /api/films/render` accepts up to 192 KiB of structured data using the same origin and mutation header checks. Only built-in artwork, numeric transforms, plain text, colours and bounded data arrays are accepted. The server validates again before embedding escaped JSON next to trusted scripts. A request cannot supply paths, code or project identifiers. The fixed study and the 2D render share one concurrency guard per API process. Closing the connection signals cancellation of the 2D capture. No prompt, film or video is added to project storage. Downloaded copies are controlled by the user.

The studio serves the tracked video, trusted fixture and parser alongside the app. The fixed Motion Study endpoint accepts an empty POST with the existing mutation header. It accepts no project content, paths or scripts. Temporary render files are removed after a normal response or handled failure. An abrupt process exit may leave temporary files. Closing a tab does not cancel the fixed study request.

The rendering CLI uses an offline Chrome context, a fresh sandboxed frame, a Content Security Policy that authorizes known script hashes, and an explicit browser environment without app credentials. It rejects composition input outside the structured schema and checks that its isolated scripts cannot access a host file, reach the local network canary or issue outbound fetches. Those checks cover the local proof. A deployment that accepts executable or hostile uploads needs an independent OS or VM isolation review. [Stage 03 isolation](history/STAGE_03.md)

## Local cartoon studio

The provider keys stay in the ignored `.env` file. The API refuses keys typed in the browser for this studio. The worker reads the keys, then removes them from its environment, so FFmpeg, RIFE and Python never inherit them. Python runs in isolated mode in a private folder. Gemini supplies data that must match a schema, and every number is limited again. No generated code is executed. An account cannot use the owner's keys until the owner runs `npm.cmd run cartoon:setup` for it.

Prompts go to Gemini, picture descriptions go to Cloudflare, and opening pictures with a shot description go to the LTX-2.5 Space on Hugging Face. Set `VEOX_VIDEO=off` to leave out the last one. Free services may use submitted content, so use non-sensitive text. The Hugging Face token is sent only to the one configured server, redirects are refused, and answers are limited in size and checked to be MP4. The in-between program is downloaded once during setup and each file must match a recorded SHA-256 value.

If you find a security issue, share a private report with the project owner. Include the relevant path and observed behavior. Exclude credentials, browser cookies and real project data.
