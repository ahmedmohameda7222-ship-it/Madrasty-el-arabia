import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("W20 derives class follow-up only from already-authorized queue and calendar, without draft content",()=>{
 const c=read("packages/contracts/src/school/oversight.ts"),s=read("apps/web/src/server/school/oversight.ts");
 assert.match(c,/attendanceFollowUp:/);
 assert.match(s,/dashboard_work_queue_items\('unapproved_attendance'/);
 assert.match(s,/target->>'date'/);
 assert.match(s,/app.is_teaching_day/);
 assert.match(s,/app.attendance_open_for_writes/);
 assert.doesNotMatch(s,/app.attendance_row/);
});

test("W20 both clients use a current date-scoped projection for class labels and read-only review",()=>{
 const w=read("apps/web/src/features/school/AdminClassMonitor.tsx"),n=read("apps/android/app/src/main/java/de/madrasty/app/academics/AdminClassMonitorScreen.kt");
 assert.match(w,/oversightCurrent[^\n]+oversightData.date===attendanceDate/);
 assert.match(w,/openFromClassList\(row.classId,oversightData.date\)/);
 assert.match(w,/followUpFirst\?filtered\?\.sort/);
 assert.match(n,/day!=browse.date/);
 assert.match(n,/if\(oversight.current\)oversightData/);
 assert.match(n,/attendanceDate=browse.date.takeIf/);
});
