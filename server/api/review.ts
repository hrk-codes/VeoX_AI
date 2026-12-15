import type {FastifyInstance, FastifyReply} from 'fastify';
import type {Pool} from 'pg';
import type {Preview, SceneChange} from '../../shared/review.ts';
import {sceneSchema} from '../creative/schema.ts';
import {changeScene, previews, ReviewError, sceneHistory} from '../projects/review.ts';
import {uuidPattern} from '../storage/local.ts';
import type {LocalStorage} from '../storage/local.ts';
import {browserOwner} from './session.ts';

const uuid = {type:'string',pattern:uuidPattern};
const revision = {type:'integer',minimum:1,maximum:2147483647};
const projectParams = {type:'object',required:['id'],properties:{id:uuid}};
const sceneParams = {type:'object',required:['id','sceneId'],properties:{id:uuid,sceneId:uuid}};
const note = {type:'string',maxLength:1200,pattern:'^[^\\x00-\\x08\\x0b-\\x1f]*$'};
const changeSchema = {
  type:'object', required:['revision','action'], additionalProperties:false,
  properties:{
    revision, action:{enum:['edit','regenerate','approve','reject','unlock','feedback']},
    feedback:note, scene:sceneSchema, digest:{type:'string',pattern:'^[0-9a-f]{64}$'},
  },
};
type Params = {id:string; sceneId:string};

function problem(error: unknown, reply: FastifyReply) {
  if (error instanceof ReviewError) return reply.code(error.status).send({error:error.message});
  throw error;
}

export function registerReview(app: FastifyInstance, pool: Pool, storage: LocalStorage, secret: string) {
  const pending = new Map<string,Promise<Preview[]>>();
  app.post<{Params:{id:string}; Body:{revision:number}}>('/api/projects/:id/previews', {
    schema:{params:projectParams,body:{type:'object',required:['revision'],additionalProperties:false,properties:{revision}}},
  }, async (request,reply) => {
    const owner = browserOwner(request,reply,secret);
    const {id} = request.params;
    const {revision} = request.body;
    const key = [owner,id,revision].join('/');
    try {
      let batch = pending.get(key);
      if (!batch) {
        if (pending.size >= 3) return reply.code(429).send({error:'Preview renderer busy. Try again shortly.'});
        batch = previews(pool,storage,owner,id,revision).finally(() => pending.delete(key));
        pending.set(key,batch);
      }
      const result = await batch;
      request.log.info({revision, assets:result.map(({id,digest,generated}) => ({id,digest,generated})), costUSD:0},'Local previews ready');
      return result;
    } catch (error) {
      if (error instanceof ReviewError) return problem(error,reply);
      request.log.error({errorType:(error as Error).name},'Local preview failure');
      return reply.code(503).send({error:'Preview unavailable. Check Chrome, local files and database migrations.'});
    }
  });

  app.get<{Params:{id:string; assetId:string}}>('/api/projects/:id/previews/:assetId',{
    schema:{params:{type:'object',required:['id','assetId'],properties:{id:uuid,assetId:uuid}}},
  },async (request,reply) => {
    const {id,assetId} = request.params;
    const owner = browserOwner(request,reply,secret);
    const {rows} = await pool.query(`SELECT a.id,a.sha256,a.size_bytes FROM scene_previews a
      JOIN projects p ON p.id=a.project_id WHERE p.id=$1 AND p.owner_id=$2 AND p.deleted_at IS NULL AND a.id=$3`,
      [id,owner,assetId]);
    if (!rows.length) return reply.code(404).send({error:'Preview not found.'});
    return reply.type('image/png').send(await storage.read(id,rows[0],'png'));
  });

  const route = '/api/projects/:id/scenes/:sceneId';
  app.get<{Params:Params}>(route+'/history',{schema:{params:sceneParams}},async (request,reply) => {
    const {id,sceneId} = request.params;
    try { return await sceneHistory(pool,browserOwner(request,reply,secret),id,sceneId); }
    catch (error) { return problem(error,reply); }
  });
  app.post<{Params:Params; Body:SceneChange}>(route,{
    bodyLimit:65536, schema:{params:sceneParams,body:changeSchema},
  },async (request,reply) => {
    const {id,sceneId} = request.params;
    const {action,scene,digest} = request.body;
    if ((action === 'edit') !== !!scene || (action === 'approve') !== !!digest) {
      return reply.code(400).send({error:'Invalid fields for this scene action.'});
    }
    try {
      const project = await changeScene(pool,storage,browserOwner(request,reply,secret),id,sceneId,request.body);
      const review = project.scenes.find(item => item.id === sceneId)!.spec.review!;
      request.log.info({sceneId,action,revision:project.revision,version:review.version,status:review.status},'Scene review saved');
      return project;
    } catch (error) { return problem(error,reply); }
  });
}
