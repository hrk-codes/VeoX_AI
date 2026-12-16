import type {FastifyInstance} from 'fastify';
import type {Pool} from 'pg';
import type {MixUsage,WorkspaceMetrics} from '../../shared/evaluations.ts';
import type {Production} from '../../shared/production.ts';
import {browserOwner} from './session.ts';

function emptyMix():MixUsage{
  return {completed:0,stopped:0,attempts:0,hits:0,generated:0,tokens:0,unmeteredSpeech:0,baseHits:0,elapsedMs:0};
}

// Ephemeral counters include stopped jobs. No prompts, model responses or file paths.
export function registerEvaluations(app:FastifyInstance,pool:Pool,secret:string){
  const recent=new Map<string,MixUsage>();
  app.get('/api/evaluations',async(req,reply)=>{
    const owner=browserOwner(req,reply,secret);
    const {rows}=await pool.query<{payload:Production}>(`
      SELECT r.payload FROM productions r JOIN projects p ON p.id=r.project_id
      WHERE p.owner_id=$1 AND p.deleted_at IS NULL
      ORDER BY r.payload->'events'->0->>'at' DESC LIMIT 100`,[owner]);
    const stats:WorkspaceMetrics={runs:rows.length,completed:0,cancelled:0,failed:0,frames:0,
      reused:0,renderMs:0,timedFrames:0,elapsedMs:0,mixes:recent.get(owner)??emptyMix()};
    for(const {payload:r} of rows){
      if(r.state==='cancelled'||r.state==='failed')stats[r.state]++;
      if(r.state!=='complete')continue;
      stats.completed++;
      stats.elapsedMs+=Math.max(0,Date.parse(r.events.at(-1)!.at)-Date.parse(r.events[0].at));
      for(const part of r.segments){
        stats.frames+=part.frames;
        if(part.reused)stats.reused+=part.frames;
        if(part.renderMs!==undefined){
          stats.timedFrames+=part.frames;
          stats.renderMs+=part.renderMs;
        }
      }
    }
    return stats;
  });
  return function track(owner:string){
    const usage=recent.get(owner)??emptyMix();
    recent.delete(owner);
    recent.set(owner,usage);
    if(recent.size>100)recent.delete(recent.keys().next().value!);
    const start=performance.now();
    return {
      asset(event:Record<string,unknown>){
        if(event.action==='request'&&event.external)usage.attempts++;
        if(event.action==='reuse')usage.hits++;
        if(event.action==='generated'){
          usage.generated++;
          if(typeof event.tokens==='number')usage.tokens+=event.tokens;
          else if(event.kind==='speech'&&event.external)usage.unmeteredSpeech++;
        }
      },
      finish(completed:boolean,baseHit:boolean){
        usage[completed?'completed':'stopped']++;
        if(baseHit)usage.baseHits++;
        usage.elapsedMs+=Math.round(performance.now()-start);
      },
    };
  };
}
