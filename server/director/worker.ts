import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import type {State} from './plan.ts';
import {canGenerate,credentials} from './cloud.ts';
import type {Cloud} from './cloud.ts';
import {stage} from './commands.ts';
import {produce} from './render.ts';
import {produceCartoon} from './cartoon.ts';
import {MediaError} from '../media/providers.ts';

// A lease is unique per attempt. A user command invalidates the previous attempt atomically.
export async function runDirector(pool:Pool,cloud:Cloud,stop:AbortSignal){
  if(!canGenerate(cloud)||stop.aborted)return false;
  const lease=randomUUID();
  const {rows}=await pool.query<{workspace_id:string;payload:State;expired:boolean}>(`
    WITH next AS (SELECT id,lease IS NOT NULL AS expired FROM director_chats
      WHERE (queued OR expires<now()) AND ((payload->'chat'->>'preview') IS NOT NULL)=$2
      ORDER BY updated LIMIT 1 FOR UPDATE SKIP LOCKED)
    UPDATE director_chats d SET queued=false,lease=$1,expires=now()+interval '45 seconds'
    FROM next WHERE next.id=d.id RETURNING workspace_id,payload,next.expired`,[lease,!!cloud.preview]);
  if(!rows.length)return false;
  const {workspace_id:workspace,payload:state,expired}=rows[0];
  const {chat}=state;
  const controller=new AbortController();
  const signal=AbortSignal.any([controller.signal,stop,AbortSignal.timeout(1800000)]);
  const live=async()=>{
    const result=await pool.query(`UPDATE director_chats SET expires=now()+interval '45 seconds'
      WHERE id=$1 AND lease=$2 AND ($4::boolean OR EXISTS(SELECT 1 FROM director_access WHERE workspace_id=$3 AND cloud_enabled))`,
      [chat.id,lease,workspace,!!cloud.preview]);
    if(!result.rowCount)controller.abort();
  };
  const timer=setInterval(()=>{void live().catch(()=>controller.abort());},2000);
  async function save(){
    signal.throwIfAborted();
    const result=await pool.query('UPDATE director_chats SET payload=$1,updated=now() WHERE id=$2 AND lease=$3',[state,chat.id,lease]);
    if(!result.rowCount)controller.abort();
    signal.throwIfAborted();
  }
  try{
    if(expired)throw new MediaError(chat.cartoon?'VeoX was closed in the middle of this film. Press Try again to go on from the finished parts.':
      'The worker was interrupted. Choose Export to retry. Check provider quotas first.');
    await live();
    signal.throwIfAborted();
    if(!!chat.cartoon!==!!cloud.local)throw new MediaError('This chat belongs to another kind of studio. Start a new chat.');
    await (chat.cartoon?produceCartoon:produce)(state,cloud,await credentials(pool,cloud,workspace),signal,save);
    signal.throwIfAborted();
  }catch(error){
    const failedStep=chat.tasks.find(task=>task.state==='running')?.name??'Preview';
    stage(chat,'failed');
    chat.error=error instanceof MediaError?error.message:cloud.preview
      ?failedStep+' stopped. Check the local worker, Chromium, FFmpeg and preview storage.'
      :'Generation stopped. Check the worker, access, storage and provider keys before retrying.';
  }finally{clearInterval(timer);}
  await pool.query('UPDATE director_chats SET payload=$1,lease=NULL,expires=NULL,updated=now() WHERE id=$2 AND lease=$3',[state,chat.id,lease]);
  return true;
}
