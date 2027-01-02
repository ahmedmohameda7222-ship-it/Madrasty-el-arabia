import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("single attendance target remains scoped and rechecked",()=>{
 const server=read("apps/web/src/server/school/work-queues.ts");
 assert.match(server,/key==="unapproved_attendance"&&count===1/);
 assert.match(server,/app\.has_capability\('attendance\.supervise'\) and app\.has_capability\('academics\.supervise'\)/);
 assert.match(server,/select target from .* order by id limit 2/);
 assert.match(server,/rows\.length!==1\)return undefined/);
});
test("both clients open only current confirmed exact attendance target with queue fallback",()=>{
 const web=read("apps/web/src/features/school/WorkQueues.tsx");
 const native=read("apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt");
 const scope=read("apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt");
 assert.match(web,/row\.state==="ready"&&row\.count===1&&row\.key==="unapproved_attendance"\?row\.singleAttendance/);
 assert.match(web,/target\.date<=row\.filters\.asOf/);
 assert.match(native,/singleAttendanceTarget\(row,asOf\)/);
 assert.match(native,/else open\(selection\)/);
 assert.match(scope,/openSingleAttendance=if\(rights\.attendance&&rights\.academic\)/);
});

test("signed attendance routing authority is published before unrelated reads and unresolved singleton never silently opens queue",()=>{
 const home=read("apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt");
 const workspace=read("apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt");
 const access=workspace.indexOf("val access=loadAccountSurface({menuRetry++}){model.workspaceAccess()}");
 const publish=workspace.indexOf("capabilities=(access as? AsyncState.Ready)?.content",access);
 const settled=workspace.indexOf("capabilitiesSettled=access is AsyncState.Ready||access is AsyncState.Forbidden",access);
 const reports=workspace.indexOf("val reports=loadAccountSurface",access);
 const stops=workspace.indexOf("val stops=loadAccountSurface",access);
 assert.ok(access>=0&&publish>access&&settled>publish&&reports>settled&&stops>reports);
 assert.match(home,/enabled=ready&&\(target==null\|\|singleAttendanceRoutingReady\)/);
 assert.match(home,/if\(target==null\|\|attendanceRouteReady\)/);
 assert.match(home,/enabled=ready&&!awaitingAttendanceAccess/);
 assert.match(home,/\(attendance==null\|\|attendanceRouteReady\)/);
});
