import test from "node:test";
import assert from "node:assert/strict";
import {createReportManualRangeRecoveryGate} from "./report-manual-range-recovery-gate.mjs";
const binding={pupil:"00000000-0000-4000-8000-000000000001",from:"2026-12-30",to:"2026-12-30"};
const endpoint="/api/v1/academics/reports/students/"+binding.pupil+"?from="+binding.from+"&to="+binding.to;
function setup(){const marks=new Set();const gate=createReportManualRangeRecoveryGate({isArmed:async stage=>marks.has(stage)});gate.bind(binding);return {marks,gate};}
test("exact armed manual read receives one synthetic 503 and one explicit real 200",async()=>{
  const {gate,marks}=setup();
  assert.ok(gate.matches("GET",endpoint));assert.ok(!gate.matches("POST",endpoint));assert.ok(!gate.matches("GET",endpoint+"&subjectId=other"));assert.ok(!gate.matches("GET",endpoint.replace(binding.from,"2026-12-29")));
  marks.add("arm");assert.equal(await gate.shouldReject(),true);gate.observeSyntheticDelivery();
  marks.add("retry");assert.equal(await gate.shouldReject(),false);
  gate.observeStatus({method:"GET",url:endpoint,status:200});
  assert.deepEqual(gate.verifyCompleted(),{intercepted503:1,forwarded200:1,forbiddenWrites:0});
});
test("no fault injection before binding or exact UI arm",async()=>{
  const gate=createReportManualRangeRecoveryGate({isArmed:async()=>false});
  assert.equal(gate.matches("GET",endpoint),false);gate.bind(binding);
  await assert.rejects(gate.shouldReject(),/armed/);assert.throws(()=>gate.verifyCompleted());
});
test("a spontaneous retry before visible failure acknowledgement cannot satisfy the gate",async()=>{
  const {gate,marks}=setup();marks.add("arm");assert.equal(await gate.shouldReject(),true);
  await assert.rejects(gate.shouldReject(),/armed/);assert.throws(()=>gate.verifyCompleted());
});
test("third exact request and wrong actor transport cannot satisfy the gate",async()=>{
  const {gate,marks}=setup();marks.add("arm");marks.add("retry");await gate.shouldReject();await gate.shouldReject();
  await assert.rejects(gate.shouldReject(),/duplicate/);assert.throws(()=>gate.verifyCompleted());
  const other=setup().gate;assert.throws(()=>other.rejectTransport(),/actor/);assert.throws(()=>other.verifyCompleted());
});
test("read-only gate rejects every app domain mutation, not authentication cleanup",()=>{
  const {gate}=setup();gate.beforeForward({method:"GET",url:endpoint});gate.beforeForward({method:"POST",url:"/api/v1/auth/sign-out"});
  assert.throws(()=>gate.beforeForward({method:"POST",url:"/api/v1/academics/exams"}),/read-only/);assert.throws(()=>gate.verifyCompleted());
});
test("error or missing real retry status never passes",async()=>{
  const {gate,marks}=setup();marks.add("arm");marks.add("retry");await gate.shouldReject();await gate.shouldReject();
  gate.observeStatus({method:"GET",url:endpoint,status:403});assert.throws(()=>gate.verifyCompleted());
});

test("a synthetic response not actually flushed cannot pass",async()=>{
  const {gate,marks}=setup();marks.add("arm");marks.add("retry");await gate.shouldReject();await gate.shouldReject();
  gate.observeStatus({method:"GET",url:endpoint,status:200});assert.throws(()=>gate.verifyCompleted());
});
