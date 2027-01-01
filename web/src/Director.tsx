import {useEffect,useRef,useState} from 'react';
import type {ReactNode} from 'react';
import type {Account} from '../../shared/accounts.ts';
import {inProgress,styles} from '../../shared/director.ts';
import type {Command,Conversation,Setup,Style,Submission,Summary} from '../../shared/director.ts';
import {request} from './api.ts';
import {Icon} from './Icon.tsx';
import {Connections,Popup,SceneEditor} from './DirectorPanels.tsx';
import {VoiceInput} from './VoiceInput.tsx';
import mark from './mark.svg';
import './director.css';

type Panel='Sign in'|'API connections'|'Search chats'|'My videos'|'Account'|'Edit scene';
type Props={account:Account|null;signIn:ReactNode;signOut:()=>Promise<void>;initialPrompt:string;initialStyle:Style;remember:(s:string,style:Style)=>void};
const titles = {planning:'Planning',illustrating:'Creating scenes',rendering:'Animating',mixing:'Mixing audio',
  draft:'Ready to export',complete:'Video ready',cancelled:'Stopped',failed:'Needs attention'};
const ideas=[
  ['spark','Tell a story','Tell a 2D story about a firefly guiding a lost constellation home. Use a gentle voice and piano.'],
  ['cube','Show a product','Create a 3D launch film for a ceramic watch. Orbit the dial at sunrise with a slow electronic score.'],
  ['board','Explain an idea','Explain how a solar eclipse works in 30 seconds with clear animation and English narration.'],
] as const;

const cartoonIdeas=[
  ['spark','Three elephants, one ball','Three baby elephants play with a big red ball in a green meadow.'],
  ['spark','The big catch','A man in a straw hat fishes from a wooden pier. He pulls hard and a big orange fish jumps out of the pond.'],
  ['spark','Kingfisher','A blue kingfisher flies over a quiet river at sunrise, dives with a splash and flies up with a small fish.'],
] as const;

export function Director({account,signIn,signOut,initialPrompt,initialStyle,remember}:Props){
  const workspace=account?.active??'';
  const [panel,show]=useState<Panel>();
  const [drawer,toggle]=useState(()=>innerWidth>800);
  const [inspect,setInspect]=useState(()=>innerWidth>1050);
  const [style,choose]=useState<Style>(initialStyle);
  const [prompt,write]=useState(initialPrompt);
  const [list,setList]=useState<Summary[]>([]);
  const [setup,setSetup]=useState<Setup>();
  const [chat,open]=useState<Conversation>();
  const [target,select]=useState<string>();
  const [filter,search]=useState('');
  const [busy,pending]=useState(false);
  const [error,report]=useState('');
  const retry=useRef<{key:string;requestId:string}|null>(null);
  const input=useRef<HTMLTextAreaElement>(null);
  const bottom=useRef<HTMLDivElement>(null);
  const scene=chat?.scenes.find(s=>s.id===target);
  const editable=chat?.editable&&(chat.status==='complete'||chat.status==='draft');
  const working=chat&&inProgress(chat.status);
  const running=chat?.id&&working?chat.id:undefined;
  const revision=chat?.revision;
  const headers={'X-VeoX-Workspace':workspace};
  const connected=!!setup?.available;
  const cartoon=chat?chat.cartoon:setup?.cartoon;
  const active=account?.workspaces.find(w=>w.id===workspace);

  function update(value:Conversation){
    open(value);
    const {title,id,status,revision,editable}=value;
    setList(rows=>[{title,id,status,revision,editable},...rows.filter(c=>c.id!==id)]);
  }
  useEffect(()=>{
    if(!workspace)return;
    const controller=new AbortController();
    const options={headers,signal:controller.signal};
    request<Setup>('/director/connections',options).then(async data=>{
      if(controller.signal.aborted)return;
      setSetup(data);
      const rows=await request<Summary[]>('/director/chats',options);
      if(!controller.signal.aborted)setList(previous=>[...previous,...rows.filter(r=>!previous.some(p=>p.id===r.id))]);
    }).catch(()=>{if(!controller.signal.aborted)report('Could not reach the studio API. Reload to retry.');});
    return ()=>controller.abort();
  },[workspace]);
  useEffect(()=>{
    if(!running||busy)return;
    const controller=new AbortController();
    let timer:number;
    async function poll(){
      try{
        const value=await request<Conversation>('/director/chats/'+encodeURIComponent(running!),{headers,signal:controller.signal});
        if(controller.signal.aborted)return;
        if(value.revision>=revision!)update(value);
        report(old=>old==='Reconnecting to your video…'?'':old);
      }catch{if(!controller.signal.aborted)report('Reconnecting to your video…');}
      if(!controller.signal.aborted)timer=window.setTimeout(poll,1500);
    }
    timer=window.setTimeout(poll,700);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[running,revision,busy,workspace]);
  useEffect(()=>{bottom.current?.scrollIntoView({block:'end'});},[chat?.id,chat?.messages.length,chat?.video]);
  function modal(next:Panel){
    search('');
    if(!account)remember(prompt,style);
    show(account?next:'Sign in');
    if(innerWidth<=800)toggle(false);
  }
  function ready(voice=false){
    if(!account){modal('Sign in');return false;}
    if(setup?.preview){
      if(voice&&setup.preview!=='gemini'){
        report('Type a prompt, or connect Gemini to use the microphone.');
        return false;
      }
      return true;
    }
    if(!connected||setup.message||setup.connections.some(c=>!c.connected&&(voice?c.service==='transcription':c.service!=='transcription'))){
      modal('API connections');return false;
    }
    return true;
  }
  function fresh(){
    if(busy)return;
    open(undefined);select(undefined);write('');report('');choose('Auto');show(undefined);
    if(innerWidth<=800)toggle(false);
    input.current?.focus();
  }
  async function load(id:string){
    if(busy)return;
    pending(true);report('');show(undefined);
    if(innerWidth<=800)toggle(false);
    try{
      const result=await request<Conversation>('/director/chats/'+encodeURIComponent(id),{headers});
      update(result);select(undefined);write('');
    }catch(e){report((e as Error).message);}
    finally{pending(false);}
  }
  async function submit(command:Command){
    if(busy||(!chat&&command.kind!=='create'))return;
    if(command.kind!=='cancel'&&command.kind!=='adjust'&&!ready())return;
    const body={workspace,id:chat?.id,revision,command};
    const key=JSON.stringify(body);
    if(retry.current?.key!==key)retry.current={key,requestId:crypto.randomUUID()};
    const payload:Submission={...body,requestId:retry.current.requestId};
    pending(true);report('');
    try{
      const next=await request<Conversation>('/director/commands',{
        method:'POST',headers:{...headers,'Content-Type':'application/json','X-VeoX-Request':'1'},body:JSON.stringify(payload),
      });
      retry.current=null;
      update(next);
      if(command.kind==='create'||command.kind==='direct')write('');
      select(undefined);show(undefined);
      if(command.kind==='create')setInspect(innerWidth>1050);
    }catch(e){report((e as Error).message);}
    finally{pending(false);}
  }
  const text=prompt.trim();
  useEffect(()=>{
    if(!workspace||!list.some(c=>c.id!==chat?.id&&inProgress(c.status)))return;
    const controller=new AbortController();
    const timer=window.setTimeout(async()=>{
      try{
        const newer=await request<Summary[]>('/director/chats',{headers,signal:controller.signal});
        if(!controller.signal.aborted)setList(newer);
      }catch{if(!controller.signal.aborted)setList(current=>[...current]);}
    },5000);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[list,workspace,chat?.id]);
  function send(){
    if(text)void submit(chat?{kind:'direct',text,sceneId:target}:{kind:'create',text,style});
  }
  function focusScene(id:string){
    select(id);
    document.getElementById('scene-'+id)?.scrollIntoView({block:'center'});
    if(innerWidth<=1050)setInspect(false);
    input.current?.focus();
  }
  const matches=list.filter(c=>(panel!=='My videos'||c.editable)&&c.title.toLowerCase().includes(filter.trim().toLowerCase()));
  const cards=chat?.scenes.map((s,i)=><article className="vx-scene" key={s.id} id={'scene-'+s.id} data-selected={target===s.id}>
    {s.preview?<img src={s.preview} alt={s.title}/>:working&&<div className="vx-wait"><Icon name="board" size={24}/>{cartoon?'Being made':'Awaiting artwork'}</div>}
    <div><small>{cartoon?'Shot':'Scene'} {String(i+1).padStart(2,'0')} · {s.seconds}s</small><h3>{s.title}</h3>
      <p>{s.transcript}</p>
      {s.appearance.text&&<small>On screen · {s.appearance.text}</small>}
      {s.locked? <small>Locked</small>:<div className="vx-tools">
        <button disabled={busy} onClick={()=>focusScene(s.id)}><Icon name="chat" size={15}/>{cartoon?'Change this shot':'Direct scene'}</button>
        {editable&&!chat.cartoon&&<button disabled={busy} onClick={()=>{select(s.id);show('Edit scene');}}>
          <Icon name="sliders" size={15}/>Edit</button>}
      </div>}
    </div>
  </article>);
  const composer=<div className="vx-composer">
    {scene&&<button className="vx-target" onClick={()=>select(undefined)}>{scene.title}<Icon name="close" size={14}/></button>}
    <textarea aria-label="Message VeoX" ref={input} rows={2} maxLength={3000} value={prompt} disabled={busy}
      onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send();}}}
      onChange={e=>write(e.target.value)}
      placeholder={scene?'What should change in this scene?':chat?(cartoon?'Describe a change…':'Describe a change or add another scene…'):'Describe the video you want to make…'}/>
    <div className="vx-tools">
      {chat||cartoon?<small>{chat?(cartoon?'Cartoon':chat.style)+' · Revision '+revision:'Cartoon · any subject, in any language'}</small>:<div className="vx-style" aria-label="Animation style">
        {styles.map(s=><button key={s} disabled={busy} onClick={()=>choose(s)} aria-pressed={style===s}>
          <Icon size={16} name={s==='2D'?'board':s==='3D'?'cube':'spark'}/>{s}</button>)}
      </div>}
      <span className="vx-space"/>
      <VoiceInput key={chat?.id??'new'} workspace={workspace} ready={()=>ready(true)} report={report} disabled={busy}
        append={s=>{write(old=>(old+' '+s).trim());input.current?.focus();}}/>
      <button className="vx-send" aria-label={chat?'Send direction':'Create video'} disabled={!text||busy} onClick={send}>
        <Icon name="send" size={21}/></button>
    </div>
  </div>;

  return <div className="vx" data-nav={drawer}>
    {drawer&&<>
      <button className="vx-scrim" aria-label="Dismiss sidebar" onClick={()=>toggle(false)}/>
      <nav className="vx-nav">
        <div className="row"><div className="brand"><img src={mark} alt=""/>VeoX <em>AI</em></div>
          <button aria-label="Hide sidebar" onClick={()=>toggle(false)}><Icon name="panel"/></button></div>
        <button className="vx-new" onClick={fresh} disabled={busy}><Icon name="plus"/>New chat</button>
        <button onClick={()=>modal('Search chats')}><Icon name="search"/>Search chats</button>
        <button onClick={()=>modal('My videos')}><Icon name="preview"/>My videos</button>
        <button onClick={()=>modal('API connections')}><Icon name="plug"/>API connections</button>
        <h4>Recent chats</h4>
        <div className="vx-recent">{list.slice(0,30).map(c=><button key={c.id} title={c.title}
          disabled={busy} aria-pressed={chat?.id===c.id} onClick={()=>load(c.id)}>
          {inProgress(c.status)&&<i/>}<span>{c.title}</span>
        </button>)}
        {!list.length&&<small>Your conversations will appear here.</small>}</div>
        <button className="vx-user" onClick={()=>modal('Account')}>
          <b>{account?.name.slice(0,1).toUpperCase()??<Icon name="arrow"/>}</b>
          <span>{account?.name??'Sign in'}<small>{active?.name??'Open your workspace'}</small></span>
          <Icon name="gear"/>
        </button>
      </nav>
    </>}
    <main className="vx-center">
      <header className="vx-head">
        {!drawer&&<button aria-label="Open sidebar" onClick={()=>toggle(true)}><Icon name="panel" size={21}/></button>}
        <strong>{chat?.title??'New chat'}</strong><span className="vx-space"/>
        {chat&&<button onClick={()=>setInspect(!inspect)} aria-pressed={inspect}><Icon name="activity"/>Production</button>}
        {!account&&<button className="vx-login" onClick={()=>modal('Sign in')}>Sign in</button>}
        {account&&!chat&&<button onClick={()=>modal('API connections')}><Icon name="plug" size={16}/>Connections</button>}
      </header>
      {!chat?<section className="vx-start">
        <div className="vx-home">
          <div className="vx-symbol"><img src={mark} alt="VeoX"/></div>
          <h1>What should we <em>animate?</em></h1>
          {composer}
          <small className="vx-format">{setup?.preview
            ?(setup.preview==='gemini'?'Gemini planning + local render':'Local preview · No keys needed')+' · 1080p · 4s'
            :(cartoon?'1080p · 24 fps · Landscape · ':'1080p · 30 fps · Landscape · ')+(cartoon?'up to 15s':'15–30s by default')}</small>
          <div className="vx-ideas">{(cartoon?cartoonIdeas:ideas).map(([icon,label,value])=><button key={label} disabled={busy}
            onClick={()=>{write(value);choose(cartoon?'Auto':icon==='cube'?'3D':icon==='spark'?'2D':'Auto');input.current?.focus();}}>
            <Icon name={icon} size={16}/>{label}</button>)}</div>
          {busy&&<p role="status">Contacting your studio…</p>}
          {error&&<p role="alert">{error}</p>}
        </div>
      </section>:<>
        <section className="vx-stream"><div>
          {chat.messages.map((m,i)=><div key={i} className={'vx-message vx-'+m.role}>
            {m.role==='assistant'&&<img src={mark} alt="VeoX"/>}<span>{m.text}</span>
          </div>)}
          <div className="vx-status" role="status">{working&&<i/>}{chat.status==='rendering'?chat.tasks[2].name:
            (working&&(chat.preview||chat.cartoon)?chat.tasks.find(t=>t.state==='running')?.name:undefined)??titles[chat.status]}</div>
          {chat.error&&<p role="alert">{chat.error}</p>}
          {cards}
          {chat.video&&<>
            {chat.status!=='complete'&&<small>{cartoon?'Film before your last change':'Previous export · This video excludes your latest changes.'}</small>}
            <video key={chat.video} controls playsInline src={chat.video} aria-label="Completed film" onLoadedMetadata={()=>bottom.current?.scrollIntoView({block:'end'})}>
              {chat.captions&&<track default kind="captions" src={chat.captions} srcLang="en"/>}
            </video>
            {chat.musicCredit&&<p><small>Music from <a href={'https://freesound.org/s/'+chat.musicCredit.id+'/'} target="_blank" rel="noopener noreferrer">Freesound · {chat.musicCredit.name} by {chat.musicCredit.artist}</a> · CC0 · Private, noncommercial test only</small></p>}
            <div className="vx-tools"><a className="button primary" download href={chat.video}>Download video</a>
              {chat.captions&&<a download href={chat.captions}>Captions</a>}</div>
          </>}
          <div ref={bottom}/>
        </div></section>
        <div className="vx-dock">
          <div className="row">
            <small>{cartoon?(working?'You can send a change now. It starts the work again from there.':chat.status==='complete'?'Write a change below and VeoX makes the film again.':'Try again goes on from the finished parts.'):
              working?'A saved change stops this render. Export the revision when ready.':chat.status==='draft'?'Changes saved. Choose Export to render.':'Select a scene or describe your change below.'}</small>
            {working?<button className="button" disabled={busy} onClick={()=>submit({kind:'cancel'})}>Stop</button>:
              chat.status!=='complete'&&<button className="button primary" disabled={busy||!!text}
                onClick={()=>submit({kind:'export'})}>{cartoon?'Try again':'Export'}</button>}
          </div>
          {error&&<p role="alert">{error}</p>}{composer}
        </div>
      </>}
    </main>
    {chat&&inspect&&<aside className="vx-inspect">
      <div className="row"><h2>Production</h2><button aria-label="Close production" onClick={()=>setInspect(false)}><Icon name="close"/></button></div>
      <h4>Background tasks</h4>
      {chat.scenes.length>0&&<small className="vx-count">{chat.scenes.filter(s=>s.preview).length} of {chat.scenes.length} {cartoon?'shots':'illustrations'} ready · {+chat.scenes.reduce((n,s)=>n+s.seconds,0).toFixed(1)}s</small>}
      {chat.tasks.map((t,i)=><div className="vx-task" key={i} data-state={t.state}>
        <Icon name={t.state==='done'?'check':t.state==='running'?'activity':'clock'}/>{t.name}<small>{t.state}</small>
      </div>)}
      <h4>{cartoon?'Shots':'Scene transcript'}</h4>
      {chat.scenes.map((s,i)=><button className="vx-line" key={s.id} disabled={s.locked} onClick={()=>focusScene(s.id)}>
        <small>{i+1}</small><span>{s.transcript||s.title}</span></button>)}
    </aside>}
    {panel&&<Popup title={panel} close={()=>show(undefined)}>
      {panel==='Sign in'&&signIn}
      {panel==='Account'&&<><p>{account?.email}</p><p>{active?.name}</p>
        <p>Account ID<br/><code>{account?.id}</code></p>
        <button className="button" onClick={()=>signOut().catch(e=>report(e.message))}>Sign out</button></>}
      {panel==='API connections'&&<Connections setup={setup} workspace={workspace} update={setSetup}/>}
      {panel==='Edit scene'&&scene&&editable&&<SceneEditor scene={scene} busy={busy}
        save={appearance=>submit({kind:'adjust',appearance,sceneId:scene.id})}/>}
      {(panel==='Search chats'||panel==='My videos')&&<>
        <input type="search" autoFocus value={filter} placeholder="Search by title" aria-label="Search by title"
          onChange={e=>search(e.target.value)}/>
        {matches.map(c=><button className="choice" key={c.id} onClick={()=>load(c.id)}>
          <strong>{c.title}</strong><small>{titles[c.status]}</small></button>)}
        {!matches.length&&<p>{filter?'No matches.':panel==='My videos'?'Your finished videos will appear here.':'Start a new chat to create your first video.'}</p>}
      </>}
      {error&&<p role="alert">{error}</p>}
    </Popup>}
  </div>;
}
