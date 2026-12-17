import {randomUUID} from 'node:crypto';
import type {Pool, PoolClient} from 'pg';
import type {Project} from '../../shared/projects.ts';
import type {Control, Permission, Production, ProductionView, RunState} from '../../shared/production.ts';
import {transaction} from '../db/pool.ts';
import {capacity} from '../projects/limits.ts';

export class ProductionError extends Error {
  status:number;
  constructor(status:number, message:string) {
    super(message);
    this.status = status;
  }
}
const missing = () => new ProductionError(404,'Storyboard or production not found.');
const stale = () => new ProductionError(409,'This revision or checkpoint has changed. Reload the project.');

export function record(run:Production, text:string) {
  run.events.push({at:new Date().toISOString(),phase:run.phase,text});
  run.sequence++;
}

export async function saveRun(client:PoolClient, run:Production, state:RunState, text:string, delay=0) {
  run.state = state;
  record(run,text);
  await client.query(`UPDATE productions SET payload=$2,lease_token=NULL,lease_until=NULL,
    available_at=clock_timestamp()+make_interval(secs=>$3) WHERE id=$1`,[run.id,run,delay]);
}

export async function createRun(client:PoolClient, project:Project, permission:Permission, requestId?:string) {
  if (!project.creative) throw missing();
  const {mode,budgetUSD,authorizeMotion} = permission;
  if (budgetUSD !== 0 || authorizeMotion !== (mode==='autonomous')) {
    throw new ProductionError(422,'Autonomous motion requires explicit permission for this revision at $0 external cost.');
  }
  for (const scene of project.scenes) {
    const review = scene.spec.review;
    if (review?.status==='rejected') throw new ProductionError(409,'Resolve rejected scenes before starting production.');
    if (mode!=='autonomous' && !review?.approval) throw new ProductionError(409,'Approve each scene first.');
  }
  const projectOwner=await client.query('SELECT owner_id FROM projects WHERE id=$1',[project.id]);
  await capacity(client,projectOwner.rows[0].owner_id,'exports');
  const run:Production = {
    id:randomUUID(),projectId:project.id,revision:project.revision,mode,budgetUSD,
    state:'queued',phase:'previews',sequence:0,attempt:0,motion:authorizeMotion,
    total:project.creative.timeline.totalFrames,progress:0,clips:[],segments:[],events:[],
  };
  record(run,'Saved '+project.creative.instruction.source+' brief · scenes '+project.scenes.length+' · revision '+project.revision);
  record(run,authorizeMotion ? 'Authorized local motion for this storyboard only · $0 limit' :
    'All scenes approved · '+mode+' review · $0 limit');
  await client.query('INSERT INTO productions(id,project_id,revision,payload,request_id) VALUES ($1,$2,$3,$4,$5)',
    [run.id,project.id,project.revision,run,requestId]);
  return run;
}

async function lockProject(client:PoolClient, owner:string, id:string, revision:number) {
  const {rows} = await client.query(`SELECT current_revision FROM projects
    WHERE owner_id=$1 AND id=$2 AND deleted_at IS NULL FOR UPDATE`,[owner,id]);
  if (!rows.length) throw missing();
  if (rows[0].current_revision!==revision) throw stale();
}

export async function startRun(pool:Pool, owner:string, project:Project, permission:Permission) {
  return transaction(pool,async client=>{
    await lockProject(client,owner,project.id,project.revision);
    const {rows} = await client.query<{payload:Production}>(
      'SELECT payload FROM productions WHERE project_id=$1 AND revision=$2',[project.id,project.revision]);
    if (rows.length) {
      if (permission.mode!==rows[0].payload.mode || permission.authorizeMotion!==(permission.mode==='autonomous')) {
        throw new ProductionError(409,'A run already exists for this revision. Reopen Export to review it.');
      }
      return rows[0].payload;
    }
    return createRun(client,project,permission);
  });
}

export async function productionView(pool:Pool, owner:string, id:string):Promise<ProductionView> {
  const {rows} = await pool.query(`SELECT p.current_revision, r.id, r.revision,
    CASE WHEN r.revision=p.current_revision THEN r.payload END AS payload
    FROM projects p LEFT JOIN productions r ON r.project_id=p.id
      AND (r.revision=p.current_revision OR r.payload->>'state'='complete')
    WHERE p.id=$1 AND p.owner_id=$2 AND p.deleted_at IS NULL ORDER BY r.revision DESC`,[id,owner]);
  if (!rows.length) throw missing();
  const previous = rows.filter(r=>r.id && !r.payload).map(({id,revision})=>({id,revision}));
  return {run:rows[0].payload ?? null,previous};
}

export function controlRun(pool:Pool, owner:string, id:string, input:{runId:string; revision:number; sequence:number; action:Control}) {
  return transaction(pool,async client=>{
    await lockProject(client,owner,id,input.revision);
    const {rows} = await client.query<{payload:Production}>(`SELECT payload FROM productions
      WHERE project_id=$1 AND revision=$2 AND id=$3 FOR UPDATE`,[id,input.revision,input.runId]);
    if (!rows.length) throw missing();
    const run = rows[0].payload;
    const {action} = input;
    if (run.state==='complete') throw stale();
    if (action==='cancel' && ['running','queued','waiting'].includes(run.state)) {
      // A worker may have advanced while the cancel request was in flight.
      if (input.sequence < (run.resumedAt ?? 0) || input.sequence>run.sequence) throw stale();
      run.progress = run.segments.reduce((n,s)=>n+s.frames,0);
      await saveRun(client,run,'cancelled','Cancelled by owner · verified checkpoints retained');
    } else if (input.sequence!==run.sequence) throw stale();
    else if (action==='resume' && ['cancelled','failed'].includes(run.state)) {
      run.attempt = 0;
      run.resumedAt = run.sequence+1;
      const checkpoint = run.checkpoint;
      await saveRun(client,run,checkpoint ? 'waiting':'queued','Resumed by owner · saved segments '+run.segments.length);
    } else if (run.state==='waiting' && run.checkpoint==='motion' && (action==='animate'||action==='hold')) {
      run.motion = action==='animate';
      delete run.checkpoint;
      await saveRun(client,run,'queued',run.motion ? 'Owner chose animated details' : 'Owner chose still frames');
    } else if (run.state==='waiting' && run.checkpoint==='render' && action==='confirm') {
      delete run.checkpoint;
      await saveRun(client,run,'queued','Owner approved the composition for rendering');
    } else if (run.state==='waiting' && run.checkpoint==='release' && action==='release') {
      delete run.checkpoint;
      await saveRun(client,run,'queued','Owner approved local export');
    } else throw stale();
    return run;
  });
}

export async function invalidateProduction(client:PoolClient, id:string, revision:number) {
  const {rows} = await client.query<{payload:Production}>(
    'SELECT payload FROM productions WHERE project_id=$1 AND revision=$2 FOR UPDATE',[id,revision]);
  const run = rows[0]?.payload;
  if (run && !['complete','cancelled'].includes(run.state)) {
    await saveRun(client,run,'cancelled','Superseded by a new storyboard revision');
  }
}
