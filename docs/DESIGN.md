# VeoX AI · Studio design

**Stage 14 · 18 December 2026** · The [folded mint V and amber play symbol](../web/src/mark.svg) identify the app, message author and tab. The export stays clean. The empty composer explains the default format. During generation, progress comes from captured frames. Music provenance appears below the finished player. [Verification](history/STAGE_14.md).

**Stage 13 · 17 December 2026** · [Empty chat](history/stage-13/home.png) · [Phone](history/stage-13/mobile.png) · [Scene direction](history/stage-13/direction.png) · [Playback test](history/stage-13/film.png)

The main route uses one centered composer, subdued dark surfaces and mint highlights. A small set of editable starter prompts avoids preloaded films. Starting a chat moves the composer to the bottom and reveals the production rail. A selected scene is named above the composer. Phone layouts use a drawer. Real runs will replace the test artwork in the captured integration environment.

**Stage 12 · 17 December 2026** · [Registration](history/stage-12/register.png) · [Library](history/stage-12/library.png) · [Usage](history/stage-12/usage.png)

The sign-in artwork is a frame from The Sun Gate. The initial in the toolbar opens the workspace panel and Settings provides the same path on small screens. Library searches saved project names. Usage & plan keeps simulated charges separate from production costs. Account controls profile, password, workspace creation and renaming. Workspace changes reset the editor. Keep a copy of any standalone film before switching.

**Stage 11** · [Costs and performance](history/stage-11/dashboard.png) separates fixed benchmark evidence, workspace metrics and subjective review.

**Stage 10 · 16 December 2026** · [Soundtrack panel](history/stage-10/studio.png)

Expand Soundtrack & AI visuals below the scene strip or a completed storyboard. Scene numbers and durations connect the narration fields to the playhead. Optional image directions show the time added. Review the cloud disclosure before rendering. The separate playback area keeps the original export accessible.

**Stage 09 · 16 December 2026** · [Product](history/stage-09/studio.png) · [Orbit and finish edit](history/stage-09/edited.png) · [Landscape](history/stage-09/journey-studio.png)

Drag on the picture for direct camera control. Orbit and elevation sliders provide the same adjustments by keyboard. The inspector separates 3D scene settings from 2D titles. Both follow the selected shot. Reset view clears orbit, elevation and zoom while keeping the camera path. Selecting a new plan resets object and key selection.

**Stage 08 · 16 December 2026** · [2D editor](history/stage-08/editor.png) · [Styles](../web/src/film.css)

The 2D studio uses the existing modal, mint selection state and dark surroundings. The canvas and scene strip share a time cursor. Selecting a scene displays its middle frame, where titles have settled. Pause to edit a layer. On narrow screens the inspector stacks below the canvas and the scene strip scrolls horizontally.

**Stage 07 · 16 December 2026** · [Live progress](history/stage-07/live.png) · [Playback](history/stage-07/playback.png) · [Review](history/stage-06/after.png) · [Scene editor](history/stage-06/edit.png) · [Storyboard](history/stage-05/educational.png) · [Mobile](history/stage-05/mobile.png) · [Video](history/stage-04/studio.png) · [Styles](../web/src/styles.css)

The picture has the most space. The two side panels answer “What do I want to change?” and “What am I looking at?” The storyboard names each scene. The timeline shows how much time it takes. Both views follow the same playhead.

## Tokens

| Role | Value | Convention |
|---|---|---|
| Background | `--base #101114`, preview surround `#0e0f12` | Dark neutral surfaces keep the video colors legible |
| Panel and control | `--surface #17191d`, `--raised #21242a`, `--line #2c2f36` | Separate regions with a 1 px seam. Reserve shadows for the preview and dialogs |
| Text | `#f1f3f6`, `--muted #a0a6b2` | Primary text for values and actions. Secondary text for labels |
| Action | `--mint #69e5c6`, dark ink `#08231f` | Play, export, selection, playhead and keyboard focus |
| Status | Mint for healthy, amber for attention, `#ffada1` for errors | Accompany dots with descriptions in Production activity. Use text for failures |
| Scene tracks | Teal, salmon and periwinkle | Scene order, number and name also identify each clip. Actual inspector swatches come from [palette.ts](../shared/palette.ts) |
| Typography | Segoe UI with system fallback, Consolas for time | 12–13 px metadata and controls, 14 px panel headings, 16–19 px scene and dialog headings |
| Geometry | 4–8 px internal spacing, 14–28 px panel insets, 6–12 px radii | Use `--gap` for alignment. Keep the timeline ruler aligned with both tracks |

## Components

- [Review](../web/src/Review.tsx) shows the selected 16∶9 illustration with scene history, feedback and explicit decisions. The same PNG appears on its card and timeline. Cards use text for pending, approved and rejected states. Approved scenes replace editing controls with Unlock. Confirmation displays the scope and estimated external cost. Keep the scene visible when switching viewport sizes.
- [Creative](../web/src/Creative.tsx) identifies the planning provider before submission. Let users review transcripts, then explicitly create a new project. Show the selected scene description with editable colors, a shared selection, a creative brief and planned sound. Reserve playback and video export for real media.

- [Production](../web/src/Production.tsx) opens from Export. Display source images, frame progress and history together. Show the verified player at manual review or completion. At narrow widths stack the controls below the media. Keep autonomous production unchecked until explicitly selected. Changing the prompt clears permission.
- [App](../web/src/App.tsx) owns the project picker, activity, cost, settings, exports and native dialogs. A sample has its own identity. The project menu lists only the current browser's saved projects. An explicit second action confirms deletion.
- [Studio](../web/src/Studio.tsx) owns the player clock, panel selection, assets and inspector. Favor decoded media over manually drawn thumbnails. Clicking the video toggles playback. The visible 16∶9 image always fits without cropping.
- [Assistant](../web/src/Assistant.tsx) uses a static line wave to mark the prompt area. Suggestions insert text. Save stores one recoverable draft per scene in memory. No invented replies or completion states. Recording requires a deliberate action and stops after 60 seconds.
- [Storyboard and Timeline](../web/src/Timeline.tsx) display two views of one sequence. Cards seek to representative poses. Start time seeks to the first frame. Clip widths follow frame count. Video and title bands describe the rendered picture and do not imply editable layers.
- [Icons](../web/src/Icon.tsx) use a 24-unit grid, 1.7-unit rounded strokes and inherited color. Pair icon-only controls with accessible names and tooltips where space allows.

## Behavior and layout

Desktop uses three columns and two full-width strips. At short laptop heights controls tighten to retain both strips. At 1000 px and below, preview and time controls come first, followed by panel buttons. The storyboard scrolls horizontally. On small screens, cost and speed remain available in Settings.

Use native buttons, range inputs and modal focus behavior. Keep visible focus outlines. Outside form controls, Space toggles playback and arrow keys step one frame. The focused timeline also supports Home and End. Reduced-motion preferences suppress interface animation. Video playback is always user initiated.

Avoid a success state until the relevant response arrives. Keep the sample usable during project API outages. A failed re-render leaves the previous video available. Projects without media show the storyboard if available or an empty preview with timing and manifest access. Display the current cost as external provider charges only.
