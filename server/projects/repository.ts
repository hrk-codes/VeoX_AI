import {randomUUID} from 'node:crypto';
import type {Pool, PoolClient} from 'pg';
import type {Project, ProjectInput} from '../../shared/projects.ts';
import {transaction} from '../db/pool.ts';

type ProjectRow = Omit<Project, 'createdAt'> & {createdAt: Date};
type QuerySource = Pool | PoolClient;

const projectSelect = `
  SELECT p.id, p.created_at AS "createdAt", r.name, r.revision,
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

const toProject = (row: ProjectRow): Project => ({...row, createdAt: row.createdAt.toISOString()});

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
  return transaction(db, async client => {
    const projectId = randomUUID();
    await client.query('INSERT INTO projects(id, owner_id) VALUES ($1, $2)', [projectId, ownerId]);
    await client.query(`
      INSERT INTO project_revisions(project_id, revision, name, fps_num, fps_den, width, height)
      VALUES ($1, 1, $2, 30, 1, 1920, 1080)
    `, [projectId, input.name.trim()]);
    await client.query(`
      INSERT INTO scene_revisions(project_id, revision, scene_id, position, name, start_frame, frame_count, spec)
      VALUES ($1, 1, $2, 0, $3, 0, $4, $5)
    `, [projectId, randomUUID(), input.sceneName.trim(), input.frames, {schemaVersion: 1, layers: []}]);
    await client.query(`
      INSERT INTO jobs(id, project_id, revision, kind) VALUES ($1, $2, 1, 'project_manifest')
    `, [randomUUID(), projectId]);
    const project = await findProject(client, ownerId, projectId);
    if (!project) throw new Error('The created project could not be retrieved.');
    return project;
  });
}

export function deleteProject(db: Pool, ownerId: string, projectId: string) {
  return transaction(db, async client => {
    const {rows} = await client.query<{current_revision: number}>(`
      UPDATE projects SET deleted_at = now()
      WHERE owner_id = $1 AND id = $2 AND deleted_at IS NULL RETURNING current_revision
    `, [ownerId, projectId]);
    if (!rows[0]) return false;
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
