import test from "node:test";
import assert from "node:assert/strict";
import {safeTraceNotices,verifyPacedInput,winscopeVideoClock} from "./g5-presented-capability-host.mjs";

test("Winscope v2 reads true uint32 count; drops duplicate, truncated and unordered timing transport",()=>{
  const header=Buffer.alloc(64),magic=Buffer.from("#VV1NSC0PET1ME2#");
  magic.copy(header,8);
  const x=8+magic.length;
  header.writeUInt32LE(2,x);header.writeUInt32LE(2,x+12);
  header.writeBigUInt64LE(1234567000n,x+16);header.writeBigUInt64LE(1251233000n,x+24);
  assert.deepEqual(winscopeVideoClock(header),[1234567000,1251233000]);
  assert.throws(()=>winscopeVideoClock(Buffer.concat([header,header])));
  assert.throws(()=>winscopeVideoClock(header.subarray(0,55)));
  header.writeBigUInt64LE(1000000000n,x+24);
  assert.throws(()=>winscopeVideoClock(header));
});
test("bounded profiler notices permit exact positive counters only; no full trace text",()=>{
  const good='"kind","n"\n"app_touch_markers",1\n"app_vsync_markers",10\n"app_actual_surface_timeline",8\n"display_actual_compositor_timeline",4\n"critical_trace_loss_notices",0';
  assert.equal(safeTraceNotices(good).display_actual_compositor_timeline,4);
  for(const bad of [good+"\nsecret raw excerpt",good.replace(",10",",1000000"),good.replace("app_vsync_markers","other-process")])assert.throws(()=>safeTraceNotices(bad));
});
test("cannot substitute compressed Compose packet delivery for real paced input",()=>{
  const trial="c1",source="2".repeat(40);
  const sent=[[0,1000,700],...Array.from({length:24},(_,i)=>[2,1000+Math.floor((i+1)*400/24),700-(i+1)*10]),[1,1401,460]];
  const base={mode:"one-paced-acquisition-unqualified",widthDp:390,trial,source,samples:[{index:0,touchSlopPx:12,
    actual:[[1,1000,700],[2,1033,680],[3,1401,460]],sent,
    monotonicBeforeNs:990000000,elapsedNs:1200000000,monotonicAfterNs:990010000}]};
  const receipt=verifyPacedInput(base,{trial,source});assert.equal(receipt.wallMs,401);
  assert.equal(receipt.slopMs,33);assert.ok(receipt.elapsedLatestNs-receipt.elapsedEarliestNs>=1e6);
  for(const change of [x=>x.samples[0].actual[2][1]=1120,x=>x.samples[0].actual[1][2]=696,x=>x.samples[0].monotonicAfterNs+=3e6]){
    const x=structuredClone(base);change(x);assert.throws(()=>verifyPacedInput(x,{trial,source}));
  }
});
