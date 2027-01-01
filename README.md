# VeoX AI

**Type one sentence. Get a short, drawn, moving film with sound.**

VeoX is an open, self-hosted take on text-to-video studios such as Higgsfield, built only from free services and open models. It runs on an ordinary laptop without a graphics card. You write in any language, for example *"3টে হাতি একসাথে বল নিয়ে খেলা করছে"* (three elephants play with a ball), and VeoX writes the script, draws the cast, checks the drawings, animates every shot and mixes the sound.

<!-- demo -->

## What makes it different

- **It counts.** If you ask for three elephants and a ball, a script without three elephants and a ball is refused before anything is drawn. Every drawing is looked at again and redrawn when something is missing.
- **It has its own animation engine.** Each character is drawn once, then redrawn in the poses the story needs. VeoX cuts the drawings out, adds the frames in between, and moves them with walking, flying, throwing, bouncing, splashing and a camera.
- **It uses a real video model while free time lasts.** Shots go to the open model LTX-2.5 on Hugging Face's free shared GPUs first. When that quota is used up, VeoX's own engine makes the rest, so there is always a film.
- **It is honest.** VeoX tells you which engine made which shot and what it cannot show.
- **You direct by chat.** "Make it night", "make the ball blue": only the parts that change are made again.

## How a sentence becomes a film

```mermaid
flowchart LR
  A[Your sentence<br/>any language] --> B[Gemini writes<br/>script, cast, shots]
  B --> C{Everybody<br/>there?}
  C -- no --> B
  C -- yes --> D[FLUX.2 draws<br/>cast and places]
  D --> E{Gemini looks:<br/>any fault?}
  E -- yes --> D
  E -- no --> F{Free video<br/>time left?}
  F -- yes --> G[LTX-2.5<br/>animates the shot]
  F -- no --> H[VeoX engine: poses,<br/>cut-outs, in-betweens]
  G --> I[Music, effects,<br/>1080p film]
  H --> I
```

Gemini only ever returns data. VeoX checks that data and never runs code written by a model. [How the engine works](docs/ENGINE.md)

## Built with

| Part | Used here | Cost |
|---|---|---|
| Script, checks | Google Gemini Flash-Lite | free tier |
| Drawings | FLUX.2 klein 4B on Cloudflare Workers AI | free tier, about 80 drawings a day |
| Video model | [LTX-2.5](https://huggingface.co/Lightricks/LTX-2.5) through its public Space | free quota, or your own server |
| Frames in between | [RIFE ncnn Vulkan](https://github.com/TNTwise/rife-ncnn-vulkan) on the laptop's own graphics chip | free, local |
| Cutting, movement, camera, effects, music | VeoX engine (Python, NumPy, OpenCV, FFmpeg) | free, local |
| Studio | React, Fastify, PostgreSQL, TypeScript | free, local |

## Run it

You need Windows, [Node.js 24](https://nodejs.org), [Python 3.12+](https://www.python.org/downloads/) and [FFmpeg](https://ffmpeg.org/download.html).

```powershell
npm.cmd ci
npm.cmd run setup:env
.\scripts\postgres.ps1 -Action Start
npm.cmd run db:migrate
```

Open `.env` and add your own free keys. They stay in this file.

| Setting | Where to get it |
|---|---|
| `GEMINI_API_KEY` | [Google AI Studio](https://aistudio.google.com/api-keys), billing off |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` | [Cloudflare](https://dash.cloudflare.com/profile/api-tokens), token with the Workers AI permission |
| `HF_TOKEN` (optional) | [Hugging Face](https://huggingface.co/settings/tokens), a read token gives more free video clips a day |

Then start VeoX, create an account at http://127.0.0.1:5173, and allow that account to use your keys:

```powershell
npm.cmd run dev
npm.cmd run cartoon:setup
```

`cartoon:setup` installs the engine's libraries, downloads the in-between program and says what is missing. It prints no key. Restart `npm.cmd run dev` once afterwards.

## Use a stronger engine

The film plan, the drawings and the checks stay the same. Only the step that moves a shot is exchanged. LTX-2.5 is open, so you can run a copy of its [Space](https://huggingface.co/spaces/Lightricks/LTX-2.5) on a GPU server and set `VEOX_VIDEO_URL` to it. Every shot then comes from the video model, without a daily limit. Another model needs one function with the same shape as `clip` in [clips.ts](server/director/clips.ts): a picture and a description in, an MP4 out. `VEOX_VIDEO=off` keeps every shot on your computer.

## Limits

- Films are up to 15 seconds, 1080p, 24 frames a second, in a storybook cartoon style, with music and effects but without speech.
- VeoX's own engine shows figures from the side. Turning around, hugging or complicated handwork look simple there. The video model does these better.
- Free quotas are small and can change. Today they are enough for a few films a day.

## Find your way

| Folder | Inside |
|---|---|
| [`server/director`](server/director) | From a chat message to a finished film |
| [`rendering/cartoon`](rendering/cartoon) | The animation engine and the sound |
| [`web/src`](web/src) | The studio in the browser |
| [`tests`](tests) | Checks that run without any key |
| [`docs`](docs) | [Engine](docs/ENGINE.md), [security](docs/SECURITY.md), [decisions](docs/DECISIONS.md), [progress](docs/PROGRESS.md), [history of every stage](docs/history) |

`npm.cmd run test:cartoon` runs the engine tests. Coding agents start with [AGENTS.md](AGENTS.md). The storyboard, 2D and 3D editors of earlier stages are described in [the earlier studio](docs/history/EARLIER_STUDIO.md).

The LTX-2.5 weights have their own [licence](https://ltx.io/model/license), which is free for companies below 10 million dollars of yearly revenue.
