import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {test} from "node:test";
import assert from "node:assert/strict";

const source=readFileSync(new URL("../native/run-authenticated.mjs",import.meta.url),"utf8");

test("isolated Admin credential proof observes the canonical GET session only while armed",()=>{
  const observer=source.match(/const observeCredentialApp=nativeCredentialSecurity\?[\s\S]*?\n}:undefined;/)?.[0];
  assert.ok(observer,"Expected exact native credential session observer");
  const ctx={nativeCredentialSecurity:true,credentialWatch:false,credentialSession:[]};
  runInNewContext(observer+"\nthis.observe=observeCredentialApp;",ctx);
  ctx.observe({method:"GET",url:"/api/v1/auth/session",status:200});
  assert.deepEqual(ctx.credentialSession,[]);
  ctx.credentialWatch=true;
  ctx.observe({method:"POST",url:"/api/v1/auth/session",status:200});
  ctx.observe({method:"GET",url:"/api/v1/auth/session?unexpected=1",status:200});
  assert.deepEqual(ctx.credentialSession,[],"POST and non-canonical paths must not count");
  ctx.observe({method:"GET",url:"/api/v1/auth/session",status:200});
  assert.deepEqual(ctx.credentialSession,[200],"Only the exact current signed session GET may count");
  ctx.observe({method:"GET",url:"/api/v1/auth/session",status:401});
  assert.deepEqual(ctx.credentialSession,[200,401],"Failed and duplicate authorized lookups cannot be silently ignored");
  assert.match(source,/assert\.deepEqual\(credentialGrant,\[200\],/);
  assert.match(source,/assert\.deepEqual\(credentialSession,\[200\],/);
  assert.match(source,/assert\.equal\(credentialForbiddenWrites,0,/);
});
