import {memo, useEffect, useRef, useState} from 'react';
import {Icon} from './Icon.tsx';
import {pad} from './studio.ts';
import {api} from './api.ts';
import {examples} from '../../shared/creative.ts';
import type {Instruction} from '../../shared/creative.ts';

const Wave = memo(function Wave() {
  return <svg className="wave" viewBox="0 0 240 72" aria-hidden="true">
    <defs><linearGradient id="ink"><stop stopColor="#64e6cf" stopOpacity="0"/>
      <stop offset=".28" stopColor="#64e6cf"/><stop offset=".62" stopColor="#79ece2"/>
      <stop offset="1" stopColor="#668ffa" stopOpacity="0"/></linearGradient></defs>
    {Array.from({length: 28}, (_, i) => <path key={i} stroke="url(#ink)" fill="none" strokeWidth=".84"
      opacity={.4 + .46 * i / 28} d={`M0 37 C53 ${16+i*1.4} 58 ${85-i*4} 98 ${40-i*.85}
      S138 ${-14+i*4} 166 ${34+i*.32} S215 ${21+i} 240 36`}/>)}
  </svg>;
});

const suggestions = [
  ['text', 'Rewrite the title', 'Rewrite the title to feel '],
  ['palette', 'Explore a color palette', 'Explore a color palette inspired by '],
  ['motion', 'Adjust the pacing', 'Adjust the pacing so that '],
] as const;

export type Draft = {text: string; saved: string};

export function Assistant({index, draft, change, voice, plan}: {
  index: number; draft: Draft; change: (value: Draft) => void; voice: () => void;
  plan: (text: string) => void;
}) {
  const prompt = useRef<HTMLTextAreaElement>(null);
  const saved = draft.text === draft.saved && !!draft.saved;
  return <div className="assistant">
    <div className="suggestions">
      <Wave/>
      <h3>Creative assistant</h3>
      <p>Turn a prompt into a new storyboard or save a scene note.</p>
      <button className="new-board" onClick={() => plan(draft.text)}><Icon name="spark" size={16}/>New storyboard<Icon name="arrow" size={14}/></button>
      {suggestions.map(([icon, label, text]) =>
        <button key={icon} onClick={() => {
          change({...draft, text: draft.text ? draft.text.trimEnd() + '\n' + text : text});
          prompt.current?.focus();
        }}><Icon name={icon} size={16}/>{label}<Icon name="arrow" size={14}/></button>)}
    </div>
    <div className="composer">
      <textarea ref={prompt} aria-label="Scene prompt" placeholder="Describe a video or scene…" value={draft.text}
        onChange={e => change({...draft, text: e.target.value})}/>
      <div className="row">
        <button title="Record a voice prompt" aria-label="Record a voice prompt" onClick={voice}><Icon name="mic"/></button>
        <small aria-live="polite">{saved ? 'Saved in tab' : 'Scene ' + pad(index + 1)}</small>
        {draft.saved && !saved && <button title="Restore draft" aria-label="Restore draft"
          onClick={() => change({...draft, text: draft.saved})}><Icon name="repeat" size={15}/></button>}
        <button className="save" disabled={saved || !draft.text.trim()} aria-label="Save draft"
          title="Save draft for this session" onClick={() => change({...draft, saved: draft.text})}>
          <Icon name={saved ? 'check' : 'save'} size={17}/></button>
      </div>
    </div>
  </div>;
}

// Audio stays in the dialog until the user explicitly requests loopback transcription.
export function Voice({review}: {review: (input: Instruction) => void}) {
  const recorder = useRef<MediaRecorder | null>(null);
  const alive = useRef(true);
  const [state, setState] = useState<'idle' | 'waiting' | 'recording' | 'error'>('idle');
  const [url, setUrl] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [problem, setProblem] = useState('');
  async function transcribe() {
    setProblem('');
    setWaiting(true);
    try {
      const result = await api.transcribe(url);
      if (alive.current) review({prompt: result.text, source: 'voice'});
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Transcription failed. Try again.');
    } finally { setWaiting(false); }
  }
  useEffect(() => () => {
    alive.current = false;
    recorder.current?.stream.getTracks().forEach(track => track.stop());
  }, []);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => {
    if (state !== 'recording') return;
    const timer = setTimeout(() => recorder.current?.stop(), 60000);
    return () => clearTimeout(timer);
  }, [state]);
  async function record() {
    setProblem('');
    setState('waiting');
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({audio: true});
      const stop = () => stream!.getTracks().forEach(track => track.stop());
      if (!alive.current) return stop();
      const mic = new MediaRecorder(stream);
      recorder.current = mic;
      const parts: Blob[] = [];
      mic.ondataavailable = event => parts.push(event.data);
      mic.onerror = () => { stop(); setState('error'); };
      mic.onstop = () => {
        stop();
        if (!alive.current) return;
        const blob = new Blob(parts, {type: mic.mimeType});
        if (blob.size) setUrl(URL.createObjectURL(blob));
        setState(blob.size ? 'idle' : 'error');
      };
      mic.start();
      setState('recording');
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      setState('error');
    }
  }
  return <>
    <p>Record up to 60 seconds. Transcribe sends audio to Windows Speech (English US) on this computer. Review the words before saving. Closing discards the audio.</p>
    {state === 'error' && <p role="alert">Recording unavailable. Check your microphone and browser permission.</p>}
    {url && <audio aria-label="Voice draft" controls src={url}/>}
    {problem && <p role="alert">{problem}</p>}
    <div className="modal-actions">
      {url && <button className="button" disabled={waiting} onClick={() => { setUrl(''); setProblem(''); }}>Discard</button>}
      {state === 'recording' ? <button className="button danger" onClick={() => recorder.current?.stop()}>Stop recording</button> :
        <button className={url ? 'button' : 'button primary'} disabled={state === 'waiting' || waiting} onClick={record}><Icon name="mic"/>
          {state === 'waiting' ? 'Waiting for permission…' : url ? 'Record again' : 'Start recording'}</button>}
      {url && <button className="button primary" disabled={waiting} onClick={transcribe}>{waiting ? 'Listening…' : 'Transcribe'}</button>}
    </div>
    {state !== 'recording' && !waiting && <button className="choice" onClick={() =>
      review({prompt: examples.Educational, source: 'sample-transcript'})}>Try a sample transcript <small>Development fixture</small></button>}
  </>;
}
