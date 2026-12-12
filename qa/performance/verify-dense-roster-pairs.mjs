import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {assessFramePairs} from "./frame-pair-budget.mjs";

const [directory,baseline,candidate,profile="compact-wheel"]=process.argv.slice(2);
assert.ok(directory&&baseline&&candidate&&(process.argv.length===5||process.argv.length===6));
assert.ok(["compact-wheel","desktop-web","android-web"].includes(profile),"unknown paired Gradebook environment");
const identity=profile==="desktop-web"?["dense-roster-wd",1280,900]:profile==="android-web"?["dense-roster-wa",390,844]:["dense-roster",390,844];
assert.equal(baseline,"1821d9f47fffa7729badf8465ed875225d442163");
assert.match(candidate,/^[a-f0-9]{40}$/);
const load=(pair,role)=>{
  const id=pair+"-"+role;
  const raw=JSON.parse(readFileSync(join(directory,id+".json"),"utf8"));
  assert.equal(raw.phase,"diagnostic-not-paired");
  assert.equal(raw.loaded,140);
  assert.equal(raw.environment.records,140);
  assert.deepEqual([raw.environment.profile,raw.environment.width,raw.environment.height],identity,"wrong exact paired Gradebook environment");
  assert.equal(raw.environment.platform,"chromium");
  assert.ok(raw.samples.every(sample=>sample.frameGapsMs.length===12));
  if(profile==="android-web"){
    assert.match(raw.environment.fixtureShape,/^g5-v2:.*first trusted touchmove to rendered scroll$/);
    assert.ok(raw.samples.every(sample=>Number.isFinite(sample.touchDownToFrameMs)&&sample.touchDownToFrameMs>=sample.feedbackMs),
      "missing raw touch down context or scroll activation timestamp");
  }
  return {...raw,id,role};
};
const pairs=[1,2].map(pair=>({baseline:load(pair,"baseline"),candidate:load(pair,"candidate")}));
const result=assessFramePairs(pairs,{baseline,candidate});
writeFileSync(join(directory,"summary.json"),JSON.stringify({baseline,candidate,protocol:"CR-10 scoped dense roster",profile,...result},null,2)+"\n");
console.log(JSON.stringify({profile:"140-pupil synthetic Gradebook",...result}));
assert.equal(result.status,"pass","The scoped paired comparison needs remediation or more evidence");
