import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import type {Pool} from 'pg';
import {services} from '../../shared/director.ts';
import type {PreviewMode,Setup} from '../../shared/director.ts';
import {ProductionError} from '../jobs/production.ts';
import {publicModel} from './clips.ts';
import type {VideoModel} from './clips.ts';

export type Credentials={planning:string;visuals:string;music:string};
export type Cloud={
  master:Buffer; billing:boolean; oracle?:boolean; freeOnly?:boolean;
  preview?:{mode:PreviewMode; planningKey:string};
  put:(name:string,data:Buffer,signal:AbortSignal)=>Promise<void>;
  get:(name:string,signal:AbortSignal)=>Promise<Buffer>;
  send:typeof fetch;
  local?:{planning:string;visuals:string;ready:()=>boolean};
  remove?:(name:string)=>Promise<void>;
  video?:VideoModel;
};
export function canGenerate(cloud:Cloud){
  if(cloud.preview)return !cloud.billing;
  if(cloud.local)return !!cloud.local.planning&&!!cloud.local.visuals&&cloud.local.ready();
  return cloud.oracle ? !!cloud.freeOnly&&!cloud.billing : cloud.billing&&!cloud.freeOnly;
}
export function cloudConfig(env=process.env,send:typeof fetch=fetch):Cloud|undefined{
  const par=env.VEOX_OCI_BUCKET_URL;
  const billing=env.VEOX_DIRECTOR_ALLOW_BILLING==='1';
  const freeOnly=env.VEOX_DIRECTOR_FREE_ONLY==='1';
  const {VEOX_DIRECTOR_MASTER_KEY:key,VEOX_R2_ACCOUNT_ID:id,VEOX_R2_BUCKET:bucket,VEOX_R2_TOKEN:token}=env;
  if(env.NODE_ENV!=='production'||env.VEOX_DIRECTOR_ENABLED!=='1'||!key||!/^[a-f0-9]{64}$/i.test(key)||
    /^(.)\1+$/.test(key)||key===env.SESSION_SECRET)return;
  if(par){
    if(token||id||bucket||billing||
      !/^https:\/\/objectstorage\.[a-z0-9-]+\.oraclecloud\.com\/p\/[\w-]{16,512}\/n\/[\w-]+\/b\/[\w.-]+\/o\/$/.test(par)||
      new URL(par).href!==par)return;
  }else if(freeOnly||!token||!id||!bucket||
    !/^[a-f0-9]{32}$/i.test(id)||!/^[-a-z0-9]{3,63}$/.test(bucket))return;
  async function object(name:string,signal:AbortSignal,data?:Buffer){
    if(!/^[a-z0-9-]+\.(png|mp3|mp4|vtt|wav)$/.test(name))throw new Error('Invalid object name');
    const url=par?par+name:'https://api.cloudflare.com/client/v4/accounts/'+id+'/r2/buckets/'+bucket+'/objects/'+name;
    const headers=new Headers({'Content-Type':'application/octet-stream'});
    if(!par)headers.set('Authorization','Bearer '+token);
    const response=await send(url,{method:data?'PUT':'GET',redirect:'error',headers,body:data?new Uint8Array(data):undefined,
      signal:AbortSignal.any([signal,AbortSignal.timeout(90000)])}).catch(()=>{throw new Error('Storage request failed');});
    if(par&&data&&response.ok){await response.body?.cancel();return Buffer.alloc(0);}
    if(!response.ok||!response.body){await response.body?.cancel();throw new Error('Object storage unavailable');}
    const chunks:Uint8Array[]=[];
    let size=0;
    for await(const chunk of response.body){
      if((size+=chunk.length)>95*1024*1024)throw new Error('Object too large');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  return {master:Buffer.from(key,'hex'),billing,freeOnly,oracle:!!par,send,
    async put(name,data,signal){
      if(data.length>95*1024*1024)throw new Error('Object too large');
      const result=await object(name,signal,data);
      if(!par&&(!result.length||JSON.parse(result.toString()).success!==true))throw new Error('Upload failed');
    },get:object};
}
function localSetup({planning,visuals,ready}:NonNullable<Cloud['local']>,allowed:boolean,video?:VideoModel):Setup{
  const engine=ready();
  const missing=[!planning&&'GEMINI_API_KEY',!visuals&&'CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN'].filter(Boolean).join(', ');
  const connection=(service:Setup['connections'][number]['service'],provider:string,connected:boolean)=>({service,provider,connected,acceptsKey:false});
  return {available:true,cartoon:true,
    message:missing?'Add '+missing+' to the .env file in the VeoX folder, then restart VeoX.':
      !engine||!allowed?'One step left. Run npm.cmd run cartoon:setup in the VeoX folder, then restart VeoX.':undefined,
    connections:[connection('planning','Gemini',!!planning),connection('visuals','Cloudflare FLUX',!!visuals),
      connection('transcription','Gemini',!!planning),connection('rendering','VeoX engine on this computer',engine&&allowed)],
    video:!video?'Off. Every shot is animated by the VeoX engine.':
      video.url!==publicModel?'Your own LTX-2.5 server, then the VeoX engine.':
      'LTX-2.5, '+(video.token?'free quota of your Hugging Face account':'about two free clips a day without a Hugging Face token')+'. Then the VeoX engine.'};
}
export async function setup(pool:Pool,workspace:string,host?:Cloud,allowed=true):Promise<Setup>{
  if(host?.preview)return {available:true,preview:host.preview.mode,connections:[]};
  if(host?.local)return localSetup(host.local,allowed,host.video);
  const cloud=allowed?host:undefined;
  const keys=cloud?(await pool.query('SELECT service FROM director_keys WHERE workspace_id=$1',[workspace])).rows.map(r=>r.service):[];
  const names={planning:'Gemini',speech:'Gemini TTS',visuals:'Cloudflare FLUX',transcription:'Gemini',music:cloud?.oracle?'Freesound CC0':'Lyria',rendering:cloud?.oracle?'VeoX + Oracle':'VeoX + R2'};
  return {available:!!cloud,pilot:!!cloud?.oracle,message:!cloud?'Cloud generation is offline for this account. The host must enable the API, worker and private storage first.':
    !canGenerate(cloud)?'Keys can be saved. The host has disabled generation.':undefined,
    connections:services.map(service=>({service,provider:names[service],
      connected:service==='rendering'?!!cloud&&canGenerate(cloud):keys.includes(service==='visuals'||service==='music'&&cloud?.oracle?service:'planning'),
      acceptsKey:!!cloud&&(service==='planning'||service==='visuals'||service==='music'&&!!cloud.oracle)}))};
}
export async function saveKey(pool:Pool,cloud:Cloud,workspace:string,service:keyof Credentials,key:string){
  if(key===''){
    await pool.query('DELETE FROM director_keys WHERE workspace_id=$1 AND service=$2',[workspace,service]);
    return;
  }
  if(!(service!=='visuals'?/^[\w.-]{12,512}$/:/^[a-f0-9]{32}:[\w.-]{12,512}$/i).test(key))
    throw new ProductionError(400,service==='music'?'Check your Freesound key.':service==='planning'?'Check your Gemini key.':'Enter the Cloudflare account ID and token separated by a colon.');
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',cloud.master,iv);
  cipher.setAAD(Buffer.from(workspace+service));
  const sealed=Buffer.concat([iv,cipher.update(key),cipher.final(),cipher.getAuthTag()]);
  await pool.query('INSERT INTO director_keys VALUES($1,$2,$3) ON CONFLICT(workspace_id,service) DO UPDATE SET sealed=excluded.sealed',
    [workspace,service,sealed]);
}
export async function credentials(pool:Pool,cloud:Cloud,workspace:string,voiceOnly=false){
  if(cloud.preview){
    if(voiceOnly&&!cloud.preview.planningKey)throw new ProductionError(409,'Use a typed prompt or connect Gemini for voice input.');
    return {planning:cloud.preview.planningKey,visuals:'',music:''};
  }
  if(cloud.local){
    if(!canGenerate(cloud))throw new ProductionError(409,'Finish the setup shown in Connections.');
    return {planning:cloud.local.planning,visuals:cloud.local.visuals,music:''};
  }
  const result:Credentials={planning:'',visuals:'',music:''};
  const {rows}=await pool.query<{service:keyof Credentials;sealed:Buffer}>(
    'SELECT service,sealed FROM director_keys WHERE workspace_id=$1 AND ($2::boolean=false OR service=\'planning\')',[workspace,voiceOnly]);
  for(const {service,sealed} of rows){
    const c=createDecipheriv('aes-256-gcm',cloud.master,sealed.subarray(0,12));
    c.setAAD(Buffer.from(workspace+service));
    c.setAuthTag(sealed.subarray(-16));
    result[service]=Buffer.concat([c.update(sealed.subarray(12,-16)),c.final()]).toString();
  }
  if(!result.planning||(!voiceOnly&&(!result.visuals||cloud.oracle&&!result.music)))throw new ProductionError(409,'Add the missing API keys in Connections.');
  return result;
}
