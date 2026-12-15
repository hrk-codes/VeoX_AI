import {randomUUID} from 'node:crypto';
import type {Pool} from 'pg';
import {transaction} from '../db/pool.ts';
import {findProject} from '../projects/repository.ts';
import type {LocalStorage} from '../storage/local.ts';

const maxAttempts = 3;
const leaseSeconds = 30;

type Job = {
  id: string;
  project_id: string;
  revision: number;
  kind: 'project_manifest' | 'delete_assets';
  lease_token: string;
  attempts: number;
};

export async function claimJob(pool: Pool) {
  return transaction(pool, async client => {
    await client.query(`
      UPDATE jobs SET state = 'failed', error_code = 'LEASE_EXPIRED',
        lease_token = NULL, lease_until = NULL
      WHERE state = 'running' AND lease_until <= clock_timestamp() AND attempts >= $1
    `, [maxAttempts]);
    const {rows} = await client.query<Job>(`
      WITH candidate AS (
        SELECT id FROM jobs WHERE attempts < $1 AND (
          (state = 'queued' AND available_at <= clock_timestamp()) OR
          (state = 'running' AND lease_until <= clock_timestamp())
        )
        ORDER BY available_at, id FOR UPDATE SKIP LOCKED LIMIT 1
      )
      UPDATE jobs j SET state = 'running', attempts = j.attempts + 1, lease_token = $2,
        lease_until = clock_timestamp() + make_interval(secs => $3)
      FROM candidate WHERE j.id = candidate.id RETURNING j.*
    `, [maxAttempts, randomUUID(), leaseSeconds]);
    return rows[0] ?? null;
  });
}

export function finishJob(pool: Pool, storage: LocalStorage, job: Job) {
  return transaction(pool, async client => {
    const {rows: [project]} = await client.query<{owner_id: string; deleted_at: Date | null}>(`
      SELECT owner_id, deleted_at FROM projects WHERE id = $1 FOR UPDATE
    `, [job.project_id]);
    if (!project) return false;

    const ownership = await client.query(`
      SELECT id FROM jobs WHERE id = $1 AND state = 'running' AND lease_token = $2
        AND lease_until > clock_timestamp() FOR UPDATE
    `, [job.id, job.lease_token]);
    if (!ownership.rowCount) return false;

    if (job.kind === 'delete_assets' && project.deleted_at) {
      await storage.purge(job.project_id);
      await client.query('DELETE FROM projects WHERE id = $1', [job.project_id]);
      return true;
    }

    const snapshot = await findProject(client, project.owner_id, job.project_id);
    if (!snapshot || snapshot.revision !== job.revision) {
      await client.query(`
        UPDATE jobs SET state = 'cancelled', lease_token = NULL, lease_until = NULL WHERE id = $1
      `, [job.id]);
      return false;
    }

    // This small JSON artifact proves persistence and filesystem I/O without rendering media.
    const manifest = {
      schemaVersion: 1,
      projectId: snapshot.id,
      name: snapshot.name,
      revision: snapshot.revision,
      fps: snapshot.fps,
      canvas: snapshot.canvas,
      scenes: snapshot.scenes,
      ...(snapshot.creative ? {creative: snapshot.creative} : {}),
    };
    const bytes = Buffer.from(JSON.stringify(manifest, null, 2) + '\n');
    const metadata = await storage.save(job.project_id, job.id, bytes);
    await client.query(`
      INSERT INTO assets(id, media_type, size_bytes, sha256) VALUES ($1, 'application/json', $2, $3)
    `, [job.id, metadata.size, metadata.sha256]);
    await client.query(`
      UPDATE jobs SET state = 'succeeded', lease_token = NULL, lease_until = NULL, error_code = NULL
      WHERE id = $1
    `, [job.id]);
    return true;
  });
}

export async function runNextJob(pool: Pool, storage: LocalStorage) {
  const job = await claimJob(pool);
  if (!job) return null;
  const base = {jobId: job.id, kind: job.kind, attempts: job.attempts};
  try {
    const finished = await finishJob(pool, storage, job);
    return {...base, outcome: finished ? 'succeeded' : 'skipped'} as const;
  } catch (error) {
    const result = await pool.query(`
      UPDATE jobs SET state = CASE WHEN attempts >= $3 THEN 'failed' ELSE 'queued' END,
        lease_token = NULL, lease_until = NULL,
        available_at = clock_timestamp() + make_interval(secs => attempts * 2),
        error_code = 'JOB_FAILED'
      WHERE id = $1 AND state = 'running' AND lease_token = $2
    `, [job.id, job.lease_token, maxAttempts]);
    return {
      ...base,
      outcome: !result.rowCount ? 'skipped' : job.attempts >= maxAttempts ? 'failed' : 'retry',
      code: (error as NodeJS.ErrnoException).code ?? 'JOB_FAILED',
    } as const;
  }
}

export async function heartbeat(pool: Pool, id: string) {
  await pool.query(`
    INSERT INTO worker_heartbeat(id, seen_at) VALUES ($1, clock_timestamp())
    ON CONFLICT (id) DO UPDATE SET seen_at = excluded.seen_at
  `, [id]);
  await pool.query(`
    DELETE FROM worker_heartbeat WHERE seen_at < clock_timestamp() - interval '1 day'
  `);
}
