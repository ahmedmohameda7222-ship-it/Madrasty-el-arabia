import {test} from "node:test";
import assert from "node:assert/strict";
import {rememberVoiceIntent,takeVoiceIntent} from "../../apps/web/src/features/comms/voice-intent";
const actor={accountId:"a",sessionId:"s",persona:"guardian" as const};
test("an explicit mic gesture is consumed once only for its intended actor and thread",()=>{
  rememberVoiceIntent(actor,"thread");
  assert.equal(takeVoiceIntent(actor,"thread"),true);
  assert.equal(takeVoiceIntent(actor,"thread"),false);
  rememberVoiceIntent(actor,"thread");
  assert.equal(takeVoiceIntent({...actor,persona:"teacher"},"thread"),false);
  assert.equal(takeVoiceIntent(actor,"thread"),false);
  rememberVoiceIntent(actor,"thread");
  assert.equal(takeVoiceIntent(actor,"other"),false);
  rememberVoiceIntent(actor,"thread");
  assert.equal(takeVoiceIntent({...actor,sessionId:"other"},"thread"),false);
});
test("a stale explicit microphone gesture never starts a later conversation",()=>{
  const now=Date.now;
  try{
    Date.now=()=>10000;rememberVoiceIntent(actor,"thread");
    Date.now=()=>15001;assert.equal(takeVoiceIntent(actor,"thread"),false);
  }finally{Date.now=now;}
});
