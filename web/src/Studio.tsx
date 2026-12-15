import {useEffect, useMemo, useRef, useState} from 'react';
import type {Project} from '../../shared/projects.ts';
import {palette} from '../../shared/palette.ts';
import {Assistant} from './Assistant.tsx';
import type {Draft} from './Assistant.tsx';
import {Icon} from './Icon.tsx';
import {providerLabel} from './Creative.tsx';
import {Board, usePictures} from './Review.tsx';
import {Storyboard, Timeline} from './Timeline.tsx';
import {pad, sequence, statusLabel, study, time, useStills} from './studio.ts';
import type {Shot} from './studio.ts';

function Inspector({scene, index, fps, project, seek}: {
  scene: Shot; index: number; fps: number; project?: Project; seek: (frame: number) => void;
}) {
  const [copied, setCopied] = useState('');
  const {art, name, length, start} = scene;
  const colors = art ? palette[art.style] : scene.direction?.palette;
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(''), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  return <aside className="inspector">
    <h2><Icon name="sliders"/>Scene properties</h2>
    <div className="inspect-body">
      <div className="scene-heading"><b>{pad(index+1)}</b><h3>{name}</h3></div>
      <dl className="timing">
        <div><dt>Start time</dt><dd><button title="Jump to scene start" aria-label="Jump to scene start"
          onClick={() => seek(start)}>{time(start, fps)}<Icon name="back" size={13}/></button></dd></div>
        <div><dt>Duration</dt><dd>{(length / fps).toFixed(2)} s</dd></div>
      </dl>
      {art && <>
        <dl className="details">
          <div><dt>Motion style</dt><dd>{art.style}</dd></div>
          <div><dt>Transition</dt><dd>{index ? 'Dissolve · ' + study.transitionFrames + 'f' : 'None'}</dd></div>
        </dl>
      </>}
      {scene.direction && <div className="directions">
        <h4>Scene direction</h4><div>{scene.direction.description}</div>
        <h4>Camera</h4><div>{scene.direction.camera}</div>
        <h4>Animation</h4><div>{scene.direction.animation}</div>
        <h4>Sound</h4><div>{scene.direction.audio}</div>
      </div>}
      {colors && <>
        <h4>Color palette <small role="status">{copied}</small></h4>
        <div className="swatches">
          {colors.map(color => <button key={color} style={{background: color}} title={'Copy ' + color}
            aria-label={'Copy ' + color} onClick={async () => {
              try { await navigator.clipboard.writeText(color); setCopied('Copied ' + color); }
              catch { setCopied(color); }
            }}/>)}
        </div>
        <h4>{art ? 'Caption' : 'Narration'}</h4>
        <p>{art?.caption ?? scene.direction?.narration}</p>
      </>}
      {project && !scene.direction && <>
        <dl className="details">
          <div><dt>Frames</dt><dd>{start}–{start+length-1}</dd></div>
          <div><dt>Revision</dt><dd>{project.revision}</dd></div>
        </dl>
        <h4>Project manifest</h4>
        <p role="status">{statusLabel[project.manifest.status]}</p>
        {project.manifest.assetId && <a className="button" href={'/api/projects/' + project.id + '/manifest'}>Download JSON</a>}
      </>}
    </div>
  </aside>;
}

type StudioProps = {
  saved: (project:Project) => void;
  plan: (text: string) => void; details: () => void;
  project?: Project; videoUrl: string; dialogOpen: boolean; voice: () => void; showDemo: () => void;
  drafts: Record<string, Draft>; update: (key: string, value: Draft) => void;
  loop: boolean; toggleLoop: () => void; speed: number; changeSpeed: (value: number) => void;
};

export function Studio({project, saved, videoUrl, dialogOpen, voice, showDemo, drafts, update, plan, details,
  loop, toggleLoop, speed, changeSpeed}: StudioProps) {
  const cut = useMemo(() => sequence(project), [project]);
  const {fps, frames} = cut;
  const [frame, setFrame] = useState(project ? 0 : 42);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [seeking, setSeeking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [panel, setPanel] = useState<'Assistant' | 'Assets' | 'Properties'>('Assistant');
  const video = useRef<HTMLVideoElement>(null);
  const preview = useRef<HTMLElement>(null);
  const active = cut.scenes.findLastIndex(s => s.start <= frame);
  const scene = cut.scenes[active];
  const key = (project?.id ?? 'study') + '/' + (project?.scenes[active].id ?? scene.start);
  const sampleStills = useStills(project ? undefined : videoUrl);
  const pictures = usePictures(project);
  const stills = pictures.pictures?.map(item=>item.image) ?? sampleStills;
  const playable = !project && ready && !failed;

  function seek(target: number) {
    const next = Math.max(0, Math.min(frames - 1, target));
    setFrame(next);
    const player = video.current;
    if (player && player.readyState >= 1) {
      player.pause();
      player.currentTime = next / fps;
    }
  }

  function toggle() {
    const player = video.current;
    if (!player || !playable) return;
    if (player.paused) void player.play().catch(error => { if (error.name !== 'AbortError') setFailed(true); });
    else player.pause();
  }

  useEffect(() => {
    const player = video.current;
    if (player) player.playbackRate = speed;
    if (dialogOpen) player?.pause();
  }, [speed, dialogOpen]);

  useEffect(() => {
    const player = video.current;
    if (!playing || !player) return;
    let id: number;
    function sync() {
      setFrame(Math.min(frames - 1, Math.floor(player!.currentTime * fps)));
      id = requestAnimationFrame(sync);
    }
    sync();
    return () => cancelAnimationFrame(id);
  }, [playing, fps, frames]);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (dialogOpen || document.querySelector('dialog[open]') || event.altKey || event.ctrlKey || event.metaKey ||
        (event.target as Element).closest('input,textarea,select,button,a,audio')) return;
      if (event.code === 'Space') toggle();
      else if (event.key === 'ArrowRight') seek(frame + 1);
      else if (event.key === 'ArrowLeft') seek(frame - 1);
      else return;
      event.preventDefault();
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  });

  function snapshot() {
    const player = video.current!;
    player.pause();
    const canvas = document.createElement('canvas');
    canvas.width = player.videoWidth;
    canvas.height = player.videoHeight;
    canvas.getContext('2d')!.drawImage(player, 0, 0);
    const link = document.createElement('a');
    link.href = canvas.toDataURL();
    link.download = 'veox-frame-' + Math.min(frame, frames-1) + '.png';
    link.click();
  }

  return <main>
    <section className="desk">
      <aside className="left">
        <nav aria-label="Studio panels">
          {(['Assistant', 'Assets', 'Properties'] as const).map(tab =>
            <button key={tab} aria-pressed={panel === tab} onClick={() => setPanel(tab)}>
              <Icon name={tab === 'Assistant' ? 'spark' : tab === 'Assets' ? 'assets' : 'sliders'} size={16}/>{tab}
            </button>)}
        </nav>
        {panel === 'Assets' ? <div className="assets">
          <h3>Asset library</h3>
          {project ? <>
            <p>{statusLabel[project.manifest.status]}</p>
            {project.manifest.assetId && <a className="button" href={'/api/projects/' + project.id + '/manifest'}><Icon name="file"/>Project manifest</a>}
            <button className="button" onClick={showDemo}>Open sample video</button>
          </> : <>
            <a className="button" href={videoUrl} download="veox-motion-study.mp4"><Icon name="download"/>Motion Study.mp4</a>
            <button className="button" disabled={!playable || seeking} onClick={snapshot}><Icon name="frame"/>Save current frame as PNG</button>
            <h4>Scene stills</h4>
            {stills.map((src, i) => <a className="asset" key={i} href={src} download={'scene-' + (i+1) + '.webp'}>
              <img alt="" src={src}/>{cut.scenes[i].name}<Icon name="download" size={15}/></a>)}
          </>}
        </div> : <div className={panel === 'Properties' ? 'mobile-inspect' : 'panel'}>
          <Assistant index={active} draft={drafts[key] ?? {text: '', saved: ''}} change={value => update(key, value)} voice={voice} plan={plan}/>
          {panel === 'Properties' && <Inspector key={key} scene={scene} index={active} fps={fps} project={project} seek={seek}/>}
        </div>}
      </aside>

      <section className={project?.creative ? 'preview planning' : 'preview'} ref={preview} aria-label="Video preview">
        <div className="row"><h2><Icon name="preview"/>{project?.creative ? 'Illustrated preview' : 'Preview'}</h2>
          <span>{project?.creative ? providerLabel(project.creative.usage)+' · 960 × 540' : cut.width+' × '+cut.height+' · '+fps+' fps'}</span>
        </div>
        <div className="screen">
          {project?.creative ? <Board key={key} project={project} active={active} pictures={pictures} details={details}
            saved={next=>{setFrame(next.scenes[active].startFrame); saved(next);}}/> : project ? <div className="blank">
            <Icon name="preview" size={32}/><h3>No video rendered</h3>
            <p>Saved projects currently export a scene manifest.</p>
            <button className="button" onClick={showDemo}>Open sample video</button>
          </div> : failed ? <div className="blank" role="alert">Video unavailable.
            <button className="button" onClick={() => { setFailed(false); setReady(false); }}>Retry playback</button>
          </div> :
            <video aria-label="Motion Study" playsInline muted loop={loop} preload="auto" ref={video} src={videoUrl}
              onLoadedMetadata={e => { e.currentTarget.currentTime = frame / fps; e.currentTarget.playbackRate = speed; }}
              onSeeking={() => setSeeking(true)} onSeeked={() => setSeeking(false)}
              onCanPlay={() => setReady(true)} onError={() => setFailed(true)} onClick={toggle}
              onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
              onEnded={() => { setPlaying(false); setFrame(frames); }}/>}
        </div>
        <div className={project?.creative ? 'transport planning-tools' : 'transport'}>
          <div className="clock"><span>{time(frame, fps)}</span> / {time(frames, fps)}</div>
          {project?.creative ? <div className="scene-step">
            <button aria-label="Previous scene" disabled={active===0} onClick={()=>seek(cut.scenes[active-1].start)}><Icon name="back" size={17}/></button>
            {pad(active+1)} / {pad(cut.scenes.length)}
            <button aria-label="Next scene" disabled={active===cut.scenes.length-1} onClick={()=>seek(cut.scenes[active+1].start)}><Icon name="forward" size={17}/></button>
          </div> : <div className="play">
            <button title="Previous frame" aria-label="Previous frame" disabled={!frame} onClick={() => seek(frame - 1)}><Icon name="back" size={17}/></button>
            <button className="toggle" title="Play / pause" aria-label={playing ? 'Pause' : 'Play'} disabled={!playable} onClick={toggle}><Icon name={playing ? 'pause' : 'play'}/></button>
            <button title="Next frame" aria-label="Next frame" disabled={frame >= frames - 1} onClick={() => seek(frame + 1)}><Icon name="forward" size={17}/></button>
          </div>}
          <div className="view">
            {!project?.creative && <>
            <button title="Loop video" aria-label="Loop video" disabled={!playable} aria-pressed={loop} onClick={toggleLoop}><Icon name="repeat" size={17}/></button>
            <select aria-label="Playback speed" disabled={!playable} value={speed} onChange={e => changeSpeed(+e.target.value)}>
              {[.5, 1, 1.5, 2].map(n => <option key={n} value={n}>{n}×</option>)}
            </select>
            </>}
            <button title="Fullscreen" aria-label="Fullscreen" onClick={() => document.fullscreenElement ?
              document.exitFullscreen() : preview.current?.requestFullscreen()}><Icon name="full"/></button>
          </div>
        </div>
      </section>
      <Inspector key={key} scene={scene} index={active} fps={fps} project={project} seek={seek}/>
    </section>
    <Storyboard project={project} cut={cut} active={active} frame={frame} stills={stills} seek={seek}/>
    <Timeline cut={cut} active={active} frame={frame} stills={stills} seek={seek}/>
  </main>;
}
