import type {FastifyInstance,FastifyRequest} from 'fastify';
import type {Pool} from 'pg';
import type {Submission,Conversation} from '../../shared/director.ts';
import type {Cloud,Credentials} from '../director/cloud.ts';
import {canGenerate,saveKey,setup,credentials} from '../director/cloud.ts';
import {submit} from '../director/commands.ts';
import {gemini} from '../director/plan.ts';
import {identity} from './session.ts';
import {ProductionError} from '../jobs/production.ts';
import {uuidPattern} from '../storage/local.ts';

type Id={id:string};
const missing=()=>new ProductionError(404,'Chat or media not found.');
function active(req:FastifyRequest){
  const user=identity(req);
  if(req.headers['x-veox-workspace']!==user.active)throw new ProductionError(409,'Workspace changed. Reload the page.');
  return user.active;
}
export function registerDirector(app:FastifyInstance,pool:Pool,cloud?:Cloud){
  function enabled(req:FastifyRequest,generating=true){
    if(!cloud||(!cloud.preview&&!identity(req).cloud)||generating&&!canGenerate(cloud))
      throw new ProductionError(403,'Cloud generation is disabled for this account.');
    return cloud;
  }
  async function read(workspace:string,id:string):Promise<Conversation>{
    if(!new RegExp(uuidPattern).test(id))throw missing();
    const {rows}=await pool.query("SELECT payload->'chat' AS chat FROM director_chats WHERE workspace_id=$1 AND id=$2",[workspace,id]);
    if(!rows.length)throw missing();
    return rows[0].chat;
  }
  app.get('/api/director/connections',async req=>setup(pool,active(req),cloud,!!cloud?.preview||identity(req).cloud));
  app.post<{Body:{service:keyof Credentials;key:string;freeConfirmed?:boolean}}>('/api/director/connections',async req=>{
    const workspace=active(req),host=enabled(req,false);
    if(host.preview)throw new ProductionError(400,'Preview settings are managed in .env.');
    if(host.local)throw new ProductionError(400,'This studio reads its keys from the .env file.');
    const {service,key}=req.body??{};
    if(!(host.oracle?['planning','visuals','music']:['planning','visuals']).includes(service)||typeof key!=='string')throw new ProductionError(400,'Check the connection fields.');
    if(key&&host.oracle&&req.body.freeConfirmed!==true)
      throw new ProductionError(400,'Confirm free plans and private noncommercial use first.');
    await saveKey(pool,host,workspace,service,key);
    return setup(pool,workspace,host);
  });
  app.get('/api/director/chats',async req=>(await pool.query(`
    SELECT id,payload->'chat'->>'title' AS title,payload->'chat'->>'status' AS status, (payload->'chat'->>'editable')::boolean AS editable,
      (payload->'chat'->>'revision')::int AS revision FROM director_chats WHERE workspace_id=$1 ORDER BY updated DESC LIMIT 500`,
    [active(req)])).rows);
  app.get<{Params:Id}>('/api/director/chats/:id',async req=>read(active(req),req.params.id));
  app.post<{Body:Submission}>('/api/director/commands',{bodyLimit:24576},async req=>{
    const workspace=active(req);
    if(!['cancel','adjust'].includes(req.body?.command?.kind))
      await credentials(pool,enabled(req),workspace);
    return submit(pool,workspace,req.body,{preview:cloud?.preview?.mode,cartoon:!!cloud?.local});
  });
  app.get<{Params:Id&{file:string}}>('/api/director/chats/:id/media/:file',async(req,reply)=>{
    const {id,file}=req.params;
    const chat=await read(identity(req).active,id);
    const path='/api/director/chats/'+id+'/media/'+file;
    const mime=chat.video===path?'video/mp4':chat.captions===path?'text/vtt':chat.scenes.some(s=>s.preview===path)?'image/png':null;
    if(!mime||!cloud)throw missing();
    const data=await cloud.get(file,AbortSignal.timeout(90000));
    reply.type(mime).header('Accept-Ranges','bytes');
    const range=req.headers.range;
    if(!range)return data;
    const match=/^bytes=(\d+)-(\d*)$/.exec(range);
    const start=Number(match?.[1]),end=Math.min(Number(match?.[2]||data.length-1),data.length-1);
    if(!match||start>end)return reply.code(416).header('Content-Range','bytes */'+data.length).send();
    return reply.code(206).header('Content-Range','bytes '+start+'-'+end+'/'+data.length).send(data.subarray(start,end+1));
  });
  app.register(async audio=>{
    audio.addContentTypeParser('application/octet-stream',{parseAs:'buffer'},(_req,body,done)=>done(null,body));
    audio.post<{Body:Buffer}>('/api/director/transcribe',{bodyLimit:2097152},async req=>{
      const workspace=active(req),host=enabled(req);
      const format=req.headers['x-audio-format'];
      if(typeof format!=='string'||!['audio/webm','audio/mp4','audio/ogg','audio/wav'].includes(format)||
        !Buffer.isBuffer(req.body)||!req.body.length)throw new ProductionError(400,'Unsupported audio format.');
      const keys=await credentials(pool,host,workspace,true);
      try{
        const text=await gemini(host,keys.planning,AbortSignal.timeout(60000),[
          {text:'Transcribe this spoken direction verbatim. Return only the transcript, no commentary.'},
          {inlineData:{mimeType:format==='audio/mp4'?'audio/m4a':format,data:req.body.toString('base64')}}]);
        return {text:text.slice(0,3000)};
      }catch{throw new ProductionError(502,'Transcription failed. Check Gemini access or type your direction.');}
    });
  });
}
