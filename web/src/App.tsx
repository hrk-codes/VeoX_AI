import {useEffect, useRef, useState} from 'react';
import type {FormEvent, ReactNode} from 'react';
import type {Health, JobStatus, Project} from '../../shared/projects.ts';
import {api} from './api.ts';

const statusLabel: Record<JobStatus, string> = {
  queued: 'Queued', running: 'Writing manifest', succeeded: 'Manifest ready',
  failed: 'Manifest failed', cancelled: 'Cancelled',
};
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

function ProjectDetail({project, onDelete}: {project: Project; onDelete: () => void}) {
  const frames = project.scenes.reduce((end, scene) => Math.max(end, scene.startFrame + scene.frameCount), 0);
  const fps = project.fps.num / project.fps.den;
  return <article className="detail" aria-label="Project details">
    <header className="project-header">
      <div><div className="kicker">PROJECT DETAILS</div><h2>{project.name}</h2></div>
      <button className="button button--quiet danger" onClick={onDelete}>Delete project</button>
    </header>
    <dl className="stats">
      <div><dt>Revision</dt><dd>{project.revision}</dd></div>
      <div><dt>Canvas</dt><dd>{project.canvas.width} × {project.canvas.height}</dd></div>
      <div><dt>Frame rate</dt><dd>{fps} fps</dd></div>
      <div><dt>Duration</dt><dd>{(frames / fps).toFixed(2)} s</dd></div>
    </dl>
    <section className="project-section">
      <div className="section-heading"><h3>Scenes</h3><span>{project.scenes.length} {project.scenes.length === 1 ? 'scene' : 'scenes'}</span></div>
      <ol className="scenes">
        {project.scenes.map(scene => <li key={scene.id}>
          <span className="scene-index" aria-label={`Scene ${scene.position + 1}`}>{String(scene.position + 1).padStart(2, '0')}</span>
          <div className="scene-content"><strong>{scene.name}</strong>
            <span>Frames {scene.startFrame}–{scene.startFrame + scene.frameCount - 1}</span></div>
          <span className="scene-duration">{(scene.frameCount / fps).toFixed(2)} s</span>
        </li>)}
      </ol>
    </section>
    <section className="project-section artifact">
      <div>
        <h3>Project manifest</h3>
        <p>A JSON snapshot of the saved scene and timeline.</p>
      </div>
      <div className="artifact-actions">
        <span className={`status status--${project.manifest.status}`} role="status">
          <span className="dot" aria-hidden="true"/>{statusLabel[project.manifest.status]}
        </span>
        {project.manifest.assetId && <a className="button button--quiet" href={`/api/projects/${project.id}/manifest`}>Download JSON</a>}
      </div>
    </section>
  </article>;
}

export function App() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selection, setSelection] = useState<string>();
  const [health, setHealth] = useState<Health>();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [modal, setModal] = useState<'create' | 'delete'>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const selected = projects.find(project => project.id === selection) ?? projects[0];
  const selectedId = selected?.id;
  const pending = ['queued', 'running'].includes(selected?.manifest.status ?? '');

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
    if (!selectedId || !pending) return;
    const id = selectedId;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const next = await api.project(id, controller.signal);
        if (controller.signal.aborted) return;
        setProjects(rows => rows.map(row => row.id === next.id ? next : row));
      } catch {
        // Leave the last known state visible while the development server reconnects.
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, 900);
    }
    timer = setTimeout(poll, 350);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [selectedId, pending]);

  function openModal(kind: 'create' | 'delete') {
    setError('');
    setModal(kind);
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
      setSelection(project.id);
      setModal(undefined);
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
      setSelection(undefined);
      setModal(undefined);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Project deletion failed.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <header className="topbar">
      <a className="brand" href="/" aria-label="VeoX AI home"><span className="brand-mark" aria-hidden="true"/><span>VeoX <small>AI</small></span></a>
      <div className="system-status" aria-label="Service status">
        <span><i className={health?.database === 'online' ? 'dot dot--online' : 'dot'} />Database <b>{health?.database ?? 'checking'}</b></span>
        <span><i className={health?.worker === 'online' ? 'dot dot--online' : 'dot'} />Worker <b>{health?.worker ?? 'checking'}</b></span>
      </div>
    </header>
    <main className="workspace">
      <header className="workspace-heading">
        <div><h1>Projects</h1><p>Manage your projects and their opening scenes.</p></div>
        <button className="button button--primary" onClick={() => openModal('create')} disabled={loading || !!loadError}><span aria-hidden="true">+</span> New project</button>
      </header>
      {loading ? <section className="empty" aria-live="polite">Loading projects…</section> :
        loadError ? <section className="empty" role="alert">
          <h2>{loadError}</h2><button className="button button--quiet" onClick={() => {
            setLoadError(''); setLoading(true); setRefresh(value => value + 1);
          }}>Try again</button>
        </section> : selected ? <div className="project-layout">
          <nav className="project-list" aria-label="Saved projects">
            <header><h2>Saved projects</h2><span>{projects.length}</span></header>
            <ul>{projects.map(project => <li key={project.id}>
              <button className="project-choice" aria-pressed={project.id === selected.id} onClick={() => setSelection(project.id)}>
                <span className="project-glyph" aria-hidden="true"/>
                <span className="project-choice-label"><strong>{project.name}</strong><small>{formatDate.format(new Date(project.createdAt))}</small></span>
              </button>
            </li>)}</ul>
          </nav>
          <ProjectDetail project={selected} onDelete={() => openModal('delete')}/>
        </div> : <section className="empty">
          <span className="empty-mark" aria-hidden="true"><span/></span>
          <h2>No projects yet</h2><p>Create a project with an opening scene to get started.</p>
        </section>}
    </main>
    {modal === 'create' && <Modal heading="New project" busy={busy} onClose={() => setModal(undefined)}>
      <form onSubmit={create}>
        <label>Project name<input autoFocus name="name" required maxLength={100} placeholder="e.g. Atlas title sequence"/></label>
        <label>Opening scene<input name="sceneName" required maxLength={100} defaultValue="Opening scene"/></label>
        <label>Scene length in frames<input name="frames" type="number" min={1} max={18000} defaultValue={90} required/>
          <small>90 frames lasts 3 seconds at 30 fps.</small>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="button button--quiet" disabled={busy} onClick={() => setModal(undefined)}>Cancel</button>
          <button className="button button--primary" disabled={busy}>{busy ? 'Saving…' : 'Create project'}</button>
        </div>
      </form>
    </Modal>}
    {modal === 'delete' && selected && <Modal heading="Delete project?" busy={busy} onClose={() => setModal(undefined)}>
      <p className="confirm-copy">This removes <strong>{selected.name}</strong>, its scenes and its generated manifest.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button autoFocus type="button" className="button button--quiet" disabled={busy} onClick={() => setModal(undefined)}>Cancel</button>
        <button type="button" className="button button--danger" disabled={busy} onClick={() => void remove()}>{busy ? 'Deleting…' : 'Delete project'}</button>
      </div>
    </Modal>}
  </>;
}
