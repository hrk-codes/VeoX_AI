import {useEffect,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import type {Appearance,Setup,Shot} from '../../shared/director.ts';
import {Icon} from './Icon.tsx';
import {request} from './api.ts';

export function Popup({title,close,children}:{title:string;close:()=>void;children:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const dialog=ref.current!;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return <dialog className="vx-popup" ref={ref} onCancel={close} aria-label={title}>
    <div className="row"><h2>{title}</h2>
      <button aria-label="Close" onClick={close}><Icon name="close"/></button>
    </div>
    {children}
  </dialog>;
}

export function Connections({setup,workspace,update}:{setup?:Setup;workspace:string;update:(s:Setup)=>void}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [confirmed,confirmFree]=useState(false);
  if(setup?.preview)return <>
    <p>{setup.preview==='gemini'?'Gemini is configured for storyboards and voice input.':
      'Send a prompt to try a four-second animation with captions. The local template needs no API keys.'}</p>
    <p>For Gemini storyboards, add <code>GEMINI_API_KEY</code> and <code>VEOX_PREVIEW_GEMINI_FREE=1</code> in the local <code>.env</code> file and restart VeoX.</p>
    <a href="https://aistudio.google.com/api-keys" target="_blank" rel="noopener noreferrer">Get a Gemini API key</a>
  </>;
  return <>
    <p>{setup?.cartoon?'This studio runs on your computer with free services. Keys stay in the .env file. Prompts go to Gemini, drawings to Cloudflare, and the opening picture of a shot to the free video model. Keep billing off.':setup?.available?'Connect the services for this workspace. Enter keys only in the secure fields below.':'This workspace needs cloud access to create a video.'}</p>
    {setup?.pilot&&<>
      <p>Use a Gemini key for planning, speech and voice input. For images, enter your Cloudflare account ID and Workers AI token as ID:token. Music uses a Freesound API key.</p>
      <label className="vx-confirm"><input type="checkbox" checked={confirmed} onChange={e=>confirmFree(e.target.checked)}/>
        I’ve checked that billing is off and will only use Freesound for private, noncommercial tests.</label>
    </>}
    {setup?.available&&!setup.pilot&&!setup.cartoon&&<p>One Gemini key covers planning, speech, voice input and Lyria. Enter Cloudflare as account ID:token. Saved keys are encrypted. Providers may charge for generation and transcription.</p>}
    {(!setup||setup.message)&&<p className="vx-note">{setup?.message??'Checking the studio API…'}</p>}
    {setup?.video&&<div className="vx-connection"><div className="row"><strong>video model</strong><small>{setup.video}</small></div></div>}
    {setup?.connections.map(c=><div className="vx-connection" key={c.service}>
      <div className="row"><strong>{c.service}</strong>
        <small>{c.provider} · {c.connected?'Configured':'Setup required'}</small></div>
      {c.acceptsKey&&<form onSubmit={async e=>{
        e.preventDefault();
        const form=e.currentTarget;
        const key=String(new FormData(form).get('key')).trim();
        const remove=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='remove';
        if((!remove&&!key)||busy)return;
        form.reset();
        setBusy(true);
        setError('');
        try{
          update(await request<Setup>('/director/connections',{method:'POST',
            headers:{'Content-Type':'application/json','X-VeoX-Request':'1','X-VeoX-Workspace':workspace},
            body:JSON.stringify({service:c.service,key:remove?'':key,freeConfirmed:confirmed})}));
        }catch(e){setError((e as Error).message);}
        finally{setBusy(false);}
      }}>
        <input type="password" name="key" required autoComplete="off" aria-label={c.service+' API key'}
          maxLength={4096} placeholder={c.connected?'Replacement key':'API key'}/>
        <button className="button" disabled={busy||!!setup.pilot&&!confirmed}>{c.connected?'Replace':'Connect'}</button>
        {c.connected&&<button className="button" value="remove" formNoValidate disabled={busy}>Remove</button>}
      </form>}
    </div>)}
    {error&&<p role="alert">{error}</p>}
  </>;
}

export function SceneEditor({scene,save,busy}:{scene:Shot;save:(value:Appearance)=>void;busy:boolean}){
  const [draft,change]=useState(scene.appearance);
  return <form className="vx-edit" onSubmit={e=>{e.preventDefault();save(draft);}}>
    <p>{scene.title} · Adjustments create a new draft. Choose Export when ready.</p>
    <label>On-screen text<input value={draft.text} maxLength={120} onChange={e=>change({...draft,text:e.target.value})}/></label>
    <label>Text color<input type="color" value={draft.color} onChange={e=>change({...draft,color:e.target.value})}/></label>
    {(['x','y','camera'] as const).map(key=>{
      const camera=key==='camera';
      if(camera&&draft.camera===undefined)return null;
      return <label key={key}>{camera?'Camera angle':key==='x'?'Horizontal position':'Vertical position'} · {draft[key]}{camera?'°':'%'}
        <input type="range" min={camera?-180:0} max={camera?180:100} value={draft[key]}
          onChange={e=>change({...draft,[key]:Number(e.target.value)})}/>
      </label>;
    })}
    <button className="button primary" disabled={busy}>Save revision</button>
  </form>;
}
