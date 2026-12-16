import {useEffect,useRef,useState} from 'react';
import {directions, transitions} from '../../shared/film.ts';
import type {Film,Layer,Shot} from '../../shared/film.ts';
import {paintFilm} from '../../shared/paint.js';
import {worldDirections} from '../../shared/world.ts';
import type {Stage} from '../../shared/world-render.js';
import {WorldControls} from './WorldControls.tsx';
import {Soundtrack} from './Soundtrack.tsx';
import {defaultLines} from '../../shared/media.ts';
import {request} from './api.ts';
import {Icon} from './Icon.tsx';
import './film.css';

const headers={'Content-Type':'application/json','X-VeoX-Request':'1'};
const templates=['Moon phases','ZEST','Little hellos'];
const clock=(n:number)=>String(Math.floor(n/30)).padStart(2,'0')+':'+String(n%30).padStart(2,'0');
const seconds=(frames:number)=>Number((frames/30).toFixed(2));

export function FilmEditor({busy,lock,three=false}:{busy:boolean;lock:(on:boolean)=>void;three?:boolean}) {
  const initial=three?worldDirections.product:directions.moon;
  const [prompt,setPrompt]=useState<string>(initial);
  const [overlay,showOverlay]=useState(false);
  const [stage,setStage]=useState<Stage>();
  const [info,setInfo]=useState('');
  const drag=useRef<{x:number;y:number;yaw:number;pitch:number;film:Film}|null>(null);
  const [film,setFilm]=useState<Film>();
  const [planId,setPlanId]=useState(0);
  const [problem,setProblem]=useState('');
  const [frame,setFrame]=useState(0);
  const [layer,setLayer]=useState(0);
  const [playing,play]=useState(false);
  const [video,setVideo]=useState('');
  const [dirty,setDirty]=useState(false);
  const [loading,setLoading]=useState(false);
  const screen=useRef<HTMLCanvasElement>(null);
  const abort=useRef<AbortController|undefined>(undefined);
  const previous=useRef<Film|undefined>(undefined);

  function load(value:string) {
    if(dirty&&!window.confirm('Replace this edited composition? Download JSON first to keep a copy.'))return;
    play(false);setLoading(true);setProblem('');setPrompt(value);
    request<Film>('/films/plan',{method:'POST',headers,body:JSON.stringify({prompt:value,three})}).then(data=>{
      setPlanId(id=>id+1);
      showOverlay(false);
      setFilm(data);setFrame(Math.min(75,Math.floor(data.scenes[0].frames/2)));
      setLayer(0);setVideo('');setDirty(false);previous.current=undefined;
    }).catch(e=>setProblem(e.message)).finally(()=>setLoading(false));
  }
  useEffect(()=>{load(initial)},[]);
  useEffect(()=>{
    if(!three)return;
    let active=true,current:Stage|undefined;
    import('../../shared/world-render.js').then(({createStage})=>{
      if(active){current=createStage();setStage(current)}
    }).catch(()=>{if(active)setProblem('Could not start WebGL 2. Check hardware acceleration in this browser.')});
    return ()=>{active=false;current?.dispose()};
  },[three]);
  useEffect(()=>()=>{if(video)URL.revokeObjectURL(video)},[video]);
  useEffect(()=>{
    if(!film||!screen.current||(three&&!stage))return;
    try{
      paintFilm(screen.current,film,frame,stage?.draw);
      if(stage)setInfo(stage.info().triangles.toLocaleString('en-US')+' triangles');
    }catch{
      setProblem('WebGL preview unavailable. Close and reopen the studio to reconnect.');
      play(false);
    }
  },[frame,film,stage,three]);
  useEffect(()=>{
    if(!playing||!film)return;
    const start=performance.now(),offset=frame;
    let id:number;
    function tick(now:number) {
      const next=offset+Math.floor((now-start)*.03);
      setFrame(Math.max(0,Math.min(film!.frames-1,next)));
      if(next>=film!.frames-1)play(false);
      else id=requestAnimationFrame(tick);
    }
    id=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(id);
  },[playing,film]);

  let base=0,index=0;
  if(film)while(base+film.scenes[index].frames<=frame)base+=film.scenes[index++].frames;
  const scene=film?.scenes[index];
  const selected=Math.min(layer,(scene?.layers.length??1)-1);
  const item=scene?.layers[selected];
  const seek=(target:number)=>{play(false);setFrame(target);setLayer(0)};
  function edit(patch:Partial<Shot>) {
    if(!film||!scene)return;
    play(false);setVideo('');setDirty(true);setProblem('');
    previous.current=film;
    setFilm({...film,scenes:film.scenes.map((old,i)=>i===index?{...old,...patch}:old)});
  }
  function update(patch:Partial<Layer>) {
    edit({layers:scene!.layers.map((old,i)=>i===selected?{...old,...patch}:old)});
  }
  async function render() {
    if(!film)return;
    play(false);lock(true);setProblem('');
    const control=new AbortController();abort.current=control;
    try {
      const response=await fetch('/api/films/render',{method:'POST',headers,body:JSON.stringify(film),signal:control.signal});
      if(!response.ok)throw new Error((await response.json()).error);
      if(response.headers.get('content-type')!=='video/mp4')throw new Error('Expected MP4.');
      setVideo(URL.createObjectURL(await response.blob()));
    }catch(error){
      setProblem(control.signal.aborted?'Render cancelled.':(error as Error).message);
    }finally{lock(false);abort.current=undefined}
  }
  const disabled=busy||loading;
  const world=scene?.world;
  return <section className={'film'+(three?' world':'')}>
    <div className="film-presets">
      {Object.values(three?worldDirections:directions).map((value,i)=><button key={value} disabled={disabled}
        aria-pressed={prompt===value} onClick={()=>load(value)}>{three?['Form 35','The Sun Gate'][i]:templates[i]}</button>)}
      <small>Development fixture · Silent base</small>
    </div>
    <div className="film-prompt">
      <input aria-label={three?'3D direction':'2D direction'} value={prompt} maxLength={1600} disabled={disabled}
        onChange={e=>setPrompt(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&prompt.trim())load(prompt)}}/>
      <button className="button" onClick={()=>load(prompt)} disabled={disabled||!prompt.trim()}>Plan film</button>
    </div>
    {problem&&<p role="alert">{problem}</p>}
    {film&&scene&&item&&<div className="film-layout">
      <div>
        <canvas width={1280} height={720} ref={screen} aria-label={three?'3D composition preview':'2D composition preview'}
          onPointerDown={e=>{
            if(!world||disabled)return;
            play(false);e.currentTarget.setPointerCapture(e.pointerId);
            drag.current={x:e.clientX,y:e.clientY,yaw:world.camera.yaw,pitch:world.camera.pitch,film};
          }}
          onPointerMove={e=>{
            const d=drag.current;
            if(!world||!d||disabled||!e.currentTarget.hasPointerCapture(e.pointerId))return;
            const yaw=Math.min(180,Math.max(-180,Math.round(d.yaw+(d.x-e.clientX)*.35)));
            const pitch=Math.min(75,Math.max(-75,Math.round(d.pitch+(e.clientY-d.y)*.28)));
            edit({world:{...world,camera:{...world.camera,yaw,pitch}}});
            previous.current=d.film;
          }} onLostPointerCapture={()=>{drag.current=null}}/>
        {world&&<div className="row orbit-help"><small>Drag to orbit this shot</small><small>{info||'Preparing WebGL 2…'}</small></div>}
        <div className="film-scrub">
          <button aria-label={playing?'Pause film':'Play film'} onClick={()=>{
            if(frame===film.frames-1)setFrame(0);play(!playing);
          }}><Icon name={playing?'pause':'play'} size={18}/></button>
          <input type="range" min={0} max={film.frames-1} aria-label="Film frame" value={frame} onChange={e=>seek(+e.target.value)}/>
          <output>{clock(frame)} / {clock(film.frames)}</output>
        </div>
        <div className="film-scenes">
          {film.scenes.map((s,i)=><button key={i} aria-pressed={index===i}
            onClick={()=>seek(film.scenes.slice(0,i).reduce((n,s)=>s.frames+n,0)+Math.floor(s.frames/2))}>
            <small>{String(i+1).padStart(2,'0')} · {seconds(s.frames)}s</small><span>{s.name}</span>
          </button>)}
        </div>
      </div>
      <fieldset disabled={disabled||playing}>
        <div className="row"><b>{scene.name}</b>
          <button disabled={!previous.current} onClick={()=>{
            setFilm(previous.current);previous.current=undefined;setVideo('');setLayer(0);
          }}>Undo</button>
        </div>
        {world&&<div className="film-presets">
          <button aria-pressed={!overlay} onClick={()=>showOverlay(false)}>3D scene</button>
          <button aria-pressed={overlay} onClick={()=>showOverlay(true)}>2D layers</button>
        </div>}
        {world&&!overlay?<WorldControls key={planId+'-'+index} world={world} edit={world=>edit({world})}
          seek={progress=>seek(base+Math.round(progress*(scene.frames-1)))}/>:<>
        <label>Layer<select aria-label="Layer" value={selected} onChange={e=>setLayer(+e.target.value)}>
          {scene.layers.map((l,i)=><option key={i} value={i}>{i+1} · {l.text||l.kind}</option>)}
        </select></label>
        {item.kind==='type'&&<label>Text<input maxLength={120} value={item.text} onChange={e=>update({text:e.target.value})}/></label>}
        <div className="film-fields">
          <label>Transition<select disabled={!index} value={scene.transition} onChange={e=>edit({transition:e.target.value as Shot['transition']})}>
            {transitions.map(t=><option key={t}>{t}</option>)}</select></label>
          {!world&&<label>Background<input type="color" value={scene.background} onChange={e=>edit({background:e.target.value})}/></label>}
          {['type','star','circle','bar','spark','plot','burst'].includes(item.kind)&&
            <label>Layer color<input type="color" value={item.color} onChange={e=>update({color:e.target.value})}/></label>}
          <label>Entrance<select value={item.enter} onChange={e=>update({enter:e.target.value as Layer['enter']})}>
            {['none','fade','pop','rise',...(item.kind==='type'?['letters']:[])].map(k=><option key={k}>{k}</option>)}
          </select></label>
        </div>
        <label>End scale · {item.to.scale.toFixed(2)}×<input type="range" min=".05" max="4" step=".01" value={item.to.scale}
          onChange={e=>update({to:{...item.to,scale:+e.target.value}})}/></label>
        <label>{world?'Overlay zoom':'Camera zoom'} · {scene.camera.to.scale.toFixed(2)}×<input type="range" min="1" max="1.6" step=".01" value={scene.camera.to.scale}
          onChange={e=>edit({camera:{...scene.camera,to:{...scene.camera.to,scale:+e.target.value}}})}/></label>
        <details>
          <summary>Position and timing</summary>
          <div className="film-fields">
            {(['from','to'] as const).flatMap(key=>(['x','y'] as const).map(axis=>{
              const max=axis==='x'?2560:1440;
              return <label key={key+axis}>{key==='from'?'Start':'End'} {axis.toUpperCase()} · {item[key][axis]}
                <input type="range" min={-max} max={max} value={item[key][axis]}
                  onChange={e=>update({[key]:{...item[key],[axis]:+e.target.value}})}/>
              </label>;
            }))}
            <label>In · {item.start}f<input type="range" min="0" max={item.end-1} value={item.start}
              onChange={e=>update({start:+e.target.value})}/></label>
            <label>Out · {item.end}f<input type="range" min={item.start+1} max={scene.frames} value={item.end}
              onChange={e=>update({end:+e.target.value})}/></label>
            {item.kind==='type'&&<label>Size · {item.size}px<input type="range" min="12" max="440" value={item.size}
              onChange={e=>update({size:+e.target.value})}/></label>}
          </div>
        </details>
        <div className="film-actions">
          <button className="button" disabled={scene.layers.length>=24} onClick={()=>{
            const center={x:640,y:360,angle:0,scale:1};
            edit({layers:[...scene.layers,{...item,kind:'type',text:'Your title',align:'center',color:'#FFFFFF',
              size:60,face:'display',from:center,to:center,start:0,end:scene.frames,enter:'rise',values:[]}]});
            setLayer(scene.layers.length);
          }}>+ Text</button>
          <button className="button" disabled={scene.layers.length===1} onClick={()=>{
            edit({layers:scene.layers.filter((_,i)=>i!==selected)});setLayer(0);
          }}>Remove</button>
        </div>
        </>}
      </fieldset>
    </div>}
    {film&&<Soundtrack key={planId} source={{film}} lines={defaultLines(film)}
      disabled={disabled||playing} lock={lock} frames={film.scenes.map(s=>s.frames)}/>}
    {film&&<footer>
      <small>{film.width} × {film.height} · 30 fps · {film.frames} frames<br/>Keep edits with a JSON download before closing.</small>
      <div className="film-actions">
        <a className="button" download="composition.json" href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(film,null,2))}>Download JSON</a>
        {busy?(abort.current?<button className="button" onClick={()=>abort.current?.abort()}>Cancel render</button>:null):
          video?<a className="button primary" download="film.mp4" href={video}>Download MP4</a>:
          <button className="button primary" disabled={loading||film.scenes.some(s=>s.layers.some(l=>l.kind==='type'&&!l.text.trim()))}
            onClick={render}><Icon name="export" size={16}/>Render MP4</button>}
      </div>
    </footer>}
    {busy&&abort.current&&<p role="status">Rendering locally with HyperFrames and FFmpeg. Keep this window open.</p>}
  </section>;
}
