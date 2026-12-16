import type {FastifyInstance} from 'fastify';
import type {Pool} from 'pg';
import {ProductionError} from '../jobs/production.ts';
import type {Instruction} from '../../shared/creative.ts';
import type {Config} from '../config.ts';
import {fixture, localPlanner, plan} from '../creative/planner.ts';
import {windowsSpeech} from '../creative/speech.ts';
import {BriefError} from '../creative/fixture.ts';
import {instructionSchema} from '../creative/schema.ts';
import {createStoryboard} from '../projects/repository.ts';
import {uuidPattern} from '../storage/local.ts';
import {browserOwner} from './session.ts';

export function registerCreative(app: FastifyInstance, config: Config, pool: Pool,
  planner = process.env.VEOX_LOCAL_MODEL ? localPlanner(process.env.VEOX_LOCAL_MODEL) : fixture,
  speech = windowsSpeech) {
  app.get('/api/creative', async () => ({provider: planner.provider, model: planner.model, speech: speech.name}));

  const production = {
    type:'object',required:['requestId','authorizeMotion','budgetUSD'],additionalProperties:false,
    properties:{requestId:{type:'string',pattern:uuidPattern},authorizeMotion:{const:true},budgetUSD:{const:0}},
  };
  const body = {...instructionSchema,properties:{...instructionSchema.properties,production}};
  app.post<{Body: Instruction & {production?:{requestId:string}}}>('/api/storyboards', {schema: {body}}, async (request, reply) => {
    const owner = browserOwner(request, reply, config.sessionSecret);
    const {source,prompt} = request.body;
    const input = {source,prompt};
    const project = await createStoryboard(pool,owner,input,async ()=>{
      try {
        const creative = await plan(input,planner);
        request.log.info({...creative.usage,scenes:creative.storyboard.scenes.length,
          frames:creative.timeline.totalFrames},'Storyboard validated');
        return creative;
      } catch (error) {
        request.log.warn({provider:planner.provider,model:planner.model},'Creative planning failed');
        if (error instanceof BriefError) throw new ProductionError(422,error.message);
        throw new ProductionError(502,'The planner could not return a valid storyboard. Check the provider and timing.');
      }
    },request.body.production?.requestId);
    return reply.code(201).header('Location', '/api/projects/' + project.id).send(project);
  });

  let listening = false;
  app.register(async audio => {
    audio.addContentTypeParser('application/octet-stream', {parseAs: 'buffer'}, (_request, body, done) => done(null, body));
    audio.post<{Body: Buffer}>('/api/transcribe', {bodyLimit: 16000 * 2 * 60}, async (request, reply) => {
      const pcm = request.body;
      if (!Buffer.isBuffer(pcm) || pcm.length < 3200 || pcm.length % 2) {
        return reply.code(400).send({error: 'Expected 0.1–60 seconds of 16 kHz mono PCM.'});
      }
      if (listening) return reply.code(409).send({error: 'Another recording is being transcribed. Please retry shortly.'});
      listening = true;
      const start = performance.now();
      try {
        const text = await speech.transcribe(pcm);
        if (!text) return reply.code(422).send({error: 'No words recognized. Try again or enter your text manually.'});
        request.log.info({provider: speech.name, audioMs: pcm.length / 32, elapsedMs: Math.round(performance.now() - start),
          costUSD: 0}, 'Local transcription completed');
        return {text, provider: speech.name};
      } catch {
        return reply.code(503).send({error: 'Local speech unavailable. Check Windows English (US) recognition or type the transcript.'});
      } finally { listening = false; }
    });
  });
}
