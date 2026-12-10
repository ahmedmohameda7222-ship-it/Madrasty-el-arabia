import test from "node:test";
import assert from "node:assert/strict";
import { assessLatency } from "./acceptance-budget.mjs";

test("nearest-rank P95 requires 20 independent observations",()=>{
  assert.equal(assessLatency(Array(19).fill(10),100).pass,false);
  const values=[...Array(18).fill(10),99,900];
  const result=assessLatency(values,100);
  assert.equal(result.p95,99);
  assert.equal(result.pass,true);
  assert.equal(assessLatency([...Array(18).fill(10),101,900],100).pass,false);
});

test("missing, invalid or failed samples cannot become passing metrics",()=>{
  for(const value of [null,undefined,NaN,Infinity,-1]){
    assert.equal(assessLatency([...Array(19).fill(10),value],100).pass,false);
  }
  assert.equal(assessLatency(Array(20).fill(10),100,1).pass,false);
  assert.throws(()=>assessLatency(Array(20).fill(10),0));
});

test("Guardian More readiness measures the real embedded preferences, not another persona menu",async()=>{
  const {primarySelector}=await import("./navigation-probe.mjs");
  assert.equal(primarySelector("guardian","more"),'.reference-preferences .reference-preference-form select[name="theme"]');
  assert.equal(primarySelector("admin","more"),".more-row");
  assert.equal(primarySelector("teacher","more"),".more-row");
});
