# Stage 02 · Engineering foundation

**Goal.** Prove you can create, retrieve, and delete a video project locally. Each project starts with one scene. A separate worker writes a small JSON manifest so you can verify the database, job queue and storage from the same screen.

![Flowchart from the project workspace through the API, database, worker and private files](stage-02/flow.png)

[Editable diagram](stage-02/flow.svg) · [Startup commands](../../README.md)

When you click **Create project**, the API validates the form and saves the project, its first revision, its opening scene and a manifest job in one transaction. The worker claims the queued job, writes a private JSON file and saves the file's ID, size and checksum. The project panel then shows **Manifest ready**. Download passes through the API, which checks ownership and file integrity.

## What you should see

![Assigned project title and opening scene, with the database, worker and JSON manifest ready](stage-02/workspace.png)

This is a Chrome capture of the running app. The browser test created and deleted the pictured project.

| Panel or tool | Input | What it proves |
|---|---|---|
| New project | Project name, opening scene name and duration in frames | Form input becomes persisted project and scene records |
| Project detail | Your signed browser cookie and saved project ID | Retrieval returns the stored revision and scene with the right timing |
| Service header | Database query and recent worker heartbeat | API connection and worker liveness |
| Project manifest | Worker completion, asset ID, stored bytes and SHA-256 | The queue can write and retrieve a private filesystem artifact |
| Delete project | Confirmed deletion of a disposable project | The API returns 404 after deletion and the worker removes the underlying rows and files |

## Check the flow yourself

1. Open [the local workspace](http://127.0.0.1:5173) and check the two online statuses. Open **New project**. Enter `Stage 02 check`, `Opening scene`, and `90` frames.
2. Check the displayed revision, canvas, frame rate and scene. You should see revision 1, 1920 × 1080, 30 fps and frames 0–89. At 30 fps, 90 frames lasts 3 seconds.
3. Wait for **Manifest ready**, then download the JSON. Confirm `schemaVersion` is 1 and `scenes[0].frameCount` is 90. Use your browser's Network panel to see the `201` creation response and the following read requests.
4. Stop only the application with Ctrl+C and restart with `npm.cmd run dev`. Reopen the page under the same browser profile. The project and its manifest should still be present.
5. Delete the disposable project using the confirmation dialog. Note the `204` response in the Network panel. Accessing its project URL from the same browser returns `404`. For a safe failure check, enter a duration of `0` in the form and verify that creation is blocked. The integration suite submits bad data directly to verify backend rejection as well.

## Find it in source

| What to follow | Source and symbol |
|---|---|
| Submit the project form | [App.tsx](../../web/src/App.tsx) → `create` reads the form and calls the [HTTP client](../../web/src/api.ts) |
| Validate fields and establish identity | [app.ts](../../server/api/app.ts) → `POST /api/projects` uses [createProjectSchema](../../shared/projects.ts) and [browserOwner](../../server/api/session.ts) |
| Save linked project data | [repository.ts](../../server/projects/repository.ts) → `createProject` writes through a transaction. [001_foundation.sql](../../server/db/migrations/001_foundation.sql) defines the foreign keys, timing and revision columns |
| Claim and write the JSON | [queue.ts](../../server/jobs/queue.ts) → `claimJob` takes a lease, then `finishJob` checks the lease and calls [LocalStorage.save](../../server/storage/local.ts) |
| Read back the JSON | [app.ts](../../server/api/app.ts) → `GET /api/projects/:id/manifest` looks up the owned project and compares the file against its recorded size and checksum |
| Delete the project | [repository.ts](../../server/projects/repository.ts) → `deleteProject` marks it deleted and queues cleanup. [queue.ts](../../server/jobs/queue.ts) purges the directory and then the project records |
| Report liveness | [start.ts](../../server/jobs/start.ts) renews its heartbeat. [app.ts](../../server/api/app.ts) uses a freshness window of 15 seconds |

The schema holds immutable revision-shaped rows and stable scene IDs. The Stage 02 UI exposes creation and inspection of revision 1. Later editing can create additional revisions using the same model. The worker operation only serializes trusted metadata. HyperFrames, Three.js and FFmpeg remain candidate integrations under the Stage 03 approval gate.

## Run the verification commands

```powershell
Invoke-RestMethod http://127.0.0.1:5173/api/health | ConvertTo-Json -Compress
npm.cmd run db:migrate
npm.cmd run build
npm.cmd test
npm.cmd run test:browser
```

Expected health response is `{"database":"online","worker":"online"}` while the application runs. The second migration run reports the database is already up to date. The integration suite uses a separate PostgreSQL test schema and covers failed writes, ownership, lease recovery, file verification and a real API process restart. The browser suite exercises the running application in a fresh Chrome context. [Recorded results](stage-02/verification.txt)

### Current scope

The development interface uses a signed browser cookie for local ownership and stores generated JSON in private workspace storage. It supports the Stage 02 lifecycle and only the first scene on creation. Accounts, scene editing, rendering and creative provider calls are separate product work. Stage 03 requires separate approval.
