// Mutating attendance files require separate disposable provider stacks. All
// academic test files must appear exactly once; an added test cannot silently
// disappear from the hosted gates.
import assert from "node:assert/strict";
import {readdirSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {fileURLToPath,pathToFileURL} from "node:url";
import {resolve} from "node:path";
export const academicDomainShards={
  academics:["admin-supervision","attendance","curriculum","gradebook-next","gradebook-roster-filter","homework-date-status","homework-date-suggestion","homework-priority","lesson-wrap-up","monitor-lesson-schedule-contract","report-default-period","results"],
  "academics-monitor":["admin-class-monitoring"],
  "academics-excuse":["attendance-excuse-note"],
};
export function verifyAcademicDomainCoverage(){
  const expected=readdirSync(fileURLToPath(new URL("../academics/",import.meta.url))).filter(name=>name.endsWith(".test.ts")).sort();
  const actual=Object.values(academicDomainShards).flat().map(name=>`${name}.test.ts`).sort();
  assert.deepEqual(actual,expected,"every academic test file must occur in exactly one isolated shard");
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  verifyAcademicDomainCoverage();
  const suite=process.argv[2];
  assert.ok(Object.hasOwn(academicDomainShards,suite),"exact academic domain shard required");
  const files=academicDomainShards[suite].map(name=>`qa/academics/${name}.test.ts`);
  const result=spawnSync("pnpm",["exec","tsx","--env-file-if-exists=qa/.env.local","--test","--test-concurrency=1",...files],{stdio:"inherit"});
  if(result.error)throw result.error;
  process.exitCode=result.status??1;
}
