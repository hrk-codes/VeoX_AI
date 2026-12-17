import {readConfig} from '../server/config.ts';
import {openPool} from '../server/db/pool.ts';
import {uuidPattern} from '../server/storage/local.ts';

const [action,id]=process.argv.slice(2);
if(!['allow','deny'].includes(action)||!new RegExp(uuidPattern).test(id))
  throw new Error('Expected allow or deny followed by the exact account UUID.');
const pool=openPool(readConfig().databaseUrl);
try{
  const result=await pool.query('UPDATE accounts SET cloud_enabled=$2 WHERE id=$1',[id,action==='allow']);
  if(!result.rowCount)throw new Error('Account not found.');
  console.log('Hosted generation permission',action==='allow'?'enabled':'disabled','for one account. No provider request sent.');
}finally{await pool.end();}
