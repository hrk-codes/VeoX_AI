import {createServer} from 'node:net';
import {localHost} from '../server/config.ts';
import type {Config} from '../server/config.ts';

type Ports = Pick<Config, 'origin' | 'webPort' | 'apiPort'>;

// Test the same loopback bindings as Vite and Fastify, then release them.
function occupied(port: number) {
  return new Promise<boolean>((resolve, reject) => {
    const probe = createServer();
    probe.once('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'EADDRINUSE' || error.code === 'EACCES') resolve(true);
      else reject(error);
    });
    probe.listen(port, localHost, () => probe.close(() => resolve(false)));
  });
}

async function healthy(origin: string) {
  const response = await fetch(origin + '/api/health', {signal: AbortSignal.timeout(1500), redirect: 'error'});
  if (!response.ok) return false;
  const data = await response.json();
  return data?.database === 'online' && data?.worker === 'online';
}

export async function studioReady(config: Ports) {
  try {
    const page = await fetch(config.origin, {signal: AbortSignal.timeout(1500), redirect: 'error'});
    if (!page.ok || !page.headers.get('content-type')?.includes('text/html')) return false;
    const html = await page.text();
    if (!html.includes('<title>VeoX AI') || !html.includes('/@vite/client')) return false;
    return await healthy('http://' + localHost + ':' + config.apiPort) && await healthy(config.origin);
  } catch {
    return false;
  }
}

export async function checkStartup(config: Ports) {
  const {webPort, apiPort, origin} = config;
  const [web, api] = await Promise.all([occupied(webPort), occupied(apiPort)]);
  if (!web && !api) return {state: 'start'} as const;
  if (web && api && await studioReady(config)) {
    return {state: 'running', message: 'VeoX AI is already running. Open ' + origin +
      '\nDatabase and worker online. Use Ctrl+C in the original terminal to stop it.'} as const;
  }
  const busy = [web && 'Web port ' + webPort, api && 'API port ' + apiPort].filter(Boolean).join(', ');
  return {state: 'blocked', message: 'Cannot start VeoX AI. ' + busy + ' unavailable.\n' +
    'A healthy studio could not be verified. No processes were started or stopped.\n' +
    'If startup is in progress, wait a few seconds and retry. Otherwise check the original terminal or run:\n' +
    'Get-NetTCPConnection -State Listen -LocalPort ' + [web && webPort, api && apiPort].filter(Boolean).join(',') +
    ' | Select-Object LocalPort,OwningProcess'} as const;
}
