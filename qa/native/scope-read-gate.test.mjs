import assert from "node:assert/strict";
import test from "node:test";
import {createScopeReadGate} from "./scope-read-gate.mjs";

test("records only the exact old Teacher response and requires actual terminal delivery after release",async()=>{
  let armed=false,ready=0,release;
  const outcomes=[];
  const wait=new Promise(resolve=>{release=resolve;});
  const gate=createScopeReadGate({armed:async()=>armed,hold:async()=>{ready++;await wait;},recordOutcome:outcome=>outcomes.push(outcome)});
  const teaching={method:"GET",url:"/api/v1/me/teaching",status:200};
  await gate.beforeDelivery(teaching);
  armed=true;
  await gate.beforeDelivery({method:"POST",url:teaching.url,status:200});
  await gate.beforeDelivery({method:"GET",url:"/api/v1/me/children",status:200});
  const pending=gate.beforeDelivery(teaching);
  await Promise.resolve();
  assert.equal(ready,1);
  assert.throws(()=>gate.verifyCompleted(),/properly released/);
  const later={...teaching};
  await gate.beforeDelivery(later);
  gate.observeDelivery(later,"forwarded");
  assert.deepEqual(outcomes,[]);
  release();await pending;
  assert.throws(()=>gate.verifyCompleted(),/No terminal/);
  gate.observeDelivery(teaching,"forwarded");
  assert.equal(gate.verifyCompleted(),"forwarded");
  assert.deepEqual(outcomes,["forwarded"]);
});

test("rejects a denied read and holds no content outside the supported exact path",async()=>{
  let held=false;
  const gate=createScopeReadGate({armed:async()=>true,hold:async()=>{held=true;},recordOutcome:()=>assert.fail()});
  await assert.rejects(gate.beforeDelivery({method:"GET",url:"/api/v1/me/teaching",status:403}),/authorized/);
  assert.equal(held,false);
  assert.throws(()=>gate.verifyCompleted(),/properly released/);
});

test("does not mistake a pre-release client abort for overlapping private-shell coverage",async()=>{
  let release;
  const outcomes=[];
  const wait=new Promise(resolve=>{release=resolve;});
  const read={method:"GET",url:"/api/v1/me/teaching",status:200};
  const gate=createScopeReadGate({armed:async()=>true,hold:()=>wait,recordOutcome:outcome=>outcomes.push(outcome)});
  const pending=gate.beforeDelivery(read);
  await Promise.resolve();
  gate.observeDelivery(read,"aborted");
  release();await pending;
  assert.deepEqual(outcomes,["aborted"]);
  assert.throws(()=>gate.verifyCompleted(),/ended BEFORE release/);
});

test("separately labels an abort that genuinely followed local masking and response release",async()=>{
  const read={method:"GET",url:"/api/v1/me/teaching",status:200};
  const gate=createScopeReadGate({armed:async()=>true,hold:async()=>{},recordOutcome:()=>{}});
  await gate.beforeDelivery(read);
  gate.observeDelivery(read,"aborted");
  assert.equal(gate.verifyCompleted(),"aborted");
});
