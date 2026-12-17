import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {FastifyInstance} from 'fastify';
import {parseComposition} from '../../rendering/composition.ts';
import {HyperFramesRenderer} from '../../rendering/hyperframes.ts';
import {planFilm} from '../creative/film.ts';
import {planWorld} from '../creative/world.ts';
import {BriefError} from '../creative/fixture.ts';
import {validateFilm} from '../../rendering/film.ts';
import {silentBase} from '../media/base.ts';
import type {Config} from '../config.ts';
import {browserOwner} from './session.ts';
import type {Pool} from 'pg';
import {transaction} from '../db/pool.ts';
import {capacity} from '../projects/limits.ts';
import {ProductionError} from '../jobs/production.ts';

// Keep standalone studies independent from project revisions and their approvals.
export function registerStudy(app: FastifyInstance,config:Config,pool:Pool, lock={running:false}) {
  app.post<{Body:{prompt:string;three?:boolean}}>('/api/films/plan',{schema:{body:{
    type:'object',additionalProperties:false,required:['prompt'],properties:{prompt:{type:'string',minLength:1,maxLength:1600},three:{type:'boolean'}},
  }}},async(request,reply)=>{
    try { return request.body.three?planWorld(request.body.prompt):await planFilm(request.body.prompt); }
    catch(error) { return reply.code(422).send({error:error instanceof BriefError?error.message:'Try a shorter direction with plain text.'}); }
  });
  app.post('/api/films/render',{bodyLimit:196608},async(request,reply)=>{
    try { validateFilm(request.body); }
    catch { return reply.code(422).send({error:'Check layer text, timing, colors and scene lengths.'}); }
    if (lock.running) return reply.code(409).send({error:'Another study is rendering. Try again shortly.'});
    const controller = new AbortController();
    const abort=()=>controller.abort();
    reply.raw.once('close',abort);
    lock.running=true;
    let directory:string|undefined;
    try {
      directory=await mkdtemp(join(tmpdir(),'veox-film-'));
      const output=join(directory,'film.mp4');
      const owner=browserOwner(request,reply,config.sessionSecret);
      await transaction(pool,c=>capacity(c,owner,'exports'));
      const hit=await silentBase(request.body,output,controller.signal,join(config.assetRoot,'mixes',owner));
      return reply.header('X-VeoX-Cache',hit?'hit':'miss').type('video/mp4').send(await readFile(output));
    } catch(error) {
      if(error instanceof ProductionError)throw error;
      return reply.code(500).send({error:'Could not render this composition. Check Chrome and FFmpeg.'});
    } finally {
      reply.raw.off('close',abort);
      lock.running=false;
      if(directory)await rm(directory,{recursive:true,force:true,maxRetries:2});
    }
  });

  app.post('/api/study/render', async (request, reply) => {
    if (request.body !== undefined || Object.keys(request.query as object).length) {
      return reply.code(400).send({error: 'The motion study accepts no inputs.'});
    }
    if (lock.running) return reply.code(409).send({error: 'A local render is already in progress.'});
    lock.running = true;
    let directory: string | undefined;
    try {
      await transaction(pool,c=>capacity(c,browserOwner(request,reply,config.sessionSecret),'exports'));
      const source = new URL('../../rendering/fixtures/stage-03.json', import.meta.url);
      const composition = parseComposition(JSON.parse(await readFile(source, 'utf8')));
      directory = await mkdtemp(join(tmpdir(), 'veox-study-'));
      const result = await new HyperFramesRenderer().render(composition, join(directory, 'study.mp4'));
      return reply.type('video/mp4').send(await readFile(result.output));
    } catch (error) {
      if(error instanceof ProductionError)throw error;
      request.log.error({errorType: (error as Error).name}, 'Study render failed.');
      return reply.code(500).send({error: 'Render failed. Check Chrome and FFmpeg with npm run render:proof.'});
    } finally {
      lock.running = false;
      if (directory) await rm(directory, {recursive: true, force: true, maxRetries: 2});
    }
  });
}
