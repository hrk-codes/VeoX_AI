import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {examples} from '../shared/creative.ts';
import {fixture, localPlanner, plan} from '../server/creative/planner.ts';
import {fixtureBoard} from '../server/creative/fixture.ts';
import {assertSpecification} from '../server/creative/schema.ts';
import {windowsSpeech} from '../server/creative/speech.ts';

const input = {prompt: examples.Educational, source: 'text'} as const;

test('custom request preserves frame totals and adjusts timing, subject, style, color and sound', async () => {
  const spec = await plan({source:'voice',prompt:
    'A calm 10.5-second claymation about a fox in four scenes. Overhead, #345678, silent.'}, fixture);
  assert.equal(spec.storyboard.scenes.length, 4);
  assert.equal(spec.timeline.totalFrames,315);
  assert.match(spec.storyboard.brief.title,/fox/);
  assert.equal(spec.storyboard.brief.style,'claymation');
  assert.equal(spec.storyboard.brief.tone,'calm');
  let end = 0;
  for (const clip of spec.timeline.clips) {
    assert.equal(clip.startFrame, end);
    end += clip.frameCount;
    const scene = spec.storyboard.scenes[clip.position];
    assert.equal(scene.audio,'Silence');
    assert.equal(scene.narration,'None');
    assert.ok(scene.palette.includes('#345678'));
    assert.equal(scene.camera,'Overhead');
    assert.ok(!scene.assets.some(a => a.kind === 'sound'));
  }
  assert.equal(end,315);
});

test('incorrect timeline, malformed colors, missing assets, extra fields and untrusted usage fail validation', async () => {
  const original = await plan(input,fixture);
  for (const damage of [
    (s: typeof original) => {s.timeline.clips[1].startFrame++;},
    (s: typeof original) => {s.storyboard.scenes[0].palette[1] = 'url(missing)';},
    (s: typeof original) => {s.storyboard.scenes[0].assets = [];},
    (s: typeof original) => {Object.assign(s.storyboard.brief, {script: 'alert()'});},
    (s: typeof original) => {s.usage.inputTokens = -1;},
  ]) {
    const copy = structuredClone(original);
    damage(copy);
    assert.throws(() => assertSpecification(copy));
  }
});

test('local adapter contract reads supplied token counters and fails closed on malformed model output', async () => {
  const board = fixtureBoard(input.prompt);
  const adapter = localPlanner('mock-local', async (url, request) => {
    assert.equal(url,'http://127.0.0.1:11434/api/chat');
    const body = JSON.parse(String(request?.body));
    assert.equal(body.format.additionalProperties, false);
    assert.equal(body.messages[1].content,input.prompt);
    return Response.json({done:true, message:{content: JSON.stringify(board)}, prompt_eval_count: 42, eval_count: 105});
  });
  const result = await plan(input,adapter);
  assert.equal(result.usage.inputTokens,42);
  assert.equal(result.usage.outputTokens,105);
  board.scenes[0].durationFrames++;
  await assert.rejects(plan(input,adapter), /Timing/);
  board.scenes[0].durationFrames = -1;
  await assert.rejects(plan(input,adapter), /Invalid storyboard/);
  await assert.rejects(plan(input,localPlanner('offline', async () => new Response('',{status:503}))),/unavailable/);
  assert.throws(() => localPlanner('example:cloud'));
});

test('duration and scene count limits are enforced before model use', async () => {
  for (const prompt of ['0 seconds','11 minutes','9 scenes','0 scenes','   ']) {
    await assert.rejects(plan({prompt,source:'text'},fixture));
  }
});

test('installed Windows Speech recognizes a synthetic English instruction without a microphone',
  {skip:process.platform !== 'win32', timeout: 50000}, async () => {
    const audio = execFileSync('powershell.exe',['-NoProfile','-Command',`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,16,1)
$audio = New-Object System.IO.MemoryStream
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SetOutputToAudioStream($audio,$format)
$s.Speak("Create a video about the water cycle for children.")
$s.SetOutputToNull()
$audio.WriteTo([Console]::OpenStandardOutput())
$s.Dispose()`], {windowsHide:true});
    const text = await windowsSpeech.transcribe(audio);
    assert.match(text,/water cycle/i);
    console.log('Windows Speech, synthetic input:',text);
  });
