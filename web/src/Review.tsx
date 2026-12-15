import {useEffect, useRef, useState} from 'react';
import type {Scene} from '../../shared/creative.ts';
import type {Project} from '../../shared/projects.ts';
import {initialReview} from '../../shared/review.ts';
import type {HistoryEntry, Preview, SceneAction, SceneChange} from '../../shared/review.ts';
import {api} from './api.ts';
import {Icon} from './Icon.tsx';
import {pad} from './studio.ts';

export function usePictures(project?: Project) {
  const [batch,setBatch] = useState<{revision:number; pictures:Preview[]}>();
  const [error,setError] = useState('');
  const [attempt,retry] = useState(0);
  const revision = project?.creative ? project.revision : undefined;
  const id = project?.id;
  useEffect(() => {
    if (!id || !revision) return;
    const controller = new AbortController();
    setError('');
    api.previews(id,revision,controller.signal).then(pictures => {
      if (!controller.signal.aborted) setBatch({revision,pictures});
    }).catch(problem => {
      if (!controller.signal.aborted) setError(problem.message);
    });
    return () => controller.abort();
  },[id,revision,attempt]);
  return {pictures:batch?.revision === revision ? batch?.pictures : undefined,error,retry:() => retry(n=>n+1)};
}

const labels = {
  edit:'Edit scene', approve:'Approve scene', reject:'Reject scene', regenerate:'Regenerate preview',
  feedback:'Save feedback', unlock:'Unlock scene', history:'Version history',
};
type Panel = SceneAction | 'history';
type Props = {
  project:Project; active:number; pictures:ReturnType<typeof usePictures>;
  details:()=>void; saved:(project:Project)=>void;
};

export function Board({project, active, pictures, details, saved}: Props) {
  const row = project.scenes[active];
  const scene = project.creative!.storyboard.scenes[active];
  const review = row.spec.review ?? initialReview(project.createdAt);
  const locked = review.status === 'approved';
  const picture = pictures.pictures?.[active];
  const [decoded,setDecoded] = useState('');
  const [failed,setFailed] = useState('');
  const [panel,setPanel] = useState<Panel>();
  const approved = project.scenes.filter(item => item.spec.review?.status === 'approved').length;
  return <article className="board" aria-label="Storyboard plan">
    <div className="board-heading">
      <h1>{project.name}</h1>
      <button onClick={details}>Creative brief <Icon name="arrow" size={14}/></button>
    </div>
    <div className="plate">
      {picture && failed === picture.digest ? <div role="alert">Image unavailable. <button className="button" onClick={()=>{
        setFailed(''); pictures.retry();
      }}>Retry</button></div> : picture ? <img src={picture.image} alt={'Scene '+(active+1)+' · '+scene.title} data-digest={picture.digest}
        onLoad={()=>setDecoded(picture.digest)} onError={()=>{setFailed(picture.digest);setDecoded('');}}/> :
        pictures.error ? <div role="alert">{pictures.error} <button className="button" onClick={pictures.retry}>Retry</button></div> :
        <p role="status">Preparing illustrated previews…</p>}
    </div>
    <div className="review-line">
      <button className="history-link" onClick={()=>setPanel('history')}>History · v{review.version}</button>
      <span>{approved} of {project.scenes.length} approved</span>
      {picture && decoded===picture.digest && <a href={picture.image} download={'scene-'+pad(active+1)+'-v'+review.version+'.png'}>Save PNG</a>}
    </div>
    <div className="review-controls">
      {locked ? <button className="button" onClick={()=>setPanel('unlock')}>Unlock scene</button> : <>
        <button className="button" onClick={()=>setPanel('edit')}><Icon name="sliders" size={15}/>Edit scene</button>
        <button className="button" onClick={()=>setPanel('regenerate')} disabled={!picture && !pictures.error}><Icon name="repeat" size={15}/>Regenerate</button>
      </>}
      <button className="button" onClick={()=>setPanel('feedback')}>Feedback</button>
      {!locked && <>
        <button className="button danger" onClick={()=>setPanel('reject')}>Reject</button>
        <button className="button primary" disabled={!picture || decoded!==picture.digest} onClick={()=>setPanel('approve')}>Approve</button>
      </>}
    </div>
    {panel && <ReviewDialog key={panel} panel={panel} project={project} active={active} preview={picture}
      close={()=>setPanel(undefined)} saved={saved}/>}
  </article>;
}

function ReviewDialog({panel,project,active,preview,close,saved}: {
  panel:Panel; project:Project; active:number; preview?:Preview; close:()=>void; saved:(project:Project)=>void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [history,setHistory] = useState<HistoryEntry[]>();
  const row = project.scenes[active];
  const [baseRevision] = useState(project.revision);
  const original = project.creative!.storyboard.scenes[active];
  const [scene,setScene] = useState(original);
  const [feedback,setFeedback] = useState('');
  const editing = panel === 'edit';
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    if (panel === 'history') api.history(project.id,row.id).then(setHistory).catch(problem=>setError(problem.message));
    return () => element.close();
  },[panel,project.id,row.id]);
  async function submit() {
    if (panel === 'history' || busy) return;
    const change: SceneChange = {revision:baseRevision,action:panel};
    if (editing) change.scene = scene;
    if (feedback.trim()) change.feedback = feedback.trim();
    if (panel === 'approve') change.digest = preview?.digest;
    setBusy(true);
    setError('');
    try {
      const next = await api.change(project.id,row.id,change);
      saved(next);
      close();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not save this scene.');
      setBusy(false);
    }
  }
  return <dialog className={'scene-dialog '+panel} aria-labelledby="review-heading" ref={dialog}
    onCancel={event=>{event.preventDefault(); if (!busy) close();}}>
    <div className="modal-header">
      <h2 id="review-heading">{labels[panel]} · {pad(active+1)}</h2>
      <button type="button" className="close" disabled={busy} aria-label="Close dialog" onClick={close}>×</button>
    </div>
    {panel === 'history' ? <>
      {!history && !error && <p>Loading versions…</p>}
      {history?.map(({review,scene:version,key,imageId})=><details key={review.revision} open={review === history[0].review}>
        <summary>v{review.version} · {review.action} · {review.status} · rev {review.revision}</summary>
        <small>{new Date(review.at).toLocaleString()} · Image key {key.slice(0,12)}</small>
        {imageId && <img loading="lazy" className="review-image" src={'/api/projects/'+project.id+'/previews/'+imageId} alt={version.title}/>}
        {review.feedback && <p className="remark">{review.feedback}</p>}
        <h3>{version.title}</h3>
        <p>{version.description}</p>
        <p>{version.characters} · {version.environment} · {version.camera} · {version.durationFrames} frames</p>
        <p>{version.palette.join(' / ')}</p>
        <p>{version.assets.map(asset=>asset.description).join(' · ')}</p>
        <p>{version.animation} · {version.audio} · {version.narration}</p>
      </details>)}
    </> : <form onSubmit={event=>{event.preventDefault(); void submit();}}>
      {editing ? <SceneFields scene={scene} update={setScene}/> : <>
        {preview && <img className="review-image" src={preview.image} alt={original.title}/>}
        {panel === 'approve' && <>
          <p>{original.description}</p>
          <p>{original.durationFrames} frames · {original.camera}</p>
          <div className="estimate"><strong>Estimated external cost · $0.00</strong>
            <p>Local preview and JSON export · $0.00. Full video production is unpriced and disabled. Hardware and electricity are excluded.</p>
          </div>
          <p>Approval locks this scene’s content, duration and preview. Earlier edits may shift its start time.</p>
        </>}
        {panel === 'unlock' && <p>Remove approval to edit this scene. Its previous decision stays in history.</p>}
        {panel === 'regenerate' && <p>Create a new local framing for this scene only. Estimated external cost $0.00.</p>}
      </>}
      {['feedback','reject','edit'].includes(panel) && <label>Feedback
        <textarea value={feedback} maxLength={1200} required={panel === 'feedback'} onChange={e=>setFeedback(e.target.value)}
          placeholder="Leave a note for the next revision…"/>
        <small>Saved to scene history. Notes do not apply edits automatically.</small>
      </label>}
      {error && <p role="alert">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="button" disabled={busy} onClick={close}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy || (panel==='approve' && !preview) || (panel==='feedback' && !feedback.trim())}>
          {busy ? 'Saving…' : editing ? 'Save changes' : labels[panel]}</button>
      </div>
    </form>}
    {panel === 'history' && error && <p role="alert">{error}</p>}
  </dialog>;
}

function SceneFields({scene,update}: {scene:Scene; update:(next:Scene)=>void}) {
  function edit(field:'title'|'description'|'characters'|'environment'|'camera'|'animation'|'narration'|'audio', value:string) {
    const assets = scene.assets.map(asset => {
      if (field === 'title' && asset.kind === 'object' && asset.description === scene.title ||
          field === 'environment' && asset.kind === 'environment' && asset.description === scene.environment ||
          field === 'characters' && asset.kind === 'character' && asset.description === scene.characters ||
          field === 'audio' && asset.kind === 'sound' && asset.description === scene.audio) return {...asset,description:value};
      return asset;
    });
    update({...scene,[field]:value,assets});
  }
  const fields = [['characters','Characters'],['environment','Background'],['camera','Camera direction'],
    ['animation','Motion'],['narration','Narration'],['audio','Sound']] as const;
  return <>
    <div className="color-edit">{scene.palette.map((color,i)=><label key={i}>
      <input type="color" aria-label={'Color '+(i+1)} value={color}
        onChange={event=>update({...scene,palette:scene.palette.map((c,j)=>j===i ? event.target.value.toUpperCase() : c)})}/>
      {color}
    </label>)}</div>
    <div className="field-grid">
      <label>On-screen title<input required value={scene.title} maxLength={100} onChange={e=>edit('title',e.target.value)}/></label>
      <label>Duration in frames · {(scene.durationFrames/30).toFixed(2)} s
        <input required type="number" min={1} max={18000} value={scene.durationFrames || ''}
          onChange={e=>update({...scene,durationFrames:Number(e.target.value)})}/></label>
    </div>
    <label>Scene description<textarea required maxLength={600} value={scene.description} onChange={e=>edit('description',e.target.value)}/></label>
    <div className="field-grid">
      {fields.map(([field,label])=><label key={field}>{label}
        <input required maxLength={320} value={scene[field]} onChange={e=>edit(field,e.target.value)}/></label>)}
      {scene.assets.map((asset,i)=>asset.kind === 'object' && <div key={i}>
        <label htmlFor={'object-'+i}>Object</label>
        <div className="object-field">
          <input id={'object-'+i} required value={asset.description} maxLength={320} onChange={e=>update({...scene,
            assets:scene.assets.map((item,j)=>i===j ? {...item,description:e.target.value} : item)})}/>
          {scene.assets.length>1 && <button type="button" className="close" aria-label={'Remove object '+(i+1)}
            onClick={()=>update({...scene,assets:scene.assets.filter((_,j)=>i!==j)})}>×</button>}
        </div>
      </div>)}
      {scene.assets.length<8 && <button type="button" className="button" onClick={()=>update({...scene,
        assets:[...scene.assets,{kind:'object',description:''}]})}>+ Add object</button>}
    </div>
    <p className="field-help">Local illustrations support night, sunset, snow, a hiker, birds, a sailboat or a balloon. Other directions appear as text.</p>
    <p>Duration changes shift later clips. Their images and approvals stay linked to their scenes.</p>
  </>;
}
