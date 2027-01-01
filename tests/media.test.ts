import {test} from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {defaultTrack} from '../shared/media.ts';
import {availability,providers,voicePacer} from '../server/media/providers.ts';
import {produceMedia,validateTrack} from '../server/media/produce.ts';
import {cueWindow,mix,subtitles,tempoFor} from '../server/media/audio.ts';
import {mediaTool,runTool} from '../rendering/tools.ts';
import {inspectVideo} from '../rendering/verify.ts';

const mock={CLOUDFLARE_ACCOUNT_ID:'1'.repeat(32),CLOUDFLARE_API_TOKEN:'test-only',GEMINI_API_KEY:'test-only'};
const ready=availability(mock);
const signal=new AbortController().signal;
test('space new speech requests across windows and stop on cancellation',async()=>{
  let time=0;
  const pace=voicePacer(()=>time,async ms=>{time+=ms});
  for(let i=0;i<4;i++)await pace(signal);
  assert.equal(time,0);
  time+=10000;
  await pace(signal);
  assert.equal(time,62000);
  await assert.rejects(pace(AbortSignal.abort()));
});
test('private configuration, cloud consent, timing and line bounds',()=>{
  assert.deepEqual(Object.keys(ready).sort(),['cloudflare','gemini','windows']);
  const t={...defaultTrack(['One']),voice:'gemini' as const};
  assert.throws(()=>validateTrack(t,[90],ready),/Confirm/);
  t.freeOnly=true;
  assert.throws(()=>validateTrack(t,[90],availability({})),/unavailable/);
  assert.throws(()=>validateTrack({...t,edit:'blue'},[90],ready),/opening/);
  assert.throws(()=>validateTrack({...t,secret:'extra'},[90],ready));
  for(const maxRequests of [15,-1,0.5,'0'])assert.throws(()=>validateTrack({...t,maxRequests},[90],ready));
  assert.throws(()=>validateTrack(t,[90,90],ready));
  assert.throws(()=>validateTrack({...t,lines:['x'.repeat(181)]},[90],ready));
  assert.throws(()=>validateTrack(t,[1801],ready));
  assert.doesNotThrow(()=>validateTrack(t,[90],ready));
});
test('integer sample clock, safe captions, bounded fit, and distinct music and effects',()=>{
  assert.equal(cueWindow(120,120).start,202560);
  assert.throws(()=>tempoFor(126,100,1),/Shorten/);
  assert.equal(tempoFor(125,100,1),1.25);
  assert.match(subtitles([{line:'A < B & C',shot:1,startMs:250,endMs:1001,originalMs:751,tempo:1}]),
    /00:00:00\.250 --> 00:00:01\.001\nA &lt; B &amp; C/);
  const t=defaultTrack(['']);
  const music=mix(30,[0],[],{...t,effects:false});
  assert.equal(music.length,48000*4);
  assert.notDeepEqual(music,mix(30,[0],[],{...t,music:false}));
  assert.deepEqual(mix(30,[0],[],{...t,music:false,effects:false}),Buffer.alloc(192000));
});
test('quota response stops without fallback, retries or leaking error payloads',async()=>{
  let calls=0;
  const p=providers(mock,async()=>{calls++;return new Response('private',{status:429});});
  await assert.rejects(p.art.generate('test',signal),e=>e instanceof Error&&e.message.includes('429')&&!e.message.includes('private'));
  assert.equal(calls,1);
});
test('simulated provider REST responses flow through real image animation, timing, mixing and reuse',{timeout:120000},async()=>{
  const dir=await mkdtemp(join(tmpdir(),'veox-media-'));
  try{
    const ff=await mediaTool('ffmpeg');
    const audio=join(dir,'fixture.wav');
    await runTool(ff,['-v','error','-f','lavfi','-i','sine=frequency=400:duration=1','-ar','24000',audio]);
    const data=(await readFile(audio)).toString('base64');
    const image=(await readFile('docs/history/stage-09/studio.png')).toString('base64');
    const sent:string[]=[];
    const transport:typeof fetch=async(url,init)=>{
      const body=init!.body;
      if(body instanceof FormData){
        assert.match(String(url),/api.cloudflare.com.*flux-2-klein-4b$/);
        const ref=body.get('input_image_0');
        if(ref){
          const png=Buffer.from(await (ref as Blob).arrayBuffer());
          assert.equal(png.readUInt32BE(16),480);assert.equal(png.readUInt32BE(20),270);
        }
        sent.push(ref?'edit':'create');
        return Response.json({result:{image}});
      }
      assert.equal(String(url),'https://generativelanguage.googleapis.com/v1beta/interactions');
      const input=JSON.parse(String(body));
      assert.equal(input.store,false);
      assert.equal(input.input[0].content[0].text,'Test.');
      sent.push('voice');
      return Response.json({steps:[{type:'model_output',content:[{type:'audio',data}]}],usage:{total_tokens:30}});
    };
    const job={dir,cache:join(dir,'cache'),ready,providers:providers(mock,transport),signal,
      source:{sourceId:'test',bytes:await readFile('docs/history/stage-07/demo.mp4'),lengths:[60,60,60],width:960,height:540},
      track:{...defaultTrack(['Test.','','Test.']),artwork:'a firefly',edit:'at sunset',voice:'gemini' as const,freeOnly:true}};
    await assert.rejects(produceMedia({...job,track:{...job.track,maxRequests:2}}),/Reserve 3/);
    assert.equal(sent.length,0);
    const {file,report}=await produceMedia({...job,track:{...job.track,maxRequests:3}});
    assert.equal(report.reportedTokens,30);
    assert.deepEqual(sent,['voice','create','edit']);
    assert.equal(report.requests[1].reused,true);
    assert.equal(report.requests[3].referenceHash,report.requests[2].sha256);
    assert.equal(report.externalRequests,3);
    assert.equal(report.billedUSD,null);
    assert.equal(report.cues[0].startMs,3160);
    assert.equal(report.sound.duration,'12.000000');
    assert.ok(!JSON.stringify(report).includes('test-only'));
    await inspectVideo(file,{width:960,height:540,fps:30,frames:360});
    const {stdout}=await runTool(ff,['-v','error','-i',file,'-map','0:s','-f','webvtt','pipe:1']);
    assert.match(stdout,/03\.160/);
    assert.match(stdout,/Test\./);
    const warm=await produceMedia({...job,track:{...job.track,maxRequests:0}});
    assert.equal(warm.report.externalRequests,0);
    assert.equal(warm.report.reportedTokens,0);
    await assert.rejects(produceMedia({...job,track:{...job.track,maxRequests:0,edit:'change'}}),/Reserve 1/);
    await writeFile(join(job.cache,report.requests[0].sourceHash,'asset.bin'),'corrupt');
    await assert.rejects(produceMedia(job),/integrity/);
    assert.equal(sent.length,3);
  }finally{await rm(dir,{recursive:true,force:true});}
});
