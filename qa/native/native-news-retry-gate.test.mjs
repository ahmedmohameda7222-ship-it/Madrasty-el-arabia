import assert from "node:assert/strict";
import test from "node:test";
import {createNewsRetryGate} from "./native-news-retry-gate.mjs";
const id="00000000-0000-0000-0000-000000000001";
const ep={method:"PATCH",url:"/api/v1/news/"+id};
const post={method:"POST",url:"/api/v1/news"};
const keySha256="a".repeat(64),bodySha256="b".repeat(64);
const fixture=()=>{const trace=[];return {trace,gate:createNewsRetryGate({
  readTarget:async()=>id,
  verifyDraft:async value=>{assert.equal(value,id);trace.push("draft");},
  verifyPublished:async value=>{assert.equal(value,id);trace.push("published");},
  barrier:async(ready,release)=>trace.push(ready+":"+release),
})};};
test("class News requires one draft, identical explicit retry, pre-delivery authority and terminal flush",async()=>{
  const {gate,trace}=fixture();
  await gate.beforeForward(post);gate.observeStatus({...post,status:201});
  await gate.selectIdentity(ep.url);gate.observeIdentity({keySha256,bodySha256});
  await assert.rejects(gate.beforeForward(ep),/before forwarding/);
  await gate.selectIdentity(ep.url);gate.observeIdentity({keySha256,bodySha256});
  await gate.beforeForward(ep);gate.observeStatus({...ep,status:200});
  await gate.beforeDelivery({...ep,status:200});
  gate.observeDelivery({...ep,status:200},"aborted");
  assert.throws(()=>gate.verify(),/Incomplete/);
  gate.observeDelivery({...ep,status:200},"forwarded");
  gate.verify();
  assert.deepEqual(trace,["draft","held:reject","draft","retry-held:submit","published"]);
});
test("another class News path, changed key/body and duplicate creation fail closed",async()=>{
  const {gate}=fixture();
  await assert.rejects(gate.selectIdentity(ep.url.slice(0,-1)+"2"),/Unexpected/);
  gate.observeIdentity({keySha256,bodySha256});
  assert.throws(()=>gate.observeIdentity({keySha256:"c".repeat(64),bodySha256}),/changed/);
  await gate.beforeForward(post);
  await assert.rejects(gate.beforeForward(post),/Duplicate/);
  assert.throws(()=>gate.verify(),/Incomplete/);
});

test("schoolwide host withholds true committed result until the app observes pending",async()=>{
  const trace=[];
  const gate=createNewsRetryGate({
    readTarget:async()=>id,
    verifyDraft:async value=>{assert.equal(value,id);trace.push("draft");},
    verifyPublished:async value=>{assert.equal(value,id);trace.push("authoritative");},
    holdConfirmed:true,
    barrier:async(ready,release)=>trace.push(ready+":"+release),
  });
  await gate.beforeForward(post);gate.observeStatus({...post,status:201});
  await gate.selectIdentity(ep.url);gate.observeIdentity({keySha256,bodySha256});
  await assert.rejects(gate.beforeForward(ep),/before forwarding/);
  await gate.selectIdentity(ep.url);gate.observeIdentity({keySha256,bodySha256});
  await gate.beforeForward(ep);gate.observeStatus({...ep,status:200});
  await gate.beforeDelivery({...ep,status:200});
  assert.deepEqual(trace,["draft","held:reject","draft","retry-held:submit","authoritative","committed-held:deliver"]);
  assert.throws(()=>gate.verify(),/Incomplete/);
  gate.observeDelivery({...ep,status:200},"forwarded");
  gate.verify();
});
