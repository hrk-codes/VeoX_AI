import {setTimeout as delay} from 'node:timers/promises';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {readConfig} from '../server/config.ts';
import {buildApp} from '../server/api/app.ts';
import {openPool} from '../server/db/pool.ts';
import {migrate} from '../server/db/migrate.ts';
import {runDirector} from '../server/director/worker.ts';
import {canGenerate,cloudConfig} from '../server/director/cloud.ts';
import {localPreview} from '../server/director/preview.ts';
import {soundtrack} from '../server/director/freesound.ts';
import {music} from '../server/director/plan.ts';
import type {Cloud} from '../server/director/cloud.ts';
import {converter} from '../server/media/video.ts';
import type {Conversation} from '../shared/director.ts';
import {registerBuild} from '../server/api/static.ts';
import {chromium} from 'playwright-core';
import {browserPath} from '../rendering/tools.ts';

test('a signed-in local prompt renders a private preview and exposes Gemini quota failures',{timeout:120000},async()=>{
  const config={...readConfig({test:true}),logLevel:'silent'};
  const admin=openPool(config.databaseUrl);
  const schema='preview_'+randomUUID().replaceAll('-','');
  const url=new URL(config.databaseUrl);
  url.searchParams.set('options','-c search_path='+schema);
  const db=openPool(url.toString());
  const dir=await mkdtemp(join(tmpdir(),'test-veox-preview-'));
  const preview=localPreview(url.toString(),dir,'',async()=>{throw new Error('Unexpected provider call');})!;
  const app=buildApp(config,db,undefined,preview);
  const stop=AbortSignal.timeout(110000);
  let created=false;
  try{
    assert.match((await admin.query('SELECT current_database() AS name')).rows[0].name,/_test$/);
    await admin.query('CREATE SCHEMA '+schema);created=true;
    await migrate(db);
    registerBuild(app);
    config.origin=await app.listen({host:'127.0.0.1',port:0});
    const browser=await chromium.launch({executablePath:browserPath(),chromiumSandbox:true});
    try{
      const page=await browser.newPage({baseURL:config.origin,viewport:{width:1440,height:900}});
      await page.goto(config.origin);
      await page.getByRole('button',{name:'Sign in',exact:true}).click();
      await page.getByRole('button',{name:'Create account',exact:true}).click();
      await page.getByLabel('Display name').fill('VeoX Preview');
      await page.getByLabel('Email').fill(randomUUID()+'@example.test');
      await page.getByLabel('Password').fill(randomUUID());
      await page.getByRole('button',{name:'Create account',exact:true}).click();
      await page.getByText('Local preview · No keys needed · 1080p · 4s').waitFor();
      await page.getByLabel('Message VeoX').fill('Animate a blue ball rising across the screen');
      const submitted=page.waitForResponse(r=>r.url().endsWith('/api/director/commands'));
      await page.getByRole('button',{name:'Create video'}).click();
      const result=await submitted;
      assert.equal(result.status(),200);
      const chat=await result.json() as Conversation;
      assert.equal(chat.preview,'local');
      assert.equal(await runDirector(db,preview,stop),true);
      await page.getByText('Your silent preview is ready.',{exact:false}).waitFor();
      const video=page.locator('video');
      await video.waitFor();
      await page.waitForFunction(()=>(document.querySelector('video')?.readyState??0)>=2);
      assert.deepEqual(await video.evaluate((item:HTMLVideoElement)=>[item.videoWidth,item.videoHeight,item.duration]),[1920,1080,4]);
      const source=await video.getAttribute('src');
      assert.equal((await app.inject({url:source!})).statusCode,401);
      const evidence=process.env.VEOX_DIRECTOR_REVIEW_DIR;
      if(evidence){
        await mkdir(evidence,{recursive:true});
        const media=await page.request.get(source!);
        assert.equal(media.status(),200);
        await writeFile(join(evidence,'local-preview.mp4'),await media.body());
        await video.evaluate((item:HTMLVideoElement)=>new Promise<void>(resolve=>{
          item.addEventListener('seeked',()=>resolve(),{once:true});
          item.currentTime=2;
        }));
        await page.screenshot({path:join(evidence,'local-preview.png')});
      }
      const signedIn=await page.request.get('/api/account');
      const {active:workspace}=await signedIn.json();
      let calls=0;
      const gemini=localPreview(url.toString(),dir,'fake-preview-key',async(request,init)=>{
        assert.match(String(request),/\/models\/gemini-3\.5-flash-lite:generateContent$/);
        assert.equal(new Headers(init?.headers).get('x-goog-api-key'),'fake-preview-key');
        calls++;
        return new Response(null,{status:429});
      })!;
      preview.preview=gemini.preview;
      const failed=await page.request.post('/api/director/commands',{
        headers:{'x-veox-request':'1','x-veox-workspace':workspace},
        data:{workspace,requestId:randomUUID(),command:{kind:'create',style:'2D',text:'A sunrise'}},
      });
      assert.equal(failed.status(),200);
      assert.equal(await runDirector(db,gemini,stop),true);
      const check=await page.request.get('/api/director/chats/'+(await failed.json()).id, {
        headers:{'x-veox-workspace':workspace},
      });
      const failure=await check.json() as Conversation;
      assert.equal(failure.status,'failed');
      assert.match(failure.error??'',/Gemini returned HTTP 429/);
      assert.equal(failure.tasks.find(task=>task.state==='failed')?.name,'Gemini storyboard');
      assert.equal(calls,1);
    }finally{await browser.close();}
  }finally{
    await app.close();await db.end();
    if(created)await admin.query('DROP SCHEMA '+schema+' CASCADE');
    await admin.end();await rm(dir,{recursive:true,force:true,maxRetries:4});
  }
});

test('Oracle pilot requires explicit activation, rejects mixed billing and keeps storage URLs private',async()=>{
  const par='https://objectstorage.ap-mumbai-1.oraclecloud.com/p/'+randomUUID()+'/n/pilot/b/veox/o/';
  const env={NODE_ENV:'production',VEOX_DIRECTOR_MASTER_KEY:randomBytes(32).toString('hex'),
    VEOX_DIRECTOR_ENABLED:'1',VEOX_OCI_BUCKET_URL:par};
  assert.equal(canGenerate(cloudConfig(env)!),false);
  assert.equal(cloudConfig({...env,VEOX_DIRECTOR_ALLOW_BILLING:'1'}),undefined);
  assert.equal(cloudConfig({...env,VEOX_R2_TOKEN:'mixed'}),undefined);
  assert.equal(cloudConfig({...env,VEOX_OCI_BUCKET_URL:par.replace('oraclecloud.com','example.com')}),undefined);
  const signal=AbortSignal.timeout(5000);
  const cloud=cloudConfig({...env,VEOX_DIRECTOR_FREE_ONLY:'1'},async(url,init)=>{
    assert.equal(url,par+'test.mp4');
    assert.equal(init?.redirect,'error');
    assert.equal(new Headers(init?.headers).has('authorization'),false);
    if(init?.method==='PUT'){
      assert.equal(Buffer.from(init.body as Uint8Array).toString(),'film');
      return new Response(null,{status:200});
    }
    return new Response('film');
  })!;
  assert.ok(canGenerate(cloud));
  await cloud.put('test.mp4',Buffer.from('film'),signal);
  assert.equal((await cloud.get('test.mp4',signal)).toString(),'film');
  await assert.rejects(cloud.get('../oops.mp4',signal),/Invalid object/);
  await assert.rejects(music(cloud,'test','piano',signal),/Paid music disabled/);
  const broken=cloudConfig(env,async()=>{throw new Error(par);})!;
  await assert.rejects(broken.get('test.mp4',signal),{message:'Storage request failed'});
});

test('Freesound rejects attribution-only music, untrusted preview URLs and exhausted quotas',async()=>{
  let calls=0;
  const signal=AbortSignal.timeout(5000);
  const cloud:Cloud={master:randomBytes(32),oracle:true,freeOnly:true,billing:false,
    get:async()=>Buffer.alloc(0),put:async()=>{},send:async url=>{
      calls++;
      assert.ok(!String(url).includes('confidential'));
      const track={id:42,name:'Demo',username:'Demo',license:'https://creativecommons.org/licenses/by/4.0/',
        previews:{'preview-hq-mp3':'https://cdn.freesound.org/previews/0/42_1-hq.mp3'}};
      return Response.json({results:[track,{...track,license:'https://creativecommons.org/publicdomain/zero/1.0/',
        previews:{'preview-hq-mp3':'https://example.com/42_1-hq.mp3'}}]});
    }};
  await assert.rejects(soundtrack(cloud,'key','confidential piano',signal),/No matching CC0/);
  assert.equal(calls,1);
  cloud.send=async()=>{calls++;return new Response(null,{status:429});};
  await assert.rejects(soundtrack(cloud,'key','ambient',signal),/No automatic retry/);
  assert.equal(calls,2);
});

test('private chat, provider contracts, cancelled leases, explicit export, real 2D and WebGL movies',{timeout:240000},async()=>{
  const config={...readConfig({test:true}),logLevel:'silent'};
  const admin=openPool(config.databaseUrl);
  const schema='director_'+randomUUID().replaceAll('-','');
  const url=new URL(config.databaseUrl);
  url.searchParams.set('options','-c search_path='+schema);
  const db=openPool(url.toString());
  const signal=AbortSignal.timeout(220000);
  const dir=await mkdtemp(join(tmpdir(),'test-director-'));
  const objects=new Map<string,Buffer>();
  const design={original:0,title:'First light',transcript:'Hello sun.',seconds:2,art:'Cobalt sky',
    text:'Dawn',color:'#ffffff',x:50,y:73,camera:15,
    objects:[{shape:'sphere',color:'#ffa422',size:24,x:42,y:56,endX:56,endY:35,rotation:30}]};
  const long=process.env.VEOX_DIRECTOR_LONG==='1';
  let block=false,fail=false,multiple=false,searches=0,paidCalls=0;
  const musicKey=randomUUID();
  const entered=Promise.withResolvers<void>(),resume=Promise.withResolvers<void>();
  const cloud:Cloud={master:randomBytes(32),billing:false,oracle:true,
    put:async(file,data)=>{objects.set(file,data);},get:async file=>objects.get(file)!,
    send:async(url,init)=>{
      if(fail)return new Response('',{status:429});
      const data=async(file:string)=>(await readFile(join(dir,file))).toString('base64');
      if(String(url).includes('/ai/run/')){
        assert.equal((init?.body as FormData).get('width'),'1920');
        assert.equal((init?.body as FormData).get('height'),'1080');
        if(block){entered.resolve();await resume.promise;}
        return Response.json({result:{image:await data('picture.png')}});
      }
      if(String(url).startsWith('https://freesound.org/apiv2/search/')){
        searches++;
        assert.equal(new Headers(init?.headers).get('authorization'),'Token '+musicKey);
        const params=new URL(String(url)).searchParams;
        assert.equal(params.get('query'),'piano');
        assert.match(params.get('filter')!,/Creative Commons 0/);
        return Response.json({results:[{id:1234,name:'Daylight',username:'Test Artist',
          license:'https://creativecommons.org/publicdomain/zero/1.0/',
          previews:{'preview-hq-mp3':'https://cdn.freesound.org/previews/1/1234_10-hq.mp3'}}]});
      }
      if(String(url).startsWith('https://cdn.freesound.org/')){
        assert.equal(new Headers(init?.headers).has('authorization'),false);
        return new Response(await readFile(join(dir,'music.mp3')));
      }
      const body=JSON.parse(String(init?.body));
      if(body.contents){
        const text=body.contents[0].parts.length===2?'Make it gold':JSON.stringify({
          title:'The new dawn',style:'2D',music:'Calm piano',scenes:multiple?[
            {...design,seconds:long?5:2,y:78,objects:[{...design.objects[0],size:18,x:48,y:55,endY:20}]},
            {...design,seconds:long?5:2,art:'Sky at noon',title:'Noon',text:'Noon',transcript:'It is noon.',
              objects:[{...design.objects[0],shape:'torus',size:16,color:'#f6c688',y:30,endY:30,rotation:195},
                {...design.objects[0],size:7,y:30,endY:30}]},
            ...(long?[{...design,seconds:5,title:'Dusk',text:'Dusk',transcript:'Night falls.',
              objects:[{...design.objects[0],size:15,color:'#e1f6ff',y:10,endY:45}]}]:[])
          ]:[design]});
        return Response.json({candidates:[{content:{parts:[{text}]}}]});
      }
      if(body.model.startsWith('lyria'))paidCalls++;
      const file=body.model.startsWith('lyria')?'music.mp3':'voice.wav';
      return Response.json({steps:[{type:'model_output',content:[{type:'audio',data:await data(file)}]}]});
    }};
  const app=buildApp(config,db,undefined,cloud);
  const run=()=>runDirector(db,cloud,signal);
  let created=false;
  try{
    assert.match((await admin.query('SELECT current_database() AS db')).rows[0].db,/_test$/);
    await admin.query('CREATE SCHEMA '+schema);created=true;
    await migrate(db);
    registerBuild(app);
    config.origin=await app.listen({host:'127.0.0.1',port:0});
    const convert=await converter(dir,signal);
    // Draw original fixture artwork in memory. No pre-existing user or demo media.
    const illustrator=await chromium.launch({executablePath:browserPath(),chromiumSandbox:true});
    try{
      const page=await illustrator.newPage();
      const png=await page.evaluate(()=>{
        const canvas=document.createElement('canvas');
        canvas.width=1920;canvas.height=1080;
        const c=canvas.getContext('2d')!;
        c.scale(1.5,1.5);
        const sky=c.createLinearGradient(0,0,0,720);
        ['#151942','#57488c','#d88399','#ffcb96','#774f82','#1d2249'].forEach((col,i)=>sky.addColorStop(i/5,col));
        c.fillStyle=sky;c.fillRect(0,0,1280,720);
        for(let i=0;i<115;i++){
          c.fillStyle='rgba(255,243,218,.7)';
          c.fillRect((i*337)%1280,(i*i*17)%240,1+i%3,1+i%3);
        }
        for(const [i,tone] of ['#ad6486','#7b5282','#4b4075','#292b55','#141934'].entries()){
          c.beginPath();c.moveTo(0,720);
          for(let x=0;x<=1280;x+=4){
            const y=457+i*70-Math.abs(x-640)*.28+Math.sin(x/84+i*3)*39+Math.cos(x/24+i)*7;
            c.lineTo(x,y);
          }
          c.lineTo(1280,720);c.fillStyle=tone;c.fill();
        }
        return canvas.toDataURL().split(',')[1];
      });
      await writeFile(join(dir,'picture.png'),Buffer.from(png,'base64'));
    }finally{await illustrator.close();}
    await convert(['-f','lavfi','-i','sine=f=500:d=1','voice.wav']);
    await convert(['-f','lavfi','-i','sine=f=120:d=3','music.mp3']);
    async function register(){
      const result=await app.inject({method:'POST',url:'/api/register',headers:{'x-veox-request':'1'},
        payload:{email:randomUUID()+'@example.test',name:'Sky',password:randomUUID()}});
      const cookie=String(result.headers['set-cookie']).split(';')[0];
      const workspace=(await app.inject({url:'/api/account',headers:{cookie}})).json().active;
      return {cookie,'x-veox-workspace':workspace,'x-veox-request':'1'};
    }
    const headers=await register(),other=await register(),workspace=headers['x-veox-workspace'];
    const post=(path:string,payload:object)=>app.inject({url:'/api/director/'+path,method:'POST',headers,payload});
    const get=async(id:string)=>(await app.inject({url:'/api/director/chats/'+id,headers})).json<Conversation>();
    const create={workspace,requestId:randomUUID(),command:{kind:'create',style:'2D',text:'Animate dawn'}};
    assert.equal((await post('commands',create)).statusCode,403);
    await db.query('UPDATE accounts SET cloud_enabled=true');
    const key=randomUUID();
    assert.equal((await post('connections',{service:'planning',key})).statusCode,400);
    const setup=await post('connections',{service:'planning',key,freeConfirmed:true});
    assert.equal(setup.statusCode,200);
    assert.ok(!setup.body.includes(key));
    assert.ok(!(await db.query('SELECT sealed FROM director_keys')).rows[0].sealed.includes(key));
    await post('connections',{service:'visuals',freeConfirmed:true,key:'a'.repeat(32)+':'+randomUUID()});
    assert.equal((await post('commands',create)).statusCode,403);
    cloud.freeOnly=true;
    assert.equal((await post('commands',create)).statusCode,409);
    const connected=await post('connections',{service:'music',key:musicKey,freeConfirmed:true});
    assert.equal(connected.statusCode,200);
    assert.ok(!connected.body.includes(musicKey));
    assert.ok(connected.json().connections.every((c:{connected:boolean})=>c.connected));
    const mic=await app.inject({method:'POST',url:'/api/director/transcribe',headers:{...headers,
      'content-type':'application/octet-stream','x-audio-format':'audio/wav'},payload:await readFile(join(dir,'voice.wav'))});
    assert.equal(mic.json().text,'Make it gold');
    const result=await post('commands',create);
    assert.equal(result.statusCode,200,result.body);
    const {id,revision}=result.json();
    assert.equal((await post('commands',create)).json().id,id);
    assert.equal((await app.inject({url:'/api/director/chats/'+id,headers:other})).statusCode,404);
    block=true;
    const first=run();
    await Promise.race([entered.promise,first.then(()=>{throw new Error('Planning failed before image checkpoint');})]);
    const scene=(await get(id)).scenes[0];
    assert.equal((await post('commands',{workspace,id,revision,requestId:randomUUID(),
      command:{kind:'adjust',sceneId:scene.id,appearance:scene.appearance}})).statusCode,409);
    const change={workspace,id,revision,requestId:randomUUID(),command:{kind:'direct',sceneId:scene.id,text:'Make it gold'}};
    const recording=await chromium.launch({executablePath:browserPath(),chromiumSandbox:true,
      args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
    try{
      const page=await recording.newPage({viewport:{width:1440,height:900}});
      await page.context().addCookies([{name:'veox_session',value:headers.cookie.split('=')[1],url:config.origin}]);
      await page.goto(config.origin);
      const button=(name:string)=>page.getByRole('button',{name,exact:true});
      await button('Connections').click();
      await page.getByText(/Freesound CC0/).waitFor();
      if(process.env.VEOX_DIRECTOR_SHOTS)await page.screenshot({path:process.env.VEOX_DIRECTOR_SHOTS+'/connections.png'});
      await button('Close').click();
      await button('The new dawn').click();
      await button('Direct scene').click();
      assert.equal(await button('Edit').count(),0);
      await button('Voice input').click();
      await button('Stop and transcribe').waitFor();
      await page.waitForTimeout(900);
      await button('Stop and transcribe').click();
      await page.waitForFunction(()=>document.querySelector('textarea')?.value==='Make it gold');
      await page.waitForFunction(()=>!document.querySelector<HTMLButtonElement>('[aria-label="Send direction"]')?.disabled);
      if(process.env.VEOX_DIRECTOR_SHOTS)await page.screenshot({path:process.env.VEOX_DIRECTOR_SHOTS+'/direction.png'});
      const submitted=page.waitForResponse(r=>r.url().endsWith('/director/commands'));
      await button('Send direction').click();
      const sent=await submitted;
      assert.equal(sent.status(),200);
      assert.equal(sent.request().postDataJSON().command.sceneId,scene.id);
    }finally{await recording.close();}
    assert.equal((await post('commands',{...change,requestId:randomUUID()})).statusCode,409);
    block=false;resume.resolve();await first;
    assert.equal((await get(id)).status,'planning');
    await run();
    assert.equal((await get(id)).status,'draft');
    assert.equal(await run(),false);
    assert.equal((await post('commands',{workspace,id,revision:2,requestId:randomUUID(),command:{kind:'export'}})).statusCode,200);
    const interrupted=run();
    let live=await get(id);
    while(!live.tasks[2].name.includes('%')&&['illustrating','rendering'].includes(live.status)){
      await delay(60,undefined,{signal});
      live=await get(id);
    }
    assert.equal(live.status,'rendering',live.error);
    assert.match(live.tasks[2].name,/\d+%/);
    assert.equal((await post('commands',{...change,revision:live.revision,requestId:randomUUID()})).statusCode,200);
    await interrupted;
    await run();
    const revised=await get(id);
    assert.equal(revised.status,'draft');
    assert.equal(revised.video,undefined);
    assert.equal(await run(),false);
    assert.equal((await post('commands',{workspace,id,revision:revised.revision,requestId:randomUUID(),command:{kind:'export'}})).statusCode,200);
    await run();
    const finished=await get(id);
    assert.equal(finished.status,'complete',finished.error);
    assert.equal((await app.inject({url:finished.video!,headers:other})).statusCode,404);
    const video=await app.inject({url:finished.video!,headers:{...headers,range:'bytes=0-11'}});
    assert.equal(video.statusCode,206);
    assert.equal(video.rawPayload.toString('ascii',4,8),'ftyp');
    assert.match((await app.inject({url:finished.captions!,headers})).body,/Hello sun/);
    const artifacts = process.env.VEOX_DIRECTOR_REVIEW_DIR;
    const saveExample = async (chat: Conversation, label: string) => {
      if (!artifacts) return;
      const [mp4, captions] = await Promise.all([
        app.inject({url: chat.video!, headers}),
        app.inject({url: chat.captions!, headers}),
      ]);
      assert.equal(mp4.statusCode, 200);
      assert.equal(captions.statusCode, 200);
      await mkdir(artifacts, {recursive: true});
      await Promise.all([
        writeFile(join(artifacts, label + '.mp4'), mp4.rawPayload),
        writeFile(join(artifacts, label + '.vtt'), captions.rawPayload),
      ]);
    };
    const browser=await chromium.launch({executablePath:browserPath(),chromiumSandbox:true});
    try{
      const page=await browser.newPage({viewport:{width:1440,height:900}});
      await page.context().addCookies([{name:'veox_session',value:headers.cookie.split('=')[1],url:config.origin}]);
      await page.goto(config.origin);
      const loading=page.waitForResponse(r=>r.url().endsWith('/director/chats/'+id));
      await page.getByRole('button',{name:'The new dawn'}).click();
      const loaded=await loading;
      assert.equal(loaded.status(),200);
      assert.equal((await loaded.json()).video,finished.video);
      await page.locator('video').waitFor();
      await page.waitForFunction(()=>document.querySelector('video')!.readyState>=2);
      assert.equal(await page.locator('video').evaluate((v:HTMLVideoElement)=>v.duration),2);
      await page.locator('video').evaluate(async (v:HTMLVideoElement)=>{v.muted=true;await v.play();});
      await page.waitForFunction(()=>document.querySelector('video')!.currentTime>.9);
      await page.locator('video').evaluate((v:HTMLVideoElement)=>v.pause());
      assert.deepEqual(await page.locator('video').evaluate((v:HTMLVideoElement)=>[v.videoWidth,v.videoHeight]),[1920,1080]);
      const pixels=await page.locator('video').evaluate((v:HTMLVideoElement)=>{
        const canvas=document.createElement('canvas');
        canvas.width=v.videoWidth;canvas.height=v.videoHeight;
        const ctx=canvas.getContext('2d')!;
        ctx.drawImage(v,0,0,1280,720);
        const data=ctx.getImageData(390,130,470,305).data;
        let orange=0;
        for(let i=0;i<data.length;i+=4)if(data[i]>200&&data[i+1]>100&&data[i+2]<90)orange++;
        return orange;
      });
      assert.ok(pixels>10000,'the foreground should be centered');
      if(process.env.VEOX_DIRECTOR_SHOTS)await page.screenshot({path:process.env.VEOX_DIRECTOR_SHOTS+'/film.png'});
      await page.getByRole('button',{name:'Edit',exact:true}).click();
      await page.getByLabel('On-screen text').fill('Sunrise');
      await page.getByRole('button',{name:'Save revision'}).click();
      await page.getByRole('button',{name:'Export',exact:true}).waitFor();
      assert.equal((await get(id)).scenes[0].appearance.text,'Sunrise');
      assert.equal(await run(),false);
      if (artifacts) await page.screenshot({path: join(artifacts, 'draft.png')});
    }finally{await browser.close();}
    await saveExample(finished, '2d-test-export');
    assert.equal((await get(id)).video,finished.video);
    multiple=true;
    const three=(await post('commands',{...create,requestId:randomUUID(),command:{...create.command,style:'3D'}})).json();
    await run();
    const movie=await get(three.id);
    assert.equal(movie.status,'complete',movie.error);
    assert.equal(movie.scenes[0].appearance.camera,15);
    assert.equal(movie.scenes.length,long?3:2);
    assert.equal(movie.musicCredit?.id,1234);
    assert.equal(searches,2);
    assert.equal(paidCalls,0);
    assert.match((await app.inject({url:movie.captions!,headers})).body,/It is noon/);
    await saveExample(movie, '3d-test-export');
    fail=true;
    const another=(await post('commands',{...create,requestId:randomUUID()})).json();
    await run();
    assert.equal((await get(another.id)).status,'failed');
    assert.match((await get(another.id)).error!,/Quota/);
    assert.equal(await run(),false);
    await post('connections',{service:'planning',key:''});
    assert.equal((await post('commands',{...create,requestId:randomUUID()})).statusCode,409);
  }finally{
    resume.resolve();
    await app.close();await db.end();
    if(created)await admin.query('DROP SCHEMA '+schema+' CASCADE');
    await admin.end();await rm(dir,{recursive:true,force:true,maxRetries:4});
  }
});
