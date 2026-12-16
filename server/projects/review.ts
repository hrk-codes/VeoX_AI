import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import type {Pool, PoolClient} from 'pg';
import {pictureInput, pictureKey, renderPictures} from '../../rendering/previews.ts';
import type {Scene} from '../../shared/creative.ts';
import {initialReview} from '../../shared/review.ts';
import type {HistoryEntry, Preview, Review, SceneChange} from '../../shared/review.ts';
import {assertSpecification, timelineFor} from '../creative/schema.ts';
import {transaction} from '../db/pool.ts';
import type {LocalStorage} from '../storage/local.ts';
import {invalidateProduction} from '../jobs/production.ts';
import {findProject} from './repository.ts';

export class ReviewError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
const missing = () => new ReviewError(404, 'Storyboard or scene not found.');
const stale = () => new ReviewError(409, 'This storyboard has changed. Reload to review its latest version.');

async function current(client: PoolClient, owner: string, id: string, revision: number) {
  const {rows} = await client.query(
    'SELECT current_revision FROM projects WHERE id=$1 AND owner_id=$2 AND deleted_at IS NULL FOR UPDATE',
    [id, owner]);
  if (!rows.length) throw missing();
  if (rows[0].current_revision !== revision) throw stale();
  const project = await findProject(client, owner, id);
  if (!project?.creative) throw missing();
  return {...project, creative: project.creative};
}

type Asset = {id: string; sha256: string; size_bytes: number};
async function assetFor(client: PoolClient, project: string, scene: string, key: string) {
  const {rows} = await client.query<Asset>(`
    SELECT id, sha256, size_bytes FROM scene_previews
    WHERE project_id=$1 AND scene_id=$2 AND dependency_key=$3`, [project,scene,key]);
  return rows[0];
}

export async function previews(pool: Pool, storage: LocalStorage, owner: string, id: string, revision: number) {
  // API and worker can request the same previews concurrently. Elect one renderer per project.
  return transaction(pool, async client => {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))',[id]);
    return buildPreviews(client,storage,owner,id,revision);
  });
}

async function buildPreviews(client:PoolClient, storage:LocalStorage, owner:string, id:string, revision:number) {
  const project = await findProject(client, owner, id);
  if (!project?.creative) throw missing();
  if (project.revision !== revision) throw stale();
  const scenes = project.creative.storyboard.scenes;
  const shots = project.scenes.map(({id, position, spec}) => {
    const input = pictureInput(scenes[position], spec.review?.variant ?? 0);
    const key = spec.review?.approval?.key ?? pictureKey(input);
    return {id, input, key, approval: spec.review?.approval};
  });
  const known = await client.query('SELECT scene_id, dependency_key FROM scene_previews WHERE project_id=$1 AND dependency_key=ANY($2)', [id,shots.map(shot=>shot.key)]);
  const needed = shots.filter(shot => !known.rows.some(row => row.scene_id === shot.id && row.dependency_key === shot.key));
  if (needed.some(shot => shot.approval)) throw new ReviewError(409, 'An approved image is missing. Check local storage.');
  const images = needed.length ? await renderPictures(needed.map(shot => shot.input)) : [];
  await current(client,owner,id,revision);
  const results: Preview[] = [];
  for (const shot of shots) {
    const saved = await assetFor(client,id,shot.id,shot.key);
    let assetId: string;
    let digest: string;
    if (saved) {
      if (shot.approval && saved.sha256 !== shot.approval.digest) throw new ReviewError(409,'Approved image has changed.');
      assetId = saved.id;
      digest = saved.sha256;
    } else {
      const bytes = images[needed.indexOf(shot)];
      assetId = randomUUID();
      const metadata = await storage.save(id,assetId,bytes,'png');
      digest = metadata.sha256;
      await client.query(`INSERT INTO scene_previews(project_id,scene_id,dependency_key,id,sha256,size_bytes)
        VALUES ($1,$2,$3,$4,$5,$6)`, [id,shot.id,shot.key,assetId,digest,bytes.length]);
    }
    results.push({id:shot.id, key:shot.key, digest, generated:!saved, image:'/api/projects/'+id+'/previews/'+assetId});
  }
  return results;
}

export function changeScene(pool: Pool, storage: LocalStorage, owner: string, id: string, sceneId: string, change: SceneChange) {
  return transaction(pool, async client => {
    const project = await current(client,owner,id,change.revision);
    const target = project.scenes.find(scene => scene.id === sceneId);
    if (!target) throw missing();
    const previous = target.spec.review ?? initialReview(project.createdAt);
    const {action, feedback} = change;
    if (previous.status === 'approved' && action !== 'unlock' && action !== 'feedback') {
      throw new ReviewError(409, 'Unlock this approved scene before making changes.');
    }
    if (action === 'unlock' && previous.status !== 'approved') throw stale();
    if (action === 'feedback' && !feedback?.trim()) throw new ReviewError(422, 'Enter a feedback note.');
    const revision = project.revision + 1;
    const review: Review = {...previous, revision, action, at:new Date().toISOString()};
    if (feedback?.trim()) review.feedback = feedback.trim();
    else delete review.feedback;
    const {creative} = project;
    const direction = creative.storyboard.scenes[target.position];
    if (action === 'approve') {
      const key = pictureKey(pictureInput(direction,previous.variant));
      const image = await assetFor(client,id,sceneId,key);
      if (!image || image.sha256 !== change.digest) throw new ReviewError(409, 'Review the current preview before approval.');
      try {
        await storage.read(id,image,'png');
      } catch {
        throw new ReviewError(409,'The preview is missing or damaged. Regenerate it before approval.');
      }
      review.status = 'approved';
      review.approval = {key, digest:image.sha256};
    } else if (action !== 'feedback') {
      delete review.approval;
      review.status = action === 'reject' ? 'rejected' : 'pending';
    }
    if (action === 'edit') {
      if (!change.scene || isDeepStrictEqual(direction,change.scene)) throw new ReviewError(422,'Change at least one scene field.');
      creative.storyboard.scenes[target.position] = change.scene;
      creative.timeline = timelineFor(creative.storyboard);
      if (creative.timeline.totalFrames > 18000) throw new ReviewError(422,'The entire storyboard must fit within 600 seconds.');
      review.version++;
    }
    if (action === 'regenerate') {
      review.variant++;
      review.version++;
    }
    review.pictureKey = review.approval?.key ?? pictureKey(pictureInput(creative.storyboard.scenes[target.position],review.variant));
    target.spec.review = review;
    assertSpecification(creative);
    await client.query(`INSERT INTO project_revisions(project_id,revision,name,fps_num,fps_den,width,height,creative_spec)
      SELECT project_id,$3,name,fps_num,fps_den,width,height,$4 FROM project_revisions WHERE project_id=$1 AND revision=$2`,
      [id,project.revision,revision,creative]);
    for (const scene of project.scenes) {
      const {position, spec} = scene;
      const clip = creative.timeline.clips[position];
      const name = creative.storyboard.scenes[position].title;
      await client.query(`INSERT INTO scene_revisions(project_id,revision,scene_id,position,name,start_frame,frame_count,spec)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [id,revision,scene.id,position,name,clip.startFrame,clip.frameCount,spec]);
    }
    await invalidateProduction(client,id,project.revision);
    await client.query('UPDATE projects SET current_revision=$2 WHERE id=$1',[id,revision]);
    await client.query("INSERT INTO jobs(id,project_id,revision,kind) VALUES ($1,$2,$3,'project_manifest')",[randomUUID(),id,revision]);
    const saved = await findProject(client,owner,id);
    if (!saved) throw missing();
    return saved;
  });
}

export async function sceneHistory(pool: Pool, owner: string, id: string, sceneId: string): Promise<HistoryEntry[]> {
  const {rows} = await pool.query<{scene:Scene; review:Review|null; created:Date}>(`
    SELECT r.creative_spec->'storyboard'->'scenes'->s.position AS scene, s.spec->'review' AS review, p.created_at AS created
    FROM scene_revisions s JOIN projects p ON p.id=s.project_id
    JOIN project_revisions r ON r.project_id=p.id AND r.revision=s.revision
    WHERE p.owner_id=$1 AND p.id=$2 AND p.deleted_at IS NULL AND s.scene_id=$3 AND r.creative_spec IS NOT NULL
      AND (s.revision=1 OR (s.spec->'review'->>'revision')::integer=s.revision)
    ORDER BY s.revision DESC`, [owner,id,sceneId]);
  if (!rows.length) throw missing();
  const assets = await pool.query<{dependency_key:string; id:string}>(
    'SELECT dependency_key,id FROM scene_previews WHERE project_id=$1 AND scene_id=$2',[id,sceneId]);
  const byKey = new Map(assets.rows.map(asset=>[asset.dependency_key,asset.id]));
  return rows.map(row => {
    const review = row.review ?? initialReview(row.created.toISOString());
    const key = review.pictureKey ?? pictureKey(pictureInput(row.scene,review.variant));
    return {review, scene:row.scene, key, imageId:byKey.get(key)};
  });
}
