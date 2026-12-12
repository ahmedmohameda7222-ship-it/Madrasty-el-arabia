import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {assessFramePairs} from "./frame-pair-budget.mjs";

const exactBase="1821d9f47fffa7729badf8465ed875225d442163";
const expectedFixture="wi-v1: two real authorized guardian children; trusted touchstart to first visible overlay frame; exact same scope and document";
export function verifyWiChoicePressRun(raw){
  assert.equal(raw.phase,"diagnostic-not-paired");
  assert.equal(raw.loaded,2,"both actual authorized choices must have rendered");
  assert.equal(raw.warmups,3,"exact discarded warmup count");
  assert.ok(Number.isInteger(raw.reportedTouchPoints)&&raw.reportedTouchPoints>=0,"missing browser-reported hardware capability");
  assert.deepEqual([raw.environment.profile,raw.environment.platform,raw.environment.locale,raw.environment.theme,
    raw.environment.width,raw.environment.height,raw.environment.records,raw.environment.fixtureShape],
  ["wi-guardian-child-choice-trusted-press","webkit","ar","light",390,844,2,expectedFixture],"exact WI trusted app profile");
  assert.equal(raw.samples.length,20,"retain every measured sample");
  assert.ok(raw.samples.every(s=>s.trustedClick===true&&s.trustedTouch===true&&s.sameDocument===true&&
    s.frameGapsMs.length===12&&Number.isFinite(s.clickToVisibleMs)&&s.clickToVisibleMs>=0&&s.clickToVisibleMs<=s.feedbackMs),
  "trusted native-browser input, first actual visible frame and same document are required");
  return raw;
}
export function verifyWiChoicePairs(directory,baseline,candidate){
  assert.equal(baseline,exactBase,"approved comparison baseline is immutable");
  assert.match(candidate,/^[a-f0-9]{40}$/);
  const read=(pair,role)=>{
    const id=pair+"-"+role;
    const raw=verifyWiChoicePressRun(JSON.parse(readFileSync(join(directory,id+".json"),"utf8")));
    assert.equal(raw.sha,role==="baseline"?baseline:candidate,"mismatched measured app revision");
    return {...raw,id,role};
  };
  const pairs=[1,2].map(pair=>({baseline:read(pair,"baseline"),candidate:read(pair,"candidate")}));
  assert.equal(new Set(pairs.flatMap(pair=>[pair.baseline.reportedTouchPoints,pair.candidate.reportedTouchPoints])).size,1,
    "mismatched browser-reported touch capability");
  return assessFramePairs(pairs,{baseline,candidate});
}
if(import.meta.url===pathToFileURL(process.argv[1]??"").href){
  const [directory,baseline,candidate]=process.argv.slice(2);
  assert.ok(directory&&baseline&&candidate&&process.argv.length===5);
  const result=verifyWiChoicePairs(directory,baseline,candidate);
  writeFileSync(join(directory,"summary.json"),JSON.stringify({
    baseline,candidate,protocol:"CR-10 WI authorized child-choice local press",...result,
  },null,2)+"\n");
  console.log(JSON.stringify({profile:"WI actual Guardian child choice, trusted touchstart to visible frame",...result}));
  assert.equal(result.status,"pass","The scoped paired comparison needs remediation or more evidence");
}
