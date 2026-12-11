import { execFileSync } from "node:child_process";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { schoolFixtures } from "../fixtures/school";
import { setUpCalendar } from "../fixtures/calendar";
import { fixtureApi } from "../support/api";
import { performanceProduction } from "../support/target";
import { assessLatency } from "./acceptance-budget.mjs";

test("measure protected API paths with synthetic admin, teacher and guardian sessions", {timeout:600_000}, async()=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    const teacher=await school.bearer("teacher","teacher");
    const guardian=await school.bearer("guardian-ar","guardian");
    const cases=[
      {persona:"admin",token:admin,paths:["/school/work-queues","/school/families?limit=20","/finance/invoices?limit=20","/finance/reports/summary","/finance/automatic-billing","/directory?limit=20","/threads/count","/notifications/count"]},
      {persona:"teacher",token:teacher,paths:["/me/teaching","/school/timetable","/attendance/classes","/threads/count","/notifications/count"]},
      {persona:"guardian",token:guardian,paths:["/me/children?limit=20","/school/work-queues","/finance/invoices?limit=20","/threads/count","/notifications/count"]},
    ] as const;
    const strict=performanceProduction&&process.env.QA_PR43_PERFORMANCE==="1";
    const baselineDiagnostic=process.env.QA_PERFORMANCE_BASELINE==="1";
    const selectedPersona=process.env.QA_PERFORMANCE_API_PERSONA;
    assert.ok(!selectedPersona||cases.some(entry=>entry.persona===selectedPersona),"Unknown API persona");
    const selectedCases=cases.filter(entry=>!selectedPersona||entry.persona===selectedPersona);
    const samples=[];
    for(const entry of selectedCases)for(const path of entry.paths)for(let iteration=0;iteration<(strict?20:3);iteration++){
      const started=performance.now();
      const {response}=await fixtureApi(school,path,{token:entry.token,persona:entry.persona});
      const timing=response.headers.get("server-timing")??"";
      assert.match(timing,/app;dur=\d+(\.\d+)?/);
      assert.match(timing,/auth;dur=\d+(\.\d+)?/);
      assert.match(timing,/db_calls;desc="[1-9]\d*"/);
      assert.match(response.headers.get("cache-control")??"",/private, no-store/);
      samples.push({persona:entry.persona,path,iteration,wallMs:Math.round(performance.now()-started),timing});
    }
    const acceptance=strict?selectedCases.flatMap(entry=>entry.paths.map(path=>({
      persona:entry.persona,path,...assessLatency(samples.filter(sample=>sample.persona===entry.persona&&sample.path===path).map(sample=>sample.wallMs),path==="/finance/reports/summary"?1000:300)
    }))):[];
    mkdirSync("qa-artifacts/performance",{recursive:true});
    writeFileSync("qa-artifacts/performance/api-samples.json",JSON.stringify({
      head:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),eventSha:process.env.GITHUB_SHA??null,harnessSha:process.env.QA_PERFORMANCE_HARNESS_SHA??null,environment:performanceProduction?"isolated synthetic QA (Next production, verified TLS)":"isolated synthetic QA (Next dev)",samples,acceptance
    },null,2)+"\n");
    console.log("Collected",samples.length,"protected API samples.");
    for(const result of acceptance)console.log("API P95",JSON.stringify(result));
    if(strict&&!baselineDiagnostic)assert.deepEqual(acceptance.filter(result=>!result.pass),[],"Protected API latency budget exceeded or observations incomplete.");
  }finally{await school.close();}
});
