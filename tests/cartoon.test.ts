import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {loadLocalEnv,readConfig} from '../server/config.ts';
import {buildApp} from '../server/api/app.ts';
import {openPool} from '../server/db/pool.ts';
import {migrate} from '../server/db/migrate.ts';
import {canGenerate} from '../server/director/cloud.ts';
import {clip,NoQuota} from '../server/director/clips.ts';
import {resumeVideo} from '../server/director/cartoon.ts';
import {localStudio} from '../server/director/local.ts';
import {runDirector} from '../server/director/worker.ts';
import {ask,models,readScript,Refused} from '../server/director/script.ts';
import {cues,pairs,prepare,still} from '../rendering/cartoon.ts';
import type {Figure} from '../rendering/cartoon.ts';
import {mediaTool} from '../rendering/tools.ts';
import {inspectVideo} from '../rendering/verify.ts';
import type {Conversation,Setup} from '../shared/director.ts';

// Every outside service in this file is a stand-in. The cut-out engine, FFmpeg and PostgreSQL are real.
const keys={GEMINI_API_KEY:'gemini-test-key-'+randomUUID(),CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_API_TOKEN:'cloudflare-test-'+randomUUID(),HF_TOKEN:'hf_test'+randomUUID()};
const reply=(value:unknown)=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(value)}]}}]});
const elephant=(x:number,...steps:object[])=>({who:0,x,y:86,steps:steps.length?steps:[{do:'stay',until:3}]});
const script={title:'Three friends',summary:'Three elephants play with a ball.',missing:'',mood:'happy',
  wanted:[{name:'elephants',count:3,cast:0},{name:'ball',count:1,cast:1}],
  cast:[{name:'elephant',look:'A small grey elephant.',legs:4,moves:'walk',size:40,poses:[{name:'kick',how:'kicking with a front leg',then:'front leg back down'}]},
    {name:'ball',look:'A red ball.',legs:0,moves:'ball',size:12,poses:[]}],
  places:['A green meadow at noon.'],
  shots:[
    {title:'The kick',about:'Three elephants stand on a meadow. One kicks the red ball.',place:0,seconds:3,camera:'in',
      actors:[elephant(18,{do:'walk',until:1,x:24,y:86},{do:'stay',pose:'kick',until:3}),elephant(52),elephant(82),{who:1,x:36,y:88,steps:[{do:'stay',until:1.5},{do:'arc',until:3,x:70,y:70}]}],
      effects:[{do:'dust',at:1.5,for:1,x:36,y:88}],sounds:[{name:'trumpet',at:1}]},
    {title:'The catch',about:'The ball bounces to the last elephant.',place:0,seconds:3,camera:'still',
      actors:[elephant(30),{who:1,x:40,y:20,steps:[{do:'bounce',until:3,x:60,y:88}]}],effects:[],sounds:[]}]};

test('a script is made possible, but a missing subject is never accepted',()=>{
  const film=readScript(script)!;
  assert.equal(film.shots[0].actors.length,4);
  assert.deepEqual(film.shots[0].actors[0].steps.map(s=>[s.do,s.from,s.to]),[['walk',0,1],['stay',1,3]]);
  const change=(edit:(s:typeof script)=>void)=>{const copy=structuredClone(script);edit(copy);return ()=>readScript(copy);};
  assert.throws(change(s=>{s.shots[0].actors.splice(1,1);}),/no single shot shows all 3 elephants/);
  assert.throws(change(s=>{s.shots.forEach(q=>q.actors=q.actors.filter(a=>a.who===0));}),/ball/);
  assert.throws(change(s=>{s.shots[0].actors[0].who=6;}),Refused);
  assert.throws(change(s=>{s.cast[0].look='<script>';}),Refused);
  assert.throws(()=>readScript({title:'x'}),Refused);
  // Twenty elephants become six, and the user is told.
  const crowd=structuredClone(script);
  crowd.wanted[0].count=20;
  crowd.shots[0].actors.push(elephant(5),elephant(65),elephant(95));
  assert.match(readScript(crowd)!.missing,/up to 6/);
  // A string needs somebody else in the same shot who holds it.
  const held=(line:number)=>{const s=structuredClone(script);Object.assign(s.shots[0].actors[3],{line});return readScript(s)!.shots[0].actors[3].line;};
  assert.deepEqual([held(0),held(3),held(9)],[0,undefined,undefined]);
  // A ball does not walk, a pose nobody drew is dropped, and the longest film is 15 seconds.
  const odd=structuredClone(script);
  odd.shots[1].actors[1].steps=[{do:'walk',pose:'nothing',until:9,x:500,y:500}];
  odd.shots=[...odd.shots,...odd.shots,odd.shots[1]].map(s=>({...s,seconds:4}));
  const long=readScript(odd)!;
  assert.ok(Math.abs(long.shots.reduce((n,s)=>n+s.seconds,0)-15)<.2);
  const {do:kind,pose,x,y,to}=long.shots[1].actors[1].steps[0];
  assert.deepEqual([kind,pose,x,y,to],['roll',undefined,140,99,long.shots[1].seconds]);
});

test('sounds follow the movement, and every change of pose gets its frames in between',()=>{
  const {shots}=readScript(script)!;
  const names=cues(shots[0],10);
  assert.ok(names.some(c=>c.name==='step')&&names.some(c=>c.name==='whoosh')&&names.every(c=>c.at>=10));
  assert.ok(cues(shots[1]).some(c=>c.name==='bounce'));
  const figures:Figure[]=[{who:0,size:40,moves:'walk',pictures:{base:'a','~step':'b',kick:'c','kick~':'d'}},{who:1,size:12,moves:'ball',pictures:{base:'e'}}];
  assert.deepEqual(pairs(shots,figures),[['0','base','~step'],['0','base','kick'],['0','kick','kick~']]);
});

test('a busy Gemini model hands over to the next one, a refused answer is explained, and a wrong key stops at once',async()=>{
  let calls=0;
  const signal=AbortSignal.timeout(10000);
  const using=(send:typeof fetch)=>localStudio(tmpdir(),keys,async(...a)=>{calls++;return send(...a);},()=>true)!;
  const run=(send:typeof fetch,read=(v:unknown)=>v as {ok:boolean})=>ask(using(send),'key',signal,'question',read,[],{wait:1});
  assert.deepEqual(await run(async()=>calls<3?new Response('',{status:503}):reply({ok:true})),{ok:true});
  assert.equal(calls,3);
  let asked='';
  await run(async(_url,init)=>{asked=String(init?.body);return reply({ok:asked.includes('too short')});},v=>{
    if(!(v as {ok:boolean}).ok)throw new Refused('it was too short.');
    return v as {ok:boolean};
  });
  assert.match(asked,/refused, because it was too short/);
  calls=0;await assert.rejects(run(async()=>new Response('',{status:503})),/busy or out of quota/);assert.equal(calls,4*models.length);
  calls=0;await assert.rejects(run(async()=>new Response('',{status:403})),/rejected the key/);assert.equal(calls,1);
  await assert.rejects(run(async()=>{throw new Error('offline');}),/internet connection/);
});

test('the local studio is private to this computer and never exists in production',async()=>{
  const root=await mkdtemp(join(tmpdir(),'test-local-')),signal=AbortSignal.timeout(5000);
  const before=process.env.NODE_ENV;
  try{
    const studio=localStudio(root,keys,fetch,()=>true)!;
    assert.ok(canGenerate(studio));
    assert.equal(canGenerate(localStudio(root,{...keys,GEMINI_API_KEY:''},fetch,()=>true)!),false);
    assert.equal(canGenerate(localStudio(root,keys,fetch,()=>false)!),false);
    assert.equal(localStudio(root,{...keys,VEOX_VIDEO:'off'})!.video,undefined);
    assert.throws(()=>localStudio(root,{...keys,VEOX_VIDEO_URL:'http://example.test'}),/https/);
    await studio.put('a.png',Buffer.from('picture'),signal);
    assert.equal((await studio.get('a.png',signal)).toString(),'picture');
    assert.deepEqual(await readdir(join(root,'director')),['a.png']);
    await assert.rejects(async()=>studio.get('../../.env',signal),/Invalid object/);
    await assert.rejects(async()=>studio.remove!('../../.env'),/Invalid object/);
    await studio.remove!('a.png');
    assert.deepEqual(await readdir(join(root,'director')),[]);
    process.env.NODE_ENV='production';
    assert.equal(localStudio(root,keys),undefined);
  }finally{
    if(before===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=before;
    await rm(root,{recursive:true,force:true});
  }
});

// A stand-in for the public video Space, with the same answers in the same order.
function space(film:()=>Buffer,answer:()=>'film'|'quota'|'elsewhere'){
  return async(url:string|URL|Request,init?:RequestInit)=>{
    const {pathname,origin}=new URL(String(url));
    assert.equal(origin,'https://lightricks-ltx-2-5.hf.space');
    assert.equal(new Headers(init?.headers).get('authorization'),'Bearer '+keys.HF_TOKEN);
    if(pathname==='/gradio_api/upload')return Response.json(['/tmp/a.jpg']);
    if(pathname==='/config')return Response.json({dependencies:[{id:3,api_name:'run'}]});
    if(pathname==='/gradio_api/queue/join')return Response.json({event_id:'1'});
    if(pathname!=='/gradio_api/queue/data')return new Response(new Uint8Array(film()));
    const kind=answer();
    const message=kind==='quota'?{msg:'process_completed',success:false,output:{error:'You have exceeded your ZeroGPU runs limit.',title:'ZeroGPU quota exceeded'}}:
      {msg:'process_completed',success:true,output:{data:[{url:kind==='film'?origin+'/gradio_api/file=/tmp/a.mp4':'https://example.test/a.mp4'}]}};
    return new Response('data: {"msg":"estimation"}\n\ndata: '+JSON.stringify(message)+'\n\n');
  };
}
test('the video model: a clip comes back, a used up quota is recognised, and the token stays on its own server',async()=>{
  let answer:'film'|'quota'|'elsewhere'='film',film=Buffer.from('\0\0\0\x18ftypmp42');
  const studio=localStudio(tmpdir(),keys,space(()=>film,()=>answer),()=>true)!;
  const make=()=>clip(studio,studio.video!,Buffer.from('jpeg'),'A ball jumps.',3,AbortSignal.timeout(5000));
  assert.ok((await make()).equals(film));
  film=Buffer.from('not a film');await assert.rejects(make(),/no MP4/);
  answer='quota';await assert.rejects(make(),NoQuota);
  answer='elsewhere';await assert.rejects(make(),/unknown address/);
});

// Drawn by FFmpeg, so the tests need no key and no stored picture.
async function picture(size:string,background:string,...boxes:string[]){
  return execFileSync(await mediaTool('ffmpeg'),['-v','error','-f','lavfi','-i','color=c='+background+':s='+size,
    '-vf',['format=rgb24',...boxes.map(b=>'drawbox='+b+':t=fill')].join(','),'-frames:v','1','-f','image2pipe','-c:v','png','pipe:1'],{windowsHide:true,maxBuffer:2e7});
}
const body=['x=180:y=250:w=400:h=220:c=0x8f9bb0','x=200:y=460:w=70:h=180:c=0x8f9bb0','x=490:y=460:w=70:h=180:c=0x8f9bb0'];

test('figures are cut out of their background, stand where the script says and hide nothing',{timeout:60000},async()=>{
  loadLocalEnv();
  const dir=await mkdtemp(join(tmpdir(),'test-engine-'));
  try{
    await writeFile(join(dir,'who.png'),await picture('768x768','0xff00ff',...body));
    await writeFile(join(dir,'ball.png'),await picture('768x768','0xff00ff','x=234:y=234:w=300:h=300:c=0xd02020'));
    await writeFile(join(dir,'place.png'),await picture('1344x768','0x30a040'));
    const figures=[{who:0,size:40,moves:'walk' as const,pictures:{base:'who.png'}},{who:1,size:12,moves:'ball' as const,pictures:{base:'ball.png'}}];
    const stay=(who:number,x:number,y:number)=>({who,x,y,steps:[{do:'stay',from:0,to:3,x,y}]});
    const shot={seconds:3,camera:'still' as const,actors:[{...stay(1,50,70),line:1},stay(0,20,86),stay(0,50,86),stay(0,80,86)],effects:[],sounds:[]};
    const signal=AbortSignal.timeout(50000);
    await prepare(dir,figures,[shot],signal);
    await still(dir,shot,figures,'place.png',0,'still.jpg',signal);
    const rgb=execFileSync(await mediaTool('ffmpeg'),['-v','error','-i',join(dir,'still.jpg'),'-vf','scale=192:108','-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{windowsHide:true});
    const at=(x:number,y:number)=>[...rgb.subarray((y*192+x)*3,(y*192+x)*3+3)];
    const grey=([r,g,b]:number[])=>b>r&&b>=g&&Math.abs(r-g)<50,green=([r,g,b]:number[])=>g>r+40&&g>b+40,red=([r,g,b]:number[])=>r>g+60&&r>b+60;
    for(const x of [30,110,162])assert.ok(grey(at(x,63)),'a figure is missing at '+x+': '+at(x,63));
    // The space between the legs is open, and no magenta is left anywhere.
    assert.ok(green(at(38,86)),'between the legs: '+at(38,86));
    assert.ok(red(at(96,70)),'the small ball must be in front: '+at(96,70));
    // The ball hangs on a string held by the first figure. It crosses the empty meadow between them.
    const column=Array.from({length:30},(_,i)=>at(67,45+i)[1]);
    assert.ok(Math.max(...column)-Math.min(...column)>12,'the string is missing: '+column);
    for(let i=0;i<rgb.length;i+=3)assert.ok(Math.min(rgb[i],rgb[i+2])-rgb[i+1]<40,'magenta is left');
  }finally{await rm(dir,{recursive:true,force:true,maxRetries:4});}
});

test('a prompt becomes a film, a change is made at once, finished parts are kept and old files are removed',{timeout:240000},async()=>{
  const config={...readConfig({test:true}),logLevel:'silent'};
  const admin=openPool(config.databaseUrl);
  const schema='cartoon_'+randomUUID().replaceAll('-','');
  const address=new URL(config.databaseUrl);
  address.searchParams.set('options','-c search_path='+schema);
  const db=openPool(address.toString());
  const dir=await mkdtemp(join(tmpdir(),'test-cartoon-'));
  const signal=AbortSignal.timeout(230000);
  const art={figure:await picture('768x768','0xff00ff',...body),place:await picture('1344x768','0x30a040'),opening:await picture('1024x576','0x30a040',...body)};
  await writeFile(join(dir,'clip.png'),art.opening);
  execFileSync(await mediaTool('ffmpeg'),['-v','error','-y','-loop','1','-i',join(dir,'clip.png'),'-f','lavfi','-i','sine=440','-t','3','-r','24','-pix_fmt','yuv420p','-c:a','aac',join(dir,'clip.mp4')],{windowsHide:true});
  const movie=await readFile(join(dir,'clip.mp4'));
  const painted:string[]=[];
  const short=structuredClone(script);
  short.shots.forEach(s=>{s.seconds=2.5;});
  let plan:unknown=short,clips=1,faulty=1,drawings=true;
  const video=space(()=>movie,()=>clips-->0?'film':'quota');
  const cloud=localStudio(dir,keys,async(url,init)=>{
    if(String(url).includes('hf.space'))return video(url,init);
    if(String(url).includes('/ai/run/')){
      if(!drawings)return new Response('',{status:429});
      assert.equal(new Headers(init?.headers).get('authorization'),'Bearer '+keys.CLOUDFLARE_API_TOKEN);
      const form=init!.body as FormData,width=form.get('width');
      const kind=width==='1344'?'place':width==='1024'?'opening':'figure';
      painted.push(kind==='figure'&&form.has('input_image_0')?'pose':kind);
      return Response.json({result:{image:art[kind].toString('base64')}});
    }
    assert.match(String(url),/^https:\/\/generativelanguage\.googleapis\.com\//);
    const {parts}=JSON.parse(String(init?.body)).contents[0];
    const question:string=parts.at(-1).text;
    if(question.startsWith('You write and direct'))return reply(plan);
    // The first drawing that is looked at has a fault and is drawn again.
    if(question.startsWith('Cartoon pictures'))return reply({pictures:parts.slice(1).map(()=>({seen:'',fault:faulty-->0?'two tails':''}))});
    if(question.startsWith('Three moments'))return reply({seen:'',fault:''});
    return reply({actors:JSON.parse(question.match(/percent too: (\[.*\])\n/)![1]).map((a:{points:unknown[][]})=>({points:a.points.map(p=>p.slice(1))}))});
  })!;
  const app=buildApp(config,db,undefined,cloud);
  let created=false;
  resumeVideo();
  try{
    await admin.query('CREATE SCHEMA '+schema);created=true;
    await migrate(db);
    const register=async()=>{
      const result=await app.inject({method:'POST',url:'/api/register',headers:{'x-veox-request':'1'},
        payload:{email:randomUUID()+'@example.test',name:'Sky',password:randomUUID()}});
      const cookie=String(result.headers['set-cookie']).split(';')[0];
      return {cookie,'x-veox-workspace':(await app.inject({url:'/api/account',headers:{cookie}})).json().active,'x-veox-request':'1'};
    };
    const headers=await register(),other=await register(),workspace=headers['x-veox-workspace'];
    const post=(path:string,payload:object)=>app.inject({url:'/api/director/'+path,method:'POST',headers,payload});
    const get=async(id:string)=>(await app.inject({url:'/api/director/chats/'+id,headers})).json<Conversation>();
    const connections=async()=>(await app.inject({url:'/api/director/connections',headers})).json<Setup>();
    const create={workspace,requestId:randomUUID(),command:{kind:'create',style:'Auto',text:'3টে হাতি একসাথে বল নিয়ে খেলা করছে'}};

    // The owner's keys stay out of reach until the owner allows this account.
    assert.match((await connections()).message!,/cartoon:setup/);
    assert.equal((await post('commands',create)).statusCode,403);
    await db.query('UPDATE accounts SET cloud_enabled=true');
    const ready=await connections();
    assert.equal(ready.message,undefined);
    assert.match(ready.video!,/LTX-2.5/);
    assert.ok(ready.cartoon&&ready.connections.every(c=>c.connected&&!c.acceptsKey));
    assert.equal((await post('connections',{service:'planning',key:randomUUID()})).statusCode,400);

    // The video model makes the first shot, then its quota ends and the engine makes the second.
    const {id}=(await post('commands',create)).json();
    assert.equal(await runDirector(db,cloud,signal),true);
    const chat=await get(id);
    assert.equal(chat.status,'complete',chat.error);
    assert.match(chat.messages.at(-1)!.text,/LTX-2\.5 \(shot 1\) and the VeoX engine on this computer \(shot 2\)/);
    // Two figures, one place and two opening pictures. One of the first three had a fault and was drawn again.
    assert.equal(painted.length,6);
    assert.equal(painted.filter(p=>p==='opening').length,2);
    assert.equal(chat.scenes.length,2);
    for(const s of chat.scenes)assert.equal((await app.inject({url:s.preview!,headers})).headers['content-type'],'image/png');
    assert.equal((await app.inject({url:chat.video!,headers:other})).statusCode,404);
    const file=join(dir,'check.mp4');
    const check=async(url:string)=>{
      await writeFile(file,(await app.inject({url,headers})).rawPayload);
      assert.equal((await inspectVideo(file,{width:1920,height:1080,fps:24,frames:120})).decodedFrames,120);
    };
    await check(chat.video!);
    const stored=()=>readdir(join(dir,'director'));
    const first=await stored();
    const saved=JSON.stringify((await db.query('SELECT payload FROM director_chats')).rows);
    for(const key of Object.values(keys))assert.ok(!saved.includes(key));

    // Text and colour controls belong to the other studio.
    const appearance={text:'Hi',color:'#ffffff',x:50,y:50};
    const say=async(command:object)=>(await post('commands',{workspace,id,revision:(await get(id)).revision,requestId:randomUUID(),command})).statusCode;
    assert.equal(await say({kind:'adjust',sceneId:chat.scenes[0].id,appearance}),409);

    // A change is filmed without Export. Only the changed shot is made again, and the old film and shot are deleted.
    const calm=structuredClone(short);
    calm.shots[1].about='The ball bounces twice.';calm.shots[1].camera='out';
    plan=calm;painted.length=0;
    assert.equal(await say({kind:'direct',text:'Move the camera away',sceneId:chat.scenes[1].id}),200);
    await runDirector(db,cloud,signal);
    const next=await get(id);
    assert.equal(next.status,'complete',next.error);
    assert.deepEqual(painted,[]);
    assert.notEqual(next.video,chat.video);
    assert.equal(next.scenes[0].preview,chat.scenes[0].preview);
    assert.notEqual(next.scenes[1].preview,chat.scenes[1].preview);
    await check(next.video!);
    const second=await stored();
    assert.ok(second.length<=first.length&&!second.includes(chat.video!.split('/').at(-1)!));

    // No free drawings left today: an honest message, and the film so far stays.
    const night=structuredClone(calm);
    night.places=['A meadow at night.'];
    plan=night;drawings=false;
    assert.equal(await say({kind:'direct',text:'Make it night'}),200);
    await runDirector(db,cloud,signal);
    const stuck=await get(id);
    assert.equal(stuck.status,'failed');
    assert.match(stuck.error!,/free drawings of today are used up/);
    assert.equal(stuck.video,next.video);
    drawings=true;

    // Stopping in the middle of the film ends every program.
    assert.equal(await say({kind:'export'}),200);
    const running=runDirector(db,cloud,signal);
    while(!(await get(id)).tasks[2].name.startsWith('Animating'))await delay(50,undefined,{signal});
    assert.equal(await say({kind:'cancel'}),200);
    await running;
    assert.equal((await get(id)).status,'cancelled');
    const left=()=>process.getActiveResourcesInfo().includes('ProcessWrap');
    for(let i=0;left()&&i<60;i++)await delay(50);
    assert.ok(!left(),'A program is still running.');
  }finally{
    await app.close();await db.end();
    if(created)await admin.query('DROP SCHEMA '+schema+' CASCADE');
    await admin.end();await rm(dir,{recursive:true,force:true,maxRetries:4});
  }
});
