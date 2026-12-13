import test from "node:test";
import assert from "node:assert/strict";
import {createPositiveWorkQueueRasterGate,inspectRasterReceipt} from "./workqueue-kpi-raster-authority.mjs";
const date="2026-12-13";
const model=count=>({today:date,asOf:date,queues:[{key:"family_imports",state:"ready",count},{key:"class_assignments",state:"ready",count:0}]});
const read={method:"GET",url:"/api/v1/school/work-queues",status:200};
test("supports a distinct signed initial job, later real changed response and unchanged original job",async()=>{
  let count=0,time=0;
  const marks=new Set(["sampler-ready"]);
  const gate=createPositiveWorkQueueRasterGate({
    marker:stage=>marks.has(stage),touch:async stage=>{
      marks.add(stage);
      gate.observeStatus(read);await gate.beforeDelivery(read);gate.observeCompletedDelivery(read,"forwarded");
      marks.add("finished");
    },pause:()=>{time+=1000;},clock:()=>time,
    connect:async()=>({date,read:async()=>model(count),createDraft:async()=>"draft-"+(++count),status:async id=>({id,state:"uploaded"})}),
  });
  await gate.prepare();
  gate.beforeForward({method:"POST",url:"/api/v1/auth/revocation-ticket"});
  gate.observeStatus(read);
  assert.deepEqual(await gate.coordinate(),{deviceOldReads:1,deviceChangedReads:1,deviceDeliveredReads:1,nativeDomainWrites:0,signedTotals:[1,2]});
  assert.equal(count,2);
});
test("no-decoration cannot claim elapsed or sparse acquisition",()=>{
  const base={outcome:"red-no-decoration",acquisition:"pixelcopy-window-digit",activeSamples:14,intermediate:0,elapsedMs:null,maxGapMs:38};
  assert.equal(inspectRasterReceipt(base),base);
  assert.throws(()=>inspectRasterReceipt({...base,elapsedMs:0}));
  assert.throws(()=>inspectRasterReceipt({...base,maxGapMs:51}));
  assert.throws(()=>inspectRasterReceipt({...base,activeSamples:5}));
  assert.throws(()=>inspectRasterReceipt({...base,ink:[1,2]}));
});
test("inconclusive accepts an empty acquisition but cannot be called successful motion",()=>{
  assert.doesNotThrow(()=>inspectRasterReceipt({outcome:"inconclusive",acquisition:"pixelcopy-window-digit",
    activeSamples:0,intermediate:0,elapsedMs:null,maxGapMs:null}));
  assert.throws(()=>inspectRasterReceipt({outcome:"observed-decoration",acquisition:"pixelcopy-window-digit",
    activeSamples:0,intermediate:0,elapsedMs:null,maxGapMs:null}));
});
