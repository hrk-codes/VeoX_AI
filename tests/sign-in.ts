import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import type {APIRequestContext} from 'playwright-core';
import {readConfig} from '../server/config.ts';

export async function signIn(request:APIRequestContext){
  const origin=readConfig().origin;
  const registration=await request.post(origin+'/api/register',{headers:{'X-VeoX-Request':'1'},
    data:{name:'VeoX tester',email:randomUUID()+'@example.test',password:randomUUID()}});
  assert.equal(registration.status(),201);
}
