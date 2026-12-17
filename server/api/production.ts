import {Readable} from 'node:stream';
import {setTimeout as sleep} from 'node:timers/promises';
import type {FastifyInstance} from 'fastify';
import type {Pool} from 'pg';
import {modes, productionPath} from '../../shared/production.ts';
import type {Control, Permission, Production} from '../../shared/production.ts';
import {controlRun, productionView, startRun, ProductionError} from '../jobs/production.ts';
import {findProject} from '../projects/repository.ts';
import {uuidPattern} from '../storage/local.ts';
import type {LocalStorage} from '../storage/local.ts';
import {browserOwner} from './session.ts';
import {sessionLive} from './accounts.ts';

const uuid = {type:'string',pattern:uuidPattern};
const positive = {type:'integer',minimum:1};
const fields = (properties:Record<string,unknown>)=>({
  type:'object',additionalProperties:false,required:Object.keys(properties),properties,
});
const params = fields({id:uuid});
type Id = {id:string};
type Command = {runId:string; sequence:number; revision:number; action:Control};

export function registerProduction(app:FastifyInstance,pool:Pool,storage:LocalStorage,secret:string) {
  const path = '/api'+productionPath(':id');
  const start = fields({revision:positive,mode:{enum:modes},budgetUSD:{const:0},authorizeMotion:{type:'boolean'}});
  app.post<{Params:Id;Body:Permission & {revision:number}}>(path,{schema:{params,body:start}},async (req,reply)=>{
    const owner = browserOwner(req,reply,secret);
    const project = await findProject(pool,owner,req.params.id);
    if (!project) throw new ProductionError(404,'Project not found.');
    if (project.revision!==req.body.revision) throw new ProductionError(409,'Reload to use the latest revision.');
    return startRun(pool,owner,project,req.body);
  });
  const control = fields({runId:uuid,sequence:positive,revision:positive,
    action:{enum:['cancel','resume','hold','animate','confirm','release']}});
  app.post<{Params:Id;Body:Command}>(path+'/control',{schema:{params,body:control}},async (req,reply)=>
    controlRun(pool,browserOwner(req,reply,secret),req.params.id,req.body));
  app.get<{Params:Id}>(path,{schema:{params}},async (req,reply)=>
    productionView(pool,browserOwner(req,reply,secret),req.params.id));

  let closing = false;
  app.addHook('preClose',async ()=>{closing=true;});
  app.get<{Params:Id}>(path+'/events',{schema:{params}},async (req,reply)=>{
    const owner = browserOwner(req,reply,secret);
    const view = ()=>productionView(pool,owner,req.params.id);
    const initial = await view();
    async function* stream() {
      let last = '';
      let data = initial;
      for (let tick=0;!closing && !reply.raw.destroyed;tick++) {
        const next = JSON.stringify(data);
        if (next!==last) yield 'data: '+next+'\n\n';
        else if (tick%20===0) yield ': heartbeat\n\n';
        last=next;
        await sleep(500);
        if (closing || reply.raw.destroyed) break;
        try { if(!await sessionLive(pool,req))break;data=await view(); } catch { break; }
      }
    }
    return reply.type('text/event-stream').header('X-Accel-Buffering','no').send(Readable.from(stream()));
  });

  app.get<{Params:Id & {runId:string}}>(path+'/:runId/video',
    {schema:{params:fields({id:uuid,runId:uuid})}},async (req,reply)=>{
      const owner = browserOwner(req,reply,secret);
      const {id,runId} = req.params;
      const {rows} = await pool.query<{payload:Production}>(`SELECT payload FROM productions r
        JOIN projects p ON p.id=r.project_id WHERE r.id=$1 AND p.id=$2 AND p.owner_id=$3
        AND p.deleted_at IS NULL AND (r.payload->>'state'='complete' OR
          (p.current_revision=r.revision AND r.payload->>'state'='waiting' AND r.payload->>'checkpoint'='release'))`,
        [runId,id,owner]);
      const asset = rows[0]?.payload.candidate;
      if (!asset) throw new ProductionError(404,'Video unavailable.');
      const data = await storage.read(id,asset,'mp4');
      reply.header('Accept-Ranges','bytes').type('video/mp4');
      const range = req.headers.range;
      if (!range) return reply.send(data);
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      const start = match?.[1] ? Number(match[1]) : Math.max(0,data.length-Number(match?.[2]));
      const end = match?.[1] && match[2] ? Math.min(data.length-1,Number(match[2])) : data.length-1;
      if (!match || start>end) return reply.code(416).header('Content-Range','bytes */'+data.length).send();
      return reply.code(206).header('Content-Range','bytes '+start+'-'+end+'/'+data.length).send(data.subarray(start,end+1));
    });
}
