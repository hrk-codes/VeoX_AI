import {readdirSync,statSync,createReadStream} from 'node:fs';
import {extname,join} from 'node:path';
import type {FastifyInstance} from 'fastify';
import {rootDir} from '../config.ts';

const mime:Record<string,string>={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.css':'text/css','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml',
  '.txt':'text/plain; charset=utf-8','.mp4':'video/mp4'};

export function registerBuild(app:FastifyInstance,base=join(rootDir,'dist','web')){
  // Register only prebuilt files. No URL is ever joined to a filesystem path.
  const files=readdirSync(base,{recursive:true,encoding:'utf8'});
  if(process.env.NODE_ENV==='production'&&process.env.VEOX_DIRECTOR_ENABLED==='1'&&files.some(file=>file.endsWith('.mp4')))
    throw new Error('Rebuild the hosted client without sample videos.');
  if(!files.includes('index.html'))throw new Error('Build the studio before starting the release server.');
  for(const name of files){
    const path=join(base,name);
    const type=mime[extname(name)];
    if(!type||!statSync(path).isFile()||name.split(/[\\/]/).some(p=>p.startsWith('.')))continue;
    const url=name==='index.html'?'/':'/'+name.replaceAll('\\','/');
    app.get(url,async(req,reply)=>{
      reply.type(type);
      if(url==='/')reply.header('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' blob:; img-src 'self' blob: data:; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
      if(url.startsWith('/assets/'))reply.header('Cache-Control','public, max-age=31536000, immutable');
      const {size}=statSync(path);
      if(type==='video/mp4'){
        reply.header('Accept-Ranges','bytes');
        if(req.headers.range){
          const match=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
          const start=Number(match?.[1]),end=Math.min(Number(match?.[2]||size-1),size-1);
          if(!match||start>=size||end<start)return reply.code(416).header('Content-Range','bytes */'+size).send();
          return reply.code(206).header('Content-Range','bytes '+start+'-'+end+'/'+size)
            .header('Content-Length',end-start+1).send(createReadStream(path,{start,end}));
        }
      }
      return reply.header('Content-Length',size).send(createReadStream(path));
    });
  }
}
