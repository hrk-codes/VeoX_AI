import {useEffect,useRef,useState} from 'react';
import {defaultTrack,maximumRequests,usesCloud} from '../../shared/media.ts';
import type {Availability,Track,Source} from '../../shared/media.ts';
import {request} from './api.ts';
import './soundtrack.css';

type Props={source:Source;lines:string[];frames:number[];disabled?:boolean;lock?:(busy:boolean)=>void};
type Output={video:string;vtt?:string;report:string;summary:string;source:string};

export function Soundtrack({source,lines,frames,disabled,lock}:Props){
  const [open,expand]=useState(false);
  const [track,setTrack]=useState(()=>defaultTrack(lines));
  const [ready,configure]=useState<Availability>();
  const [output,show]=useState<Output>();
  const [error,fail]=useState('');
  const [busy,working]=useState(false);
  const controller=useRef<AbortController|undefined>(undefined);
  const key=JSON.stringify(source);
  const [confirmed,confirm]=useState('');
  const cloud=usesCloud(track);
  const remoteImages=!!track.artwork.trim();
  const total=frames.reduce((a,b)=>a+b,0)/30+(remoteImages?3:0)+(track.edit.trim()?3:0);
  const allowed=!!ready&&(track.voice==='none'||ready[track.voice])&&(!remoteImages||ready.cloudflare)&&
    (!cloud||confirmed===key)&&(!track.edit.trim()||remoteImages);
  useEffect(()=>{
    if(open)request<Availability>('/media/providers').then(configure).catch(()=>fail('Restart the Stage 10 API and reopen this panel.'));
  },[open]);
  useEffect(()=>()=>{controller.current?.abort()},[]);
  useEffect(()=>()=>{if(output){URL.revokeObjectURL(output.video);if(output.vtt)URL.revokeObjectURL(output.vtt)}},[output]);
  function change(patch:Partial<Track>){
    setTrack(old=>({...old,...patch}));confirm('');show(undefined);fail('');
  }
  async function render(){
    if(!allowed||busy)return;
    const abort=new AbortController();controller.current=abort;
    working(true);lock?.(true);fail('');show(undefined);confirm('');
    try{
      const response=await fetch('/api/media/mix',{method:'POST',signal:abort.signal,
        headers:{'Content-Type':'application/json','X-VeoX-Request':'1'},
        body:JSON.stringify({source,track:{...track,freeOnly:cloud&&confirmed===key}})});
      if(!response.ok)throw new Error((await response.json()).error);
      const data=await response.formData();
      const file=data.get('video'),vtt=data.get('captions');
      if(!(file instanceof Blob)||file.type!=='video/mp4')throw new Error('Missing mixed video.');
      const report=JSON.parse(String(data.get('report')));
      if(abort.signal.aborted)return;
      show({source:key,video:URL.createObjectURL(file),report:JSON.stringify(report,null,2),
        vtt:vtt?URL.createObjectURL(new Blob([vtt],{type:'text/vtt'})):undefined,
        summary:report.cues.length+' voice cues · '+report.externalRequests+' external requests · '+
          (report.externalRequests?'$0 estimated on free plans. Verify actual billing.':'$0 external cost')});
    }catch(e){fail(abort.signal.aborted?'Mix cancelled. Previously sent requests may count toward quota.':(e as Error).message);}
    finally{working(false);lock?.(false);controller.current=undefined;}
  }
  return <div className="soundtrack">
    <button className="mix-toggle" disabled={busy||disabled} aria-expanded={open} onClick={()=>expand(!open)}>
      <span>Soundtrack &amp; AI visuals</span><span>{open?'−':'+'}</span>
    </button>
    {open&&<>
      <fieldset disabled={busy||disabled}>
        <div className="mix-grid">
          <div>
            <h3>Narration</h3>
            <label>Voice<select value={track.voice} onChange={e=>change({voice:e.target.value as Track['voice']})}>
              <option value="windows">Windows · Zira · local test</option>
              <option value="gemini">Gemini Flash-Lite · Kore {ready&&!ready.gemini?'· key missing':''}</option>
              <option value="none">No voice</option>
            </select></label>
            {track.voice!=='none'&&track.lines.map((line,i)=><label key={i}>Scene {i+1} · {+(frames[i]/30).toFixed(2)} s
              <input aria-label={'Narration '+(i+1)} value={line} maxLength={180} placeholder="Leave blank for silence"
                onChange={e=>change({lines:track.lines.map((s,j)=>j===i?e.target.value:s)})}/>
            </label>)}
          </div>
          <div>
            <h3>Picture &amp; mix</h3>
            <label>Cloudflare · opening image (+3 s)
              <input value={track.artwork} placeholder="Optional image direction" maxLength={800}
                onChange={e=>change({artwork:e.target.value})}/></label>
            <label>Closing edit of the opening image (+3 s)
              <input value={track.edit} placeholder="Optional change to the same subject" maxLength={500}
                onChange={e=>change({edit:e.target.value})}/></label>
            <small>FLUX.2 Klein · {ready?.cloudflare?'credentials present':'requires operator access and credentials'}. Leave both blank to keep the original visuals.</small>
            {(['music','effects','captions'] as const).map(k=><label className="mix-check" key={k}>
              <input type="checkbox" checked={track[k]} disabled={k==='captions'&&track.voice==='none'} onChange={e=>change({[k]:e.target.checked})}/>
              {{music:'Music · evening bells',effects:'Scene chimes',captions:'Subtitles with narration'}[k]}
            </label>)}
          </div>
        </div>
        {cloud&&<>
          <p>{remoteImages?'Cloudflare receives image directions and the generated reference for edits. ':''}
          {track.voice==='gemini'?'Google receives narration lines. Free-tier content may improve Google products. ':''}
          Up to {maximumRequests(track)} unique requests before cache checks. Use only non-sensitive inputs.</p>
          <label>Cloud request limit for this mix
            <input type="number" min="0" max="14" step="1" value={track.maxRequests??maximumRequests(track)}
              onChange={e=>change({maxRequests:Math.min(14,Math.max(0,Math.trunc(Number(e.target.value))))})}/>
          </label>
          <small>Set 0 for cache only. If the mix needs more requests, it stops before sending any.</small>
          <label className="mix-check"><input type="checkbox" checked={confirmed===key}
            onChange={e=>confirm(e.target.checked?key:'')}/>I confirm free plans with billing off and approve these requests for this mix.</label>
        </>}
        <div className="mix-foot"><small>{+total.toFixed(2)} s · New copy · {cloud?'Cloud enabled':'Local only'}</small>
          <button className="button primary" disabled={!allowed} onClick={render}>Create narrated copy</button></div>
      </fieldset>
      {busy&&<div className="mix-foot"><small role="status">Preparing tracks and checking export…</small>
        <button className="button" onClick={()=>controller.current?.abort()}>Cancel mix</button></div>}
      {error&&<p role="alert">{error}</p>}
      {output&&output.source===key&&<div className="mix-result">
        <video aria-label="Narrated preview" controls playsInline src={output.video}>
          {output.vtt&&<track default kind="subtitles" label="Narration" srcLang="en" src={output.vtt}/>}
        </video>
        <small>{output.summary}</small>
        <div className="mix-links"><a href={output.video} download="mix.mp4">Save MP4</a>
          {output.vtt&&<a href={output.vtt} download="captions.vtt">Subtitles</a>}
          <a href={'data:application/json;charset=utf-8,'+encodeURIComponent(output.report)} download="report.json">Usage &amp; timing</a>
        </div>
      </div>}
    </>}
  </div>;
}
