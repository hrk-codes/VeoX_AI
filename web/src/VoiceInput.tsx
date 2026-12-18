import {useEffect,useRef,useState} from 'react';
import {Icon} from './Icon.tsx';

type Props = {
  ready:()=>boolean;
  workspace:string;
  disabled:boolean;
  append:(text:string)=>void;
  report:(error:string)=>void;
};

export function VoiceInput({ready,workspace,disabled,append,report}:Props) {
  const recorder=useRef<MediaRecorder|null>(null);
  const lifetime=useRef<AbortController|null>(null);
  const [state,setState]=useState<'idle'|'requesting'|'listening'|'transcribing'>('idle');
  useEffect(()=>{
    const controller=new AbortController();
    lifetime.current=controller;
    return ()=>{
      controller.abort();
      recorder.current?.stream.getTracks().forEach(t=>t.stop());
    };
  },[]);
  async function start(){
    if(state==='listening'){
      recorder.current?.stop();
      return;
    }
    if(!ready())return;
    const signal=lifetime.current!.signal;
    setState('requesting');
    let stream:MediaStream|undefined;
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(signal.aborted){stream.getTracks().forEach(t=>t.stop());return;}
      const mic=new MediaRecorder(stream);
      recorder.current=mic;
      const parts:Blob[]=[];
      mic.ondataavailable=e=>parts.push(e.data);
      mic.onstop=async()=>{
        window.clearTimeout(timer);
        mic.stream.getTracks().forEach(t=>t.stop());
        if(signal.aborted)return;
        setState('transcribing');
        try{
          const response=await fetch('/api/director/transcribe',{
            method:'POST',headers:{'X-VeoX-Request':'1','X-VeoX-Workspace':workspace,
              'Content-Type':'application/octet-stream','X-Audio-Format':mic.mimeType.split(';')[0]},
            body:new Blob(parts),signal,
          });
          const data=await response.json();
          if(!response.ok||!data.text)throw new Error(data.error||'No speech recognized. Please try again.');
          append(data.text);
        }catch(e){if(!signal.aborted)report((e as Error).message);}
        finally{if(!signal.aborted)setState('idle');}
      };
      mic.start();
      const timer=window.setTimeout(()=>{if(mic.state==='recording')mic.stop();},60000);
      setState('listening');
    }catch{
      stream?.getTracks().forEach(t=>t.stop());
      report('Microphone unavailable. Check browser permissions or type a message.');
      setState('idle');
    }
  }
  const label=state==='listening'?'Stop and transcribe':state==='transcribing'?'Transcribing…':'Voice input';
  return <button type="button" className="vx-mic" title={label} aria-label={label}
    disabled={state==='transcribing'||state==='requesting'||(disabled&&state!=='listening')} onClick={start}>
    <Icon name="mic" size={21}/>{state!=='idle'&&label}
  </button>;
}
