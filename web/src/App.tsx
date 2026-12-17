import {useEffect, useRef, useState} from 'react';
import type {FormEvent, ReactNode} from 'react';
import type {Health, Project} from '../../shared/projects.ts';
import {api} from './api.ts';

import {Icon} from './Icon.tsx';
import {Studio} from './Studio.tsx';
import {FilmEditor} from './FilmEditor.tsx';
import {Evaluations} from './Evaluations.tsx';
import type {Account} from '../../shared/accounts.ts';
import {WorkspacePanel} from './Accounts.tsx';
import {Voice} from './Assistant.tsx';
import {ProductionPanel} from './Production.tsx';
import {Brief, PromptForm, UsageLine} from './Creative.tsx';
import type {Instruction} from '../../shared/creative.ts';
import type {Draft} from './Assistant.tsx';
import {original, statusLabel} from './studio.ts';
import mark from './mark.svg';

type Dialog = 'account' | 'projects' | 'create' | 'delete' | 'activity' | 'settings' | 'export' | 'voice' | 'cost' | 'plan' | 'brief' | 'film' | 'world';
const formatDate = new Intl.DateTimeFormat(undefined, {day: 'numeric', month: 'short', year: 'numeric'});

function Modal({heading, children, onClose, busy}: {
  heading: string; children: ReactNode; onClose: () => void; busy: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} aria-labelledby="dialog-heading" onCancel={event => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <div className="modal-header">
      <h2 id="dialog-heading">{heading}</h2>
      <button className="close" type="button" onClick={onClose} disabled={busy} aria-label="Close dialog">×</button>
    </div>
    {children}
  </dialog>;
}

export function App({account,onAccount}:{account:Account;onAccount:(a:Account|null)=>void}) {
  const activeKey='activeProject.'+account.active;
  const [projects, setProjects] = useState<Project[]>([]);
  const [selection, setSelection] = useState<string>(() => sessionStorage.getItem(activeKey) ?? 'study');
  const [health, setHealth] = useState<Health>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [modal, setModal] = useState<Dialog>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [instruction, setInstruction] = useState<Instruction>({source: 'text',prompt: ''});
  const plans = projects.flatMap(p => p.creative ? [p.creative] : []);
  const cost = plans.reduce((sum, p) => sum + p.usage.costUSD, 0).toFixed(2);
  const selected = projects.find(project => project.id === selection);
  const selectedId = selected?.id;
  const pendingId = projects.find(p => ['queued', 'running'].includes(p.manifest.status))?.id;

  useEffect(() => {
    const controller = new AbortController();
    api.projects(controller.signal).then(result => {
      setProjects(result);
      setLoading(false);
    }).catch(() => {
      if (!controller.signal.aborted) {
        setLoadError('Could not reach the project API.');
        setLoading(false);
      }
    });
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        setHealth(await api.health(controller.signal));
      } catch {
        if (!controller.signal.aborted) setHealth({database: 'unavailable', worker: 'unknown'});
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, 4000);
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, []);

  useEffect(() => {
    if (!pendingId) return;
    const id = pendingId;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const next = await api.project(id, controller.signal);
        if (controller.signal.aborted) return;
        setProjects(rows => rows.map(row => row.id === next.id && row.revision <= next.revision ? next : row));
      } catch {
        // Leave the last known state visible while the development server reconnects.
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, 900);
    }
    timer = setTimeout(poll, 350);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [pendingId]);

  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [loop, setLoop] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [rendering, setRendering] = useState(false);
  const [renderError, setRenderError] = useState('');
  const [videoUrl, setVideoUrl] = useState(original);
  const online = health?.database === 'online' && health.worker === 'online';
  useEffect(() => () => {
    if (videoUrl !== original) URL.revokeObjectURL(videoUrl);
  }, [videoUrl]);

  async function render() {
    setRendering(true);
    setRenderError('');
    try {
      const video = await api.renderStudy();
      setVideoUrl(URL.createObjectURL(video));
    } catch (problem) {
      setRenderError(problem instanceof Error ? problem.message : 'Render failed.');
    } finally {
      setRendering(false);
    }
  }

  function select(id = 'study') {
    sessionStorage.setItem(activeKey, id);
    setSelection(id);
    setModal(undefined);
  }

  function openModal(kind: Dialog) {
    setError('');
    setModal(kind);
  }

  function review(input: Instruction) {
    setInstruction(input);
    openModal('plan');
  }

  async function generate(input: Instruction,requestId?:string) {
    setBusy(true);
    setError('');
    try {
      const project = await api.storyboard(input,requestId);
      setProjects(rows => [project, ...rows.filter(p=>p.id!==project.id)]);
      select(project.id);
      if (requestId) openModal('export');
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Planning failed.');
    } finally { setBusy(false); }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError('');
    setBusy(true);
    try {
      const project = await api.create({
        name: String(form.get('name')), sceneName: String(form.get('sceneName')), frames: Number(form.get('frames')),
      });
      setProjects(value => [project, ...value]);
      select(project.id);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Project creation failed.');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      await api.delete(selected.id);
      setProjects(value => value.filter(project => project.id !== selected.id));
      setDrafts(old => Object.fromEntries(Object.entries(old).filter(([key]) => !key.startsWith(selected.id + '/'))));
      select();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Project deletion failed.');
    } finally {
      setBusy(false);
    }
  }

  const close = () => setModal(undefined);
  const renderStatus = rendering ? 'Rendering locally…' : renderError || (videoUrl === original ? 'Stage 03 sample' : 'Local render ready');
  return <>
    <header className="topbar">
      <button className="brand" aria-label="Open sample" onClick={() => select()}><img src={mark} alt=""/><span>VeoX <em>AI</em></span></button>
      <span className="divider"/>
      <button className="project-menu" aria-label="Projects" title="Manage projects" onClick={() => openModal('projects')}>
        <Icon name="folder"/><span>{selected?.name ?? 'Motion Study'}</span><Icon name="down" size={14}/>
      </button>
      {!selected && <small className="badge">Sample</small>}
      <div className="tools">
        <button className="button film-launch" onClick={()=>openModal('film')}><Icon name="motion" size={16}/>2D studio</button>
        <button className="button film-launch" onClick={()=>openModal('world')}><Icon name="cube" size={16}/>3D studio</button>
        <button className="cost" title="Costs & performance" aria-label="Provider costs" onClick={() => openModal('cost')}><Icon name="coin" size={16}/>${cost}</button>
        <span className="divider"/>
        <button className="activity" title="Production activity" aria-label="Production activity" onClick={() => openModal('activity')}>
          <Icon name="activity"/><i className={rendering ? 'pulse' : online && !loadError && !renderError ? 'online' : ''}/>
        </button>
        <button title="Settings" aria-label="Settings" onClick={() => openModal('settings')}><Icon name="gear"/></button>
        <button className="account-avatar" title="Workspace and account" aria-label="Workspace and account" onClick={()=>openModal('account')}>{account.name[0].toUpperCase()}</button>
        <button className="button primary" onClick={() => openModal('export')}><Icon name="export" size={16}/>Export</button>
      </div>
    </header>
    {loadError && <div className="warning" role="alert">{loadError} <button onClick={() => {
      setLoadError(''); setLoading(true); setRefresh(value => value + 1);
    }}>Try again</button></div>}
    <Studio saved={next => setProjects(rows => rows.map(row => row.id === next.id ? next : row))} key={selectedId ?? videoUrl} project={selected} videoUrl={videoUrl} dialogOpen={!!modal}
      plan={prompt => review({source:'text',prompt})} details={() => openModal('brief')}
      showDemo={() => select()} voice={() => openModal('voice')} drafts={drafts}
      update={(key, value) => setDrafts(old => ({...old, [key]: value}))} loop={loop} toggleLoop={() => setLoop(!loop)}
      speed={speed} changeSpeed={setSpeed}/>
    {(modal === 'film'||modal==='world') && <Modal heading={modal==='film'?'2D studio':'3D studio'} busy={busy} onClose={close}>
      <FilmEditor busy={busy} lock={setBusy} three={modal==='world'}/>
    </Modal>}
    {modal === 'account' && <Modal heading="Your workspace" busy={false} onClose={close}>
      <WorkspacePanel account={account} projects={projects} onAccount={onAccount} open={select}
        create={()=>review({prompt:'',source:'text'})} metrics={()=>openModal('cost')}/>
    </Modal>}
    {modal === 'projects' && <Modal heading="Projects" busy={false} onClose={close}>
      <button className="choice" onClick={()=>openModal('film')}><Icon name="motion"/>Open 2D studio</button>
      <button className="choice" onClick={()=>openModal('world')}><Icon name="cube"/>Open 3D studio</button>
      <button className="choice" aria-pressed={!selected} onClick={() => select()}><Icon name="video"/>Motion Study <small>Sample</small></button>
      <button className="choice" disabled={loading || !!loadError} onClick={() => review({prompt:'',source:'text'})}><Icon name="spark"/>New storyboard</button>
      <h4>Saved projects</h4>
      {loading ? <p>Loading projects…</p> : loadError ? <p>{loadError}</p> :
        projects.length === 0 ? <p>No projects yet</p> : projects.map(p =>
          <button className="choice" key={p.id} aria-pressed={p.id === selectedId} onClick={() => select(p.id)}>
            <Icon name="folder"/><strong>{p.name}</strong><small>{formatDate.format(new Date(p.createdAt))}</small>
          </button>)}
      <div className="modal-actions">
        {selected && <button className="button danger" onClick={() => openModal('delete')}>Delete project</button>}
        <button className="button primary" disabled={loading || !!loadError} onClick={() => openModal('create')}><Icon name="plus"/>New project</button>
      </div>
    </Modal>}
    {modal === 'voice' && <Modal heading="Voice prompt" busy={false} onClose={close}><Voice review={review}/></Modal>}
    {modal === 'plan' && <Modal heading="Plan a video" busy={busy} onClose={close}>
      <PromptForm initial={instruction} busy={busy || loading} submit={generate} error={error} voice={() => openModal('voice')}/>
    </Modal>}
    {modal === 'brief' && selected?.creative && <Modal heading="Creative brief" busy={false} onClose={close}>
      <Brief spec={selected.creative}/>
    </Modal>}
    {modal === 'cost' && <Modal heading="Costs & performance" busy={false} onClose={close}>
      <Evaluations plans={plans} workspace={account.active}/>
    </Modal>}
    {modal === 'activity' && <Modal heading="Production activity" busy={false} onClose={close}>
      <p>Database {health?.database ?? 'checking'}</p><p>Worker {health?.worker ?? 'checking'}</p>
      <h4>Motion Study</h4><p role="status">{renderStatus}</p>
      {selected?.creative && <><h4>Selected storyboard</h4><UsageLine usage={selected.creative.usage}/></>}
      <h4>Project manifests</h4>
      {!projects.length && <p>{loadError || (loading ? 'Loading…' : 'No project jobs yet')}</p>}
      {projects.map(p => <button key={p.id} className="choice" onClick={() => select(p.id)}>
        <strong>{p.name}</strong><small>{statusLabel[p.manifest.status]}</small></button>)}
    </Modal>}
    {modal === 'settings' && <Modal heading="Studio settings" busy={false} onClose={close}>
      <button className="choice" onClick={()=>openModal('account')}><Icon name="folder"/>Workspace and account</button>
      <label className="choice">Loop playback<input type="checkbox" checked={loop} onChange={() => setLoop(!loop)}/></label>
      <label className="choice">Playback speed<select value={speed} onChange={e => setSpeed(+e.target.value)}>
        {[.5, 1, 1.5, 2].map(n => <option key={n} value={n}>{n}×</option>)}
      </select></label>
      <h4>Shortcuts</h4><p>Space plays or pauses. Use ← and → to step one frame. The clock shows minutes, seconds and frames.</p>
      <h4>Local session</h4><p>Text drafts and playback settings clear on reload. Saved projects stay in this browser profile.</p>
      <button className="choice" onClick={() => openModal('cost')}><Icon name="coin"/>Costs &amp; performance <small>${cost}</small></button>
    </Modal>}
    {modal === 'export' && <Modal heading={selected?.creative ? 'Production & export' : selected ? 'Export project' : 'Export Motion Study'} busy={false} onClose={close}>
      {selected ? <>
        {selected.creative && <ProductionPanel key={selected.id+'/'+selected.revision} project={selected} online={online}/>}
        <div className="row"><p>Revision {selected.revision} · {statusLabel[selected.manifest.status]}</p>
        {selected.manifest.assetId && <a className="button" href={'/api/projects/' + selected.id + '/manifest'}>Download JSON</a>}</div>
      </> : <>
        <p>MP4 · H.264 · 1920 × 1080 · 30 fps · 10 s</p>
        <a className="button primary" href={videoUrl} download="veox-motion-study.mp4"><Icon name="download"/>
          {videoUrl === original ? 'Download sample MP4' : 'Download local MP4'}</a>
        <h4>Local renderer</h4>
        <p>Rebuild the fixed sample using HyperFrames and FFmpeg. This usually takes about a minute. Draft prompts have no effect on the render.</p>
        <p role="status">{renderStatus}</p>
        <button className="button" disabled={rendering} onClick={render}><Icon name="repeat"/>Render sample again</button>
      </>}
    </Modal>}
    {modal === 'create' && <Modal heading="New project" busy={busy} onClose={() => setModal(undefined)}>
      <form onSubmit={create}>
        <label>Project name<input autoFocus name="name" required maxLength={100} placeholder="e.g. Atlas title sequence"/></label>
        <label>Opening scene<input name="sceneName" required maxLength={100} defaultValue="Opening scene"/></label>
        <label>Scene length in frames<input name="frames" type="number" min={1} max={18000} defaultValue={90} required/>
          <small>90 frames lasts 3 seconds at 30 fps.</small>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="button quiet" disabled={busy} onClick={() => setModal(undefined)}>Cancel</button>
          <button className="button primary" disabled={busy}>{busy ? 'Saving…' : 'Create project'}</button>
        </div>
      </form>
    </Modal>}
    {modal === 'delete' && selected && <Modal heading="Delete project?" busy={busy} onClose={() => setModal(undefined)}>
      <p className="confirm-copy">This removes <strong>{selected.name}</strong>, its scenes, previews, local videos and manifest.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button autoFocus type="button" className="button quiet" disabled={busy} onClick={() => setModal(undefined)}>Cancel</button>
        <button type="button" className="button danger" disabled={busy} onClick={() => void remove()}>{busy ? 'Deleting…' : 'Delete project'}</button>
      </div>
    </Modal>}
  </>;
}
