import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const source=readFileSync(new URL('../native/run-authenticated.mjs',import.meta.url),'utf8');
test('isolated native setup allows bounded cold auth-config response without weakening provider assertions or instrumentation',()=>{
const setup=source.slice(source.indexOf('assert.ok(ready,"Native HTTPS application unavailable")'),source.indexOf('if(process.env.QA_NATIVE_VOICE_BROWSER){'));
assert.match(setup,/read\(webOrigin\+"\/api\/v1\/auth\/config",ca,60_000\)/);
assert.match(setup,/config.status,200/);
assert.match(setup,/payload.origin===authOrigin\&\&payload.publishableKey===status.PUBLISHABLE_KEY/);
assert.match(setup,/before fixture seeding/);
assert.equal((source.match(/read\(webOrigin\+"\/api\/v1\/auth\/config",ca,60_000\)/g)||[]).length,1);
});
