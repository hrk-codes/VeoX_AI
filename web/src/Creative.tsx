import {useEffect, useRef, useState} from 'react';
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
  initial: Instruction; busy: boolean; submit: (input: Instruction) => void; error: string; voice: () => void;
}) {
  const [input, setInput] = useState(initial);
  const [provider, setProvider] = useState<Awaited<ReturnType<typeof api.creative>>>();
  const [offline, setOffline] = useState(false);
  useEffect(() => { api.creative().then(setProvider).catch(() => setOffline(true)); }, []);
  return <form className="prompt-form" onSubmit={event => {
    event.preventDefault();
    if (input.prompt.trim() && !busy && provider) submit({...input, prompt: input.prompt.trim()});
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
    <p>Creates a separate project. Allow 1–8 scenes and up to 600 seconds. No video will render.</p>
    {error && <p role="alert">{error}</p>}
    <div className="modal-actions">
      <button type="button" className="button" disabled={busy} onClick={voice}><Icon name="mic"/>Voice</button>
      <button className="button primary" disabled={!provider || !input.prompt.trim() || busy}><Icon name="spark"/>
        {busy ? 'Planning…' : 'Create storyboard'}</button>
    </div>
  </form>;
}

export function Colors({colors}: {colors: string[]}) {
  return <span className="bands" aria-label={colors.join(', ')}>{colors.map(c => <i key={c} style={{backgroundColor: c}} title={c}/>)}</span>;
}

export function Board({spec, active, seek, details}: {
  spec: Specification; active: number; seek: (target: number) => void; details: () => void;
}) {
  const {storyboard: {brief, scenes}, timeline, usage} = spec;
  const beats = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const current = beats.current?.children[active] as HTMLElement;
    const panel = current.closest('.screen')!;
    const rect = current.getBoundingClientRect();
    const bounds = panel.getBoundingClientRect();
    if (rect.bottom > bounds.bottom) panel.scrollTop += rect.bottom - bounds.bottom + 8;
    else if (rect.top < bounds.top) panel.scrollTop = active === 0 ? 0 : panel.scrollTop + rect.top - bounds.top - 8;
  }, [active]);
  return <article className="board" aria-label="Storyboard plan">
    <div className="row">
      <small>{providerLabel(usage)}</small>
      <button onClick={details}>Creative brief <Icon name="arrow" size={13}/></button>
    </div>
    <h1>{brief.title}</h1>
    <p>{brief.style} · {brief.tone} · {brief.audience}</p>
    <div className="beats" ref={beats}>{scenes.map((s, i) => {
      const clip = timeline.clips[i];
      return <button key={i} aria-pressed={active === i} onClick={() => seek(clip.startFrame)}>
        <span className="ordinal">{pad(i+1)}</span>
        <span className="beat-copy"><strong>{s.title}</strong><span>{s.description}</span></span>
        <span className="beat-meta">{Number((s.durationFrames/30).toFixed(2))} s<Colors colors={s.palette}/></span>
      </button>;
    })}</div>
    <p className="arc">{brief.narrative}</p>
  </article>;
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
