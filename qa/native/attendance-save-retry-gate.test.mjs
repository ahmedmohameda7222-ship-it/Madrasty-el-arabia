import assert from "node:assert/strict";
import test from "node:test";
import {createAttendanceSaveRetryGate} from "./attendance-save-retry-gate.mjs";

const sheetId="00000000-0000-0000-0000-000000000001";
const rowId="00000000-0000-0000-0000-000000000002";
const other="00000000-0000-0000-0000-000000000003";
const ep={method:"PATCH",url:"/api/v1/attendance/sheets/"+sheetId+"/rows"};
const identity={keySha256:"a".repeat(64),bodySha256:"b".repeat(64)};
const fixture=()=>{const trace=[],marks=new Set(["armed"]);return {trace,marks,gate:createAttendanceSaveRetryGate({
  binding:()=>({sheetId,rowId,revision:0}),marked:async mark=>marks.has(mark),
  barrier:async(ready,release)=>trace.push(ready+":"+release),
  unchanged:async()=>trace.push("unchanged"),committed:async()=>trace.push("committed"),
})};};

test("actual queued Attendance recovery allows one explicit retained attempt and verified flush only",async()=>{
  const {gate,trace,marks}=fixture();
  assert.ok(gate.matches(ep.method,ep.url));
  gate.validate({edits:[{rowId,revision:0,status:"present"}]});
  gate.observeIdentity(identity);
  await assert.rejects(gate.beforeForward(ep),/before forwarding/);
  marks.add("explicit-retry");
  gate.observeIdentity(identity);
  await gate.beforeForward(ep);
  gate.observeStatus({...ep,status:200});
  await gate.beforeDelivery({...ep,status:200});
  assert.deepEqual(trace,["unchanged","held:reject","unchanged","committed","committed-held:deliver"]);
  assert.throws(()=>gate.verify());
  gate.observeCompletedDelivery({...ep,status:200},"forwarded");
  gate.verify();
});
test("different row or transport, collateral and unarmed second attempts cannot prove acceptance",async()=>{
  const {gate}=fixture();
  assert.throws(()=>gate.validate({edits:[{rowId:other,revision:0,status:"present"}]}),/owner/);
  gate.observeIdentity(identity);
  assert.throws(()=>gate.observeIdentity({...identity,keySha256:"c".repeat(64)}),/changed/);
  await assert.rejects(gate.beforeForward(ep),/before forwarding/);
  await assert.rejects(gate.beforeForward(ep),/Unarmed/);
  await assert.rejects(gate.beforeForward({...ep,url:ep.url.replace("/rows","/approve")}),/Unexpected/);
  assert.throws(()=>gate.verify());
});
