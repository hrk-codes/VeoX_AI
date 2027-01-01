import {createHash,randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import {inProgress,styles} from '../../shared/director.ts';
import type {Submission,Conversation,PreviewMode} from '../../shared/director.ts';
import {transaction} from '../db/pool.ts';
import {ProductionError} from '../jobs/production.ts';
import {uuidPattern} from '../storage/local.ts';
import type {State} from './plan.ts';

const uuid=new RegExp(uuidPattern);
const bad=()=>new ProductionError(400,'Check the direction and scene settings.');
const conflict=()=>new ProductionError(409,'This version changed. Reopen the chat to see the latest revision.');
const tasks=['Script and transcript','Scene artwork','Narration and animation','Music and final video'];
const cartoonTasks=['Script','Drawings','Animation','Sound and final film'];
export function stage(chat:Conversation,status:Conversation['status']){
  chat.status=status;
  const current=['planning','illustrating','rendering','mixing','complete'].indexOf(status);
  if(current<0){
    for(const t of chat.tasks)if(t.state==='running')t.state=status==='failed'?'failed':'waiting';
  }else{
    const labels=chat.cartoon?cartoonTasks:chat.preview?[chat.preview==='gemini'?'Gemini storyboard':'Local storyboard',
      'Preview artwork','Render animation','Package video and captions']:tasks;
    chat.tasks=labels.map((name,i)=>({name,state:i<current?'done':i===current?'running':'waiting'}));
  }
}
// The studio that receives the command decides the kind of a new chat.
export type Kind={preview?:PreviewMode;cartoon?:boolean};
function apply(input:Submission,old?:State,{preview,cartoon}:Kind={}){
  const cmd=input.command;
  if(!cmd||!['create','direct','adjust','cancel','export'].includes(cmd.kind))throw bad();
  if(cmd.kind==='create'||cmd.kind==='direct'){
    if(typeof cmd.text!=='string'||!cmd.text.trim()||cmd.text.length>3000||cmd.text.includes('\0'))throw bad();
  }
  if(cmd.kind==='create'){
    if(old||input.id!==undefined||input.revision!==undefined||!styles.includes(cmd.style))throw bad();
    const chat:Conversation={id:randomUUID(),title:cmd.text.trim().slice(0,70),revision:1,status:'planning',style:cmd.style,preview,
      messages:[{role:'user',text:cmd.text}],scenes:[],tasks:[],...(cartoon?{cartoon}:{})};
    stage(chat,'planning');
    return {chat,render:true,music:'',designs:[],pending:[{text:cmd.text}],voices:{}} satisfies State;
  }
  if(!old)throw new ProductionError(404,'Chat not found.');
  const {chat}=old;
  if(chat.revision!==input.revision)throw conflict();
  if(old.chat.revision>=200&&cmd.kind!=='cancel'&&cmd.kind!=='export')throw new ProductionError(409,'Start a new chat to continue.');
  if(cmd.kind==='cancel'){
    if(!inProgress(chat.status))throw conflict();
    stage(chat,'cancelled');
    chat.messages.push({role:'assistant',text:chat.cartoon?'Stopped. Press Try again to go on from the finished parts.':'Stopped. Choose Export to resume the latest direction.'});
  }else if(cmd.kind==='export'){
    if(inProgress(chat.status)||chat.status==='complete')throw conflict();
    old.render=true;
    stage(chat,old.pending.length?'planning':'illustrating');
  }else if(cmd.kind==='direct'||cmd.kind==='adjust'){
    const i=chat.scenes.findIndex(s=>s.id===cmd.sceneId);
    if((cmd.sceneId!==undefined&&i<0)||chat.scenes.some(s=>s.locked))throw bad();
    // A cartoon is made again at once. The other studio waits for Export, because its changes may cost money.
    old.render=!!chat.cartoon;
    if(cmd.kind==='direct'){
      old.pending.push({text:cmd.text,sceneId:cmd.sceneId});
      chat.messages.push({role:'user',text:cmd.text,sceneId:cmd.sceneId});
      stage(chat,'planning');
    }else{
      if(chat.cartoon||i<0||!(chat.status==='complete'||chat.status==='draft'&&chat.editable))throw conflict();
      const a=cmd.appearance;
      if(!a||typeof a.text!=='string'||a.text.length>120||/[<>\x00-\x1f]/.test(a.text)||
        typeof a.color!=='string'||!/^#[0-9a-f]{6}$/i.test(a.color)||
        ![a.x,a.y].every(n=>Number.isInteger(n)&&n>=0&&n<=100)||
        (chat.style==='3D'?(!Number.isInteger(a.camera)||Math.abs(a.camera!)>180):a.camera!==undefined))throw bad();
      const {text,color,x,y,camera}=a;
      chat.scenes[i].appearance={text,color,x,y,camera};
      Object.assign(old.designs[i],{text,color,x,y,camera:camera??0});
      chat.messages.push({role:'assistant',text:'Saved changes to scene '+(i+1)+'. Choose Export to render the revision.'});
      stage(chat,'draft');
      chat.tasks.slice(2).forEach(t=>t.state='waiting');
    }
    // Keep the previous export available until a complete replacement is published.
  }
  delete chat.error;
  chat.revision++;
  return old;
}
export async function submit(pool:Pool,workspace:string,input:Submission,kind:Kind={}){
  const {preview}=kind;
  if(!input||input.workspace!==workspace||typeof input.requestId!=='string'||!uuid.test(input.requestId)||
    input.id!==undefined&&(typeof input.id!=='string'||!uuid.test(input.id)))throw bad();
  const hash=createHash('sha256').update(JSON.stringify(input)).digest('hex');
  return transaction(pool,async c=>{
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[workspace]);
    const prior=(await c.query('SELECT fingerprint,chat_id FROM director_requests WHERE workspace_id=$1 AND request_id=$2',
      [workspace,input.requestId])).rows[0];
    if(prior&&prior.fingerprint!==hash)throw conflict();
    const id=prior?.chat_id??input.id;
    const old:State|undefined=id?(await c.query('SELECT payload FROM director_chats WHERE workspace_id=$1 AND id=$2 FOR UPDATE',
      [workspace,id])).rows[0]?.payload:undefined;
    if(old&&!!old.chat.preview!==!!preview&&input.command?.kind!=='cancel')throw new ProductionError(409,'Open a new chat for this preview mode.');
    if(old?.chat.preview==='gemini'&&preview==='local'&&['direct','export'].includes(input.command?.kind))
      throw new ProductionError(409,'Reconnect Gemini for this chat, or start a local preview in a new chat.');
    if(prior&&old)return old.chat;
    const previous=old?JSON.stringify(old):null;
    const state=apply(input,old,kind);
    const queued=inProgress(state.chat.status);
    await c.query(old?
      'UPDATE director_chats SET payload=$3,queued=$4,lease=NULL,expires=NULL,updated=now() WHERE id=$1 AND workspace_id=$2':
      'INSERT INTO director_chats(id,workspace_id,payload,queued) VALUES($1,$2,$3,$4)',[state.chat.id,workspace,state,queued]);
    await c.query('INSERT INTO director_requests VALUES($1,$2,$3,$4,$5)',[workspace,input.requestId,hash,state.chat.id,previous]);
    return state.chat;
  });
}
