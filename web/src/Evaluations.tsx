import {useEffect,useState} from 'react';
import type {Specification} from '../../shared/creative.ts';
import type {Benchmark,WorkspaceMetrics} from '../../shared/evaluations.ts';
import {request} from './api.ts';
import {UsageLine} from './Creative.tsx';
import './evaluations.css';

const seconds=(ms:number)=>(ms/1000).toFixed(2)+' s';
const percent=(n:number,total:number)=>total?(100*n/total).toFixed(1)+'%':'—';
const tabs=['Benchmark','Workspace','Creative review'];
const base='/stage-11/';
const criteria=['Prompt adherence','Emotional tone','Narrative clarity','Visual consistency','Motion quality'];

function Metric({label,value,note}:{label:string;value:string|number;note:string}){
  return <div><small>{label}</small><strong>{value}</strong><small>{note}</small></div>;
}

function Sample({before,after,review}:{before:Benchmark;after:Benchmark;review:()=>void}){
  const [full,edit,feedback]=after.rounds;
  const baseline=before.rounds[1];
  const rows=[['Full render',full],['Before edit optimization',baseline],['Optimized edit',edit],['Feedback only',feedback]] as const;
  const max=Math.max(...rows.map(([,r])=>r.elapsedMs));
  const change=Math.round((1-edit.elapsedMs/baseline.elapsedMs)*100);
  return <>
    <div className="ev-heading"><h3>A Drop’s Journey</h3><small>Recorded locally · 6 s · 960 × 540 · 30 fps</small></div>
    <div className="ev-metrics">
      <Metric label="One-scene edit" value={seconds(edit.elapsedMs)} note={change+'% less time vs baseline'}/>
      <Metric label="Frame cache hits" value={percent(edit.reusedFrames,edit.frames)} note={edit.reusedFrames+' of '+edit.frames+' frames reused'}/>
      <Metric label="External cost" value="$0.00" note="Per local export"/>
      <Metric label="Exports verified" value={after.rounds.length+' / 3'} note="Single benchmark run"/>
    </div>
    <div className="ev-compare">
      <div className="ev-block"><h3>Production time</h3>
        {rows.map(([label,r])=><div className="ev-bar" key={label}>
          <span>{label}</span><div><i style={{width:(100*r.elapsedMs/max)+'%'}}/></div><b>{seconds(r.elapsedMs)}</b>
        </div>)}
        <small>Worker start through export, including verification</small>
      </div>
      <div className="ev-block"><h3>Quality checks</h3>
        <dl>
          <div><dt>Motion sample</dt><dd>{edit.unique} distinct frames</dd></div>
          <div><dt>Decoded changes</dt><dd>Scene 02 only</dd></div>
          <div><dt>Baseline MP4</dt><dd>{edit.sha256===baseline.sha256?'Exact match':'Differs'}</dd></div>
        </dl>
        <button onClick={review}>Review creative quality →</button>
      </div>
    </div>
    <div className="ev-heading"><h3>Regeneration by scene</h3><small>Only the middle title changed</small></div>
    <div className="ev-strip">{edit.reused.map((hit,i)=><figure key={i}>
      <img alt={['Into the air','Clouds over the lake','Back to the lake'][i]} src={base+'scene-'+(i+1)+'.png'}/>
      <figcaption><span>0{i+1} · {i*2}–{i*2+2} s</span><b className={hit?'':'fresh'}>{hit?'Reused':'Rendered'}</b></figcaption>
    </figure>)}</div>
    <small>Excludes hardware and power. <a href={base+'before.json'} download>Baseline JSON</a> · <a href={base+'after.json'} download>Optimized JSON</a></small>
  </>;
}

function Review({sample,workspace}:{sample:Benchmark;workspace:string}){
  const key='veox.review.'+workspace+'.'+sample.rounds[1].sha256;
  const [original,compare]=useState(false);
  const [saved,status]=useState('');
  const [marks,set]=useState<Record<string,string>>(()=>{
    try{return JSON.parse(localStorage.getItem(key)??'{}')??{};}catch{return {};}
  });
  function update(name:string,value:string){
    const next={...marks,[name]:value};
    set(next);
    try{localStorage.setItem(key,JSON.stringify(next));status('Saved in this browser');}
    catch{status('Storage unavailable. Changes will be lost on close.');}
  }
  return <div className="ev-review">
    <div>
      <h3>A Drop’s Journey</h3>
      <p>{sample.input.prompt}</p>
      <video key={String(original)} src={base+(original?'original':'edited')+'.mp4'} controls playsInline aria-label="Review movie"/>
      <button onClick={()=>compare(!original)}>Show {original?'edited':'original'} version</button>
      <p>Check the title at 2 seconds. The edited version should read “Clouds over the lake”.</p>
    </div>
    <div>
      <h3>Rate the edited video</h3>
      <p>1 misses the brief · 3 partly meets it · 5 fully meets it</p>
      {criteria.map(label=><label key={label}>{label}
        <select value={marks[label]??''} onChange={e=>update(label,e.target.value)}>
          <option value="">Pending</option>{[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}
        </select></label>)}
      <textarea aria-label="Review notes" maxLength={1200} placeholder="What should change and when?" value={marks.notes??''} onChange={e=>update('notes',e.target.value)}/>
      <small role="status">{saved||'Private to this browser. Ratings do not approve scenes.'}</small>
    </div>
  </div>;
}

function Workspace({plans}:{plans:Specification[]}){
  const [data,update]=useState<WorkspaceMetrics>();
  const [failed,fail]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    request<WorkspaceMetrics>('/evaluations',{signal:controller.signal}).then(update).catch(()=>{if(!controller.signal.aborted)fail(true);});
    return ()=>controller.abort();
  },[]);
  if(!data)return <p>{failed?'Usage unavailable. Check the API and reopen Workspace.':'Loading workspace usage…'}</p>;
  const {mixes:m}=data;
  const tokens=plans.reduce((n,p)=>n+p.usage.inputTokens+p.usage.outputTokens,0);
  const cost=plans.reduce((n,p)=>n+p.usage.costUSD,0);
  return <>
    <div className="ev-heading"><h3>Saved productions</h3><small>Latest {data.runs} runs · Up to 100 · This browser owner</small></div>
    <div className="ev-metrics">
      <Metric label="Completed" value={data.completed+' / '+data.runs} note={data.failed+' failed · '+data.cancelled+' cancelled'}/>
      <Metric label="Frame cache hits" value={percent(data.reused,data.frames)} note={data.reused+' of '+data.frames+' frames'}/>
      <Metric label="Mean turnaround" value={data.completed?seconds(data.elapsedMs/data.completed):'—'} note="Includes review pauses"/>
      <Metric label="Segment render time" value={data.timedFrames?seconds(data.renderMs):'—'} note={data.timedFrames+' frames tracked'}/>
    </div>
    <p>Frame and time totals cover completed runs. Local production has a $0 external budget. Hardware and power are excluded.</p>
    <div className="ev-compare">
      <div className="ev-block"><h3>Mixes this API session</h3>
        <dl>{[['Finished / stopped',m.completed+' / '+m.stopped],['Total mix time',seconds(m.elapsedMs)],['Video bases reused',m.baseHits],
          ['Assets reused / made',m.hits+' / '+m.generated],['Cloud attempts',m.attempts],['Reported new tokens',m.tokens],
          ['Unmetered speech results',m.unmeteredSpeech]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        <small>Free-plan estimate only. Check actual charges with the provider.</small>
      </div>
      <div className="ev-block"><h3>Planning usage</h3>
        <p>{plans.length} saved storyboards · {tokens} tokens · ${cost.toFixed(2)} external</p>
        {plans.map((p,i)=><div key={i}><h4>{p.storyboard.brief.title}</h4><UsageLine usage={p.usage}/></div>)}
      </div>
    </div>
  </>;
}

export function Evaluations({plans,workspace}:{plans:Specification[];workspace:string}){
  const [tab,open]=useState(0);
  const [runs,load]=useState<Benchmark[]>();
  useEffect(()=>{
    Promise.all(['before','after'].map(async name=>{
      const response=await fetch(base+name+'.json');
      if(!response.ok)throw new Error();
      return response.json();
    })).then(load).catch(()=>load([]));
  },[]);
  return <section className="evaluations">
    <nav aria-label="Evaluation views">{tabs.map((label,i)=><button key={label} aria-pressed={tab===i} onClick={()=>open(i)}>{label}</button>)}</nav>
    {tab===1?<Workspace plans={plans}/>:!runs?.length?<p>{runs?'Benchmark unavailable.':'Loading benchmark…'}</p>:
      tab===0?<Sample before={runs[0]} after={runs[1]} review={()=>open(2)}/>:<Review sample={runs[1]} workspace={workspace}/>}
  </section>;
}
