import {randomUUID} from 'node:crypto';
import {capacity} from './limits.ts';
import type {Pool, PoolClient} from 'pg';
import type {Project, ProjectInput} from '../../shared/projects.ts';
import type {Instruction, Specification} from '../../shared/creative.ts';
import {assertSpecification} from '../creative/schema.ts';
import {createRun, invalidateProduction, ProductionError} from '../jobs/production.ts';
import {transaction} from '../db/pool.ts';

type ProjectRow = Omit<Project, 'createdAt'> & {createdAt: Date};
type QuerySource = Pool | PoolClient;

const projectSelect = `
  SELECT p.id, p.created_at AS "createdAt", r.name, r.revision, r.creative_spec AS creative,
    jsonb_build_object('num', r.fps_num, 'den', r.fps_den) AS fps,
    jsonb_build_object('width', r.width, 'height', r.height) AS canvas,
    COALESCE(
      (SELECT jsonb_agg(jsonb_build_object(
        'id', s.scene_id, 'position', s.position, 'name', s.name,
        'startFrame', s.start_frame, 'frameCount', s.frame_count, 'spec', s.spec
      ) ORDER BY s.position)
      FROM scene_revisions s WHERE s.project_id = p.id AND s.revision = r.revision),
      '[]'::jsonb
    ) AS scenes,
    jsonb_build_object('status', j.state, 'attempts', j.attempts, 'assetId', a.id) AS manifest
  FROM projects p JOIN project_revisions r ON r.project_id = p.id AND r.revision = p.current_revision
  JOIN jobs j ON j.project_id = p.id AND j.revision = r.revision AND j.kind = 'project_manifest'
  LEFT JOIN assets a ON a.id = j.id
`;

function toProject(row: ProjectRow): Project {
  if (row.creative) assertSpecification(row.creative);
  return {...row, createdAt: row.createdAt.toISOString()};
}

export async function listProjects(db: Pool, ownerId: string) {
  const {rows} = await db.query<ProjectRow>(projectSelect + `
    WHERE p.owner_id = $1 AND p.deleted_at IS NULL ORDER BY p.created_at DESC, p.id
  `, [ownerId]);
  return rows.map(toProject);
}

export async function findProject(db: QuerySource, ownerId: string, projectId: string) {
  const {rows} = await db.query<ProjectRow>(projectSelect + `
    WHERE p.owner_id = $1 AND p.id = $2 AND p.deleted_at IS NULL
  `, [ownerId, projectId]);
  return rows[0] ? toProject(rows[0]) : null;
}

export function createProject(db: Pool, ownerId: string, input: ProjectInput) {
  return transaction(db,client=>insertProject(client,ownerId,input.name.trim(),null,
    [{name:input.sceneName.trim(),startFrame:0,frameCount:input.frames}]));
}

export async function createStoryboard(db:Pool, ownerId:string, instruction:Instruction,
  generate:()=>Promise<Specification>, requestId?:string) {
  async function persist(client:PoolClient, creative:Specification) {
    assertSpecification(creative);
    const {storyboard,timeline} = creative;
    return insertProject(client,ownerId,storyboard.brief.title,creative,
      timeline.clips.map(clip=>({...clip,name:storyboard.scenes[clip.position].title})),requestId);
  }
  if (!requestId) {
    const creative = await generate();
    return transaction(db,client=>persist(client,creative));
  }
  // Serialize identical production submissions before invoking even a local model.
  return transaction(db,async client=>{
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[requestId]);
    const {rows} = await client.query('SELECT project_id FROM productions WHERE request_id=$1',[requestId]);
    if (!rows.length) return persist(client,await generate());
    const previous = await findProject(client,ownerId,rows[0].project_id);
    if (!previous?.creative || previous.creative.instruction.prompt!==instruction.prompt ||
        previous.creative.instruction.source!==instruction.source) {
      throw new ProductionError(409,'This production request is already in use.');
    }
    return previous;
  });
}

async function insertProject(client:PoolClient, ownerId:string, name:string, creative:Specification|null,
  scenes:{name:string; startFrame:number; frameCount:number}[], requestId?:string) {
  const projectId = randomUUID();
  await capacity(client,ownerId,'projects');
  await client.query('INSERT INTO projects(id, owner_id) VALUES ($1, $2)', [projectId, ownerId]);
  await client.query(`
    INSERT INTO project_revisions(project_id, revision, name, fps_num, fps_den, width, height, creative_spec)
    VALUES ($1, 1, $2, 30, 1, 1920, 1080, $3)
  `, [projectId, name, creative]);
  for (const [position, scene] of scenes.entries()) {
    await client.query(`
      INSERT INTO scene_revisions(project_id, revision, scene_id, position, name, start_frame, frame_count, spec)
      VALUES ($1, 1, $2, $3, $4, $5, $6, $7)
    `, [projectId, randomUUID(), position, scene.name, scene.startFrame, scene.frameCount, {schemaVersion: 1, layers: []}]);
  }
  await client.query(`
    INSERT INTO jobs(id, project_id, revision, kind) VALUES ($1, $2, 1, 'project_manifest')
  `, [randomUUID(), projectId]);
  const project = await findProject(client, ownerId, projectId);
  if (!project) throw new Error('The created project could not be retrieved.');
  if (requestId) await createRun(client,project,{mode:'autonomous',budgetUSD:0,authorizeMotion:true},requestId);
  return project;
}

export function deleteProject(db: Pool, ownerId: string, projectId: string) {
  return transaction(db, async client => {
    const {rows} = await client.query<{current_revision: number}>(`
      UPDATE projects SET deleted_at = now()
      WHERE owner_id = $1 AND id = $2 AND deleted_at IS NULL RETURNING current_revision
    `, [ownerId, projectId]);
    if (!rows[0]) return false;
    await invalidateProduction(client,projectId,rows[0].current_revision);
    await client.query(`
      UPDATE jobs SET state = 'cancelled', lease_token = NULL, lease_until = NULL
      WHERE project_id = $1 AND state IN ('queued', 'running')
    `, [projectId]);
    await client.query(`
      INSERT INTO jobs(id, project_id, revision, kind) VALUES ($1, $2, $3, 'delete_assets')
    `, [randomUUID(), projectId, rows[0].current_revision]);
    return true;
  });
}

export async function findManifest(db: Pool, ownerId: string, projectId: string) {
  const {rows} = await db.query<{id: string; sha256: string; size_bytes: number}>(`
    SELECT a.id, a.sha256, a.size_bytes FROM projects p
    JOIN jobs j ON j.project_id = p.id AND j.revision = p.current_revision
      AND j.kind = 'project_manifest' AND j.state = 'succeeded'
    JOIN assets a ON a.id = j.id
    WHERE p.id = $1 AND p.owner_id = $2 AND p.deleted_at IS NULL
  `, [projectId, ownerId]);
  return rows[0] ?? null;
}
