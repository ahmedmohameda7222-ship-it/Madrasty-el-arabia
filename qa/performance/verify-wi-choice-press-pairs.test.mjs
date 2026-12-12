import assert from "node:assert/strict";
import {mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {verifyWiChoicePairs,verifyWiChoicePressRun} from "./verify-wi-choice-press-pairs.mjs";

const baseline="1821d9f47fffa7729badf8465ed875225d442163",candidate="a".repeat(40);
const raw=(sha=baseline,overrides={})=>({
  phase:"diagnostic-not-paired",sha,loaded:2,warmups:3,refreshIntervalMs:16.7,reportedTouchPoints:0,
  samples:Array.from({length:20},()=>({
    trustedTouch:true,trustedClick:true,sameDocument:true,feedbackMs:17,clickToVisibleMs:16,
    frameGapsMs:Array(12).fill(16.7),focusKept:true,visibleStall:false,anchorShiftPx:0,addedRequests:0,duplicateReads:0,writes:0,...overrides,
  })),
  environment:{profile:"wi-guardian-child-choice-trusted-press",platform:"webkit",locale:"ar",theme:"light",width:390,height:844,
    os:"Linux test fixture",browserVersion:"exact browser fixture",revisionClass:"production",records:2,latencyProfile:"loopback",
    fixtureShape:"wi-v1: two real authorized guardian children; trusted touchstart to first visible overlay frame; exact same scope and document",
    powerProfile:"default runner"},
});
test("rejects synthetic touch, a 19-sample run, missing visible timing and wrong profile",()=>{
  assert.equal(verifyWiChoicePressRun(raw()).samples.length,20);
  assert.throws(()=>verifyWiChoicePressRun(raw(baseline,{trustedTouch:false})),/trusted native-browser input/);
  assert.throws(()=>verifyWiChoicePressRun({...raw(),reportedTouchPoints:undefined}),/browser-reported hardware capability/);
  assert.throws(()=>verifyWiChoicePressRun({...raw(),samples:raw().samples.slice(0,19)}),/every measured sample/);
  assert.throws(()=>verifyWiChoicePressRun(raw(baseline,{clickToVisibleMs:18})),/trusted native-browser input/);
  const wrong=raw();
  wrong.environment.platform="chromium";
  assert.throws(()=>verifyWiChoicePressRun(wrong),/exact WI/);
});
test("two full exact pairs pass; persistent p95 misses and unsupported focus cannot be hidden",()=>{
  const directory=mkdtempSync(join(tmpdir(),"wi-choice-fixture-"));
  function write(run,role,options){
    writeFileSync(join(directory,run+"-"+role+".json"),JSON.stringify(raw(role==="baseline"?baseline:candidate,options)));
  }
  try{
    for(const run of [1,2]){
      write(run,"baseline");write(run,"candidate");
    }
    assert.equal(verifyWiChoicePairs(directory,baseline,candidate).status,"pass");
    write(1,"candidate",{focusKept:false});
    assert.equal(verifyWiChoicePairs(directory,baseline,candidate).status,"fail");
    for(const run of [1,2])write(run,"candidate",{feedbackMs:110});
    assert.equal(verifyWiChoicePairs(directory,baseline,candidate).status,"fail");
  }finally{rmSync(directory,{recursive:true,force:true});}
});
