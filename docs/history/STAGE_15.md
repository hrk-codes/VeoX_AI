# Stage 15 · Cartoon engine in the local studio

1 January 2027 · Implementation review

One sentence becomes a drawn, moving 2D cartoon with sound, made by VeoX on the owner's own computer. The scope is one four-legged animal seen from the side, one scene, 4 to 15 seconds, 1920 × 1080 at 30 fps.

## Start it on Windows

Keys go in the ignored `.env` file: `GEMINI_API_KEY`, `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. These are the same three used in Stage 10. Keep billing off at both providers.

```powershell
npm.cmd ci
.\scripts\postgres.ps1 -Action Start
npm.cmd run db:migrate
npm.cmd run cartoon:setup
npm.cmd run dev
```

`cartoon:setup` needs Python 3.12 or newer. It builds a private Python environment of about 420 MB in `.local/cartoon-venv`, checks Chrome and FFmpeg, says whether each key was found without printing it, and lets one account use the owner's keys. On a new installation, create the account in the browser first and run it once more. With several accounts, add the email: `npm.cmd run cartoon:setup -- you@example.com`. Restart VeoX afterwards.

The older four-second preview is still there. Set `VEOX_STUDIO=preview` in `.env` and restart to use it.

Open the studio, type a sentence in any language and send. Later, type a change and choose **Export**.

## What happens to one sentence

```mermaid
flowchart TD
  A[Sentence in chat] --> B[Gemini writes a story as data]
  B --> C{Fits the stage?}
  C -->|No| B
  C -->|Yes| D[Cloudflare FLUX draws the animal on white]
  C -->|Yes| G[Cloudflare FLUX paints the empty place]
  D --> E[Gemini points at the parts three times and counts the tails]
  E --> F[VeoX measures, cuts and weights the puppet]
  F -->|Cannot be cut, up to 3 drawings| D
  G --> H[Gemini finds the row for the feet]
  F --> I
  H --> I[Scene card shows a real frame]
  I --> J[Several browsers draw the frames]
  J --> K[Synthesised music and effects, FFmpeg]
  K --> L[Private MP4 in the chat]
```

| Step | Source | In → out |
|---|---|---|
| Local studio | [localStudio](../../server/director/local.ts), [setup](../../server/director/cloud.ts) | `.env` keys and the private asset folder → the storage and permission interface that the chat already uses. It is absent in production |
| Story | [writeStory and readStory](https://github.com/hrk-codes/VeoX_AI/blob/b4103c6/server/director/story.ts) | Directions → title, animal, place and a list of allowed actions. Anything outside the list is rejected |
| Pictures | [produceCartoon](../../server/director/cartoon.ts) | Two prompts → two PNGs. Each is kept until its own prompt changes |
| Joints | [findParts](https://github.com/hrk-codes/VeoX_AI/blob/b4103c6/server/director/story.ts) | Animal picture → three sets of points. The cutter uses the median |
| Puppet | [rig.py](https://github.com/hrk-codes/VeoX_AI/blob/b4103c6/rendering/cartoon/rig.py) | Picture and points → layers, bones and how strongly each piece of skin follows each bone |
| Film | [stage.js](https://github.com/hrk-codes/VeoX_AI/blob/b4103c6/rendering/cartoon/stage.js), [film](../../rendering/cartoon.ts) | Story data and the puppet → frames. A frame depends only on its time |
| Sound | [sound.py](../../rendering/cartoon/sound.py), [cues](../../rendering/cartoon.ts) | Actions and mood → synthesised score and effects |

Gemini never supplies code. It returns data that must match a schema. The motion, the water and the drawing code are VeoX source files.

## Changing a film

“Make it night” rewrites only the place, so the same animal returns in a new picture. “Make it jump” changes only the actions, so nothing is drawn again. A change prepares a draft with a new card. **Export** makes the film. The previous video stays until the new one is complete.

## Limits

- One animal with four separate legs, facing right. People, birds, insects, several characters and scenery alone are refused with an explanation.
- No voice-over, no captions, one scene, 15 seconds at most.
- Actions come from a fixed list: walk, stand, look up, drink, spray, happy bounce, jump, call. “Eating grass” becomes the nearest of these.
- The free Gemini models sometimes misread a detail, such as left and right. Repeat the change if so.
- Drawings differ on every new prompt. Some will be refused by the cutter. VeoX then draws again, three times at most, which uses the free daily allowance.
- Very small outline marks can still show where a leg meets the body during a jump.
- Free Gemini models are often busy. VeoX moves between five models for four rounds, then stops with a message. **Export** continues from the last finished step.
- Superseded pictures and films stay in `.local/assets/director` until removed by hand.
- The hosted pilot from Stage 14 is unchanged and does not include this engine.

## What was checked · 1 January 2027

Everything below ran on the owner's Windows 11 computer, through the browser chat, with **live Gemini and live Cloudflare**. Nobody edited a video by hand. Times run from Send to “Video ready”.

| Film | Result |
|---|---|
| Orange cat at night, Bengali sentence, 10 s | 45 s. The change “make it morning” drafted in 12 s and exported in 34 s with the same cat |
| Elephant by a river, Bengali, 12 s | 62 s. Walks, drinks, sprays water |
| Cow in a meadow, Bengali, 8 s | 31 s |
| Lion in the savanna, Bengali, 12 s | 42 s |
| Horse and rabbit, English, 8 s each | 45 s each, on a slightly earlier build |
| File check | 1920 × 1080, 30 fps, H.264 and AAC, full decode without errors |
| Refused subject | A spider was refused with an explanation. This was checked at the live story step only |

Frames were inspected once a second. That is how the faults in the next section were found, because all automated tests passed while they were there. `test:cartoon` and the other suites replace both providers with stand-ins.

Not checked: other computers, very slow networks, two films at the same time, and how any film sounds to a listener. Loudness was measured on one film at −14.9 LUFS.

## Mistakes already found

Do not bring these back. Where a test exists, it is named.

| Fault in a film | Cause | Rule now |
|---|---|---|
| Far leg looked cut off at the top | Its copy ended below the belly | Rounded top, always behind the body. Tested |
| Far paw missing on a lion | In the row where toes begin, the cutter kept a toe and dropped the leg | All parts near the leg axis count. A far leg without a foot refuses the drawing |
| Half a hoof missing on a horse | A black hoof was taken for outline, its shine for a far leg | A dark hoof goes whole with the leg standing on it. Tested |
| Only three legs on a cat | The far leg was as light as the body | The far paw points from Gemini also find it |
| Cat with two tails | The image model drew them | Gemini counts tails and heads. Two equal answers refuse the drawing. Tested |
| Good lions refused | Gemini counted 5 and 8 paws on a correct drawing | Never count paws this way |
| A lion's face cut out as an ear | Under a mane the face is a closed shape | A shape that holds the eye, nose or head centre is never an ear |
| Row of dashes at elbows | Folded skin was drawn over the front | Turned-over triangles are not drawn |
| Torn edge between tail and leg | One mesh cell held both | The tail is its own layer |
| Very thick eyelid line and leg outline | A black mane made the outline look 31 px wide | Width is read along the middle of every dark line |
| Eyelid over the cheek, far eye open | One loose eye box | Tight box, lid in surrounding colours, all visible eyes close |
| Five-second jump in slow motion | One long action | Long jumps are split into leaps of about 1.6 s. Tested |
| A change dropped the jump | Gemini rewrote the actions | The request tells it to copy them |
| Feet above the ground | The found row was the horizon | Feet stand a little nearer, within safe limits. Tested |
| “Gemini is busy” | The larger free models allowed 20 requests a day | Two light models go first, five in total |

## Reproduce the checks

```powershell
npm.cmd run typecheck
npm.cmd run test:cartoon
npm.cmd run test:accounts
npm.cmd run test:director
npm.cmd test
npm.cmd run build
npm.cmd run test:studio -- director-browser accounts-browser
```

`test:cartoon` needs the test database, Chrome, FFmpeg and the Python environment. It needs no key. It draws its own simple animal, replaces both providers, and uses the real cutter, stage, encoder and chat.

**Manual failure check.** Ask for “a spider on a wall”. Expect an explanation that this version animates one four-legged animal, and no picture request.
