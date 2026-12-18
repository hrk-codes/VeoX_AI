import {useEffect,useState,useRef} from 'react';
import type {FormEvent} from 'react';
import type {Account} from '../../shared/accounts.ts';
import {plans} from '../../shared/accounts.ts';
import type {Project} from '../../shared/projects.ts';
import {request} from './api.ts';
import {Director} from './Director.tsx';
declare const __VEOX_HOSTED__:boolean;
const classicEnabled=!__VEOX_HOSTED__&&location.hash==='#classic';
import mark from './mark.svg';
import './accounts.css';

async function post(path:string,data:object={}){
  return request('/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-VeoX-Request':'1'},
    body:JSON.stringify(data)});
}
const readAccount=()=>request<Account|null>('/account');
function notify(){
  const other=new BroadcastChannel('veox-session');
  other.postMessage('changed');
  other.close();
}
function SignIn({enter,compact=false}:{enter:(account:Account)=>void;compact?:boolean}){
  const [create,setCreate]=useState(false);
  const [error,report]=useState('');
  const [busy,working]=useState(false);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    const fields=Object.fromEntries(new FormData(e.currentTarget));
    working(true);report('');
    try{
      await post(create?'register':'login',fields);
      const account=await readAccount();
      if(!account)throw new Error('Enable cookies to sign in.');
      notify();enter(account);
    }catch(err){report((err as Error).message);}
    finally{working(false);}
  }
  const form = <form onSubmit={submit} className="account-form">
        <div className="entry-label">VEOX STUDIO</div>
        <h1>{create?'Create your account':'Welcome back'}</h1>
        <p>{create?'Start with an empty, private workspace.':'Sign in to open your projects and continue editing.'}</p>
        {create&&<label>Display name<input name="name" required maxLength={60} autoComplete="name" placeholder="Your name"/></label>}
        <label>Email<input type="email" name="email" required autoComplete="username" maxLength={254} placeholder="you@example.com"/></label>
        <label>Password<input type="password" name="password" autoComplete={create?'new-password':'current-password'}
          required minLength={12} maxLength={128} placeholder={create?'At least 12 characters':'Your password'}/></label>
        {error&&<p role="alert">{error}</p>}
        <button className="button primary" disabled={busy}>{busy?'Please wait…':create?'Create account':'Sign in'}</button>
        <p>{create?'Already registered?':'New to VeoX?'} <button className="account-link" type="button"
          disabled={busy} onClick={()=>{setCreate(!create);report('');}}>{create?'Sign in':'Create account'}</button></p>

        <small><a href="/notices.txt" target="_blank" rel="noreferrer">Third-party notices</a></small>
      </form>;
  if(compact)return form;
  return <main className="entry">
    <div className="entry-visual" style={{'--classic-cover':'url(/sun-gate.jpg)'} as React.CSSProperties}>
      <div className="brand"><img src={mark} alt=""/>VeoX <em>AI</em></div>
    </div>
    <div className="entry-content">{form}</div>
  </main>;
}

export function Shell(){
  const [Classic,setClassic]=useState<typeof import('./App.tsx').App>();
  useEffect(()=>{
    if(!__VEOX_HOSTED__&&classicEnabled)void import('./App.tsx').then(module=>setClassic(()=>module.App));
  },[]);
  const guestPrompt=useRef('');
  const guestStyle=useRef<import('../../shared/director.ts').Style>('Auto');
  const [account,set]=useState<Account|null>();
  const [failed,fail]=useState(false);
  useEffect(()=>{
    let stopped=false;
    async function refresh(){
      try{
        const current=await readAccount();
        if(!stopped){set(current);fail(false);}
      }catch{if(!stopped)fail(true);}
    }
    void refresh();
    const channel=new BroadcastChannel('veox-session');
    channel.onmessage=()=>{set(undefined);void refresh();};
    const timer=setInterval(()=>{if(document.visibilityState==='visible')void refresh();},60000);
    const focus=()=>{if(document.visibilityState==='visible')void refresh();};
    document.addEventListener('visibilitychange',focus);
    return ()=>{stopped=true;channel.close();clearInterval(timer);document.removeEventListener('visibilitychange',focus);};
  },[]);
  if(account===undefined)return <div className="account-loading">{failed?
    <button onClick={()=>location.reload()}>Account service unavailable · Retry</button>:'Opening VeoX…'}</div>;
  if(classicEnabled){
    if(!Classic)return <div className="account-loading">Opening studio…</div>;
    if(!account)return <SignIn enter={set}/>;
    return <Classic key={account.active} account={account} onAccount={set}/>;
  }
  return <Director key={account?.active ?? 'guest'} account={account}
    initialPrompt={guestPrompt.current} initialStyle={guestStyle.current} remember={(s,style)=>{guestPrompt.current=s;guestStyle.current=style;}}
    signIn={<SignIn compact enter={set}/>} signOut={async()=>{
      guestPrompt.current='';guestStyle.current='Auto';
      await post('logout');
      notify();
      set(null);
    }}/>;
}

type Props={account:Account;projects:Project[];onAccount:(a:Account|null)=>void;
  open:(id:string)=>void;create:()=>void;metrics:()=>void};
export function WorkspacePanel({account,projects,onAccount,open,create,metrics}:Props){
  const [tab,select]=useState('Library');
  const [query,search]=useState('');
  const [busy,working]=useState(false);
  const [error,report]=useState('');
  const [note,say]=useState('');
  const current=account.workspaces.find(w=>w.id===account.active)!;
  const limits=plans[current.plan];
  useEffect(()=>{let closed=false;readAccount().then(a=>{if(!closed)onAccount(a);}).catch(()=>report('Could not refresh usage.'));
    return ()=>{closed=true;};},[onAccount]);
  async function change(route:string,data:object={},message='Saved'){
    if(busy)return;
    working(true);report('');say('');
    try{
      await post(route,data);
      if(['logout','password','workspaces','workspaces/select','workspaces/import'].includes(route))notify();
      if(route==='workspaces/import'){location.reload();return;}
      onAccount(route==='logout'?null:await readAccount());
      say(message);
    }catch(e){report((e as Error).message);}
    finally{working(false);}
  }
  function submit(e:FormEvent<HTMLFormElement>,path:string){
    e.preventDefault();
    const fields=Object.fromEntries(new FormData(e.currentTarget));
    if(path==='password')e.currentTarget.reset();
    void change(path,fields);
  }
  const filtered=projects.filter(p=>p.name.toLowerCase().includes(query.toLowerCase()));
  return <section className="account-panel">
    <div className="account-summary">
      <div className="account-avatar">{account.name[0].toUpperCase()}</div>
      <div><strong>{account.name}</strong><small>{account.email}</small></div>
      <button className="button" disabled={busy} onClick={()=>change('logout')}>Sign out</button>
    </div>
    <div className="account-tabs">{['Library','Usage & plan','Account'].map(t=>
      <button key={t} aria-pressed={tab===t} onClick={()=>{select(t);say('');report('');}}>{t}</button>)}</div>
    <fieldset disabled={busy}>
      <div className="workspace-switch">
        <select aria-label="Active workspace" value={current.id} onChange={e=>change('workspaces/select',{id:e.target.value})}>
          {account.workspaces.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}
        </select><span>{current.plan} · Test mode</span>
      </div>
      {tab==='Library'&&<>
        {account.legacy>0&&<details className="old-projects"><summary>{account.legacy} earlier projects in this browser</summary>
          <p>Move all these projects and their exports permanently into {current.name}. Other accounts will no longer be able to claim them.</p>
          <button className="button" onClick={()=>change('workspaces/import')}>Import into this workspace</button></details>}
        <div className="library-search"><input aria-label="Search projects" placeholder="Search projects" value={query} onChange={e=>search(e.target.value)}/>
          <button className="button primary" onClick={create}>New storyboard</button></div>
        {filtered.length===0&&<p>{query?'No matching projects.':'Create a storyboard to start your library.'}</p>}
        <div className="account-library">{filtered.map(p=><button key={p.id} onClick={()=>open(p.id)}>
          <span className="library-badge">{p.creative?'STORYBOARD':'PROJECT'} · R{p.revision}</span>
          <strong>{p.name}</strong>
          <small>{p.scenes.length} scenes · {+(p.scenes.reduce((sum,s)=>sum+s.frameCount,0)/30).toFixed(2)} s · {new Date(p.createdAt).toLocaleDateString()}</small>
        </button>)}</div>
      </>}
      {tab==='Usage & plan'&&<>
        <div className="quota-grid">{(['exports','projects'] as const).map(k=><div key={k}>
          <small>{k==='exports'?'Exports today':'Saved projects'}</small>
          <strong>{current[k]} <small>/ {limits[k]}</small></strong>
          <progress value={current[k]} max={limits[k]}/>
        </div>)}</div>
        <p>Each new production, studio render or mix reserves one export. Failed attempts count. Resuming the same production is free. Resets at midnight UTC.</p>
        <div className="plan-test"><h3>Subscription simulator</h3><p>No payment details or real charges. Studio allows 60 exports a day and 100 projects. Free allows 10 and 20. Changing plans keeps your projects and usage.</p>
          <button className="button" onClick={()=>change('billing/simulate',{plan:current.plan==='Studio'?'Free':'Studio',requestId:crypto.randomUUID()},'Test subscription updated. Charged $0.')}>
            {current.plan==='Studio'?'Cancel test subscription':'Simulate Studio upgrade'}</button></div>
        <button className="account-link" onClick={metrics}>View costs &amp; performance →</button>
      </>}
      {tab==='Account'&&<div className="account-settings">
        {([['profile','Display name',account.name],['workspaces/rename','Workspace name',current.name],['workspaces','New private workspace','']] as const).map(([path,label,value])=>
          <form key={path} onSubmit={e=>submit(e,path)}><label>{label}<input name="name" required maxLength={60} defaultValue={value}/></label>
          <button className="button">{value?'Save':'Create workspace'}</button></form>)}
        <small>Up to three workspaces. Cloud generation is {account.cloud?'enabled with per-mix confirmation':'disabled by the operator'}.</small>
        <p>Account ID · <code>{account.id}</code></p>
        <details><summary>Change password</summary>
          <form onSubmit={e=>submit(e,'password')}>
            <label>Current password<input type="password" name="current" required minLength={12} maxLength={128} autoComplete="current-password"/></label>
            <label>New password<input type="password" name="password" required minLength={12} maxLength={128} autoComplete="new-password"/></label>
            <button className="button">Change and sign out other sessions</button>
          </form></details>
      </div>}
    </fieldset>
    {note&&<p role="status">{note}</p>}{error&&<p role="alert">{error}</p>}
  </section>;
}
