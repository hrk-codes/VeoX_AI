import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import type {Server} from 'node:http';
import {test} from 'node:test';
import {checkStartup} from '../scripts/dev-check.ts';
import {localHost} from '../server/config.ts';

async function listen(server: Server) {
  server.listen(0, localHost);
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return address.port;
}

async function close(server: Server) {
  if (!server.listening) return;
  server.close();
  await once(server, 'close');
}

test('startup distinguishes free ports, partial services and a healthy studio', async t => {
  let studio = false;
  let worker = 'offline';
  let proxy = false;
  const api = createServer((_request, reply) => {
    reply.end(JSON.stringify({database: 'online', worker}));
  });
  const web = createServer((request, reply) => {
    if (request.url === '/api/health') {
      reply.statusCode = proxy ? 200 : 502;
      reply.end(JSON.stringify({database: 'online', worker}));
      return;
    }
    reply.setHeader('Content-Type', 'text/html');
    reply.end(studio ? '<title>VeoX AI</title><script src="/@vite/client"></script>' : '<title>Other app</title>');
  });
  t.after(() => Promise.all([close(web), close(api)]));
  const webPort = await listen(web);
  const apiPort = await listen(api);
  const config = {webPort, apiPort, origin: 'http://' + localHost + ':' + webPort};
  const check = async () => (await checkStartup(config)).state;

  assert.equal(await check(), 'blocked', 'unrelated web server');
  studio = true;
  assert.equal(await check(), 'blocked', 'worker offline');
  worker = 'online';
  assert.equal(await check(), 'blocked', 'proxy failed');
  proxy = true;
  assert.equal(await check(), 'running');
  await close(web);
  assert.equal(await check(), 'blocked', 'only API running');
  await close(api);
  assert.equal(await check(), 'start');
  assert.equal(await check(), 'start', 'the probes released both ports');
});
