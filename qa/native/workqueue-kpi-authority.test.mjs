import test from "node:test";
import assert from "node:assert/strict";
import {createWorkQueueKpiGate,verifyQueueUpdate,workQueueKpiFile} from "./workqueue-kpi-authority.mjs";
const date="2026-12-13";
const before={today:date,asOf:date,queues:[{key:"family_imports",state:"ready",count:0},
  {key:"class_assignments",state:"ready",count:0}]};
const after={...before,queues:[{...before.queues[0],count:1},before.queues[1]]};
const read={method:"GET",url:"/api/v1/school/work-queues",status:200};
const ticket={method:"POST",url:"/api/v1/auth/revocation-ticket"};
test("queue authority rejects unknown zero, incorrect date and extra queue update",()=>{
  verifyQueueUpdate(before,after,date);
  assert.throws(()=>verifyQueueUpdate({...before,queues:[{...before.queues[0],state:"unavailable"},before.queues[1]]},after,date),/baseline zero/);
  assert.throws(()=>verifyQueueUpdate(before,{...after,asOf:"2026-12-12"},date),/total one/);
  assert.throws(()=>verifyQueueUpdate(before,{...after,queues:[after.queues[0],{...before.queues[1],count:1}]},date),/total one/);
  assert.throws(()=>workQueueKpiFile("../unsafe"));
});
async function run({early=false,write=false,missing=false}={}){
  const marks=new Set(["old-ready"]);let tick=0,reads=0,created=0;
  let gate;
  const job="test-only";
  gate=createWorkQueueKpiGate({marker:stage=>marks.has(stage),touch:stage=>{
    marks.add(stage);
    if(stage==="draft-ready"){gate.observeStatus(read);marks.add("refresh-again");}
    if(stage==="refresh-authorized"&&!missing)gate.observeStatus(read);
    if(stage==="unchanged-read")marks.add("finished");
  },pause:()=>{tick+=1000;},clock:()=>tick,connect:async()=>({date,
    read:async()=>{if(early&&reads===0)gate.observeStatus(read);return reads++?after:before;},
    createDraft:async()=>{created++;return job;},status:async id=>({id,state:"mapping"}),
  })});
  gate.arm();gate.beforeForward(ticket);
  if(write)assert.throws(()=>gate.beforeForward({method:"POST",url:"/api/v1/school/family-imports"}));
  gate.observeStatus(read);
  const witness=await gate.coordinate();
  assert.equal(created,1);
  return witness;
}
test("exact initial/change/unchanged observation uses one draft",async()=>assert.deepEqual(await run(),{
  baselineReads:1,changedReads:1,unchangedReads:1,nativeDomainWrites:0,signedTotals:[0,1,1],
}));
test("rejects early read and device writes even with correct final total",async()=>{
  await assert.rejects(run({early:true}),/all three signed phases/);
  await assert.rejects(run({write:true}),/all three signed phases/);
  await assert.rejects(run({missing:true}),/await-unchanged/);
});
