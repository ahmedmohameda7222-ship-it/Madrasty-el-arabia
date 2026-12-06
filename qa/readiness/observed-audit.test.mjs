import assert from "node:assert/strict";
import {test} from "node:test";
import {observedAudit} from "./observed-audit.mjs";
const head="a".repeat(40);
const report={head,persona:"teacher",locale:"de",pending:["/de/pending"],rows:[{
  role:"teacher",locale:"de",href:"/de/school/attendance",outcome:"observed",status:200,finalUrl:"/de/school/attendance",
  controls:[{kind:"button",label:"Save\tchanges",disabled:false},{kind:"button",label:"Approve",disabled:true}],
  api:[{method:"GET",path:"/api/v1/attendance/classes",status:200}],
},{
  role:"teacher",locale:"de",href:"/de/failed",outcome:"failed",status:500,controls:[],api:[{method:"GET",path:"/api/v1/failed",status:500}]
}]};
test("read-only observations do not imply action execution or API-to-control mapping",()=>{
  const result=observedAudit([{file:"routes-teacher-chromium.json",report}],head);
  assert.equal(result.summary.observedRoutes,1);
  assert.equal(result.summary.failedRoutes,1);
  assert.equal(result.summary.pendingRoutes,1);
  assert.equal(result.summary.controls,2);
  assert.equal(result.summary.apiResponses,2);
  assert.deepEqual(result.summary.missingPrimaryPersonas,["admin","guardian"]);
  const rows=result.tsv.trimEnd().split("\n").map(line=>line.split("\t"));
  assert.equal(rows.length,8);
  assert.ok(rows.every(row=>row.length===11));
  assert.ok(rows.some(row=>row[4]==="button: Save changes"&&row[6]==="NOT MAPPED TO THIS CONTROL"&&row[10]==="OPEN — ACTION UNVERIFIED"));
  assert.ok(rows.some(row=>row[7]==="Rendered disabled; action not executed"));
  assert.ok(rows.some(row=>row[3]==="/de/failed"&&row[9]==="REVIEW REQUIRED"));
  assert.ok(rows.every(row=>row[10]!=="PASS"));
});
test("stale, duplicate and absent route reports fail closed",()=>{
  const input={file:"routes-teacher-chromium.json",report};
  assert.throws(()=>observedAudit([input],"b".repeat(40)),/Stale route evidence/);
  assert.throws(()=>observedAudit([input,input],head),/Repeated route report/);
  assert.throws(()=>observedAudit([],head),/No route evidence/);
});
