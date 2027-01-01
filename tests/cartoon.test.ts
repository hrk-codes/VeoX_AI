import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright-core';
import {loadLocalEnv,readConfig} from '../server/config.ts';
import {buildApp} from '../server/api/app.ts';
import {openPool} from '../server/db/pool.ts';
import {migrate} from '../server/db/migrate.ts';
import {canGenerate} from '../server/director/cloud.ts';
import {localStudio} from '../server/director/local.ts';
import {runDirector} from '../server/director/worker.ts';
import {ask,extraParts,facesRight,models,placing,readParts,readStory} from '../server/director/story.ts';
import {cues,cutPuppet} from '../rendering/cartoon.ts';
import {browserPath,mediaTool} from '../rendering/tools.ts';
import {inspectVideo} from '../rendering/verify.ts';
import type {Conversation,Setup} from '../shared/director.ts';

const keys={GEMINI_API_KEY:'gemini-test-key-'+randomUUID(),CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32),CLOUDFLARE_API_TOKEN:'cloudflare-test-'+randomUUID()};
const story={cast:['calf'],legs:4,title:'A calf in the meadow',summary:'A calf walks in and leaps.',look:'A small grey calf.',trunk:false,
  place:'A green meadow at noon.',water:false,mood:'happy',voice:'none',seconds:4,
  actions:[{do:'walk',from:0,to:1.5},{do:'jump',from:1.5,to:3},{do:'happy',from:3,to:4}]};
const reply=(value:unknown)=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify(value)}]}}]});

test('a story must fit the stage: one animal, known actions, no gaps, trunk actions only with a trunk',()=>{
  assert.equal(readStory(story)!.actions.length,3);
  for(const count of [{cast:['spider'],legs:8},{cast:['cat','cat'],legs:4},{cast:[],legs:0}])
    assert.throws(()=>readStory({...story,...count}),/one four-legged animal/);
  assert.equal(readStory({...story,legs:undefined}),undefined);
  assert.equal(readStory({...story,actions:[{do:'fly',from:0,to:4}]}),undefined);
  assert.equal(readStory({...story,actions:[{do:'walk',from:0,to:1},{do:'jump',from:3,to:4}]}),undefined);
  assert.equal(readStory({...story,actions:[{do:'spray',from:0,to:4}]}),undefined);
  assert.equal(readStory({...story,trunk:true,actions:[{do:'drink',from:0,to:4}]}),undefined);
  assert.equal(readStory({...story,seconds:40}),undefined);
  assert.equal(readStory({...story,look:'<script>'}),undefined);
  assert.equal(readStory({...story,actions:[{do:'walk',from:0,to:2},{do:'happy',from:2.3,to:3.8}]})!.actions[1].from,2);
  assert.deepEqual(readStory({...story,seconds:8,actions:[{do:'walk',from:0,to:3},{do:'jump',from:3,to:8}]})!.actions.map(a=>a.do),['walk','jump','jump','jump']);
  assert.equal(readParts({head_center:[10,20]},['head_center']),undefined);
  assert.equal(readParts({head_center:[10,2000],near_eye_box:[1,1,2,2]},['head_center']),undefined);
  assert.equal(extraParts({tails:[[1,1]],heads:1}),'');
  assert.match(extraParts({tails:[[1,1],[2,2]],heads:1})!,/tail/);
  assert.match(extraParts({tails:[],heads:2})!,/head/);
  assert.equal(extraParts({tails:2}),undefined);
  const side=(head:number)=>({head_center:[1,head],body_center:[1,500]}) as never;
  assert.equal(facesRight([side(700),side(800),side(100)]),true);
  assert.equal(facesRight([side(700),side(200),side(100)]),false);
  for(const water of [true,false])for(const feet of [0,700,800,1000]){
    const {lift,ground}=placing(feet,water);
    assert.ok(lift>=0&&lift<=135&&ground>=(water?838:940)&&ground<=(water?940:990));
  }
  const names=cues({...story,ground:900,lift:0} as never).map(c=>c.name);
  assert.ok(names.includes('step')&&names.includes('thud')&&!names.includes('none'));
});

test('a busy Gemini model hands over to the next one, and a wrong key stops at once',async()=>{
  let calls=0;
  const signal=AbortSignal.timeout(10000);
  const using=(send:typeof fetch)=>localStudio(tmpdir(),keys,async(...a)=>{calls++;return send(...a);},()=>true)!;
  const read=(v:unknown)=>v as {ok:boolean};
  const run=(send:typeof fetch)=>ask(using(send),'key',signal,'question',read,undefined,0,1);
  assert.deepEqual(await run(async()=>calls<3?new Response('',{status:503}):reply({ok:true})),{ok:true});
  assert.equal(calls,3);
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
    await studio.put('a.png',Buffer.from('picture'),signal);
    assert.equal((await studio.get('a.png',signal)).toString(),'picture');
    assert.deepEqual(await readdir(join(root,'director')),['a.png']);
    await assert.rejects(async()=>studio.get('../../.env',signal),/Invalid object/);
    process.env.NODE_ENV='production';
    assert.equal(localStudio(root,keys),undefined);
  }finally{
    if(before===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=before;
    await rm(root,{recursive:true,force:true});
  }
});

// Drawn here, so the test needs no key and no stored picture: outlines, two near legs, two darker far legs.
async function drawings(hooves=false){
  const browser=await chromium.launch({executablePath:browserPath(),chromiumSandbox:true});
  try{
    const page=await browser.newPage();
    const [animal,blank,place]=await page.evaluate(hooves=>{
      const make=(w:number,h:number,draw:(c:CanvasRenderingContext2D)=>void)=>{
        const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
        const c=canvas.getContext('2d')!;c.fillStyle='#fff';c.fillRect(0,0,w,h);c.lineCap='round';draw(c);
        return canvas.toDataURL().split(',')[1];
      };
      const line=(c:CanvasRenderingContext2D,color:string,width:number,...p:number[])=>{
        c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(p[0],p[1]);
        for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);c.stroke();
      };
      const oval=(c:CanvasRenderingContext2D,color:string,x:number,y:number,a:number,b:number)=>{
        c.fillStyle=color;c.beginPath();c.ellipse(x,y,a,b,0,0,7);c.fill();
      };
      return [make(1024,768,c=>{
        for(const [color,extra] of [['#2a1510',12],['#7d8796',0]] as [string,number][]){
          line(c,color,58+extra*2,410,470,410,620);
          if(hooves)line(c,color,72+extra*2,640,470,640,640);else line(c,color,58+extra*2,700,470,700,620);
        }
        for(const [color,extra] of [['#2a1510',12],['#aab6c6',0]] as [string,number][]){
          line(c,color,26+extra*2,300,380,215,440,195,530);
          for(const x of [330,620])line(c,color,72+extra*2,x,440,x,650);
          oval(c,color,480,390,215+extra,120+extra);line(c,color,110+extra*2,630,340,720,250);oval(c,color,770,220,110+extra,90+extra);
        }
        // Dark hooves, half of each in a lighter shine.
        if(hooves)for(const x of [330,620])for(const [color,a,b,w,h] of [['#2a1510',-48,632,96,67],['#463433',-36,657,36,30],['#6e5a58',0,657,36,30]] as [string,number,number,number,number][]){
          c.fillStyle=color;c.fillRect(x+a,b,w,h);
        }
        oval(c,'#2a1510',800,200,26,30);oval(c,'#ffffff',808,190,9,10);
      }),make(1024,768,c=>oval(c,'#aab6c6',500,400,200,200)),make(1024,576,c=>{
        c.fillStyle='#9bd0ee';c.fillRect(0,0,1024,576);c.fillStyle='#7bb661';c.fillRect(0,300,1024,276);
      })];
    },hooves);
    return {animal,blank,place};
  }finally{await browser.close();}
}
const spots:Record<string,number[]>={body_center:[390,480],neck_center:[300,670],head_center:[220,770],near_front_paw:[660,620],near_hind_paw:[660,330],
  far_front_paw:[630,700],far_hind_paw:[630,410],tail_base:[385,290],tail_tip:[530,195],ear_center:[210,720],ear_attachment_edge:[210,740],nose_tip:[240,870]};
const parts={...Object.fromEntries(Object.entries(spots).map(([n,[y,x]])=>[n,[y/.768,x/1.024]])),near_eye_box:[170/.768,774/1.024,230/.768,826/1.024]};

test('the top of a far leg always stays hidden behind the body, so no leg looks cut off',{timeout:60000},async()=>{
  loadLocalEnv();
  const dir=await mkdtemp(join(tmpdir(),'test-legs-'));
  try{
    await writeFile(join(dir,'who.png'),Buffer.from((await drawings()).animal,'base64'));
    await writeFile(join(dir,'points.json'),JSON.stringify([parts,parts,parts]));
    await cutPuppet(dir,false,AbortSignal.timeout(50000));
    const rig=JSON.parse(await readFile(join(dir,'rig.json'),'utf8'));
    const ffmpeg=await mediaTool('ffmpeg');
    const solid=(layer:string)=>execFileSync(ffmpeg,['-v','error','-i',join(dir,'layers',layer+'.png'),
      '-vf','alphaextract,format=gray','-f','rawvideo','pipe:1'],{maxBuffer:4e6,windowsHide:true});
    const body=solid('body');
    assert.equal(rig.far.length,2);
    for(const {side,top,off} of rig.far){
      const leg=solid('far-'+side);
      const first=leg.findIndex(a=>a>200)/rig.w|0;
      for(let y=first;y<first+12;y++)for(let x=0;x<rig.w;x++)
        if(leg[y*rig.w+x]>200)assert.ok(body[Math.round(y+off[1])*rig.w+Math.round(x+top)]>200,side+' leg shows its top at '+x+','+y);
    }
  }finally{await rm(dir,{recursive:true,force:true,maxRetries:4});}
});

test('a near leg keeps its whole dark hoof, and the thin edge of a far leg behind it is cut away',{timeout:60000},async()=>{
  loadLocalEnv();
  const dir=await mkdtemp(join(tmpdir(),'test-hoof-'));
  try{
    await writeFile(join(dir,'who.png'),Buffer.from((await drawings(true)).animal,'base64'));
    await writeFile(join(dir,'points.json'),JSON.stringify([parts,parts,parts]));
    await cutPuppet(dir,false,AbortSignal.timeout(50000));
    const body=execFileSync(await mediaTool('ffmpeg'),['-v','error','-i',join(dir,'layers','body.png'),
      '-vf','alphaextract,format=gray','-f','rawvideo','pipe:1'],{maxBuffer:4e6,windowsHide:true});
    for(const x of [300,345,590,610,635,652])assert.ok(body[675*1024+x]>200,'hoof missing at '+x);
    assert.ok(body[600*1024+620]>200);
    assert.ok(body[600*1024+680]<60,'the far leg is still on the near one');
  }finally{await rm(dir,{recursive:true,force:true,maxRetries:4});}
});

test('a prompt becomes a drawn, cut and animated MP4, a bad drawing is replaced, and a change keeps the animal',{timeout:240000},async()=>{
  const config={...readConfig({test:true}),logLevel:'silent'};
  const admin=openPool(config.databaseUrl);
  const schema='cartoon_'+randomUUID().replaceAll('-','');
  const address=new URL(config.databaseUrl);
  address.searchParams.set('options','-c search_path='+schema);
  const db=openPool(address.toString());
  const dir=await mkdtemp(join(tmpdir(),'test-cartoon-'));
  const signal=AbortSignal.timeout(230000);
  const art=await drawings();
  // The first drawing cannot be cut and the second has two tails, so the third one is used.
  const painted:string[]=[];
  const animals=()=>painted.filter(p=>p==='animal').length;
  let night=false,girl=false;
  const cloud=localStudio(dir,keys,async(url,init)=>{
    if(String(url).includes('/ai/run/')){
      assert.equal(new Headers(init?.headers).get('authorization'),'Bearer '+keys.CLOUDFLARE_API_TOKEN);
      const width=(init!.body as FormData).get('height')==='576';
      painted.push(width?'place':'animal');
      return Response.json({result:{image:width?art.place:animals()===1?art.blank:art.animal}});
    }
    assert.match(String(url),/^https:\/\/generativelanguage\.googleapis\.com\//);
    const [first,second]=JSON.parse(String(init?.body)).contents[0].parts;
    if(first.text)assert.equal(/girl/.test(first.text),girl);
    if(first.text)return reply(girl?{cast:['calf','girl'],legs:4}:night?{...story,place:'A green meadow at night.'}:story);
    if(/count what is really drawn/.test(second.text))return reply({tails:animals()===2?[[1,1],[2,2]]:[[1,1]],heads:1});
    return reply(/feet should touch/.test(second.text)?{y:780}:parts);
  })!;
  const app=buildApp(config,db,undefined,cloud);
  let created=false;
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
    const create={workspace,requestId:randomUUID(),command:{kind:'create',style:'Auto',text:'বাছুর মাঠে লাফাচ্ছে'}};

    // The owner's keys stay out of reach until the owner allows this account.
    assert.match((await connections()).message!,/cartoon:setup/);
    assert.equal((await post('commands',create)).statusCode,403);
    await db.query('UPDATE accounts SET cloud_enabled=true');
    const ready=await connections();
    assert.equal(ready.message,undefined);
    assert.ok(ready.cartoon&&ready.connections.every(c=>c.connected&&!c.acceptsKey));
    assert.equal((await post('connections',{service:'planning',key:randomUUID()})).statusCode,400);

    const {id}=(await post('commands',create)).json();
    assert.equal(await runDirector(db,cloud,signal),true);
    const chat=await get(id);
    assert.equal(chat.status,'complete',chat.error);
    assert.deepEqual([...painted].sort(),['animal','animal','animal','place']); // the place is painted beside the animal
    assert.equal(chat.scenes.length,1);
    assert.equal((await app.inject({url:chat.scenes[0].preview!,headers})).headers['content-type'],'image/png');
    assert.equal((await app.inject({url:chat.video!,headers:other})).statusCode,404);
    const movie=await app.inject({url:chat.video!,headers});
    assert.equal(movie.statusCode,200);
    const file=join(dir,'check.mp4');
    await writeFile(file,movie.rawPayload);
    assert.equal((await inspectVideo(file,{width:1920,height:1080,fps:30,frames:120})).decodedFrames,120);
    if(process.env.VEOX_CARTOON_REVIEW_DIR)await writeFile(join(process.env.VEOX_CARTOON_REVIEW_DIR,'cartoon-test.mp4'),movie.rawPayload);
    const saved=JSON.stringify((await db.query('SELECT payload FROM director_chats')).rows);
    for(const key of Object.values(keys))assert.ok(!saved.includes(key));

    // Text and colour controls belong to the other studio.
    const appearance={text:'Hi',color:'#ffffff',x:50,y:50};
    assert.equal((await post('commands',{workspace,id,revision:1,requestId:randomUUID(),command:{kind:'adjust',sceneId:chat.scenes[0].id,appearance}})).statusCode,409);
    night=true;
    assert.equal((await post('commands',{workspace,id,revision:1,requestId:randomUUID(),command:{kind:'direct',text:'Make it night'}})).statusCode,200);
    await runDirector(db,cloud,signal);
    const draft=await get(id);
    assert.equal(draft.status,'draft',draft.error);
    assert.equal(draft.video,chat.video);
    assert.notEqual(draft.scenes[0].preview,chat.scenes[0].preview);
    assert.deepEqual([...painted].sort(),['animal','animal','animal','place','place']);

    // A change that cannot be made is explained, then forgotten. The film and later changes are safe.
    for(const [text,status] of [['Add a girl','failed'],['Keep it night','draft']]){
      girl=status==='failed';
      const {revision}=await get(id);
      assert.equal((await post('commands',{workspace,id,revision,requestId:randomUUID(),command:{kind:'direct',text}})).statusCode,200);
      await runDirector(db,cloud,signal);
      const after=await get(id);
      assert.equal(after.status,status,after.error);
      assert.equal(after.video,chat.video);
      if(girl)assert.match(after.error!,/one four-legged animal/);
    }
    assert.equal(painted.length,5);

    // Stopping in the middle of the film ends every encoder and browser.
    const send=async(kind:string)=>(await post('commands',{workspace,id,revision:(await get(id)).revision,requestId:randomUUID(),command:{kind}})).statusCode;
    assert.equal(await send('export'),200);
    const running=runDirector(db,cloud,signal);
    while(!(await get(id)).tasks[2].name.includes('%'))await delay(50,undefined,{signal});
    assert.equal(await send('cancel'),200);
    await running;
    assert.equal((await get(id)).status,'cancelled');
    const left=()=>process.getActiveResourcesInfo().includes('ProcessWrap');
    // A closed browser may need a moment to disappear.
    for(let i=0;left()&&i<60;i++)await delay(50);
    assert.ok(!left(),'A program is still running.');
  }finally{
    await app.close();await db.end();
    if(created)await admin.query('DROP SCHEMA '+schema+' CASCADE');
    await admin.end();await rm(dir,{recursive:true,force:true,maxRetries:4});
  }
});
