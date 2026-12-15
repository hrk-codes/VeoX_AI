import {createHash} from 'node:crypto';
import {readdir, readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import type {Pool} from 'pg';
import {readConfig} from '../config.ts';
import {openPool, transaction} from './pool.ts';

const folder = new URL('./migrations/', import.meta.url);

export async function migrate(pool: Pool) {
  const files = (await readdir(folder)).filter(name => /^\d{3}_[a-z0-9_]+\.sql$/.test(name)).sort();
  return transaction(pool, async client => {
    await client.query('SELECT pg_advisory_xact_lock(711301, 2)');
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    const {rows} = await client.query<{name: string; sha256: string}>('SELECT name, sha256 FROM schema_migrations');
    const applied = new Map(rows.map(row => [row.name, row.sha256]));
    const missing = rows.find(row => !files.includes(row.name));
    if (missing) throw new Error('Missing applied migration ' + missing.name);
    const added: string[] = [];
    for (const file of files) {
      const sql = (await readFile(new URL(file, folder), 'utf8')).replace(/\r\n/g, '\n');
      const digest = createHash('sha256').update(sql).digest('hex');
      if (applied.has(file)) {
        if (applied.get(file) !== digest) throw new Error('Applied migration was edited: ' + file);
        continue;
      }
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations(name, sha256) VALUES ($1, $2)', [file, digest]);
      added.push(file);
    }
    return added;
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const pool = openPool(readConfig().databaseUrl);
  try {
    const added = await migrate(pool);
    console.log(added.length ? 'Applied migrations: ' + added.join(', ') : 'Database migrations are up to date.');
  } finally {
    await pool.end();
  }
}
