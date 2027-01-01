# Stage 03 · Rendering engine validation

The proof turns a structured JSON composition into a ten-second motion graphics video. It has three scenes, animated titles, moving graphics and two background dissolves. It exercises HyperFrames timing, browser capture and video encoding from the terminal.

[Play the MP4](stage-03/demo.mp4) · [Frame contact sheet](stage-03/contact-sheet.png) · [Verification report](stage-03/verification.json) · [Terminal log](stage-03/terminal.txt)

## Full flow through Stage 03

![Technical flowchart of research, the local project workspace, and isolated video rendering](stage-03/architecture-through-stage-03.png)

[Editable flowchart](stage-03/architecture-through-stage-03.svg) · [Architecture and trade-offs](../ARCHITECTURE.md)

| Stage | Stack | What it delivers |
|---|---|---|
| 01 · Research | Git, npm metadata, Node.js and isolated Python probes | Pinned source for OpenMontage, HyperFrames, Remotion, Three.js and FFmpeg, plus architecture and license findings |
| 02 · Workspace | React, TypeScript, Vite, Fastify, Node.js, PostgreSQL 17, private local disk | Projects with scene revisions, a database-backed worker and downloadable JSON manifests |
| 03 · Rendering | TypeScript, HyperFrames Core 0.10.45, Playwright Core, sandboxed Chrome, FFmpeg and ffprobe | A local CLI that turns a validated scene specification into an independently verified H.264 MP4 |

Stage 02 stores scene revisions and a rational project clock. Stage 03 reads a standalone composition fixture with timed scenes and a fixed integer FPS. The concepts align. The application's database worker still handles manifest jobs. The Stage 03 proof is launched from the terminal.

## Input, process and output

1. The [fixture](../../rendering/fixtures/stage-03.json) defines a 1920 × 1080 canvas, 30 fps, 300 frames and three half-open scene intervals. The 15-frame transitions begin at frames 102 and 201 and blend the incoming background over the outgoing one.
2. [parseComposition](../../rendering/composition.ts) checks dimensions, timing, scene kinds and text. The contract accepts structured values. It rejects unknown fields, executable input and markup. The renderer interface accepts that composition and a destination path.
3. [compileHyperFrames](../../rendering/template.ts) builds the HTML using a trusted [Canvas 2D drawing script](../../rendering/template/motion.js). Chrome receives one document through Playwright's in-memory request fulfillment. The document and browser stay offline.
4. [HyperFramesRenderer](../../rendering/hyperframes.ts) waits for HyperFrames readiness, seeks to each frame, reads its canvas pixels and streams lossless PNG frames to FFmpeg. Reading canvas pixels avoids asynchronous screenshot composition. FFmpeg compresses the stream with libx264 and writes a fast-start H.264 MP4.
5. [verify.ts](../../rendering/verify.ts) counts decoded frames with ffprobe, checks their timestamps and runs a full FFmpeg decode. Chrome seeks into the scenes and plays through the export. The repeat test compares all decoded frame hashes and measures PSNR on any mismatches. The report preserves both the frame match count and the minimum visual comparison result when applicable.

The clip is a silent motion study. The timeline starts at 0 s, changes scenes at 3.4 s and 6.7 s, and ends at 10 s. The last displayed frame has timestamp 9.966667 s.

## Measured result

| Measurement | First render | Repeat render |
|---|---:|---:|
| Render time through stream validation | 39.35 s | 39.13 s |
| Capture and encoder pipe time | 33.69 s | 33.27 s |
| Sampled browser working set, maximum | 533.4 MiB | 536.0 MiB |
| Sampled Node RSS, maximum | 551.3 MiB | 548.6 MiB |
| Last sampled combined browser CPU time | 37.26 CPU seconds | 36.83 CPU seconds |
| FFmpeg user CPU time | 13.78 CPU seconds | 13.06 CPU seconds |
| FFmpeg reported peak RSS | 489,072 KiB | 489,116 KiB |
| H.264 MP4 output bytes | 2,797,975 | 2,797,975 |

Chrome 158.0.8127.109 played to the end and decoded images at seven seek positions, including both dissolves. Both passes had identical lossless capture hashes and matching decoded hashes for all 300 frames. Screenshot-based capture earlier in development varied across runs. Direct Canvas 2D reads removed that discrepancy on this machine. Encoding overlapped capture, so the durations do not add together. [Raw measurements](stage-03/verification.json)

## Run it and check the result

From PowerShell, with Node.js 24, Chrome, FFmpeg and ffprobe installed, run the following from the project root. If you need to reinstall packages, stop the development app and run `npm.cmd ci` first.

```powershell
Set-Location -LiteralPath 'D:\VeoX AI'
npm.cmd run test:render
npm.cmd run render:repeat
```

To run once, use `npm.cmd run render:proof`. Output and machine-readable verification go to `.local/stage-03`. The tracked proof is a copy of a completed run. Use `VEOX_CHROME_PATH`, `VEOX_FFMPEG_PATH` or `VEOX_FFPROBE_PATH` in the shell if an executable is installed at a custom location. Use one run per output directory at a time, or pass a separate directory with `npm.cmd run render:repeat -- .local/stage-03-other`.

Manually confirm the stream and decode it end to end.

```powershell
ffprobe -v error -select_streams v:0 -count_frames -show_entries stream=codec_name,width,height,avg_frame_rate,nb_read_frames:format=duration -of json .local\stage-03\veox-stage-03.mp4
ffmpeg -hide_banner -v error -xerror -i .local\stage-03\veox-stage-03.mp4 -map 0:v:0 -f null -
```

Look for video size 1920 × 1080, frame rate 30/1, 300 decoded frames and 10 seconds. Watch both transitions at 3.4–3.9 s and 6.7–7.2 s. Compare the contact sheet or open the clip at full resolution. For a safe failure check, run the rendering tests, which use invalid scene boundaries and executable input on disposable fixture copies. The tests require rejection before any browser launch.

## Isolation and practical limits

The same browser context policy runs the isolation probes and the rendering page. A sandboxed frame has an opaque origin. CSP admits only the exact checked-in script and pinned runtime byte hashes. The browser gets a minimal environment, a fresh context, no app cookies, offline request handling and no server exposing workspace files. The proof tested denial of a harmless host file, a local network endpoint and outbound fetches. Those probes ran before the video capture.

The renderer accepts bounded structured JSON. Arbitrary uploads and executable templates are outside the supported surface. The browser-level controls are verified for this proof. Production work involving hostile inputs still needs a separately evaluated OS or VM execution boundary. [Source](../../rendering/isolation.ts)

PNG frames stream directly to FFmpeg. Measurements show elapsed render time including in-process checks, frame-capture time, sampled combined browser working set, sampled Node RSS, Chromium process CPU time, FFmpeg benchmark timings and final file size. Working-set samples can include shared pages and miss short-lived peaks. The profile is a local CPU baseline. Exact output across hardware, browser versions or operating systems requires separate verification.

HyperFrames Core supplies the runtime. The higher-level Producer's server and capture orchestration are replaced here with in-memory pages and explicit Playwright controls. The pinned runtime carries Apache 2.0 terms. The stage uses the installed Windows FFmpeg build with libx264 for local validation. Redistribution and commercial codec rights remain subject to review. [HyperFrames license](../UPSTREAM_SOURCES.md) · [FFmpeg legal guidance](https://ffmpeg.org/legal.html)

To follow the upstream call, open the published-release source for `renderSeek`. The Producer normally exposes it through its served page bridge. This adapter calls the runtime's render seek directly inside the offline frame. [Runtime seek implementation](https://github.com/heygen-com/hyperframes/blob/v0.10.45/packages/core/src/runtime/init.ts#L5594) · [Producer bridge](https://github.com/heygen-com/hyperframes/blob/v0.10.45/packages/producer/src/services/fileServer.ts#L677)

## Environment and API keys

This proof uses no provider keys and runs independently of PostgreSQL. The Stage 02 application uses the single ignored `.env` for its development database and session settings. `npm.cmd run setup:env` creates that file only if it is missing. The current renderer needs no service key pasted into the file.
