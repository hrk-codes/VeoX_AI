import {Ajv} from 'ajv';
import type {Instruction, Specification, Storyboard, Timeline} from '../../shared/creative.ts';

const record = (properties: Record<string, object>) =>
  ({type: 'object', properties, required: Object.keys(properties), additionalProperties: false});
const text = (maxLength = 320) => ({type: 'string', maxLength, pattern: '\\S', allOf: [{pattern: '^[^\\x00-\\x08\\x0b-\\x1f]*$'}]});
const integer = (minimum: number, maximum = 18000) => ({type: 'integer', minimum, maximum});
const array = (items: object, maxItems: number) => ({type: 'array', minItems: 1, maxItems, items});

export const instructionSchema = record({prompt: text(1600), source: {enum: ['text','voice','sample-transcript']}});
export const briefSchema = record({
  title: text(100), intent: text(), tone: text(100), audience: text(120), style: text(140), narrative: text(),
});
export const assetSchema = record({
  kind: {enum: ['character','environment','object','sound']}, description: text(),
});
export const sceneSchema = record({
  title: text(100), beat: text(64), description: text(600), characters: text(), environment: text(),
  camera: text(), animation: text(), audio: text(), narration: text(), durationFrames: integer(1),
  palette: {...array({type: 'string', pattern: '^#[0-9A-Fa-f]{6}$'}, 6), minItems: 3, uniqueItems: true},
  assets: array(assetSchema, 8),
});
export const storyboardSchema = record({brief: briefSchema, scenes: array(sceneSchema, 8)});
export const timelineSchema = record({
  fps: {const: 30}, totalFrames: integer(1),
  clips: array(record({position: integer(0, 7), startFrame: integer(0), frameCount: integer(1)}), 8),
});
const usageSchema = record({
  provider: {enum: ['fixture', 'ollama']}, model: text(120),
  inputTokens: integer(0, 10000000), outputTokens: integer(0, 10000000),
  costUSD: {type: 'number', minimum: 0}, elapsedMs: integer(0, 600000),
});
const ajv = new Ajv({strict: true});
export const isInstruction = ajv.compile<Instruction>(instructionSchema);
export const isStoryboard = ajv.compile<Storyboard>(storyboardSchema);
const valid = ajv.compile<Specification>(record({
  schemaVersion: {const: 1}, instruction: instructionSchema, storyboard: storyboardSchema,
  timeline: timelineSchema, usage: usageSchema,
}));

// Only this code supplies positions and offsets. A model cannot insert gaps or overlaps.
export function timelineFor(board: Storyboard): Timeline {
  let totalFrames = 0;
  const clips = board.scenes.map(({durationFrames}, position) => {
    const startFrame = totalFrames;
    totalFrames += durationFrames;
    return {position, startFrame, frameCount: durationFrames};
  });
  return {fps: 30, totalFrames, clips};
}

export function assertSpecification(value: unknown): asserts value is Specification {
  if (!valid(value)) throw new Error('Invalid creative specification.');
  const expected = timelineFor(value.storyboard);
  if (value.timeline.totalFrames !== expected.totalFrames || value.timeline.clips.length !== expected.clips.length ||
    value.timeline.clips.some((clip, i) => clip.position !== i || clip.startFrame !== expected.clips[i].startFrame ||
      clip.frameCount !== expected.clips[i].frameCount)) throw new Error('Inconsistent scene timing.');
}
