import react from '@vitejs/plugin-react';
import {defineConfig} from 'vite';
import {loadLocalEnv, localHost, rootDir} from './server/config.ts';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';

loadLocalEnv();

export default defineConfig({
  root: resolve(rootDir, 'web'),
  publicDir:process.env.VEOX_DIRECTOR_ENABLED==='1'?false:'public',
  plugins: [react(),{
    name:'hosted-notices',apply:'build',
    generateBundle(){
      if(process.env.VEOX_DIRECTOR_ENABLED==='1'){
        for(const fileName of ['notices.txt','three-LICENSE.txt']){
          this.emitFile({type:'asset',fileName,source:readFileSync(resolve(rootDir,'web/public',fileName))});
        }
      }
    },
  }],
  define:{__VEOX_HOSTED__:JSON.stringify(process.env.VEOX_DIRECTOR_ENABLED==='1')},
  server: {
    host: localHost,
    port: Number(process.env.WEB_PORT ?? 5173),
    strictPort: true,
    proxy: {'/api': 'http://' + localHost + ':' + (process.env.API_PORT ?? 3000)},
    fs: {
      allow: ['web', 'shared', 'node_modules', 'docs/history/stage-03/demo.mp4',
        'rendering/fixtures/stage-03.json', 'rendering/composition.ts'].map(path => resolve(rootDir, path)),
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.local/**', '**/.research/**'],
    },
  },
  build: {outDir: resolve(rootDir, 'dist/web'), emptyOutDir: true},
});
