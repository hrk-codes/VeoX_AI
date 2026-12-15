import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {FastifyInstance} from 'fastify';
import {parseComposition} from '../../rendering/composition.ts';
import {HyperFramesRenderer} from '../../rendering/hyperframes.ts';

// Only the shipped composition can run here. No uploaded code, paths or project inputs.
export function registerStudy(app: FastifyInstance) {
  let running = false;
  app.post('/api/study/render', async (request, reply) => {
    if (request.body !== undefined || Object.keys(request.query as object).length) {
      return reply.code(400).send({error: 'The motion study accepts no inputs.'});
    }
    if (running) return reply.code(409).send({error: 'A local render is already in progress.'});
    running = true;
    let directory: string | undefined;
    try {
      const source = new URL('../../rendering/fixtures/stage-03.json', import.meta.url);
      const composition = parseComposition(JSON.parse(await readFile(source, 'utf8')));
      directory = await mkdtemp(join(tmpdir(), 'veox-study-'));
      const result = await new HyperFramesRenderer().render(composition, join(directory, 'study.mp4'));
      return reply.type('video/mp4').send(await readFile(result.output));
    } catch (error) {
      request.log.error({errorType: (error as Error).name}, 'Study render failed.');
      return reply.code(500).send({error: 'Render failed. Check Chrome and FFmpeg with npm run render:proof.'});
    } finally {
      running = false;
      if (directory) await rm(directory, {recursive: true, force: true, maxRetries: 2});
    }
  });
}
