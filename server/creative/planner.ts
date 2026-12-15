import type {Instruction, Specification, Usage} from '../../shared/creative.ts';
import {fixtureBoard, requestedTiming} from './fixture.ts';
import {assertSpecification, isInstruction, isStoryboard, storyboardSchema, timelineFor} from './schema.ts';

type Result = {board: unknown; inputTokens: number; outputTokens: number};
export interface Planner {
  provider: Usage['provider'];
  model: string;
  generate(prompt: string): Promise<Result>;
}

export const fixture: Planner = {
  provider: 'fixture', model: 'development-fixture-v1',
  async generate(prompt) { return {board: fixtureBoard(prompt), inputTokens: 0, outputTokens: 0}; },
};

export function localPlanner(model: string, send = fetch): Planner {
  if (!/^[a-zA-Z0-9_.:/-]{1,120}$/.test(model) || /cloud/i.test(model)) {
    throw new Error('VEOX_LOCAL_MODEL must name an installed offline model.');
  }
  return {
    provider: 'ollama', model,
    async generate(prompt) {
      const {frames, scenes} = requestedTiming(prompt);
      const system = [
        'Plan a video. Return JSON only. Follow the supplied schema. Keep scene instructions specific and filmable.',
        'Respect the requested subject, audience, style, camera, characters, sound and exclusions.',
        'Use 3–6 unique hex colors per scene. List required assets. For silent sequences use None for narration.',
        'Write ' + (scenes ?? 3) + ' scenes at 30 fps. Integer durationFrames must sum to ' + (frames ?? 450) + '.',
      ].join(' ');
      const response = await send('http://127.0.0.1:11434/api/chat', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(90000),
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({model, stream: false, format: storyboardSchema, options: {temperature: 0.2, num_predict: 6000},
          messages: [{role: 'system', content: system}, {role: 'user', content: prompt}]}),
      });
      if (!response.ok) throw new Error('Local model unavailable.');
      const data = await response.json();
      if (!data.done || data.done_reason === 'length') throw new Error('Incomplete response.');
      return {board: JSON.parse(data.message.content), inputTokens: data.prompt_eval_count, outputTokens: data.eval_count};
    },
  };
}

export async function plan(instruction: Instruction, adapter: Planner): Promise<Specification> {
  if (!isInstruction(instruction)) throw new Error('Invalid instruction.');
  const timing = requestedTiming(instruction.prompt);
  const start = performance.now();
  const {board, inputTokens, outputTokens} = await adapter.generate(instruction.prompt);
  if (!isStoryboard(board)) throw new Error('Invalid storyboard.');
  const timeline = timelineFor(board);
  if ((timing.frames && timing.frames !== timeline.totalFrames) ||
    (timing.scenes && timing.scenes !== timeline.clips.length)) throw new Error('Timing differs from the request.');
  const usage = {provider: adapter.provider, model: adapter.model, inputTokens, outputTokens,
    costUSD: 0, elapsedMs: Math.round(performance.now() - start)};
  const spec = {schemaVersion: 1, instruction, storyboard: board, timeline, usage};
  assertSpecification(spec);
  return spec;
}
