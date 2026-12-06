import assert from "node:assert/strict";
import {test} from "node:test";
import {observedAudit} from "./observed-audit.mjs";
import {routeAuditCases,routeCaseKey,routeCasesForBatch} from "./route-audit-cases.mjs";
const head="a".repeat(40);
function evidence(entry,index=0){
  const {actor,persona,locale,batch}=entry;
  return {file:`routes-${actor}-${persona}-${index}.json`,report:{head,actor,persona,locale,batch,setupComplete:true,discovered:1,pending:[],rows:[{
    role:persona,locale,href:`/${locale}/school/home`,outcome:"observed",status:200,controls:[{scope:"header",kind:"button",label:"Settings",disabled:false}],api:[],
  }]}};
}
test("all fixture principals and both dual-role personas have separate obligations",()=>{
  assert.equal(new Set(routeAuditCases.map(entry=>entry.actor)).size,12);
  assert.equal(routeAuditCases.length,13);
  assert.equal(new Set(routeAuditCases.map(routeCaseKey)).size,13);
  assert.deepEqual(routeAuditCases.filter(entry=>entry.actor==="dual-role").map(entry=>entry.persona).sort(),["guardian","teacher"]);
  const batches=["primary","delegated","teachers","guardians","guardian-two-children"].flatMap(routeCasesForBatch);
  assert.deepEqual(routeCasesForBatch("guardian-two-children").map(routeCaseKey),["guardian-ar:guardian:de"]);
  assert.deepEqual(batches.map(routeCaseKey).sort(),routeAuditCases.map(routeCaseKey).sort());
  assert.throws(()=>routeCasesForBatch("wrong"),/Unknown route audit batch/);
});
test("primary roles alone never close principal coverage and header scope is retained",()=>{
  const principalCases=["primary","guardian-two-children"].flatMap(routeCasesForBatch);
  const result=observedAudit(principalCases.map(evidence),head);
  assert.equal(result.summary.completeCases.length,3);
  assert.equal(result.summary.missingCases.length,10);
  assert.equal(result.summary.principalCoverageComplete,false);
  assert.match(result.tsv,/admin:admin:ar/);
  assert.match(result.tsv,/header: button: Settings/);
});
test("all cases are covered only by distinct complete route reports",()=>{
  const inputs=routeAuditCases.map(evidence);
  assert.equal(observedAudit(inputs,head).summary.principalCoverageComplete,true);
  const incomplete=evidence(routeAuditCases[0]);
  incomplete.report.setupComplete=false;
  incomplete.report.rows=[];incomplete.report.discovered=0;
  const result=observedAudit([incomplete,...inputs.slice(1)],head);
  assert.equal(result.summary.principalCoverageComplete,false);
  assert.deepEqual(result.summary.incompleteCases,[routeCaseKey(routeAuditCases[0])]);
  assert.throws(()=>observedAudit([...inputs,evidence(routeAuditCases[0],99)],head),/Repeated audit case/);
  const forged=evidence({...routeAuditCases[0],actor:"unknown"});
  assert.throws(()=>observedAudit([forged],head),/Unknown audit case/);
});
test("failed or pending routes and mismatched counts do not close a case",()=>{
  const entry=routeAuditCases[0];
  for(const change of [r=>r.rows[0].outcome="failed",r=>{r.pending=["/pending"];r.discovered=2},r=>r.discovered=2,r=>{r.rows.push({...r.rows[0]});r.discovered=2}]){
    const input=evidence(entry);change(input.report);
    assert.equal(observedAudit([input],head).summary.principalCoverageComplete,false);
    assert.deepEqual(observedAudit([input],head).summary.incompleteCases,[routeCaseKey(entry)]);
  }
});
test("historical role-only reports cannot count as principal evidence",()=>{
  const input=evidence(routeAuditCases[0]);delete input.report.actor;
  const result=observedAudit([input],head);
  assert.equal(result.summary.completeCases.length,0);
  assert.equal(result.summary.missingCases.length,13);
});
