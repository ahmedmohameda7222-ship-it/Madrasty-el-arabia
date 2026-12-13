import test from "node:test";
import assert from "node:assert/strict";
import {assessNativeG5RawPairs} from "./check-g5-raw-pairs.mjs";

const baseline="1821d9f47fffa7729badf8465ed875225d442163",candidate="2".repeat(40);
function fixtures(c1Miss=false,c2Miss=false){
  return Object.fromEntries(["b1","c1","b2","c2"].map((trial,t)=>[trial,{
    kind:"trace-only-not-qualified",mode:"raw-workload",trial,source:trial.startsWith("b")?baseline:candidate,
    sdk:35,fingerprint:"test/synthetic:35",widthDp:390,heightDp:820,densityDpi:320,orientation:1,fontScale:1,refreshHz:60,
    fixture:"g5-v1:140 pupils via authorized native Gradebook",locale:"de",theme:"light",
    samples:Array.from({length:23},(_,i)=>{
      const start=(t*30+i+1)*1e9,duration=i<3?30e6:trial==="c1"&&c1Miss||trial==="c2"&&c2Miss?21e6:10e6;
      return {warmup:i<3,beforeY:120,afterY:88,observedWindowStartNs:start,observedWindowEndNs:start+401e6,
        loaded:140,editFocusRetained:true,frames:[[start+1,8e6,0,16.7e6],[start+16.7e6,duration,0,16.7e6]]};
    }),
  }]));
}
const run=rows=>assessNativeG5RawPairs({candidate,width:390,read:n=>Buffer.from(JSON.stringify(rows[n]))});
test("four exact known raw runs: warmups are omitted from median, p95 and denominator",()=>{
  const r=run(fixtures());
  assert.equal(r.qualified,false);assert.equal(r.trials.c1.windowFrameDuration.count,40);
  assert.equal(r.trials.c1.windowFrameDuration.p50Ms,9);
  assert.equal(r.trials.c1.windowFrameDuration.p95Ms,10);
  assert.equal(r.trials.c1.applicationWindowDeadlineMissProportion,0);
  assert.equal(r.coverage.inputToVisualFrameLatency,"not-measured");
  assert.equal(r.coverage.compositorPresentationJank,"not-measured");
});
test("different from gate qualification, a repeatable scoped app-window deadline signal is emitted",()=>{
  const mixed=run(fixtures(true,false)),repeated=run(fixtures(true,true));
  assert.equal(mixed.frameDiagnostic,"mixed-app-window-deadline-observation");
  assert.equal(repeated.frameDiagnostic,"repeated-app-window-deadline-regression");
  assert.equal(repeated.pairs[1].frameMissDelta,.5);
  assert.equal(repeated.qualified,false);
});
test("missing raw rows, synthetic metadata mismatches, bad anchors and dropped callbacks cannot produce receipts",()=>{
  for(const corrupt of [
    x=>x.c2.samples.pop(),x=>x.b2.fingerprint="different/isolated",x=>x.b1.source=candidate,
    x=>x.c2.samples[5].frames[0][2]=1,x=>x.c2.samples[9].frames[0][3]=0,
    x=>x.c2.samples[2].warmup=false,x=>x.b2.samples[10].editFocusRetained=false,
    x=>x.c1.samples[1].beforeY+=1.1,x=>x.b2.samples[3].frames.reverse(),
  ]){
    const x=fixtures();corrupt(x);assert.throws(()=>run(x));
  }
});
