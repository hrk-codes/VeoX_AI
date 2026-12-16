import {randomUUID} from 'node:crypto';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {Pool} from 'pg';
import {HyperFramesRenderer} from '../../rendering/hyperframes.ts';
import {mediaTool, runTool} from '../../rendering/tools.ts';
import {inspectVideo} from '../../rendering/verify.ts';
import type {Artifact, Clip, Production, Segment} from '../../shared/production.ts';
import {rendererIdentity,segmentKey} from '../../rendering/cache.ts';
import {videoProfile} from '../../shared/production.ts';
import {transaction} from '../db/pool.ts';
import {findProject} from '../projects/repository.ts';
import {previews} from '../projects/review.ts';
import type {LocalStorage} from '../storage/local.ts';
import {record, saveRun} from './production.ts';

const maxAttempts = 3;
const committed = (run:Production) => run.segments.reduce((n,segment)=>n+segment.frames,0);

async function claim(pool:Pool) {
  return transaction(pool,async client=>{
    const {rows} = await client.query<{payload:Production; owner_id:string}>(`
      SELECT r.payload,p.owner_id FROM productions r JOIN projects p ON p.id=r.project_id
      WHERE p.deleted_at IS NULL AND p.current_revision=r.revision
        AND ((r.payload->>'state'='queued' AND r.available_at<=clock_timestamp())
          OR (r.payload->>'state'='running' AND r.lease_until<=clock_timestamp()))
      ORDER BY r.available_at LIMIT 1 FOR UPDATE OF r SKIP LOCKED`);
    if (!rows.length) return;
    const run = rows[0].payload;
    run.progress = committed(run);
    if (run.attempt>=maxAttempts) {
      await saveRun(client,run,'failed','Worker lease expired · attempt limit reached');
      return;
    }
    if (run.state==='running') record(run,'Recovered expired worker lease · '+run.progress+' frames saved');
    const token = randomUUID();
    run.state = 'running';
    record(run,'Started '+run.phase+' · attempt '+(++run.attempt)+'/'+maxAttempts);
    await client.query(`UPDATE productions SET payload=$2,lease_token=$3,
      lease_until=clock_timestamp()+interval '10 seconds' WHERE id=$1`,[run.id,run,token]);
    return {run,token,owner:rows[0].owner_id};
  });
}

function effect(text:string):Clip['effect'] {
  if (/\b(rain|precipitation)\b/i.test(text)) return 'rain';
  if (/\b(clouds?|condensation)\b/i.test(text)) return 'cloud';
  if (/\b(lake|vapor|droplet)\b/i.test(text)) return 'rise';
  if (/\b(coffee|espresso|crema)\b/i.test(text)) return 'steam';
  if (/\b(rotor|stator|motor)\b/i.test(text)) return 'field';
  return 'glow';
}

type Result = {message:string; media?:Buffer; segment?:Omit<Segment,'file'> & {file?:Artifact}};

async function lookup(pool:Pool,storage:LocalStorage,owner:string,run:Production,key:string,frames:number){
  const {rows}=await pool.query<{part:Segment}>(`
    SELECT part FROM productions r JOIN projects p ON p.id=r.project_id
    CROSS JOIN LATERAL jsonb_array_elements(r.payload->'segments') AS s(part)
    WHERE r.project_id=$1 AND p.owner_id=$2 AND p.deleted_at IS NULL AND r.revision<$3
      AND r.payload->>'state'='complete' AND part->>'key'=$4
    ORDER BY r.revision DESC LIMIT 1`,[run.projectId,owner,run.revision,key]);
  const prior=rows[0]?.part;
  if(prior?.frames!==frames)return;
  try{
    await storage.read(run.projectId,prior.file,'mp4');
    return prior.file;
  }catch(error){
    if((error as NodeJS.ErrnoException).code!=='ENOENT' && !(error instanceof Error &&
      error.message==='Stored asset failed integrity verification.'))throw error;
    // A cache miss may cost local work, never an external request.
  }
}

async function advance(pool:Pool, storage:LocalStorage, owner:string, run:Production,
  signal:AbortSignal, progress:(n:number)=>Promise<void>):Promise<Result> {
  const id = run.projectId;
  if (run.phase==='previews') {
    const project = await findProject(pool,owner,id);
    if (!project?.creative || project.revision!==run.revision) throw new Error('Revision changed');
    const scenes = project.creative.storyboard.scenes;
    const shots = await previews(pool,storage,owner,id,run.revision);
    const {rows} = await pool.query<Artifact & {scene_id:string; dependency_key:string}>(
      `SELECT id,scene_id,dependency_key,sha256,size_bytes FROM scene_previews
        WHERE project_id=$1 AND dependency_key=ANY($2)`,[id,shots.map(s=>s.key)]);
    run.clips = project.scenes.map(({id:sceneId,name,startFrame,frameCount,position})=>{
      const shot = shots[position];
      const row = rows.find(r=>r.scene_id===sceneId && r.dependency_key===shot.key);
      if (!row || row.sha256!==shot.digest || shot.id!==sceneId) throw new Error('Missing picture');
      const image = {id:row.id,sha256:row.sha256,size_bytes:row.size_bytes};
      const scene = scenes[position];
      return {sceneId,title:name,start:startFrame,frames:frameCount,image,effect:effect(scene.description+' '+scene.characters)};
    });
    run.phase = 'assets';
    return {message:'Previews ready · '+shots.length+' total · '+shots.filter(s=>!s.generated).length+' reused'};
  }
  if (run.phase==='assets') {
    for (const clip of run.clips) await storage.read(id,clip.image,'png');
    run.phase = 'composition';
    if (run.mode!=='autonomous') run.checkpoint='motion';
    return {message:'Source images verified · '+(run.checkpoint ? 'choose scene motion':'authorized motion selected')};
  }
  if (run.phase==='composition') {
    let cursor = 0;
    for (const clip of run.clips) {
      if (clip.start!==cursor || clip.frames<1) throw new Error('Invalid scene boundary');
      cursor += clip.frames;
    }
    if (cursor!==run.total) throw new Error('Invalid duration');
    run.phase = 'rendering';
    if (run.mode==='manual') run.checkpoint='render';
    return {message:'Composed at 30 fps · '+cursor+' f · '+(run.motion?'animated':'still')};
  }
  if (run.phase==='export') {
    await storage.read(id,run.candidate!,'mp4');
    run.phase = 'complete';
    return {message:'Local MP4 ready · $0 external charges'};
  }

  const scratch = await mkdtemp(join(tmpdir(),'veox-production-'));
  const file = join(scratch,'movie.mp4');
  try {
    if (run.phase==='rendering') {
      const clip = run.clips.find(c=>c.start<=run.progress && run.progress<c.start+c.frames)!;
      const offset = run.progress-clip.start;
      const frames = Math.min(240,clip.frames-offset);
      const key=segmentKey(await rendererIdentity(),clip,offset,frames,run.motion);
      const segment={start:run.progress,frames,key};
      const prior=await lookup(pool,storage,owner,run,key,frames);
      if(prior)return {message:'Reused frames '+(run.progress+1)+'–'+(run.progress+frames),
        segment:{...segment,file:prior,reused:true,renderMs:0}};
      const picture = await storage.read(id,clip.image,'png');
      const rendered=await new HyperFramesRenderer().renderClip(clip,picture,offset,frames,run.motion,file,signal,progress);
      return {message:'Saved frames '+(run.progress+1)+'–'+(run.progress+frames),
        segment:{...segment,reused:false,renderMs:Math.round(rendered.elapsedMs)},media:await readFile(file)};
    }
    if (run.phase==='assembly') {
      let list = '';
      for (const [index,part] of run.segments.entries()) {
        signal.throwIfAborted();
        await writeFile(join(scratch,index+'.mp4'),await storage.read(id,part.file,'mp4'));
        list += 'file '+index+'.mp4\nduration '+(part.frames/videoProfile.fps).toFixed(9)+'\n';
      }
      const playlist = join(scratch,'clips.txt');
      await writeFile(playlist,list);
      await runTool(await mediaTool('ffmpeg'),['-nostdin','-v','error','-xerror','-f','concat','-safe','1','-i',
        playlist,'-c','copy','-video_track_timescale','30','-movflags','+faststart',file]);
      run.phase='verification';
      return {message:'Assembled video · segments '+run.segments.length,media:await readFile(file)};
    }
    if (run.phase!=='verification') throw new Error('Unknown stage');
    await writeFile(file,await storage.read(id,run.candidate!,'mp4'));
    await inspectVideo(file,{...videoProfile,frames:run.total});
    await runTool(await mediaTool('ffmpeg'),['-nostdin','-v','error','-xerror','-i',file,'-f','null','-']);
    run.phase='export';
    if (run.mode==='manual') run.checkpoint='release';
    return {message:'Verified timestamps · frames decoded '+run.total};
  } finally {
    await rm(scratch,{recursive:true,force:true,maxRetries:3});
  }
}

export async function runProductionStep(pool:Pool, storage:LocalStorage, shutdown:AbortSignal) {
  const job = await claim(pool);
  if (!job) return;
  const {run,token,owner} = job;
  const lost = new AbortController();
  const signal = AbortSignal.any([shutdown,lost.signal]);
  const renew = setInterval(async ()=>{
    try {
      const result = await pool.query(`UPDATE productions SET lease_until=clock_timestamp()+interval '10 seconds'
        WHERE id=$1 AND lease_token=$2 AND lease_until>clock_timestamp()`,[run.id,token]);
      if (!result.rowCount) lost.abort();
    } catch { lost.abort(); }
  },1000);
  const progress = async (n:number)=>{
    const result = await pool.query(`UPDATE productions SET payload=jsonb_set(payload,'{progress}',to_jsonb($3::int))
      WHERE id=$1 AND lease_token=$2 AND lease_until>clock_timestamp()`,[run.id,token,run.progress+n]);
    if (!result.rowCount) lost.abort();
    signal.throwIfAborted();
  };
  // The project lock always precedes the run lock, as in revision changes and cancellation.
  async function finish(result?:Result) {
    return transaction(pool,async client=>{
      const project = await client.query(`SELECT id FROM projects WHERE id=$1 AND current_revision=$2
        AND deleted_at IS NULL FOR UPDATE`,[run.projectId,run.revision]);
      if (!project.rowCount) return;
      const {rows} = await client.query<{payload:Production}>(`SELECT payload FROM productions
        WHERE id=$1 AND lease_token=$2 AND lease_until>clock_timestamp() FOR UPDATE`,[run.id,token]);
      if (!rows.length) return;
      const before = rows[0].payload;
      if (!result) {
        before.progress = committed(before);
        const retry = before.attempt<maxAttempts;
        const delay = retry ? 2**before.attempt : 0;
        await saveRun(client,before,retry?'queued':'failed',before.phase+' failed · '+
          (retry?'retry in '+delay+'s':'check local files, Chrome and FFmpeg before resuming'),delay);
        return before;
      }
      signal.throwIfAborted();
      let file=result.segment?.file;
      if (result.media) {
        const id=randomUUID();
        const meta = await storage.save(run.projectId,id,result.media,'mp4');
        file = {id,sha256:meta.sha256,size_bytes:meta.size};
      }
      if (result.segment && file) {
        run.segments.push({...result.segment,file});
        run.progress += result.segment.frames;
        if (run.progress===run.total) run.phase='assembly';
      } else if(file) {
        run.candidate=file;
      }
      run.attempt = 0;
      await saveRun(client,run,run.checkpoint?'waiting':run.phase==='complete'?'complete':'queued',result.message);
      return run;
    });
  }
  try {
    return await finish(await advance(pool,storage,owner,run,signal,progress));
  } catch (error) {
    if (signal.aborted) return;
    console.error('Production step failed',run.id,job.run.phase,(error as Error).name,(error as NodeJS.ErrnoException).code);
    return await finish();
  } finally { clearInterval(renew); }
}
