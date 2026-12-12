import assert from "node:assert/strict";
import test from "node:test";
import {assessFramePairs} from "./frame-pair-budget.mjs";

const baseline="1".repeat(40),sha="2".repeat(40);
const env={profile:"dense-roster",platform:"chromium",locale:"de",theme:"light",width:390,height:844,
  os:"isolated GitHub runner",browserVersion:"fixture chromium 158",revisionClass:"production",
  records:142,latencyProfile:"loopback",fixtureShape:"same synthetic roster and row ordering",powerProfile:"default"};
const run=(role,id,latency=30,frameMs=16.67)=>({
  role,id,sha:role==="baseline"?baseline:sha,environment:env,refreshIntervalMs:16.67,
  warmups:3,samples:Array.from({length:20},()=>({
    feedbackMs:latency,frameGapsMs:[16.67,frameMs,16.67],anchorShiftPx:0,focusKept:true,
    addedRequests:0,duplicateReads:0,writes:0,visibleStall:false,
  })),
});
const pair=(n,latency=30,frameMs=16.67)=>({baseline:run("baseline",n+"b"),candidate:run("candidate",n+"c",latency,frameMs)});

test("qualified pairs preserve exact environments, focus, raw sample counts and conservative frame budgets",()=>{
  const result=assessFramePairs([pair("1"),pair("2")],{baseline,candidate:sha});
  assert.equal(result.status,"pass");
  assert.equal(result.pairs[0].candidate.samples,20);
  assert.equal(result.pairs[0].candidate.p95Ms,30);
  assert.equal(result.pairs[0].candidate.missedFrameRatio,0);
  assert.equal(assessFramePairs([pair("1",58),pair("2")],{baseline,candidate:sha}).status,"inconclusive");
  assert.equal(assessFramePairs([pair("1",58),pair("2",58)],{baseline,candidate:sha}).status,"fail");
  assert.equal(assessFramePairs([pair("1",30,34),pair("2",30,34)],{baseline,candidate:sha}).status,"fail");
});
test("candidate target, focus, private anchor and request integrity fail irrespective of paired latency improvement",()=>{
  const p=pair("1",110);
  assert.equal(assessFramePairs([p,pair("2")],{baseline,candidate:sha}).status,"fail");
  const invalid=pair("3");
  invalid.candidate.samples[0].focusKept=false;
  assert.equal(assessFramePairs([invalid,pair("2")],{baseline,candidate:sha}).status,"fail");
  const extra=pair("4");
  extra.candidate.samples[0].writes=1;
  assert.equal(assessFramePairs([extra,pair("2")],{baseline,candidate:sha}).status,"fail");
});
test("partial evidence, duplicate runs and mismatched fixture or refresh cannot generate passing G5 evidence",()=>{
  assert.equal(assessFramePairs([pair("1")],{baseline,candidate:sha}).status,"inconclusive");
  assert.equal(assessFramePairs([pair("1"),pair("1")],{baseline,candidate:sha}).status,"inconclusive");
  const partial=pair("1");
  partial.candidate.samples.pop();
  assert.equal(assessFramePairs([partial,pair("2")],{baseline,candidate:sha}).status,"inconclusive");
  const drift=pair("1");
  drift.candidate.refreshIntervalMs=22;
  assert.equal(assessFramePairs([drift,pair("2")],{baseline,candidate:sha}).status,"inconclusive");
});
