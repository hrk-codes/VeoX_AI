import {memo, useEffect, useRef, useState} from 'react';
import {Icon} from './Icon.tsx';
import {pad} from './studio.ts';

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

export function Assistant({index, draft, change, voice}: {
  index: number; draft: Draft; change: (value: Draft) => void; voice: () => void;
}) {
  const prompt = useRef<HTMLTextAreaElement>(null);
  const saved = draft.text === draft.saved && !!draft.saved;
  return <div className="assistant">
    <div className="suggestions">
      <Wave/>
      <h3>Creative assistant</h3>
      <p>Draft directions for this scene. AI generation arrives in Stage 05.</p>
      {suggestions.map(([icon, label, text]) =>
        <button key={icon} onClick={() => {
          change({...draft, text: draft.text ? draft.text.trimEnd() + '\n' + text : text});
          prompt.current?.focus();
        }}><Icon name={icon} size={16}/>{label}<Icon name="arrow" size={14}/></button>)}
    </div>
    <div className="composer">
      <textarea ref={prompt} aria-label="Scene prompt" placeholder="Describe your changes…" value={draft.text}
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

// Keep recordings in the open dialog. Never upload media or request permission on page load.
export function Voice() {
  const recorder = useRef<MediaRecorder | null>(null);
  const alive = useRef(true);
  const [state, setState] = useState<'idle' | 'waiting' | 'recording' | 'error'>('idle');
  const [url, setUrl] = useState('');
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
    <p>Record up to 60 seconds and listen here. Closing this dialog discards the recording. Transcription is planned for Stage 05.</p>
    {state === 'error' && <p role="alert">Recording unavailable. Check your microphone and browser permission.</p>}
    {url && <audio aria-label="Voice draft" controls src={url}/>}
    <div className="modal-actions">
      {url && <button className="button" onClick={() => setUrl('')}>Discard</button>}
      {state === 'recording' ? <button className="button danger" onClick={() => recorder.current?.stop()}>Stop recording</button> :
        <button className="button primary" disabled={state === 'waiting'} onClick={record}><Icon name="mic"/>
          {state === 'waiting' ? 'Waiting for permission…' : url ? 'Record again' : 'Start recording'}</button>}
    </div>
  </>;
}
