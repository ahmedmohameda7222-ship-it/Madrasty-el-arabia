import assert from "node:assert/strict";
import {test} from "node:test";
import {createContactTextRetryGate} from "./contact-text-retry-gate.mjs";

const thread="adbbe1c8-5698-483b-bdaa-55231b621d90";
const message="bdbbe1c8-5698-483b-bdaa-55231b621d91";
const send={method:"POST",url:`/api/v1/threads/${thread}/messages`};
const react={method:"PUT",url:send.url+"/"+message+"/reaction"};
const make=overrides=>createContactTextRetryGate({
  thread:()=>thread,holdFirst:async()=>{},holdRetry:async()=>{},reactionTarget:()=>message,...overrides,
});

test("holds and rejects the first exact Native text send, accepts one retry and targets one reaction",async()=>{
  let releaseFirst,releaseSecond;
  const gate=make({holdFirst:()=>new Promise(resolve=>{releaseFirst=resolve;}),
    holdRetry:()=>new Promise(resolve=>{releaseSecond=resolve;})});
  await gate.beforeForward({...send,method:"GET"});
  await gate.beforeForward({...send,url:"/api/v1/threads/not-the-exact-thread/messages"});
  const first=assert.rejects(gate.beforeForward(send),/rejected before forwarding/);
  assert.throws(()=>gate.verifyCompleted(),/Missing/);
  releaseFirst();
  await first;
  const second=gate.beforeForward(send);
  assert.throws(()=>gate.verifyCompleted(),/Missing/);
  releaseSecond();
  await second;
  gate.observeStatus({...send,status:201});
  await gate.beforeForward(react);
  gate.observeStatus({...react,status:200});
  gate.verifyCompleted();
});

test("rejects duplicate text send, different message reaction, and failed/duplicate upstream outcomes",async()=>{
  const sendPair=async gate=>{
    await assert.rejects(gate.beforeForward(send),/rejected before forwarding/);
    await gate.beforeForward(send);
    gate.observeStatus({...send,status:201});
  };
  const wrong=make();
  await sendPair(wrong);
  await assert.rejects(wrong.beforeForward({...react,url:send.url+"/"+thread+"/reaction"}),/reaction target/);
  assert.throws(()=>wrong.verifyCompleted(),/Unexpected/);
  const duplicate=make();
  await sendPair(duplicate);
  await assert.rejects(duplicate.beforeForward(send),/duplicate/);
  assert.throws(()=>duplicate.verifyCompleted(),/Unexpected/);
  const provider=make();
  await sendPair(provider);
  await provider.beforeForward(react);
  provider.observeStatus({...react,status:422});
  assert.throws(()=>provider.verifyCompleted(),/reaction result/);
  provider.observeStatus({...send,status:201});
  assert.throws(()=>provider.verifyCompleted(),/text send result/);
});
