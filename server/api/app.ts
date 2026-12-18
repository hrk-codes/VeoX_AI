import Fastify, {LogController} from 'fastify';
import type {Pool} from 'pg';
import type {Config} from '../config.ts';
import {createProjectSchema} from '../../shared/projects.ts';
import type {ProjectInput} from '../../shared/projects.ts';
import {createProject, deleteProject, findManifest, findProject, listProjects} from '../projects/repository.ts';
import {LocalStorage, uuidPattern} from '../storage/local.ts';
import {browserOwner} from './session.ts';
import {registerReview} from './review.ts';
import {registerProduction} from './production.ts';
import {ProductionError} from '../jobs/production.ts';
import {registerStudy} from './study.ts';
import {registerMixes} from './mixes.ts';
import {registerCreative} from './creative.ts';
import {registerDirector} from './director.ts';
import {cloudConfig} from '../director/cloud.ts';
import {registerAccounts} from './accounts.ts';

const missing = {error: 'Project or asset not found.'};
const params = {type: 'object', required: ['id'], properties: {id: {type: 'string', pattern: uuidPattern}}};
type Id = {id: string};

export function buildApp(config: Config, pool: Pool, storage = new LocalStorage(config.assetRoot), director = cloudConfig()) {
  const app = Fastify({
    bodyLimit: 8192,
    logger: {level: config.logLevel,redact:['req.headers.cookie','req.headers.authorization','body.password','body.current']},
    logController: new LogController({disableRequestLogging: true}),
    ajv: {customOptions: {coerceTypes: false, removeAdditional: false, useDefaults: false}},
  });

  app.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'no-store').header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options','DENY').header('Referrer-Policy','no-referrer');
    const origin = request.headers.origin;
    if (origin && origin !== config.origin) {
      return reply.code(403).send({error: 'Request origin is not allowed.'});
    }
    if (['POST', 'DELETE'].includes(request.method) && request.headers['x-veox-request'] !== '1') {
      return reply.code(403).send({error: 'Missing project request header.'});
    }
  });
  app.addHook('onResponse', async (request, reply) => {
    request.log.info({
      requestId:request.id,method: request.method, route: request.routeOptions.url, status: reply.statusCode,
      elapsedMs: Math.round(reply.elapsedTime),
    }, 'request completed');
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ProductionError) return reply.code(error.status).send({error:error.message});
    const problem = error as {validation?: unknown; statusCode?: number; code?: string; name?: string};
    if (problem.validation) return reply.code(400).send({error: 'Check the project fields and try again.'});
    if (problem.statusCode && problem.statusCode >= 400 && problem.statusCode < 500) {
      return reply.code(problem.statusCode).send({error: 'The request could not be accepted.'});
    }
    request.log.error({errorType: problem.name, code: problem.code}, 'request failed');
    return reply.code(500).send({error: 'The request could not be completed.'});
  });

  registerAccounts(app,pool,config);
  registerDirector(app,pool,director);
  app.get('/api/health', async (request, reply) => {
    try {
      const result = await pool.query<{online: boolean}>(`
        SELECT EXISTS (
          SELECT 1 FROM worker_heartbeat WHERE seen_at > clock_timestamp() - interval '15 seconds'
        ) AS online
      `);
      return {database: 'online', worker: result.rows[0].online ? 'online' : 'offline'};
    } catch {
      request.log.error('Database health check failed.');
      return reply.code(503).send({database: 'unavailable', worker: 'unknown'});
    }
  });

  if(config.production&&process.env.VEOX_DIRECTOR_ENABLED==='1')return app;

  app.get('/api/projects', async (request, reply) => {
    return listProjects(pool, browserOwner(request, reply, config.sessionSecret));
  });

  app.post<{Body: ProjectInput}>('/api/projects', {schema: {body: createProjectSchema}}, async (request, reply) => {
    const owner = browserOwner(request, reply, config.sessionSecret);
    const project = await createProject(pool, owner, request.body);
    return reply.code(201).header('Location', '/api/projects/' + project.id).send(project);
  });

  app.get<{Params: Id}>('/api/projects/:id', {schema: {params}}, async (request, reply) => {
    const owner = browserOwner(request, reply, config.sessionSecret);
    const project = await findProject(pool, owner, request.params.id);
    return project ?? reply.code(404).send(missing);
  });

  app.delete<{Params: Id}>('/api/projects/:id', {schema: {params}}, async (request, reply) => {
    const owner = browserOwner(request, reply, config.sessionSecret);
    if (!await deleteProject(pool, owner, request.params.id)) return reply.code(404).send(missing);
    return reply.code(204).send();
  });

  app.get<{Params: Id}>('/api/projects/:id/manifest', {schema: {params}}, async (request, reply) => {
    const owner = browserOwner(request, reply, config.sessionSecret);
    const asset = await findManifest(pool, owner, request.params.id);
    if (!asset) return reply.code(404).send(missing);
    try {
      const data = await storage.read(request.params.id, asset);
      return reply.type('application/json; charset=utf-8')
        .header('Content-Disposition', 'attachment; filename="project-manifest.json"')
        .send(data);
    } catch (error) {
      // Cleanup can remove the bytes after this request obtained their database record.
      if ((error as NodeJS.ErrnoException).code === 'ENOENT' &&
          !await findManifest(pool, owner, request.params.id)) return reply.code(404).send(missing);
      throw error;
    }
  });

  const renderLock={running:false};
  registerStudy(app,config,pool,renderLock);
  registerMixes(app,config,pool,storage,renderLock);
  registerProduction(app,pool,storage,config.sessionSecret);
  registerReview(app,pool,storage,config.sessionSecret);
  registerCreative(app, config, pool);
  return app;
}
