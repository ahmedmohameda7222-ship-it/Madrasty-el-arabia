import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createVoiceUploadSendRetryGate} from './voice-upload-send-retry-gate.mjs';
const thread='11111111-1111-4111-8111-111111111111',upload='22222222-2222-4222-8222-222222222222';
const put={method:'PUT',url:`/storage/v1/object/upload/sign/madrasty-chat-voice-staging/${upload}.wav?token=synthetic`};
const finalize={method:'POST',url:`/api/v1/threads/${thread}/uploads/${upload}`,status:200};
const send={method:'POST',url:`/api/v1/threads/${thread}/messages`};
const identity={keySha256:'a'.repeat(64),bodySha256:'b'.repeat(64)};
function gate(){const gate=createVoiceUploadSendRetryGate();gate.arm(thread);return gate;}
test('one withheld PUT, same immutable upload, real finalization, exact send retry and one provider message',async()=>{
 const g=gate();await assert.rejects(g.beforeStorage(put),/withheld/);
 g.observeApp(finalize);await g.beforeStorage(put);g.observeStorage({...put,status:200});g.observeApp(finalize);
 g.observeIdentity(identity);await assert.rejects(g.beforeApp(send),/withheld/);
 g.observeIdentity(identity);await g.beforeApp(send);g.observeApp({...send,status:201});
 assert.deepEqual(g.verifyCompleted(),{uploadAttempts:2,providerUploads:1,finalizeResponses:2,messageAttempts:2,providerMessages:1,exactRetry:true});
});
test('wrong upload, changed command, early send, unexpected reupload, provider failure cannot complete',async()=>{
 const early=gate();early.observeIdentity(identity);await assert.rejects(early.beforeApp(send),/ready/);assert.throws(early.verifyCompleted);
 const g=gate();await assert.rejects(g.beforeStorage(put),/withheld/);g.observeApp(finalize);
 await assert.rejects(g.beforeStorage({...put,url:put.url.replace(upload,'33333333-3333-4333-8333-333333333333')}),/identity/);
 const changed=gate();await assert.rejects(changed.beforeStorage(put),/withheld/);changed.observeApp(finalize);await changed.beforeStorage(put);changed.observeStorage({...put,status:200});changed.observeApp(finalize);
 changed.observeIdentity(identity);await assert.rejects(changed.beforeApp(send),/withheld/);assert.throws(()=>changed.observeIdentity({...identity,bodySha256:'c'.repeat(64)}));assert.throws(changed.verifyCompleted);
 const failed=gate();await assert.rejects(failed.beforeStorage(put),/withheld/);failed.observeApp(finalize);await failed.beforeStorage(put);assert.throws(()=>failed.observeStorage({...put,status:500}));assert.throws(failed.verifyCompleted);
});
