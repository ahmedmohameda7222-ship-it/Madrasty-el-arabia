import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";

const baseline="1821d9f47fffa7729badf8465ed875225d442163";
const trials=["b1","c1","b2","c2"];
const environment=["sdk","fingerprint","widthDp","heightDp","densityDpi","orientation","fontScale","refreshHz","fixture","locale","theme"];
const number=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
const safeInt=(n,min=1)=>Number.isSafeInteger(n)&&n>=min;
const ordered=xs=>[...xs].sort((a,b)=>a-b);
function stats(xs){
  const sorted=ordered(xs),mid=sorted.length/2,rank=p=>sorted[Math.ceil(p*sorted.length)-1];
  return {count:sorted.length,minMs:sorted[0],p50Ms:sorted.length%2===0?(sorted[mid-1]+sorted[mid])/2:rank(.5),
    p95Ms:rank(.95),maxMs:sorted.at(-1)};
}

export function assessNativeG5RawPairs({candidate,width,read}){
  assert.match(candidate,/^[a-f0-9]{40}$/);assert.notEqual(candidate,baseline);
  assert.ok([320,390].includes(width));
  const output={},traceDigests={};
  let reference;
  for(const name of trials){
    const raw=read(name);assert.ok(Buffer.isBuffer(raw)&&raw.length>0&&raw.length<=256*1024);
    traceDigests[name]=createHash("sha256").update(raw).digest("hex");
    const trace=JSON.parse(raw.toString("utf8"));
    assert.deepEqual(Object.keys(trace).sort(),[...environment,"kind","mode","source","trial","samples"].sort());
    assert.equal(trace.kind,"trace-only-not-qualified");assert.equal(trace.mode,"raw-workload");
    assert.equal(trace.source,name.startsWith("b")?baseline:candidate);assert.equal(trace.trial,name);
    assert.deepEqual([trace.fixture,trace.locale,trace.theme,trace.widthDp,trace.orientation,trace.fontScale,trace.sdk,trace.densityDpi],
      ["g5-v1:140 pupils via authorized native Gradebook","de","light",width,1,1,35,320]);
    assert.match(trace.fingerprint,/^[\S]{12,512}$/);
    assert.ok(number(trace.refreshHz,50,144)&&safeInt(trace.heightDp,400)&&trace.heightDp<1000);
    if(!reference)reference=trace;
    for(const key of environment)assert.equal(trace[key],reference[key],"Different emulator/fixture setting: "+key);
    assert.equal(trace.samples.length,23,"Require 3 discarded warmups and exactly 20 measured real actions");
    const durations=[],vsyncGaps=[],counts=[];
    let priorSampleEnd=0,lastVsync=0,appMisses=0,resetDelta=0,persistedY;
    for(const [index,sample] of trace.samples.entries()){
      assert.deepEqual(Object.keys(sample).sort(),
        ["warmup","beforeY","afterY","frames","observedWindowStartNs","observedWindowEndNs","editFocusRetained","loaded"].sort());
      const {beforeY,afterY,observedWindowStartNs:start,observedWindowEndNs:end,frames}=sample;
      assert.deepEqual([sample.warmup,sample.editFocusRetained,sample.loaded],[index<3,true,140]);
      assert.ok(number(beforeY,-2048,2048)&&number(afterY,-4096,2048)&&afterY<beforeY,"Actual directed long roster scroll missing");
      if(persistedY===undefined)persistedY=beforeY;
      resetDelta=Math.max(resetDelta,Math.abs(beforeY-persistedY));
      assert.ok(resetDelta<=1,"Focused anchor failed to repeat at its pre-action start (not intentional swipe delta)");
      assert.ok(safeInt(start)&&safeInt(end)&&start>priorSampleEnd&&end>start,"Unordered or overlapping real action windows");
      priorSampleEnd=end;
      assert.ok(Array.isArray(frames)&&frames.length>=2&&frames.length<=300,"Unobservable or unbounded window frame evidence");
      let previousVsync;
      if(index>=3)counts.push(frames.length);
      for(const row of frames){
        assert.ok(Array.isArray(row)&&row.length===4&&row.every(x=>safeInt(x,0)));
        const [at,total,drops,deadline]=row;
        assert.ok(at>=start&&at<=end&&at>lastVsync&&total>0&&deadline>0&&drops===0,
          "Frame callback capture is missing, unordered or not comparable");
        lastVsync=at;
        if(index>=3){
          durations.push(total/1e6);
          if(previousVsync!==undefined)vsyncGaps.push((at-previousVsync)/1e6);
          if(total>deadline)appMisses++;
        }
        previousVsync=at;
      }
    }
    output[name]={warmups:3,measured:20,windowFrameDuration:stats(durations),intendedVsyncGapWithinSamples:stats(vsyncGaps),
      applicationWindowDeadlineMisses:appMisses,applicationWindowDeadlineMissProportion:appMisses/durations.length,
      minReportedWindowFramesPerMeasuredAction:Math.min(...counts),maxResetAnchorDeltaPx:resetDelta,allEditFocusRetained:true};
  }
  assert.equal(new Set(Object.values(traceDigests)).size,4,"Duplicate raw artifacts cannot be independent trials");
  const pairs=[1,2].map(n=>{
    const b=output["b"+n],c=output["c"+n];
    const frameMissDelta=c.applicationWindowDeadlineMissProportion-b.applicationWindowDeadlineMissProportion;
    return {pair:n,frameMissDelta,appWindowDeadlineRegression:frameMissDelta>.02,
      frameDurationP95DeltaMs:c.windowFrameDuration.p95Ms-b.windowFrameDuration.p95Ms};
  });
  const regressions=pairs.filter(pair=>pair.appWindowDeadlineRegression).length;
  return {kind:"same-emulator-raw-gradebook-pairs",width,environment: Object.fromEntries(environment.map(key=>[key,reference[key]])),
    refreshIntervalMs:1000/reference.refreshHz,traceDigests,trials:output,pairs,
    frameDiagnostic:regressions===2?"repeated-app-window-deadline-regression":regressions===1?"mixed-app-window-deadline-observation":"no-repeated-app-window-deadline-regression-observed",
    coverage:{inputToVisualFrameLatency:"not-measured",pressFeedbackP95:"not-measured",compositorPresentationJank:"not-measured",
      screenReaderFocus:"not-measured",representativeFieldInp:"not-measured",physicalDevice:"not-measured",
      providerTraffic:"separate signed host scoped roster-read/no-domain-write guard, not per-action all-request instrumentation"},
    qualified:false};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const [candidate,width,out]=process.argv.slice(2);
  assert.ok(out);const receipt=assessNativeG5RawPairs({candidate,width:Number(width),read:name=>readFileSync(join(out,name+".json"))});
  console.log(JSON.stringify(receipt));
}
