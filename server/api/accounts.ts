import {createHmac,randomBytes,randomUUID,scrypt,timingSafeEqual} from 'node:crypto';
import type {FastifyInstance,FastifyReply,FastifyRequest} from 'fastify';
import type {Pool,PoolClient} from 'pg';
import type {Account,Plan} from '../../shared/accounts.ts';
import type {Config} from '../config.ts';
import {transaction} from '../db/pool.ts';
import {ProductionError} from '../jobs/production.ts';
import {capacity} from '../projects/limits.ts';
import {uuidPattern} from '../storage/local.ts';
import {identify,identity,legacyOwner} from './session.ts';

const hex=()=>randomBytes(32).toString('hex');
const ttl=43200;
const name={type:'string',minLength:1,maxLength:60,pattern:'^[^\\x00-\\x1f]*\\S[^\\x00-\\x1f]*$'};
const uuid={type:'string',pattern:uuidPattern};
const password={type:'string',minLength:12,maxLength:128};
const credentials={email:{type:'string',maxLength:254,pattern:'^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$'},password};
const schema=(properties:Record<string,unknown>)=>({schema:{body:{type:'object',additionalProperties:false,
  required:Object.keys(properties),properties}}});
type Login={email:string;password:string};

let hashing=0;
async function derive(value:string,salt:string){
  if(hashing>=3)throw new ProductionError(429,'Sign-in is busy. Try again shortly.');
  hashing++;
  try{
    return await new Promise<Buffer>((resolve,reject)=>scrypt(value,salt,64,
      {N:32768,r:8,p:3,maxmem:64*1024*1024},(err,key)=>err?reject(err):resolve(key)));
  }finally{hashing--;}
}
async function encode(value:string){
  const salt=hex();
  return ['s1',salt,(await derive(value,salt)).toString('hex')].join('.');
}
async function matches(value:string,encoded?:string){
  const [version,salt,hash]=encoded?.split('.')??['',hex(),'00'.repeat(64)];
  const actual=await derive(value,salt);
  return timingSafeEqual(actual,Buffer.from(hash,'hex'))&&version==='s1';
}

export async function sessionLive(pool:Pool,request:FastifyRequest){
  const {active,digest}=identity(request);
  return !!(await pool.query('SELECT 1 FROM account_sessions WHERE digest=$1 AND workspace_id=$2 AND expires_at>now()',
    [digest,active])).rowCount;
}

export function registerAccounts(app:FastifyInstance,pool:Pool,config:Config){
  const secure=config.origin.startsWith('https:');
  const cookieName=secure?'__Host-veox':'veox_session';
  const sign=(token:string)=>createHmac('sha256',config.sessionSecret).update('session:'+token).digest('hex');
  const cookie=(reply:FastifyReply,value:string)=>reply.header('Set-Cookie',cookieName+'='+value+
    '; HttpOnly; SameSite=Strict; Path=/; Max-Age='+(value?ttl:0)+(secure?'; Secure':''));
  const read=(req:FastifyRequest)=>req.headers.cookie?.split(';').map(x=>x.trim())
    .find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
  const buckets=new Map<string,{end:number;count:number}>();
  function rate(key:string,max:number,ms=60000){
    const now=Date.now();
    let b=buckets.get(key);
    if(!b||b.end<=now){
      if(buckets.size>=10000){
        for(const [id,entry] of buckets)if(entry.end<=now)buckets.delete(id);
        if(buckets.size>=10000)throw new ProductionError(429,'Too many requests. Try later.');
      }
      b={end:now+ms,count:0};buckets.set(key,b);
    }
    if(++b.count>max)throw new ProductionError(429,'Too many requests. Try later.');
  }
  app.addHook('onRequest',async(req,reply)=>{
    const route=req.routeOptions.url;
    if(!route?.startsWith('/api/')||route==='/api/health')return;
    if(route==='/api/register'||route==='/api/login'){
      rate('auth:'+req.ip,60,900000);
      return;
    }
    const token=read(req);
    if(token&&/^[0-9a-f]{64}$/.test(token)){
      const digest=sign(token);
      const {rows}=await pool.query(
        "SELECT s.account_id AS id,s.workspace_id AS active,a.cloud_enabled AS cloud FROM account_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.digest=$1 AND s.expires_at>now()",[digest]);
      if(rows.length){
        if(req.method!=='GET'&&req.method!=='HEAD')rate('writes:'+rows[0].id,100);
        else rate('reads:'+rows[0].id,600);
        identify(req,{...rows[0],digest});
        return;
      }
    }
    if(route==='/api/account'&&req.method==='GET')return reply.send(null);
    return reply.code(401).send({error:'Sign in to access this workspace.'});
  });
  async function session(c:PoolClient,id:string,workspace:string,req:FastifyRequest){
    const token=hex();
    await c.query('DELETE FROM account_sessions WHERE digest=$1 OR expires_at<=now()',[sign(read(req)??'')]);
    await c.query("INSERT INTO account_sessions VALUES($1,$2,$3,now()+interval '12 hours')",[sign(token),id,workspace]);
    return token;
  }
  app.post<{Body:Login&{name:string}}>('/api/register',schema({...credentials,name}),async(req,reply)=>{
    const email=req.body.email.toLowerCase();
    const passwordHash=await encode(req.body.password);
    const token=await transaction(pool,async c=>{
      const id=randomUUID(),workspace=randomUUID();
      const created=await c.query('INSERT INTO accounts(id,email,display_name,password_hash) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',
        [id,email,req.body.name.trim(),passwordHash]);
      if(!created.rowCount)throw new ProductionError(409,'Unable to register. Try signing in.');
      await c.query("INSERT INTO workspaces(id,account_id,name) VALUES($1,$2,'My studio')",[workspace,id]);
      return session(c,id,workspace,req);
    });
    cookie(reply,token);return reply.code(201).send({ok:true});
  });
  app.post<{Body:Login}>('/api/login',schema(credentials),async(req,reply)=>{
    const email=req.body.email.toLowerCase();
    rate('login:'+sign(email),10,900000);
    const {rows}=await pool.query('SELECT id,password_hash FROM accounts WHERE email=$1',[email]);
    if(!await matches(req.body.password,rows[0]?.password_hash))throw new ProductionError(401,'Email or password incorrect.');
    const token=await transaction(pool,async c=>{
      const user=await c.query('SELECT id FROM accounts WHERE id=$1 AND password_hash=$2 FOR UPDATE',[rows[0].id,rows[0].password_hash]);
      if(!user.rowCount)throw new ProductionError(401,'Sign in again.');
      const work=await c.query('SELECT id FROM workspaces WHERE account_id=$1 ORDER BY created_at LIMIT 1',[rows[0].id]);
      return session(c,rows[0].id,work.rows[0].id,req);
    });
    cookie(reply,token);return {ok:true};
  });
  app.post('/api/logout',async(req,reply)=>{
    await pool.query('DELETE FROM account_sessions WHERE digest=$1',[identity(req).digest]);
    cookie(reply,'');return {ok:true};
  });
  app.get('/api/account',async(req):Promise<Account>=>{
    const {id,active,cloud}=identity(req);
    const user=await pool.query('SELECT email,display_name AS name FROM accounts WHERE id=$1',[id]);
    const work=await pool.query(
      "SELECT w.id,w.name,w.plan,coalesce(d.exports,0) AS exports,(SELECT count(*)::int FROM projects p WHERE p.owner_id=w.id AND p.deleted_at IS NULL) AS projects "+
      "FROM workspaces w LEFT JOIN daily_usage d ON w.id=d.workspace_id AND d.day=(now() AT TIME ZONE 'UTC')::date WHERE w.account_id=$1 ORDER BY w.created_at",[id]);
    const owner=legacyOwner(req,config.sessionSecret);
    const legacy=owner&&!secure?(await pool.query('SELECT count(*)::int AS n FROM projects WHERE owner_id=$1 AND deleted_at IS NULL',[owner])).rows[0].n:0;
    return {id,active,cloud,legacy,...user.rows[0],workspaces:work.rows};
  });
  app.post<{Body:{name:string}}>('/api/profile',schema({name}),async req=>{
    await pool.query('UPDATE accounts SET display_name=$2 WHERE id=$1',[identity(req).id,req.body.name.trim()]);
    return {ok:true};
  });
  app.post<{Body:{current:string;password:string}}>('/api/password',schema({current:password,password}),async(req,reply)=>{
    const {id,active}=identity(req);
    rate('password:'+id,8,900000);
    const {rows}=await pool.query('SELECT password_hash FROM accounts WHERE id=$1',[id]);
    if(!await matches(req.body.current,rows[0].password_hash))throw new ProductionError(403,'Current password incorrect.');
    const hash=await encode(req.body.password);
    const token=await transaction(pool,async c=>{
      const change=await c.query('UPDATE accounts SET password_hash=$2 WHERE id=$1 AND password_hash=$3',[id,hash,rows[0].password_hash]);
      if(!change.rowCount)throw new ProductionError(409,'Sign in again.');
      await c.query('DELETE FROM account_sessions WHERE account_id=$1',[id]);
      return session(c,id,active,req);
    });
    cookie(reply,token);return {ok:true};
  });
  app.post<{Body:{name:string}}>('/api/workspaces',schema({name}),async req=>{
    const {id,digest}=identity(req);
    await transaction(pool,async c=>{
      await c.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE',[id]);
      if((await c.query('SELECT 1 FROM workspaces WHERE account_id=$1',[id])).rows.length>=3)
        throw new ProductionError(409,'This account already has three workspaces.');
      const next=randomUUID();
      await c.query('INSERT INTO workspaces(id,account_id,name) VALUES($1,$2,$3)',[next,id,req.body.name.trim()]);
      await c.query('UPDATE account_sessions SET workspace_id=$2 WHERE digest=$1',[digest,next]);
    });
    return {ok:true};
  });
  app.post<{Body:{name:string}}>('/api/workspaces/rename',schema({name}),async req=>{
    await pool.query('UPDATE workspaces SET name=$2 WHERE id=$1',[identity(req).active,req.body.name.trim()]);
    return {ok:true};
  });
  app.post<{Body:{id:string}}>('/api/workspaces/select',schema({id:uuid}),async req=>{
    const {id,digest}=identity(req);
    const change=await pool.query('UPDATE account_sessions SET workspace_id=$2 WHERE digest=$1 AND EXISTS (SELECT 1 FROM workspaces WHERE id=$2 AND account_id=$3)',[digest,req.body.id,id]);
    if(!change.rowCount)throw new ProductionError(404,'Workspace not found.');
    return {ok:true};
  });
  app.post('/api/workspaces/import',async req=>{
    const owner=legacyOwner(req,config.sessionSecret);
    if(!owner||secure)throw new ProductionError(404,'No local projects found.');
    const {active}=identity(req);
    return transaction(pool,async c=>{
      const taken=await c.query('INSERT INTO legacy_imports VALUES($1) ON CONFLICT DO NOTHING',[owner]);
      if(!taken.rowCount)throw new ProductionError(409,'Already imported.');
      const n=await c.query('SELECT id FROM projects WHERE owner_id=$1 AND deleted_at IS NULL FOR UPDATE',[owner]);
      if(!n.rowCount)throw new ProductionError(404,'No local projects found.');
      await capacity(c,active,'projects',n.rowCount);
      await c.query('UPDATE projects SET owner_id=$1 WHERE owner_id=$2 AND deleted_at IS NULL',[active,owner]);
      return {imported:n.rowCount};
    });
  });
  app.post<{Body:{plan:Plan;requestId:string}}>('/api/billing/simulate',schema({plan:{enum:['Free','Studio']},requestId:uuid}),async req=>{
    const {active}=identity(req);
    const {plan,requestId}=req.body;
    return transaction(pool,async c=>{
      await c.query('SELECT id FROM workspaces WHERE id=$1 FOR UPDATE',[active]);
      const event=await c.query('INSERT INTO test_subscriptions(workspace_id,request_id,plan) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[active,requestId,plan]);
      if(event.rowCount)await c.query('UPDATE workspaces SET plan=$2 WHERE id=$1',[active,plan]);
      else if(!(await c.query('SELECT 1 FROM test_subscriptions WHERE workspace_id=$1 AND request_id=$2 AND plan=$3',[active,requestId,plan])).rowCount)
        throw new ProductionError(409,'Request ID already used.');
      return {simulated:true,chargedUSD:0,applied:!!event.rowCount};
    });
  });
}
