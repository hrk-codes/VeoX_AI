# How the VeoX engine works

One sentence goes in, a film of up to 15 seconds comes out. This page follows that sentence through the code.

## The four steps

**1. Script.** [script.ts](../server/director/script.ts) asks Gemini for a film plan in a fixed form: who is in it, how they look, the places, the shots, and what everybody does at which second. VeoX checks the plan like any other untrusted input. It also counts. If the sentence asks for three elephants and a ball and no shot holds them together, the plan is refused and the model is told why.

**2. Drawings.** [cartoon.ts](../server/director/cartoon.ts) lets FLUX.2 draw every member of the cast once, on a plain magenta background, and every place without people. Gemini looks at each drawing and names its faults. A faulty drawing is made again, up to three times.

**3. Movement.** Each shot takes one of two roads.

| | Video model | VeoX engine |
|---|---|---|
| What moves the picture | LTX-2.5 on a free shared GPU | Code in [engine.py](../rendering/cartoon/engine.py), on your laptop |
| Starts from | One drawn opening picture of the shot | Separate drawings of everybody, in the poses the shot needs |
| Good at | Natural movement, hands, turning, light | Exact numbers, exact paths, one steady face |
| Used when | The free quota still has time, and the clip passes a look at three of its moments | In every other case |

**4. Sound and film.** [sound.py](../rendering/cartoon/sound.py) plays an original tune for the mood and places the effects. FFmpeg joins the shots into one 1080p MP4 with 24 frames a second.

## Inside the VeoX engine

- **Poses.** A figure is redrawn from its first drawing in every pose the shot needs, for example "trunk raised". The first drawing is always the reference, so the figure keeps its face. A pose can have a second moment, and the engine swings between the two. Steps and wing beats are added by themselves.
- **Cutting.** The magenta background is measured and removed, and its pink shine is taken out of fur, glass and water.
- **Frames in between.** [RIFE](https://github.com/TNTwise/rife-ncnn-vulkan) draws the frames between two poses on the laptop's own graphics chip. A frame that comes out torn is replaced by its neighbour.
- **Paths.** `stay`, `walk`, `run`, `fly`, `swim`, `slide`, `roll`, `hop`, `arc`, `bounce`, `tug` and `held` cover how things travel. A ball thrown in an arc leaves from where it was held and lands where the next step begins.
- **Strings.** A fishing line, a kite string or a leash is drawn from the hand or rod of one figure to the nearest edge of another, and follows both.
- **Camera and weather.** The camera pans or zooms. Rain, snow, smoke, splashes, dust, sparkles and more are drawn by code.

Gemini chooses words and numbers from these lists. It never writes code, and VeoX never runs text from a model.

## Changing a film

A change goes back to the script with the old script beside it. Every drawing is known by its exact description and every shot by everything that is visible in it. What stayed the same is taken from the last version. What changed is made again. Files that the new version no longer needs are deleted.

## Where to look

| To change… | Open |
|---|---|
| How a sentence becomes a plan, and every instruction to a model | [script.ts](../server/director/script.ts) |
| The order of work, retries, what is kept | [cartoon.ts](../server/director/cartoon.ts) |
| The connection to the video model | [clips.ts](../server/director/clips.ts) |
| Cutting, poses, paths, camera, effects | [engine.py](../rendering/cartoon/engine.py) |
| Music and effects | [sound.py](../rendering/cartoon/sound.py) |
| The bridge between TypeScript, Python and FFmpeg | [rendering/cartoon.ts](../rendering/cartoon.ts) |
| Keys, private files, which accounts may use them | [local.ts](../server/director/local.ts) |

## Limits

- At most 15 seconds, five shots, six kinds of figures and eight figures in a shot. A bigger crowd is shown as a smaller one, and VeoX says so.
- The VeoX engine shows figures from the side and glides between drawn poses. Two figures that hold each other, or a hand that ties a knot, need the video model.
- The free quotas belong to Google, Cloudflare and Hugging Face. They can be used up, and then VeoX says which one and when to come back.

## Mistakes already found

Read this before changing the engine. Each of these happened.

- **One animal for every wish.** The first engine was a puppet with four legs. Asked for a ball, it quietly left the ball out. A plan is now refused when something from the sentence is missing.
- **Two balls.** "Elephant kicks a ball" drew a second ball into the pose. A pose prompt now lists the things that are drawn separately.
- **Feet in the sky.** Places are painted differently each time. The engine now looks for the ground and the water in the painting before it puts anybody there.
- **Pink edges and torn trunks.** Mixing two cut-outs directly showed the background colour. Poses are mixed on the plain background and cut afterwards, and torn frames are dropped.
- **Green tests, bad film.** The tests use stand-ins for the free services. Always look at frames of a real film as well.
