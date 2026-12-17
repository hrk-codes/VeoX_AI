import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const entries=['VeoX AI · Third-party notices'];
const lock=JSON.parse(await readFile('package-lock.json','utf8'));
for(const name of ['react','react-dom','scheduler','three','@hyperframes/core']){
  const folder=join('node_modules',name);
  const pkg=JSON.parse(await readFile(join(folder,'package.json'),'utf8'));
  assert.equal(pkg.version,lock.packages['node_modules/'+name].version);
  const license=await readFile(join(folder,'LICENSE'),'utf8');
  assert.match(license,name==='@hyperframes/core'?/Apache License/:/MIT License|Permission is hereby granted/);
  entries.push(name+' '+pkg.version+'\n'+license.replace(/\r\n/g,'\n').trim());
}
await writeFile('web/public/notices.txt',entries.join('\n\n')+'\n');
