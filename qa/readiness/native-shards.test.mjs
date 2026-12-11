import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {parse} from "yaml";
import {nativeJourneys,selectedJourneys,verifyNativeXml,screenshotMinimums} from "../native/native-shards.mjs";
const workflow=parse(readFileSync(".github/workflows/native-reference-parity.yml","utf8"));
const source=readFileSync("apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/AuthenticatedJourneyTest.kt","utf8");
test("all real native methods have their own job at both original widths",()=>{
 const job=workflow.jobs["native-authenticated-journeys"];
 assert.equal(job["timeout-minutes"],5);
 assert.equal(job.strategy["fail-fast"],false);
 assert.deepEqual(job.strategy.matrix.width,[320,390]);
 assert.deepEqual(job.strategy.matrix.journey,nativeJourneys);
 assert.deepEqual([...source.matchAll(/@Test fun (\w+)\(/g)].map(m=>m[1]).sort(),[...nativeJourneys].sort());
 assert.equal(new Set(nativeJourneys).size,20);
 assert.ok(Object.values(screenshotMinimums).reduce((a,b)=>a+b,0)>=85);
 assert.throws(()=>selectedJourneys("unknown"));
 assert.deepEqual(selectedJourneys(nativeJourneys[0]),[nativeJourneys[0]]);
 assert.deepEqual(workflow.jobs["native-authenticated-completeness"].needs,["native-authenticated-journeys","native-private-media"]);
});
test("native XML verification refuses missing, extra, failing or skipped methods",()=>{
 const name=nativeJourneys[0];
 const xml='<testsuites tests="1" failures="0" errors="0" skipped="0"><testsuite><testcase name="'+name+'" classname="de.madrasty.app.qa.AuthenticatedJourneyTest"/></testsuite></testsuites>';
 assert.deepEqual(verifyNativeXml(xml,[name]),[name]);
 for(const bad of [xml.replace('tests="1"','tests="0"'),xml.replace('skipped="0"','skipped="1"'),xml.replace('failures="0"','failures="1"'),xml.replace(name,nativeJourneys[1])])assert.throws(()=>verifyNativeXml(bad,[name]));
});
test("real fixtures never enter the saved Gradle cache",()=>{
 const prep=workflow.jobs["native-compile-cache"];
 const shards=workflow.jobs["native-authenticated-journeys"];
 assert.ok(prep.steps.some(s=>s.uses==="actions/cache/save@v4"));
 assert.ok(prep.steps.some(s=>s.run?.includes("printf '{}'")&&s.run?.includes("native-fixture.json")));
 assert.ok(shards.steps.some(s=>s.uses==="actions/cache/restore@v4"));
 assert.ok(!shards.steps.some(s=>s.uses==="actions/cache/save@v4"||s.uses==="actions/cache@v4"));
});

test("real provider preparation overlaps emulator boot without bypassing test status",()=>{
 for(const path of [".github/workflows/native-reference-parity.yml",".github/workflows/prelaunch-checks.yml"]){
   const job=parse(readFileSync(path,"utf8")).jobs["native-authenticated-journeys"];
   const start=job.steps.findIndex(s=>s.run==="bash qa/native/parallel-auth.sh start");
   const emulator=job.steps.findIndex(s=>s.uses==="reactivecircus/android-emulator-runner@v2");
   assert.ok(start>=0&&emulator>start);
   assert.match(job.steps[emulator].with.script,/parallel-auth\.sh await/);
 }
 const shell=readFileSync("qa/native/parallel-auth.sh","utf8");
 assert.match(shell,/trap finish EXIT/);
 assert.match(shell,/exit "\$code"/);
 assert.match(shell,/start-stack\.ps1 -NativeAuthHttps/);
 const runner=readFileSync("qa/native/run-authenticated.mjs","utf8");
 assert.ok(runner.indexOf('assert.ok(existsSync(emulatorReady)')<runner.indexOf('command("adb",["reverse"'));
});
