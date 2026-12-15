import react from '@vitejs/plugin-react';
import {defineConfig} from 'vite';
import {loadLocalEnv, localHost, rootDir} from './server/config.ts';
import {resolve} from 'node:path';

loadLocalEnv();

export default defineConfig({
  root: resolve(rootDir, 'web'),
  plugins: [react()],
  server: {
    host: localHost,
    port: Number(process.env.WEB_PORT ?? 5173),
    strictPort: true,
    proxy: {'/api': 'http://' + localHost + ':' + (process.env.API_PORT ?? 3000)},
    fs: {
      allow: ['web', 'shared', 'node_modules', 'docs/stage-03-demo.mp4',
        'rendering/fixtures/stage-03.json', 'rendering/composition.ts'].map(path => resolve(rootDir, path)),
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.local/**', '**/.research/**'],
    },
  },
  build: {outDir: resolve(rootDir, 'dist/web'), emptyOutDir: true},
});
