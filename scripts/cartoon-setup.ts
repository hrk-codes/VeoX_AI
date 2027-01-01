import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {readConfig} from '../server/config.ts';
import {openPool} from '../server/db/pool.ts';
import {availability} from '../server/media/providers.ts';
import {mediaTool,runTool} from '../rendering/tools.ts';
import {fetcher,python,requirements,rife,rifeReady,venv} from '../rendering/cartoon.ts';

// Prepares the local cartoon studio. Safe to run again. Sends nothing to a provider and prints no key.
const email=process.argv[2]?.toLowerCase();
const config=readConfig();
const works=(command:string,args:string[])=>{
  try{execFileSync(command,[...args,'-c','import sys;sys.exit(sys.version_info<(3,12))'],{stdio:'ignore',windowsHide:true});return true;}
  catch{return false;}
};
if(!process.env.VEOX_PYTHON_PATH&&!existsSync(python())){
  const base=([['py',['-3']],['python',[]],['python3',[]]] as [string,string[]][]).find(([c,a])=>works(c,a));
  if(!base)throw new Error('Install Python 3.12 or newer from python.org, then run this again.');
  execFileSync(base[0],[...base[1],'-m','venv',venv],{stdio:'inherit',windowsHide:true});
}
console.log('Python libraries for the cartoon engine…');
execFileSync(python(),['-m','pip','install','--quiet','--disable-pip-version-check','--only-binary',':all:','-r',requirements],{stdio:'inherit',windowsHide:true});
execFileSync(python(),['-I','-c','import cv2,numpy'],{stdio:'inherit',windowsHide:true});
if(!rifeReady()){
  // Without it the engine still works. It then changes poses at once, without frames in between.
  if(process.platform!=='win32')console.log('In-between frames: put rife-ncnn-vulkan and its model into .local/rife (optional).');
  else try{
    console.log('In-between program (17 MB)…');
    execFileSync(python(),['-I',fetcher,rife],{stdio:'inherit',windowsHide:true});
  }catch{console.log('In-between frames: could not be downloaded. Films work without them. Run this again later.');}
}
await runTool(await mediaTool('ffmpeg'),['-version']);
await runTool(await mediaTool('ffprobe'),['-version']);
console.log('Python and FFmpeg: ready');
const {gemini,cloudflare}=availability();
console.log('Hugging Face token in .env:',process.env.HF_TOKEN?.trim()?'found':'none · optional, HF_TOKEN gives more free video clips a day');
console.log('Gemini key in .env:',gemini?'found':'MISSING · GEMINI_API_KEY');
console.log('Cloudflare key in .env:',cloudflare?'found':'MISSING · CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN');

// Accounts cannot use the owner's keys until the owner says so. Running this command is that permission.
const pool=openPool(config.databaseUrl);
try{
  const {rows}=await pool.query<{id:string;email:string}>('SELECT id,email FROM accounts ORDER BY email');
  const chosen=email?rows.filter(r=>r.email.toLowerCase()===email):rows.length===1?rows:[];
  if(chosen.length){
    await pool.query('UPDATE accounts SET cloud_enabled=true WHERE id=$1',[chosen[0].id]);
    console.log('This account may use your keys:',chosen[0].email);
  }else if(!rows.length)console.log('NEXT: open VeoX, create your account, then run this command again.');
  else{
    console.log(email?'No account has that email.':'NEXT: choose which account may use your keys.');
    for(const r of rows)console.log('  npm.cmd run cartoon:setup -- '+r.email);
    process.exitCode=1;
  }
}finally{await pool.end();}
if(!gemini||!cloudflare)process.exitCode=1;
else if(!process.exitCode)console.log('Restart VeoX if it is running.');
