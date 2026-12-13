import assert from "node:assert/strict";
import test from "node:test";
import {createGradeSaveRetryGate} from "./grade-save-retry-gate.mjs";

const work="12345678-0000-0000-0000-000000000001";
const pupil="12345678-0000-0000-0000-000000000002";
const url="/api/v1/academics/homework/"+work+"/grades/"+pupil;
const exact={method:"PATCH",url};
const make=marks=>createGradeSaveRetryGate({
  readTarget:async()=>work+"/"+pupil,
  expectedPupil:()=>pupil,
  beforeResult:async()=>{marks.push("verified-provider");},
  hold:async()=>{marks.push("hold");},
  retry:async()=>{marks.push("retry");},
});

test("only the chosen pupil's exact PATCH enters an ordered local rejection and one real retry",async()=>{
  const marks=[],gate=make(marks);
  for(const other of [{method:"GET",url}, {...exact,url:url+"?other=1"}, {...exact,url:url.slice(0,-1)+"3"}]){
    await gate.beforeForward(other);
    gate.observeStatus({...other,status:200});
  }
  assert.deepEqual(marks,[]);
  await assert.rejects(gate.beforeForward(exact),/rejected before forwarding/);
  await gate.beforeForward(exact);
  gate.observeStatus({...exact,status:200});
  assert.throws(()=>gate.verifyCompleted(),/before actual successful/);
  await gate.beforeDelivery({...exact,status:200});
  gate.observeDelivery({...exact,status:200},"aborted");
  assert.throws(()=>gate.verifyCompleted(),/before actual successful/);
  gate.observeDelivery({...exact,status:200},"forwarded");
  assert.deepEqual(marks,["hold","retry","verified-provider"]);
  gate.verifyCompleted();
});

test("duplicate or non-authoritative success cannot satisfy the gate",async()=>{
  const gate=make([]);
  await assert.rejects(gate.beforeForward(exact));
  await gate.beforeForward(exact);
  gate.observeStatus({...exact,status:504});
  assert.throws(()=>gate.verifyCompleted(),/authoritative/);
  await assert.rejects(gate.beforeForward(exact),/duplicate/);
  assert.throws(()=>gate.verifyCompleted(),/duplicate/);
});

test("malformed fixture target cannot arm injection or verify an unobserved write",async()=>{
  const gate=createGradeSaveRetryGate({
    readTarget:async()=>work+"/grades/"+pupil,
    hold:async()=>assert.fail("invalid arm held a request"),
    retry:async()=>assert.fail("invalid arm forwarded a retry"),
  });
  await gate.beforeForward(exact);
  gate.observeStatus({...exact,status:200});
  assert.throws(()=>gate.verifyCompleted(),/Expected one/);
});
