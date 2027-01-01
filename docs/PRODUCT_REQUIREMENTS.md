# Product requirements · VeoX AI

## Current user flow · 18 December 2026

[Private pilot](history/STAGE_14.md) · Aim for 15–30 seconds in landscape at 1080p and 30 fps. Use the new VeoX mark in the product only. Show scene progress and credit CC0 music in the workspace. Operate on verified free plans for private noncommercial testing only. Wait for Export after a saved revision.

The [Stage 13 acceptance walkthrough](history/STAGE_13.md) takes precedence for the main route. Open a blank account-scoped chat with no sample, upload dependency or local video library. Use a single direction for a complete 2D or 3D animation with visuals, spoken script, transcript and music. Show individual illustrations and progress. Allow typed and reviewed spoken directions during generation. Keep manual adjustments locked until completion. Revisions wait for Export. The subscription simulator belongs to the older studio. Live provider quality remains an acceptance gap until a separately authorized pilot.

**Intent supplied by the user.** Build a human-controlled AI video-production service for professional 2D and 3D output, directed through text and voice. Automation should reduce repetitive work and leave the user in control of creative decisions. Preserve quality while avoiding unnecessary computation.

## Proposed product behavior

The following are proposed acceptance tests for the eventual product. The [stage plan](PLAN.md) controls when each becomes implementation work.

| User need | Observable acceptance check |
|---|---|
| Direct by text or voice | The user can inspect and correct a transcript before applying a change. The resulting instruction names the affected scene and preserves the original. Ambiguity prompts clarification before an edit. |
| Understand the plan | A storyboard shows scene order, duration, script, assets, proposed motion, cost estimate and missing inputs. The user can accept, revise or reject a proposal. |
| Retain control | Approvals identify an actor, revision, scope and spending limit. A stale approval cannot unlock new work. Locked content remains unchanged until explicitly unlocked. Cancellation prevents a stale export becoming current. |
| Revise selectively | With fixed timing, a title-only edit regenerates that scene and dependent products. Unchanged narration, unaffected scene artifacts and approved inputs retain their hashes. A timing edit also updates affected captions, transitions and audio. |
| Produce coherent 2D and 3D | Preview and final share the same timeline. Review typography, safe margins, motion, lighting, camera, texture readiness, transitions and sound sync at actual size. A missing asset produces an actionable error. |
| Recover after interruption | A restart preserves the project, revisions and completed work. A duplicate request cannot silently double-charge the user. Failed or cancelled outputs never replace the last approved version. |
| Protect assets | Every read, job and cache lookup respects project ownership. Record origin, rights, permitted use and consent for media. A project cannot fetch another project's private files. |
| Trust export | Show a playable candidate plus validation results. Completion requires a successful decode, expected dimensions, correct timing, review of the content and an explicit release decision. No automatic external publishing. |

## Concrete scenario for design review

In an illustrative 10-second edit, scene A covers frames 0–89, B covers 90–209 and C covers 210–299 at 30 fps. A and C are locked. The editor asks for a different title in B. Show the diff, reuse narration, rebuild B, then assemble and validate the entire result. If the new title changes spoken words, estimate the impact before regenerating speech or retiming other scenes. Reject any attempt to silently change locked material.

## Delivery scope

- **Stage 01** requires five real source investigations, verifiable versions, dependency and license findings, diagrams, documentation and explicit review. These are research deliverables.
- **Stage 02** provides persistent project creation, retrieval and deletion, a local project interface, migrations, job execution, storage and automated tests. The user can restart and verify the stored project before deleting it. [Stage 02 walkthrough](history/STAGE_02.md)
- **Stage 03** delivers a playable 10-second, 1920 × 1080, 30 fps MP4 with 300 decoded frames, animated typography, moving objects, timed scenes and background transitions. [Render, isolation checks and playback evidence](history/STAGE_03.md)
- **Stage 04** gives the sample a responsive player, scene inspector, storyboard, timeline, asset downloads and a local render control. Keep project management and activity connected to the API. Text and recorded voice drafts stay local. [Visual review](history/STAGE_04.md)
- **Stage 05** converts text and reviewed transcripts into a persistent brief, storyboard, scene directions, proposed assets and frame timeline. Show provenance, token counters and external cost. Verify four prompt categories using labeled development fixtures when no model is available. [Examples and limitations](EVALS.md)
- **Stage 06** generates local illustrated PNGs, edits one scene at a time, recomputes clip starts, and verifies approval against the preview file. Feedback and decisions appear in history. [Verification and limits](history/STAGE_06.md)
- **Stage 07** connects an explicitly authorized storyboard to local illustrated motion, verified silent H.264 playback and download. Manual and assisted workflows preserve scene approvals. Autonomous permission is limited to one revision and $0 external spend. Owner cancellation, stale controls, bounded retries, expired worker leases, duplicate requests and segment reuse have [executable checks](history/STAGE_07.md). Live model selection, hosting, billing, public sharing and 3D production remain open.

- **Stage 08** delivers editable 2D primitives, validated prompt-driven composition data, camera and character movement, animated charts, typography, transitions and three distinct 30-second MP4s. Inspect [films, timing and visual limitations](history/STAGE_08.md) before authorizing the next stage.
- **Stage 09** delivers validated objects, materials, textures, lighting, cameras, transforms, animation keys and environments. Verify editable WebGL depth, timed 2D overlays, an exported colour change, a product showcase and a continuous camera move. [Examples, measured performance and limits](history/STAGE_09.md)

- **Stage 10** delivers editable speech per scene, generated artwork and reference editing, local motion, music, effects, caption synchronization, private asset reuse and provider usage reports. Compare the local and cloud films. Hosted costs remain estimates without provider billing records. [Scope, choices and test steps](history/STAGE_10.md)

## Stage 11 · Cost and quality acceptance

An edit must preserve locked artwork and unchanged decoded shot frames. Use only verified matching prior segments and keep the original review, cancellation, lease and release rules. A feedback-only revision can reuse every range. A mix can set a hard limit on hosted requests, including zero. Separate observed token usage, external cost estimates, unknown invoices and local work. Provide an offline benchmark, private workspace totals and human review with no automatic creative score. [Acceptance checks](EVALS.md) · [Cost scope](COST_MODEL.md)

## Stage 12 · Local product acceptance

Require sign-in for all private production and media operations. Confirm that another account and another workspace cannot access project data, previews or exports. Enforce persistent project and daily export limits under concurrent requests. Test subscription changes must be replay-safe and free of payment data. Preserve earlier assets and allow an explicit import. Verify backups before upgrades. [Manual journey](history/STAGE_12.md) · [Release report](history/RELEASE_12.md)

## Open product decisions

Set target video lengths, output formats beyond the first proof, collaboration needs, retention and deletion policy, supported languages, voice permissions, visual references, accessibility needs and cost ceilings before the stages that depend on them. Fixture usage does not establish production costs, throughput, quality scores or service levels.
