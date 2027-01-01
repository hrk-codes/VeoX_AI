# Stage 01 · Check the source yourself

Start in PowerShell. This guide uses the local snapshots that were inspected on 15 December 2026. You can compare each step with the [recorded output](terminal.txt) and open the exact GitHub lines in [UPSTREAM_SOURCES.md](../docs/UPSTREAM_SOURCES.md). The diagrams show the proposal. The commands below exercise research checks only.

## 1 · Run the same checks

```powershell
Set-Location -LiteralPath 'D:\VeoX AI'
$py = '.\.research\.venv\Scripts\python.exe'
& $py -I -B .\research\audit.py --probes --links
$LASTEXITCODE
```

Expect exit code `0`. The script prints each repository URL, hash, license heading, version information, direct dependencies, published package metadata, local media tools and targeted test results. It also checks that the source references use the expected commits and point to existing line ranges. A successful run ends with `PASS requested Stage 01 checks`. It does not verify the correctness of every statement in the report. Follow the source below for that.

`-I` isolates Python from the user site and most Python environment settings. `-B` prevents writing Python bytecode. Calling the environment's Python directly avoids changing PowerShell execution policy or activating anything. The environment is local to this project.

To repeat the **network** check too, use the following. It downloads seven npm archives in memory and compares SHA-512, name, version, dependencies and license fields with [registry.json](registry.json). No archive installation or package scripts are needed.

```powershell
& $py -I -B .\research\audit.py --archives --probes --links
& $py -m pip check
```

Compare the archive lines with [terminal.txt](terminal.txt). The HyperFrames core, engine and producer manifests omit the license field, but their archives contain Apache license files. The CLI package declares Apache-2.0 and the check did not find a license or notice at its archive root. That check does not search nested files. Preserve upstream notices separately when required.

## 2 · Verify the identity of the source

```powershell
$src = '.\.research\sources'
$om = Join-Path $src 'OpenMontage'
$hf = Join-Path $src 'hyperframes'
$rm = Join-Path $src 'remotion'
$three = Join-Path $src 'three.js'
$ff = Join-Path $src 'FFmpeg'
foreach ($folder in $om,$hf,$rm,$three,$ff) {
    git -C $folder remote get-url origin
    git -C $folder log -1 --format='%H %cI %s'
    git -C $folder sparse-checkout list
    git -C $folder status --porcelain
}
git -C $hf rev-parse 'v0.10.45^{commit}'
git -C $hf diff --name-only v0.10.45 HEAD -- packages/core/src/runtime/init.ts packages/producer/src/services/renderOrchestrator.ts
git -C $hf diff --name-only v0.10.45 HEAD -- packages/core/src/runtime/adapters/three.ts packages/producer/src/services/render/frameWindow.ts
```

Compare the hashes to [pins.json](pins.json). Status should be empty for each tree. The first diff should list two changed files. The second should be empty. This explains why the review distinguishes a development commit from a package version. These are intentionally sparse clones. Searching the checked-out directories is faster than asking Git for every file in a large upstream repository.

Use this helper to display exact line numbers. Run it once in the same terminal before the walkthrough.

```powershell
function Show-VeoXSource {
    param([string]$Repo, [string]$File, [int]$First, [int]$Last)
    $lineNumber = $First
    Get-Content -LiteralPath (Join-Path $Repo $File) |
        Select-Object -Skip ($First - 1) -First ($Last - $First + 1) |
        ForEach-Object { '{0,5}  {1}' -f $lineNumber, $_; $lineNumber++ }
}
```

## 3 · Trace one decision in each repository

### OpenMontage · Why is the proposal blocked?

```powershell
Show-VeoXSource $om 'pipeline_defs/animated-explainer.yaml' 82 92
Show-VeoXSource $om 'lib/checkpoint.py' 497 519
Show-VeoXSource $om 'lib/checkpoint.py' 345 367
Show-VeoXSource $om 'tools/video/video_compose.py' 1697 1715
Show-VeoXSource $om 'tools/video/hyperframes_compose.py' 822 876
```

Find `human_approval_default` and follow it to the check on `completed`. The audit deliberately submits a proposal before approval, then requests review without a preceding research checkpoint. These are expected errors, handled in a temporary directory. Inspect `probes()` in [audit.py](audit.py) to see exactly what was attempted. The last two files show how an approved edit could reach the HTML renderer. No render is invoked here.

### HyperFrames · Which frames belong to B?

```powershell
Show-VeoXSource $hf 'packages/cli/src/commands/render.ts' 1280 1307
Show-VeoXSource $hf 'packages/producer/src/services/render/frameWindow.ts' 17 46
Show-VeoXSource $hf 'packages/producer/src/services/render/stages/captureStage.ts' 707 714
Show-VeoXSource $hf 'packages/producer/src/services/renderOrchestrator.ts' 6370 6385
```

On paper multiply 3 by 30 and 7 by 30. The start is 90 and the exclusive end is 210. The last displayed frame in B is 209. Follow `absoluteIdx` to the time calculation. Read the route guard and compare it with the four cases in [probe.mjs](probe.mjs). Notice how validation and cancellation checks protect the final file.

### Remotion · What prevents capturing a stale React frame?

```powershell
git -C $rm grep -n -e 'seekToFrame(' -e 'takeFrame(' HEAD -- packages/renderer/src/render-frame-with-option-to-reject.ts
Show-VeoXSource $rm 'packages/renderer/src/seek-to-frame.ts' 201 231
Show-VeoXSource $rm 'packages/core/src/TimelineContext.tsx' 119 153
Show-VeoXSource $rm 'packages/core/src/use-current-frame.ts' 29 37
```

Locate the readiness waits around `remotion_setFrame`. Follow that function to React state and the release of its delay handle. At normal speed the sequence offset turns a global frame number into local animation time. This path was traced statically.

### Three.js · Why can a texture still be pending?

```powershell
Show-VeoXSource $hf 'packages/core/src/runtime/adapters/three.ts' 31 40
Show-VeoXSource $hf 'packages/core/src/runtime/adapters/three.ts' 111 125
Show-VeoXSource $three 'src/loaders/LoadingManager.js' 27 37
git -C $three show r187:src/loaders/LoadingManager.js | Select-String 'itemsLoaded|itemsTotal'
Show-VeoXSource $three 'src/animation/AnimationMixer.js' 722 734
Show-VeoXSource $hf 'packages/core/src/runtime/init.ts' 4393 4413
```

Compare property reads on the manager with local `let` variables inside its constructor. The real manager reports counts via callbacks. The test supplies a minimal window object, calls `itemStart` on the real manager, checks the real adapter and calls `itemEnd`. A null promise during pending work is a compatibility finding. The audit expects this observation at these pins. Revisit it after any upgrade. The last source block shows the explicit setup mechanism proposed for a future in-browser test.

### FFmpeg · Where does the file come from?

```powershell
git -C $ff grep -n -e 'sch_start(sch)' -e 'sch_wait(sch' -e 'sch_stop(sch' HEAD -- fftools/ffmpeg.c
Show-VeoXSource $ff 'fftools/ffmpeg_enc.c' 721 751
Show-VeoXSource $ff 'fftools/ffmpeg_mux.c' 224 235
Show-VeoXSource $ff 'fftools/ffprobe.c' 2177 2184
ffmpeg -version | Select-Object -First 3
ffprobe -version | Select-Object -First 1
ffmpeg -hide_banner -L | Select-Object -First 4
ffmpeg -hide_banner -encoders | Select-String ' libx264 | aac '
ffmpeg -hide_banner -muxers | Select-String ' mp4 '
```

A frame goes into the encoder and a compressed packet comes out. The muxer writes interleaved packets. Inspect `nb_read_frames` for the future decoded-frame check. Compare the local binary's `-L` output and build flags to [FFmpeg's licensing notes](https://ffmpeg.org/legal.html). Listing an encoder does not prove a successful encode.

## 4 · Recreate the research environment if it is missing

The supplied environment is ready on this PC. On a fresh copy use Git, Python 3.12, Node 24 with native TypeScript support, FFmpeg and ffprobe on PATH. Run from the project root. The first setup requires internet access. No npm install, provider credentials, database or running service is needed.

```powershell
python -m venv .research\.venv
$py = '.\.research\.venv\Scripts\python.exe'
& $py -m pip install --only-binary=:all: -r .\research\requirements.txt
& $py -I -B .\research\audit.py --fetch --probes --links
```

The fetch option creates only missing repository directories, with snapshots and tags from the pins. It refuses to reset an existing tree. If a checkout differs, inspect `git -C $folder status` and `git -C $folder diff` on the affected folder. Preserve local edits. If npm is unavailable, omit `--archives` and use the saved report for the original archive results. No command here starts Stage 02 or Stage 03.

The PNG diagrams are already included. Their [system](system.svg) and [production](production.svg) sources are editable SVGs. The one-time conversion used resvg-py 0.5.0 with system fonts. It is unnecessary for source verification.
