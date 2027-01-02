import assert from "node:assert/strict";
import {test} from "node:test";
import {createPublicationRetryGate} from "./publication-retry-gate.mjs";

const classroom="adbbe1c8-5698-483b-bdaa-55231b621d90";
const publish={method:"POST",url:"/api/v1/events/publish"};
const command={content:{audience:{kind:"class",classId:classroom},sourceLocale:"de",copy:{de:{title:"Native QA Elternabend "+classroom.slice(0,8),body:"Synthetische Veranstaltung für die berechtigte Klasse."}},timing:{start:{date:"2027-01-02"}}}};
const identity={keySha256:"a".repeat(64),bodySha256:"b".repeat(64)};
async function prepare(gate){await gate.selectIdentity();gate.validate(command);gate.observeIdentity(identity);return gate;}

test("holds the exact first Calendar publish, rejects it before provider, and permits one successful retry",async()=>{
  let release,held;
  const started=new Promise(resolve=>{held=resolve;});
  const gate=await prepare(createPublicationRetryGate({readTarget:()=>classroom,holdBeforeReject:()=>new Promise(resolve=>{release=resolve;held();})}));
  for(const request of [{method:"GET",url:publish.url},{method:"PATCH",url:"/api/v1/account/profile"}]){
    await gate.beforeForward(request);
  }
  const first=gate.beforeForward(publish);
  await started;
  assert.throws(()=>gate.verifyCompleted(),/exactly one rejected/);
  const rejected=assert.rejects(first,/rejected before forwarding/);
  release();
  await rejected;
  await gate.beforeForward(publish);
  gate.observeStatus({...publish,status:201});
  gate.verifyCompleted();
});

test("fails closed for alternate routes, duplicate/early actions and fake or extra provider success",async()=>{
  const newGate=()=>prepare(createPublicationRetryGate({readTarget:()=>classroom,holdBeforeReject:async()=>{}}));
  const wrong=await newGate();
  await assert.rejects(wrong.beforeForward({...publish,url:publish.url+"?unrelated=true"}),/target/);
  assert.throws(()=>wrong.verifyCompleted(),/Unexpected/);
  const incomplete=await newGate();
  await assert.rejects(incomplete.beforeForward(publish),/rejected before forwarding/);
  await incomplete.beforeForward(publish);
  incomplete.observeStatus({...publish,status:409});
  assert.throws(()=>incomplete.verifyCompleted(),/one authoritative/);
  const duplicate=await newGate();
  await assert.rejects(duplicate.beforeForward(publish),/rejected before forwarding/);
  await duplicate.beforeForward(publish);
  duplicate.observeStatus({...publish,status:201});
  duplicate.observeStatus({...publish,status:201});
  assert.throws(()=>duplicate.verifyCompleted(),/one authoritative/);
  await assert.rejects(duplicate.beforeForward(publish),/duplicate/);
});

test("rejects private staging, wrong class or changed command identity",async()=>{
  const make=()=>createPublicationRetryGate({readTarget:()=>classroom,holdBeforeReject:async()=>{}});
  const bad=make();await bad.selectIdentity();
  assert.throws(()=>bad.validate({...command,target:{id:classroom,revision:1}}),/content/);
  const staged=await prepare(make());
  await assert.rejects(staged.beforeForward({method:"POST",url:"/api/v1/events"}),/target/);
  const changed=await prepare(make());
  assert.throws(()=>changed.observeIdentity({...identity,bodySha256:"c".repeat(64)}),/changed/);
});
