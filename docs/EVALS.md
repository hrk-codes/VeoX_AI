# VeoX AI evaluations

## Stage 12 · Account and release acceptance

[Account tests](../tests/accounts.test.ts) verify session expiry and rotation, denied unauthenticated requests, workspace isolation, one-time legacy import, rate limits, concurrent quotas, test event replay and secure cookie attributes. [Browser tests](../tests/accounts-browser.test.ts) use synthetic credentials to exercise registration, library search controls, workspace switching, test plan changes, mobile layout and sign-in after logout. The [isolated runner](../scripts/studio-tests.ts) snapshots the built UI before starting the API and worker with temporary assets and a random test schema. [Results and limitations](history/RELEASE_12.md)

## Stage 11 · Selective regeneration

[Dashboard](history/stage-11/dashboard.png) · [Reproduction guide](history/STAGE_11.md) · [Cost model](COST_MODEL.md) · [Before](../web/public/stage-11/before.json) · [After](../web/public/stage-11/after.json)

On 16 December 2026 the baseline used the worker at `7042d9a` with the new [benchmark harness](../scripts/benchmark.ts). The same harness then exercised Stage 11. Both used the local planner fixture and a fresh PostgreSQL test schema. Each trial rendered three two-second scenes, approved the first and third and changed only the middle title. The timer starts immediately before production authorization and ends at verified local export. It includes database work, previews, assembly and verification. It excludes planning, user edits, service polling and the second independent playback check.

| Scenario | Baseline | Optimized | Second optimized run | Optimized frames captured / reused |
|---|---:|---:|---:|---:|
| Full video | 19.922 s | 18.752 s | 21.987 s | 180 / 0 |
| One title edit | 17.933 s | 7.314 s | 7.192 s | 60 / 120 |
| Feedback only | Unmeasured | 1.001 s | 0.980 s | 0 / 180 |

The recorded edit used 59.2% less wall time than the original edit. Cold render times varied. The sample is too small for a throughput or reliability guarantee. The dashboard displays the first optimized run. A fresh local run writes separate results.

| Dimension | Evidence and remaining judgment |
|---|---|
| Prompt adherence | Six fixture plan checks passed for subject, audience, paper cutouts, blue and gold palette, silence and timing. The output has no audio stream. Assess whether it teaches the requested concept visually. |
| Emotion and narrative | The plan orders evaporation, condensation and precipitation. A reviewer should decide if the tone feels playful and the sequence is clear to children. |
| Visual consistency | Original and edited MP4 hashes each matched their respective pre-optimization render. The two unchanged shots retained identical decoded hashes. Judge character and palette continuity separately. |
| Motion | All 180 decoded frames were distinct in each sample. Chrome completed playback. Uniqueness alone cannot establish smooth, natural movement. |
| Audio synchronization | The separate [Stage 10 film](history/stage-10/cloud/firefly.mp4) passed offline decoding, 26 s audio and video duration, and five subtitle cues within the intended shots. [Earlier cue correlations](history/stage-10/cloud/verification.json) came from Stage 10. No cloud regeneration was needed. |
| Editing accuracy | The changed frame range was confined to scene 2. Compare [original](../web/public/stage-11/original.mp4) and [edited](../web/public/stage-11/edited.mp4) at 2–4 s. Feedback retained the edited frame hashes. |
| Latency and cost | See the measurements above. External cost per finished local video was $0. Machine costs are unpriced. |
| Reliability | Both optimized trials completed all three exports. Tests cover worker lease loss, cancellation, ownership, corrupt cached video, approval gates and request-limit rejection. |

Run `npm.cmd run eval:production` for recorded evidence. With test PostgreSQL running, use `npm.cmd run bench:production` followed by `npm.cmd run eval:production -- --current` for a fresh comparison. The [evaluator](../scripts/evaluate.ts) checks fresh outputs against their own frame and file digests. Exact equality to the historical encoder output is required only for the recorded evidence.

**Human review remains pending.** In Settings → Costs & performance → Creative review, play both versions. Score the edited sample from 1 (misses the brief) through 3 (partially meets it) to 5 (fully meets it). Add a time and suggested correction. These browser-local ratings have no effect on production approvals.

## Stage 10 · Narration and asset checks

Compare the [local sample](history/stage-10/firefly.mp4) with the [live generation](history/stage-10/cloud/firefly.mp4). Five timed speech sources matched the decoded mix at the scheduled offsets. The [verification record](history/stage-10/cloud/verification.json) includes the correlation per line. The generated character keeps its pose, palette and setting between the two pictures. The animated character has different proportions and a scarf. Judge voice delivery and continuity during creative review. The [media suite](../tests/media.test.ts) tests failures using a simulated transport. [Chrome](../tests/media-browser.test.ts) exercises a separate local ten-second edit.

## Stage 05 · Prompt adherence

**15 December 2026** · [Test log](history/stage-05/terminal.txt) · [Studio walkthrough](history/STAGE_05.md)

The default planner is a **development fixture**. Its four curated treatments and keyword rules make these deterministic regression checks. They do not measure a language model’s creative quality or generalization. The fixture was selected because this workspace had no configured model. No cloud service, new model download or payment was involved.

## Observed storyboard examples

| Request and required constraints | Actual output | Frame starts at 30 fps | Evidence |
|---|---|---|---|
| Educational · Water cycle, playful paper cutouts, children, blue and gold, 15 s | A Drop’s Journey · evaporation, cloud formation and rain | 0, 150, 300 · total 450 | [Studio](history/stage-05/educational.png) · [JSON](history/stage-05/educational.json) |
| Emotional · Daughter finds her mother’s letter, tender watercolor, slow camera and quiet piano, 24 s | In Her Handwriting · a drawer, a shared memory and a reply | 0, 240, 480 · total 720 | [Studio](history/stage-05/emotional.png) · [JSON](history/stage-05/emotional.json) |
| Commercial · Coffee for commuters, macro shots, espresso and cream, no narration, 12 s | Before the Rush · beans, espresso pour and product reveal | 0, 120, 240 · total 360 | [Studio](history/stage-05/commercial.png) · [JSON](history/stage-05/commercial.json) |
| Technical · Electric motor, engineering students, 3D cutaway, orbit camera, cyan and orange, no music, 18 s | Inside an Electric Motor · assembly, field and shaft | 0, 180, 360 · total 540 | [Studio](history/stage-05/technical.png) · [JSON](history/stage-05/technical.json) |

Read the exact inputs in [examples](../shared/creative.ts). [eval-creative.ts](../scripts/eval-creative.ts) checks duration, audience, tone, a palette color, a narrative term, subject cues, three scenes and the specified commercial and technical exclusions. Read the scene text and inspect the palettes to judge qualities beyond those checks. The technical example is a plan for a visualization. The current system has no 3D output for that project.

## Reproduce

```powershell
Set-Location -LiteralPath 'D:\VeoX AI'
npm.cmd run eval:creative
npm.cmd run test:creative
Get-Content -Raw .local\stage-05\Educational.json
```

All four examples passed. Each run recorded the fixture ID, zero input tokens, zero output tokens and zero external cost. Elapsed time is measured locally and can vary. The commands above use fixed development inputs even if a model is configured for the studio.

## Additional checks

- A custom 10.5-second, four-scene claymation request produced 315 continuous frames. The test checked a fox, an overhead camera, a custom hex color, a calm tone and silence.
- Validation rejected a timeline gap, invalid palette, empty asset list, unknown script field, negative token count, excess duration, invalid scene count and blank text.
- A mocked loopback response tested the optional Ollama adapter’s schema request and usage parsing. The test counters are synthetic. An unavailable server and mismatched timing failed without fallback. No live LLM ran.
- Windows Speech transcribed the synthetic sentence “Create a video about the water cycle for children”. The end-to-end test recorded the synthesized voice through a fake Chrome microphone, sent PCM to the local API, reviewed the returned text, requested 12 seconds and verified the corrected 360-frame project. [Review screenshot](history/stage-05/voice.png)
- The browser reopened all four saved plans, clicked through scene timing and compared the exported specification with the creation response. The database suite checked another identity cannot access the plan or manifest, then checked deletion.

## Where this can fail

The fixture recognizes a small English vocabulary, takes the first numeric time expression as total duration, defaults to three scenes and 15 seconds, and divides time approximately evenly. A subject match can select a story that misses other instructions. Requests beyond three scenes can repeat beats. Unknown subjects get a generic structure. The current schema checks shape and timing. A human must check factual accuracy, pacing, narrative coherence, asset requirements and whether speech fits.

A future model evaluation should separate unseen prompts from these fixture examples, compare repeated trials at the same settings and score each explicit constraint against the resulting scene. Record the model version, real provider usage, latency, malformed replies and unsupported instructions. Physical microphone accuracy, accents, noisy rooms and other languages remain unmeasured.

## Stage 08 · Advanced 2D

[Compare the prompts, films and measurements](history/STAGE_08.md). Three authored directions produced five six-second scenes each. The education check looks for a solar diagram, orbit, phases and chart. The commercial uses slices, bubbles and a can. The story uses an expressive winged character, dusk landscape and swarm. [Automated checks](../tests/film.test.ts) verify the expected layer kinds, repeatability, retiming and rejection of invalid input. [Browser checks](../tests/film-browser.test.ts) compare pixels across edits and reverse seeks.

The three treatments were designed for these prompts. Matching a subject selects a preset. Other subjects receive text and geometric motion via the storyboard planner. These results measure implementation and fidelity to authored briefs. General prompt understanding remains unmeasured.

## Stage 09 · 3D instructions and rendered edits

[Tests](../tests/world.test.ts) check that “A 7.1 second smooth blue metallic torus, dim light, static camera” gives 213 frames, a plain surface, metalness 0.88, key intensity 1.7 and fixed camera position. The object can still rotate. A forest alone and a 31-second orbit are rejected. The planner recognizes a small vocabulary and ignores unmatched modifiers. It cannot construct arbitrary objects from a description.

The [browser test](../tests/world-browser.test.ts) compares the same frame after reverse seeking, switches from a late pillar to a new product plan, changes the finish and decodes the edited MP4. [Inspect the examples and colour measurements](history/STAGE_09.md). These checks measure the local rules and rendering behavior only.
