import type {FastifyInstance} from 'fastify';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {Pool} from 'pg';
import {videoProfile} from '../../shared/production.ts';
import type {Source,Track} from '../../shared/media.ts';
import {validateFilm} from '../../rendering/film.ts';
import type {Config} from '../config.ts';
import {uuidPattern} from '../storage/local.ts';
import type {LocalStorage} from '../storage/local.ts';
import {productionView,ProductionError} from '../jobs/production.ts';
import {availability,MediaError,providers} from '../media/providers.ts';
import {produceMedia} from '../media/produce.ts';
import {browserOwner,identity} from './session.ts';
import {transaction} from '../db/pool.ts';
import {capacity} from '../projects/limits.ts';
import {registerEvaluations} from './evaluations.ts';

export function registerMixes(app:FastifyInstance,config:Config,pool:Pool,storage:LocalStorage,lock:{running:boolean}){
  const trackMix=registerEvaluations(app,pool,config.sessionSecret);
  function available(cloud:boolean){
    return availability(cloud?process.env:{});
  }
  app.get('/api/media/providers',async req=>available(identity(req).cloud));
  app.post<{Body:{source:Source;track:Track}}>('/api/media/mix',{bodyLimit:212992,schema:{body:{
    type:'object',required:['source','track'],additionalProperties:false,properties:{
      source:{oneOf:[
        {type:'object',required:['film'],additionalProperties:false,properties:{film:{type:'object'}}},
        {type:'object',required:['projectId','runId'],additionalProperties:false,
          properties:{projectId:{type:'string',pattern:uuidPattern},runId:{type:'string',pattern:uuidPattern}}},
      ]},track:{type:'object'},
    },
  }}},async(req,reply)=>{
    const {source,track}=req.body;
    if(lock.running)return reply.code(409).send({error:'Another study is rendering. Try again shortly.'});
    const owner=browserOwner(req,reply,config.sessionSecret);
    const controller=new AbortController();
    const cancel=()=>controller.abort();
    reply.raw.once('close',cancel);
    lock.running=true;
    const meter=trackMix(owner);
    let completed=false,baseHit=false;
    let dir:string|undefined;
    try{
      async function current(projectId:string,runId:string){
        const {run}=await productionView(pool,owner,projectId);
        if(!run||run.id!==runId||run.state!=='complete'||!run.candidate)
          throw new ProductionError(409,'Only the current completed export can be mixed.');
        return {...run,candidate:run.candidate};
      }
      let input;
      if('film' in source){
        try{validateFilm(source.film);}catch{throw new MediaError('Check the composition before mixing.');}
        input=source.film;
      }else{
        const run=await current(source.projectId,source.runId);
        input={bytes:await storage.read(source.projectId,run.candidate,'mp4'),lengths:run.clips.map(c=>c.frames),
          sourceId:run.candidate.sha256,...videoProfile};
      }
      dir=await mkdtemp(join(tmpdir(),'veox-mix-'));
      const cache='film' in source?join(config.assetRoot,'mixes',owner):join(config.assetRoot,source.projectId,'mixes');
      const cloud=identity(req).cloud;
      const result=await produceMedia({source:input,track,dir,cache,ready:available(cloud),providers:providers(cloud?process.env:{}),
        reserve:()=>transaction(pool,c=>capacity(c,owner,'exports')),
        signal:controller.signal,log:event=>{meter.asset(event);req.log.info(event,'media');}});
      baseHit=result.report.baseReused;
      if('projectId' in source)await current(source.projectId,source.runId);
      const data=new FormData();
      data.append('video',new Blob([new Uint8Array(await readFile(result.file))],{type:'video/mp4'}),'mix.mp4');
      data.append('report',JSON.stringify(result.report));
      if(result.vtt)data.append('captions',result.vtt);
      const payload=new Response(data);
      const response=Buffer.from(await payload.arrayBuffer());
      completed=true;
      return reply.type(payload.headers.get('content-type')!).send(response);
    }catch(error){
      if(error instanceof MediaError)return reply.code(422).send({error:error.message});
      if(error instanceof ProductionError)throw error;
      if(!controller.signal.aborted)req.log.error({type:(error as Error).name},'media mix failed');
      return reply.code(500).send({error:'Mix failed. Check FFmpeg, Chrome and the local output folder.'});
    }finally{
      meter.finish(completed,baseHit);
      lock.running=false;
      reply.raw.off('close',cancel);
      if(dir)await rm(dir,{recursive:true,force:true,maxRetries:3});
    }
  });
}
