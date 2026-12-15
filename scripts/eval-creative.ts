import assert from 'node:assert/strict';
import {mkdir, writeFile} from 'node:fs/promises';
import {examples} from '../shared/creative.ts';
import {fixture, plan} from '../server/creative/planner.ts';

const cases = [
  ['Educational',450,'children','playful','#438CC7',/evaporation/i,/cloud/i],
  ['Emotional',720,'families','tender','#EEAE52',/memory/i,/piano/i],
  ['Commercial',360,'commuters','bold','#643A24',/pour/i,/espresso/i],
  ['Technical',540,'engineering students','precise','#41D5E6',/rotation/i,/rotor/i],
] as const;
await mkdir('.local/stage-05', {recursive:true});
for (const [label, frames, audience, tone, accent, arc, keyword] of cases) {
  const spec = await plan({prompt: examples[label], source: 'text'}, fixture);
  const {storyboard: {brief, scenes}, timeline, usage} = spec;
  assert.equal(usage.provider, 'fixture');
  assert.equal(timeline.totalFrames, frames);
  assert.equal(brief.audience.toLowerCase(), audience);
  assert.equal(brief.tone.toLowerCase(), tone);
  assert.match(brief.narrative, arc);
  assert.equal(scenes.length, 3);
  assert.match(scenes.map(s => s.description + ' ' + s.audio).join(' '), keyword);
  for (const scene of scenes) {
    assert.ok(scene.palette.includes(accent));
    if (label === 'Commercial') assert.equal(scene.narration, 'None');
    if (label === 'Technical') {
      assert.match(scene.camera,/orbit/i);
      assert.match(scene.audio,/no music/i);
    }
  }
  await writeFile('.local/stage-05/' + label + '.json', JSON.stringify(spec, null, 2) + '\n');
  console.log(JSON.stringify({label, validated: true, ...usage, title: brief.title, frames,
    scenes: scenes.map(s => s.title), starts: timeline.clips.map(c => c.startFrame)}));
}
console.log('PASS 4 development fixtures. No language model invoked. JSON in .local/stage-05.');
