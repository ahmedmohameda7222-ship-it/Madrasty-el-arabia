import assert from "node:assert/strict";
import test from "node:test";
import {createScopeReadGate} from "./scope-read-gate.mjs";

test("captures only one already-authorized teacher read after the isolated test arms",async()=>{
  let armed=false,ready=0,release;
  const wait=new Promise(resolve=>{release=resolve;});
  const gate=createScopeReadGate({armed:async()=>armed,hold:async()=>{ready++;await wait;}});
  const teaching={method:"GET",url:"/api/v1/me/teaching",status:200};
  await gate.beforeDelivery(teaching);
  armed=true;
  await gate.beforeDelivery({method:"POST",url:teaching.url,status:200});
  await gate.beforeDelivery({method:"GET",url:"/api/v1/me/children",status:200});
  const pending=gate.beforeDelivery(teaching);
  await Promise.resolve();
  assert.equal(ready,1);
  assert.throws(()=>gate.verifyCompleted(),/properly released/);
  await gate.beforeDelivery(teaching);
  release();await pending;
  gate.verifyCompleted();
});

test("rejects a denied read and holds no content outside the supported exact path",async()=>{
  let held=false;
  const gate=createScopeReadGate({armed:async()=>true,hold:async()=>{held=true;}});
  await assert.rejects(gate.beforeDelivery({method:"GET",url:"/api/v1/me/teaching",status:403}),/authorized/);
  assert.equal(held,false);
  assert.throws(()=>gate.verifyCompleted(),/properly released/);
});
