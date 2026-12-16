import {useEffect, useState} from 'react';
import {modes, moviePath, productionPath} from '../../shared/production.ts';
import type {Control, Mode, Production, ProductionView} from '../../shared/production.ts';
import type {Project} from '../../shared/projects.ts';
import {request} from './api.ts';
import {Icon} from './Icon.tsx';
import './production.css';
import {Soundtrack} from './Soundtrack.tsx';

const descriptions = {
  manual:'Choose scene motion, approve the composition and review playback before export.',
  assisted:'Choose scene motion. Rendering and export continue automatically.',
  autonomous:'Allow local motion and export for this revision without further review.',
};
const labels = {
  previews:'Creating previews', assets:'Checking images', composition:'Composing scenes',
  rendering:'Rendering', assembly:'Joining scenes', verification:'Verifying video', export:'Exporting', complete:'Video ready',
};

export function ProductionPanel({project,online}:{project:Project;online:boolean}) {
  const {id,revision} = project;
  const path = productionPath(id);
  const [view,setView] = useState<ProductionView>();
  const [mode,setMode] = useState<Mode>('manual');
  const [permission,authorize] = useState(false);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [offline,setOffline] = useState(false);
  useEffect(()=>{
    const stream = new EventSource('/api'+path+'/events');
    stream.onmessage = e=>{
      setView(JSON.parse(e.data));
      setOffline(false);
    };
    stream.onerror = ()=>setOffline(true);
    return ()=>stream.close();
  },[path]);
  const run = view?.run;
  const approved = project.scenes.filter(s=>s.spec.review?.approval).length;
  const rejected = project.scenes.some(s=>s.spec.review?.status==='rejected');
  const allowed = !rejected && (mode==='autonomous' ? permission : approved===project.scenes.length);
  async function act(action?:Control) {
    setBusy(true);
    setError('');
    try {
      const body = action && run ? {revision,action,runId:run.id,sequence:run.sequence} :
        {revision,mode,budgetUSD:0,authorizeMotion:permission};
      const result = await request<Production>(path+(action?'/control':''),{
        method:'POST',headers:{'Content-Type':'application/json','X-VeoX-Request':'1'},body:JSON.stringify(body),
      });
      setView(last=>last?.run && last.run.sequence>result.sequence ? last : {previous:last?.previous??[],run:result});
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not update production.'); }
    finally { setBusy(false); }
  }
  const actionButton = (name:string,action:Control,primary=true)=>
    <button className={'button'+(primary?' primary':'')} disabled={busy} onClick={()=>act(action)}>{name}</button>;
  const playable = run && (run.state==='complete' || (run.state==='waiting' && run.checkpoint==='release'));
  const clip = run?.clips.find(c=>c.start+c.frames>run.progress) ?? run?.clips.at(-1);
  const image = (asset:string)=>'/api/projects/'+id+'/previews/'+asset;
  const status = run && (run.state==='cancelled' ? 'Cancelled' : run.state==='failed' ? 'Needs attention' :
    run.state==='waiting' ? {motion:'Choose motion',render:'Approve timeline',release:'Review video'}[run.checkpoint!] :
    labels[run.phase]);
  return <section className="production">
    <div className="row"><h3>{project.name}</h3><small>Revision {revision}</small></div>
    <p>Silent MP4 · 960 × 540 · 30 fps · $0 external limit</p>
    {offline && <p role="alert">Reconnecting to live progress…</p>}
    {!online && <p>Waiting for worker health. Saved jobs can continue when the worker reconnects.</p>}
    {!view ? <p>Loading production…</p> : !run ? <>
      <div className="mode-picker">{modes.map(m=><button key={m} aria-pressed={mode===m}
        onClick={()=>{setMode(m);authorize(false);}}>{m}</button>)}</div>
      <p>{descriptions[mode]}</p>
      {rejected ? <p role="alert">Resolve rejected scenes before production.</p> : mode==='autonomous' ?
        <label className="permit"><input type="checkbox" checked={permission} onChange={e=>authorize(e.target.checked)}/>
          Authorize this storyboard at $0 external cost, including unreviewed scenes.</label> :
        <p>{approved} of {project.scenes.length} scenes approved. {allowed?'':'Close this panel to approve each scene.'}</p>}
      <button className="button primary" disabled={busy || !allowed} onClick={()=>act()}>Start production</button>
    </> : run.revision!==revision ? <p>Reload to see the latest revision.</p> :
    <div className="production-grid">
      <div>
        {playable ? <video aria-label="Production playback" controls playsInline controlsList="nodownload"
          src={moviePath(run)} onError={()=>setError('Video unavailable. Check local storage and reload.')}/> :
          clip ? <img className="production-picture" src={image(clip.image.id)} alt={clip.title}/> :
          <div className="production-picture">{project.creative?.storyboard.brief.intent}</div>}
        <div className="shot-strip">{run.clips.map((c,i)=><div key={c.sceneId}
          className={run.progress>=c.start+c.frames?'done':c===clip?'current':''}>
          <img src={image(c.image.id)} alt=""/>
          <strong>{i+1} · {c.title}</strong><small>{c.frames} f · {run.motion||run.checkpoint==='motion'?c.effect:'still'}</small>
        </div>)}</div>
      </div>
      <div>
        <div className="row"><h3 role="status">{status}</h3><small className="run-mode">{run.mode}</small></div>
        <progress value={run.progress} max={run.total} aria-label="Rendered frames"/>
        <div className="row"><small>{run.progress} / {run.total} frames</small><small>{run.segments.length} saved</small></div>
        <div className="run-actions">
          {run.state==='waiting' && run.checkpoint==='motion' && <>
            <p>Animate details over the saved artwork or keep each shot still?</p>
            {actionButton('Animate','animate')}{actionButton('Keep still','hold',false)}</>}
          {run.state==='waiting' && run.checkpoint==='render' && actionButton('Approve render','confirm')}
          {run.state==='waiting' && run.checkpoint==='release' && actionButton('Approve export','release')}
          {run.state==='complete' ? <a className="button primary" download={'veox-r'+revision+'.mp4'} href={moviePath(run)}>
            <Icon name="download"/>Download MP4</a> :
            ['cancelled','failed'].includes(run.state) ? actionButton('Resume production','resume') :
              actionButton('Cancel production','cancel',false)}
        </div>
        <h4>Production history</h4>
        <ol className="run-log">{run.events.map(({at,text},i)=><li key={i}>
          <time dateTime={at}>{new Date(at).toTimeString().slice(0,8)}</time>{text}</li>).reverse()}</ol>
      </div>
    </div>}
    {run?.state==='complete'&&run.revision===revision&&<Soundtrack key={run.id}
      source={{projectId:id,runId:run.id}} frames={run.clips.map(c=>c.frames)}
      lines={run.clips.map((clip,i)=>project.creative?.storyboard.scenes[i]?.narration??clip.title)}/>}
    {error && <p role="alert">{error}</p>}
    {view?.previous.map(p=><a key={p.id} className="choice" href={moviePath({projectId:id,id:p.id})}
      download={'veox-r'+p.revision+'.mp4'}>Download revision {p.revision} MP4</a>)}
  </section>;
}
