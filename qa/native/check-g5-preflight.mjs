import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";

const baseline="1821d9f47fffa7729badf8465ed875225d442163";
const [candidate,widthText,baseFile,headFile]=process.argv.slice(2);
assert.match(candidate,/^[a-f0-9]{40}$/);
assert.notEqual(candidate,baseline);
assert.ok(["320","390"].includes(widthText));
const width=Number(widthText);
function one(path,sha,trial){
  const raw=readFileSync(path);assert.ok(raw.length>0&&raw.length<=256*1024);
  const x=JSON.parse(raw);
  assert.equal(x.kind,"trace-only-not-qualified"); assert.equal(x.mode,"one-action-preflight");
  assert.equal(x.source,sha); assert.equal(x.trial,trial);
  assert.equal(x.fixture,"g5-v1:140 pupils via authorized native Gradebook");
  assert.equal(x.locale,"de");assert.equal(x.theme,"light");
  assert.equal(x.widthDp,width);
  assert.ok(Number.isInteger(x.heightDp)&&x.heightDp>0);
  assert.ok(Number.isInteger(x.densityDpi)&&x.densityDpi>0);
  assert.ok(Number.isInteger(x.sdk)&&x.sdk>=35);
  assert.equal(x.orientation,1);
  assert.equal(x.fontScale,1);
  assert.match(x.fingerprint,/^[\S]{12,512}$/);
  assert.ok(Number.isFinite(x.refreshHz)&&x.refreshHz>0);
  assert.equal(x.samples.length,1);
  const [s]=x.samples;
  assert.equal(s.warmup,true);assert.equal(s.loaded,140);assert.equal(s.editFocusRetained,true);
  assert.ok(Number.isFinite(s.beforeY)&&Number.isFinite(s.afterY)&&s.afterY<s.beforeY);
  assert.ok(Number.isSafeInteger(s.observedWindowStartNs)&&Number.isSafeInteger(s.observedWindowEndNs)&&
    s.observedWindowStartNs>0&&s.observedWindowEndNs>s.observedWindowStartNs);
  assert.ok(Array.isArray(s.frames)&&s.frames.length>0);
  for(const frame of s.frames){
    assert.ok(Array.isArray(frame)&&frame.length===3&&frame.every(Number.isSafeInteger));
    assert.ok(frame[0]>=s.observedWindowStartNs&&frame[0]<=s.observedWindowEndNs&&frame[1]>0);
    assert.equal(frame[2],0);
  }
  return {x,digest:createHash("sha256").update(raw).digest("hex")};
}
const b=one(baseFile,baseline,"b1"),c=one(headFile,candidate,"c1");
for(const key of ["sdk","fingerprint","widthDp","heightDp","densityDpi","orientation","fontScale","refreshHz","fixture","locale","theme"])
  assert.equal(b.x[key],c.x[key],"incomparable native preflight "+key);
console.log(JSON.stringify({kind:"one-action-preflight-only",width,baselineDigest:b.digest,candidateDigest:c.digest,qualified:false}));
