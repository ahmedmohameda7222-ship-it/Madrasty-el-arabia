import assert from "node:assert/strict";
import {test} from "node:test";
import {createPublicationRetryGate} from "./publication-retry-gate.mjs";

const draft="adbbe1c8-5698-483b-bdaa-55231b621d90";
const publish={method:"PATCH",url:"/api/v1/events/"+draft};

test("holds the exact first Calendar publish, rejects it before provider, and permits one successful retry",async()=>{
  let release,held;
  const started=new Promise(resolve=>{held=resolve;});
  const gate=createPublicationRetryGate({readTarget:()=>draft,holdBeforeReject:()=>new Promise(resolve=>{release=resolve;held();})});
  for(const request of [{method:"POST",url:"/api/v1/events"},{method:"GET",url:publish.url},{method:"PATCH",url:"/api/v1/account/profile"}]){
    await gate.beforeForward(request);
  }
  const first=gate.beforeForward(publish);
  await started;
  assert.throws(()=>gate.verifyCompleted(),/exactly one rejected/);
  const rejected=assert.rejects(first,/rejected before forwarding/);
  release();
  await rejected;
  await gate.beforeForward(publish);
  gate.observeStatus({...publish,status:200});
  gate.verifyCompleted();
});

test("fails closed for alternate routes, duplicate/early actions and fake or extra provider success",async()=>{
  const newGate=()=>createPublicationRetryGate({readTarget:()=>draft,holdBeforeReject:async()=>{}});
  const wrong=newGate();
  await assert.rejects(wrong.beforeForward({...publish,url:publish.url+"?unrelated=true"}),/target/);
  assert.throws(()=>wrong.verifyCompleted(),/Unexpected/);
  const incomplete=newGate();
  await assert.rejects(incomplete.beforeForward(publish),/rejected before forwarding/);
  await incomplete.beforeForward(publish);
  incomplete.observeStatus({...publish,status:409});
  assert.throws(()=>incomplete.verifyCompleted(),/one authoritative/);
  const duplicate=newGate();
  await assert.rejects(duplicate.beforeForward(publish),/rejected before forwarding/);
  await duplicate.beforeForward(publish);
  duplicate.observeStatus({...publish,status:200});
  duplicate.observeStatus({...publish,status:200});
  assert.throws(()=>duplicate.verifyCompleted(),/one authoritative/);
  await assert.rejects(duplicate.beforeForward(publish),/duplicate/);
});
