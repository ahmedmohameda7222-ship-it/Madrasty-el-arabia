import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const signedVoice=/^\/storage\/v1\/object\/upload\/sign\/madrasty-chat-voice-staging\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.wav\?token=[A-Za-z0-9._%-]+$/i;
const sha=value=>createHash('sha256').update(value).digest('hex');
// Disposable test-only gate. It never gives success to a rejected request,
// writes Storage, manufactures a message or returns a forged progress value.
export function createVoiceUploadSendRetryGate(){
 let thread,upload,authority,identity,clientHash,failed=false;
 let uploadAttempts=0,providerUploads=0,finalizeResponses=0,messageAttempts=0,providerMessages=0;
 function requireProof(state,attachments){if(authority)assert.deepEqual(authority(thread,upload),{state,attachments,uploads:1},'Exact disposable upload/attachment authority differs');}
 function accepted(event){return event.method==='POST'&&event.url===`/api/v1/threads/${thread}/messages`;}
 const reject=message=>{failed=true;throw Error(message);};
 return {
  arm(target,readAuthority){assert.ok(!thread&&uuid.test(target));thread=target;authority=readAuthority;},
  matches(method,url){return !!thread&&accepted({method,url});},
  async beforeStorage(event){
   if(!thread||event.method!=='PUT')return;
   const match=signedVoice.exec(event.url);if(!match)return;
   uploadAttempts++;
   if(uploadAttempts===1){upload=match[1];requireProof('staged',0);throw Error('First signed voice PUT intentionally withheld');}
   if(uploadAttempts!==2||upload!==match[1])reject('Unexpected changed upload identity or additional PUT');
   assert.ok(finalizeResponses===1,'Failed upload must be finalized as missing before retry');
   requireProof('staged',0);
  },
  observeStorage(event){
   if(!thread||event.method!=='PUT'||!signedVoice.test(event.url))return;
   assert.ok(uploadAttempts===2&&signedVoice.exec(event.url)?.[1]===upload&&event.status>=200&&event.status<300);
   providerUploads++;assert.equal(providerUploads,1);
  },
  validate(body){
   assert.ok(body&&uuid.test(body.clientMessageId)&&Array.isArray(body.attachmentIds));
   assert.deepEqual(body.attachmentIds,[upload]);
   assert.ok(body.body===undefined||body.body==='');
   clientHash=sha(body.clientMessageId);
  },
  observeIdentity(current){
   assert.match(current.keySha256,/^[a-f0-9]{64}$/);assert.match(current.bodySha256,/^[a-f0-9]{64}$/);
   if(clientHash)assert.equal(current.keySha256,clientHash,'Message command key and client identity differ');
   if(!identity)identity=current;
   else assert.deepEqual(current,identity,'Send retry changed the exact message command');
  },
  async beforeApp(event){
   if(!thread||!accepted(event))return;
   messageAttempts++;
   if(!identity||providerUploads!==1||finalizeResponses<2)reject('Message must have real ready upload first');
   requireProof('ready',0);
   if(messageAttempts===1)throw Error('First message POST intentionally withheld after actual upload');
   if(messageAttempts!==2)reject('Duplicate or unexpected message POST');
  },
  observeApp(event){
   if(!thread)return;
   if(event.method==='POST'&&event.url===`/api/v1/threads/${thread}/uploads/${upload}`){assert.equal(event.status,200);finalizeResponses++;}
   if(accepted(event)){assert.equal(messageAttempts,2);assert.equal(event.status,201);providerMessages++;assert.equal(providerMessages,1);}
  },
  verifyCompleted(){
   assert.ok(!failed&&uploadAttempts===2&&providerUploads===1&&finalizeResponses===2&&messageAttempts===2&&providerMessages===1);
   requireProof('ready',1);
   return {uploadAttempts,providerUploads,finalizeResponses,messageAttempts,providerMessages,exactRetry:true};
  },
 };
}
