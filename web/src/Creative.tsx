import {useEffect, useState} from 'react';
import {examples} from '../../shared/creative.ts';
import type {Instruction, Specification, Usage} from '../../shared/creative.ts';
import {api} from './api.ts';
import {Icon} from './Icon.tsx';
import {pad, time} from './studio.ts';

export const providerLabel = (usage: Pick<Usage, 'provider' | 'model'>) =>
  usage.provider === 'fixture' ? 'Development fixture' : 'Local · ' + usage.model;

export function UsageLine({usage}: {usage: Usage}) {
  return <p className="usage">{providerLabel(usage)} · {usage.inputTokens} in / {usage.outputTokens} out tokens
    {' · $'}{usage.costUSD.toFixed(2)} · {usage.elapsedMs} ms</p>;
}

export function PromptForm({initial, busy, submit, error, voice}: {
  initial: Instruction; busy: boolean; submit: (input: Instruction, requestId?:string) => void; error: string; voice: () => void;
}) {
  const [input, update] = useState(initial);
  const [requestId, authorize] = useState<string>();
  function setInput(value:Instruction) {
    update(value);
    authorize(undefined);
  }
  const [provider, setProvider] = useState<Awaited<ReturnType<typeof api.creative>>>();
  const [offline, setOffline] = useState(false);
  useEffect(() => { api.creative().then(setProvider).catch(() => setOffline(true)); }, []);
  return <form className="prompt-form" onSubmit={event => {
    event.preventDefault();
    if (input.prompt.trim() && !busy && provider) submit({...input, prompt: input.prompt.trim()},requestId);
  }}>
    {offline ? <p role="alert">Planner unavailable. Restart the API after running npm.cmd run db:migrate.</p> :
      provider && <p><b>{providerLabel(provider)}</b> · {provider.provider === 'fixture' ?
        'Uses local examples and rules. No language model is running.' : 'Uses the configured local model.'}</p>}
    {input.source === 'text' ? <div className="examples">
      {Object.entries(examples).map(([label, prompt]) => <button type="button" key={label} disabled={busy}
        aria-pressed={prompt === input.prompt} onClick={() => setInput({prompt,source: 'text'})}>{label}</button>)}
    </div> : <p>{input.source === 'sample-transcript' ? 'Sample transcript · Development fixture' : 'Windows Speech · English US'}
      {' · '}Correct the words below. Only the submitted text will be saved.</p>}
    <label>{input.source === 'text' ? 'Video direction' : 'Review transcript'}
      <textarea autoFocus required maxLength={1600} disabled={busy} value={input.prompt}
        placeholder="Describe your subject, audience, style, timing and sound…"
        onChange={event => setInput({...input,prompt:event.target.value})}/>
    </label>
    <p>Creates a separate project. Allow 1–8 scenes and up to 600 seconds.</p>
    <label className="permit"><input type="checkbox" checked={!!requestId} disabled={busy}
      onChange={e=>authorize(e.target.checked ? crypto.randomUUID() : undefined)}/>
      <span>Produce automatically · $0 external limit<small>Allow local scene motion and silent MP4 export for this storyboard without further review.</small></span>
    </label>
    {error && <p role="alert">{error}</p>}
    <div className="modal-actions">
      <button type="button" className="button" disabled={busy} onClick={voice}><Icon name="mic"/>Voice</button>
      <button className="button primary" disabled={!provider || !input.prompt.trim() || busy}><Icon name="spark"/>
        {busy ? 'Planning…' : requestId ? 'Create video' : 'Create storyboard'}</button>
    </div>
  </form>;
}

export function Colors({colors}: {colors: string[]}) {
  return <span className="bands" aria-label={colors.join(', ')}>{colors.map(c => <i key={c} style={{backgroundColor: c}} title={c}/>)}</span>;
}

export function Brief({spec}: {spec: Specification}) {
  const {instruction,storyboard: {brief, scenes},timeline,usage} = spec;
  return <article className="brief">
    <UsageLine usage={usage}/>
    <h3>{brief.title}</h3>
    <p>{brief.intent}</p>
    <h4>Submitted direction · {instruction.source}</h4><p>{instruction.prompt}</p>
    <h4>Audience · Tone · Style</h4><p>{brief.audience} · {brief.tone} · {brief.style}</p>
    <h4>Narrative · {timeline.totalFrames} frames at {timeline.fps} fps</h4><p>{brief.narrative}</p>
    {scenes.map((scene, i) => <section key={i}>
      <Colors colors={scene.palette}/>
      <h3>{pad(i+1)} · {scene.title}</h3>
      <small>{scene.beat} · {time(timeline.clips[i].startFrame,30)} · {scene.durationFrames} frames</small>
      <p>{scene.description}</p>
      <p><b>Cast</b> · {scene.characters}<br/><b>Setting</b> · {scene.environment}</p>
      <p><b>Camera</b> · {scene.camera}<br/><b>Motion</b> · {scene.animation}</p>
      <p><b>Audio</b> · {scene.audio}<br/><b>Narration</b> · {scene.narration}</p>
      <p><b>Required assets</b> · {scene.assets.map(a => a.description).join(' · ')}</p>
    </section>)}
  </article>;
}
