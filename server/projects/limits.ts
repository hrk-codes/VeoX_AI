import type {PoolClient} from 'pg';
import {plans} from '../../shared/accounts.ts';
import type {Plan} from '../../shared/accounts.ts';
import {ProductionError} from '../jobs/production.ts';

export async function capacity(client:PoolClient,id:string,kind:'projects'|'exports',amount=1){
  const {rows}=await client.query<{plan:Plan}>('SELECT plan FROM workspaces WHERE id=$1 FOR UPDATE',[id]);
  // Legacy fixtures and offline worker benchmarks have no account. HTTP requests
  // always require a live account session with a workspace foreign key.
  if(!rows.length)return;
  const limit=plans[rows[0].plan][kind];
  if(kind==='projects'){
    const count=await client.query('SELECT count(*)::int AS n FROM projects WHERE owner_id=$1 AND deleted_at IS NULL',[id]);
    if(count.rows[0].n+amount>limit)throw new ProductionError(429,'Workspace project limit reached.');
  }else{
    const result=await client.query(`INSERT INTO daily_usage(workspace_id,exports) VALUES ($1,1)
      ON CONFLICT (workspace_id,day) DO UPDATE SET exports=daily_usage.exports+1
      WHERE daily_usage.exports<$2 RETURNING exports`,[id,limit]);
    if(!result.rowCount)throw new ProductionError(429,'Daily export limit reached. Resets at midnight UTC.');
  }
}
