# Cost model · Stage 12

The built-in subscription simulator records replay-safe plan changes with **$0 charged**. It accepts no card or bank details. Free allows 20 active projects and 10 new export starts per UTC day. Studio allows 100 and 60. These are test limits per workspace with at most three workspaces per account. No price or production service level was set.

Each accepted new storyboard production, standalone render, sample render or mix reserves one slot. Reusing an existing run or resuming after cancellation does not start another. A reserved slot stays used after failure. A plan change preserves counters and projects. The simulator never grants cloud access. A database transaction and workspace lock protect the last slot. The separate per-mix provider cap below still applies.

## Stage 11 · Local performance baseline

The local storyboard budget is **$0 in external charges**. A separate mix can use the existing free-plan routes with billing disabled and fresh confirmation. No paid route, new key, database migration or price sheet was introduced. An operator's free-plan declaration cannot verify the provider's billing settings.

## Measured cost of a revision

One six-second 960 × 540 project at 30 fps on 16 December 2026. [Baseline](../web/public/stage-11/before.json) · [Optimized](../web/public/stage-11/after.json) · [Evaluation method](EVALS.md)

| Work per finished video | Captured | Reused | Render phase | Total | Node CPU | External |
|---|---:|---:|---:|---:|---:|---:|
| Baseline full | 180 | 0 | 17.814 s | 19.922 s | 2,547 ms | $0 |
| Baseline middle edit | 180 | 0 | 16.124 s | 17.933 s | 2,250 ms | $0 |
| Optimized full | 180 | 0 | 16.637 s | 18.752 s | 2,405 ms | $0 |
| Optimized middle edit | 60 | 120 | 5.379 s | 7.314 s | 797 ms | $0 |
| Feedback only | 0 | 180 | 0.019 s | 1.001 s | 0 ms reported | $0 |

The edit saved 10.619 seconds against the earlier edit. Against a new full render in the optimized build it saved 11.438 seconds. The local test saved computation, with **no dollar savings measured**. Feedback still needs reassembly and verification. CPU comes from `process.cpuUsage` in the Node benchmark process. The counters exclude Chrome, PostgreSQL and FFmpeg. A rounded zero does not imply zero work. Recorded durations are single observations.

## What the budget controls

| Work | Route | Enforcement and measurement |
|---|---|---|
| Planning | Local fixture or explicitly configured offline Ollama | Submit only the current brief and bounded schema. Store input and output token counts on the saved plan. This benchmark used the fixture with zero tokens. |
| Previews and production | Chrome, HyperFrames and FFmpeg locally | Stage 07 requires an exact zero budget. Review is revision-specific. Check PNG and segment integrity. Count committed frames and renderer milliseconds. |
| Silent 2D and 3D studies | Local, with a single cached master per private study cache | Reuse matching compiled visual content. A changed film replaces the last master after rendering. Audio changes do not invalidate the base. |
| Narration | Off, local Windows Zira, or selected Gemini Kore | Send one trimmed, nonblank line per uncached unique input. No automatic provider switch. Retain returned usage data. |
| Opening and closing art | Optional Cloudflare | One generation for a new direction plus one edit when requested. The edit depends on the actual opening image digest. Only the edit uses a resized reference. |
| Final mix | Local FFmpeg | Existing verified source, captions and 48 kHz audio. Time, cues, requests and hashes are in the downloadable usage report. |

`Track.maxRequests` is an integer from 0 through 14 **per mix**, including both hosted providers. Omission preserves the old upper bound of unique nonempty Gemini lines plus requested images. The effective ceiling is the smaller of the two. Zero permits only cache hits for hosted inputs. Selecting a cloud route still requires configuration and consent. Local voice, rendering and mixing need no cloud key.

1. The server hashes the model, media kind, trimmed context, version and optional reference digest. It verifies cached bytes before counting hits. An unknown opening reserves a potential edit conservatively.
2. If misses exceed the limit, stop before sending anything. Recheck the ceiling at each attempted generation to cover cache changes. A failed request may consume quota. No silent retry or paid fallback.
3. Media survives a failed later step. A user-authorized retry with the same inputs checks it again. A damaged provider asset stops the mix to prevent surprise regeneration. A damaged local segment from an older render can be recaptured without external charges.
4. `reportedTokens` sums new reported totals only. A cached asset retains its historical usage. `unmeteredSpeech` records missing totals on new hosted voice results. `externalRequests` counts new successful requests in the completed report. `billedUSD` is unknown for hosted requests. The estimate assumes free plans. Check the provider dashboards for actual billing.

**Historical example.** The [Stage 10 recording](history/stage-10/cloud/verification.json) includes 363 Gemini tokens over five successful lines, one rate-limit response and two images. Four cached lines contributed 267 historical tokens to the resumed mix. Its new line contributed 96. Stage 11 made no new hosted calls to measure this.

## How to read Workspace

Open **Settings → Costs & performance → Workspace**. The API scopes production totals to the current owner and the last 100 runs on active projects. Turnaround covers first through last event, including queue and review time. Frame hit rate divides reused frames by completed frames. Older runs lack segment timers. Committed segment times omit discarded work, retries and assembly. Saved planner totals cover current plans, excluding deleted history.

Mix counters are per browser owner and API process, retained for the 100 most recent owners. They reset on restart or eviction. Attempts count entries into the hosted generation path, including a call stopped while waiting for pacing. Asset counts include local voice. Keep the downloaded reports for longer retention. These counters are not a billing ledger.

For a future fully costed batch, divide verified provider charges plus measured compute, storage and transfer charges, including failed attempts, by the number of completed videos. With no completions the ratio is undefined. Electricity, hardware, licensing, operator time and hosting have no supplied rates. No monthly account cap or production SLA is implied.

## Cartoon studio requests · Stage 16

Everything uses free allowances, with billing off at every provider. Each service refuses when its allowance is used up, and nothing falls back to a paid route.

| Service | Used for | Allowance on 1 January 2027 |
|---|---|---|
| Gemini Flash-Lite | Script, and one look at each group of drawings and clips | Enough for many films. The larger Flash models answered only 20 requests a day |
| Cloudflare Workers AI | Every drawing | 10,000 units a day, about 80 drawings. Resets at 00:00 UTC. [Pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) |
| Hugging Face Space | LTX-2.5 clips | 2 minutes of GPU time a day without an account, 5 with a free one. [Limits](https://huggingface.co/docs/hub/spaces-zerogpu) |
| This computer | VeoX engine, music, effects, film | Unlimited |

A film needs one drawing for each figure, place and video shot. Shots made by the VeoX engine need about two to five more for each figure, for its poses. A change draws only what is new.
