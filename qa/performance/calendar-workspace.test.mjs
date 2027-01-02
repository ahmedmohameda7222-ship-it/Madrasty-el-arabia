import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {resolveCalendarFilters} from "../../apps/web/src/features/school/calendar-model.ts";
const options={schoolDate:"2026-12-10",schoolWide:false,classes:[{id:"visible",canWrite:false}]};

test("calendar defaults to the school-local month and ignores stale or unauthorized filters",()=>{
  assert.deepEqual(resolveCalendarFilters(options,{month:undefined,day:"2026-11-30",classId:"foreign",view:"managed"}),{month:"2026-12",day:undefined,classId:undefined,view:"feed"});
  assert.deepEqual(resolveCalendarFilters(options,{month:"2026-11",day:"2026-11-30",classId:"visible",view:"managed"}),{month:"2026-11",day:"2026-11-30",classId:"visible",view:"feed"});
  assert.equal(resolveCalendarFilters({...options,schoolWide:true},{view:"managed"}).view,"managed");
});
test("calendar workspace reads options, grid and agenda in one actor transaction",()=>{
  const service=readFileSync("apps/web/src/server/comms/schoolPublishing.ts","utf8");
  const workspace=service.slice(service.indexOf("export function readCalendarWorkspace("));
  assert.match(workspace,/withActor\(actor,async/);
  assert.match(workspace,/readPublishingOptions\(tx,actor\.persona==="admin"\)/);
  assert.match(workspace,/actor\.persona==="teacher"\?\{\.\.\.publishing,schoolWide:false,classes:publishing\.classes\.map\(item=>\(\{\.\.\.item,canWrite:false\}\)\)\}/);
  assert.match(service,/readPublishingOptions\(tx:Transaction,includeNotificationPreview=true\)/);
  assert.match(workspace,/readCalendarDays\(tx,/);
  assert.match(workspace,/readPublishingPage\(tx,/);
  assert.equal([...workspace.matchAll(/withActor\(/g)].length,1);
});
