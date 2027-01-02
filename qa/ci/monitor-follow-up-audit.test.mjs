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

test("W20 canonical attendance has exact current date, school/class scope and read-only review",()=>{
 const w=read("apps/web/src/features/school/AdminAttendanceReview.tsx"),n=read("apps/android/app/src/main/java/de/madrasty/app/attendance/LessonAttendanceScreen.kt");
 for(const x of ['data.date!==date','readRevision===version','year=${row.yearId}&class=${row.classId}&date=${data.date}','current&&<SchoolLink'])assert.ok(w.includes(x),x);
 for(const x of ['validateNativeLessonDay(model.timetableObject(it),date)','classId==null||it.getString("classId")==classId','if(lesson!=null)','retainConfirmed=true,retainedScope=actor','if(state=="approved")TextButton(enabled=current','it.getString("slotId")==selected&&it.getString("state")=="approved"','authority.getString("state")=="approved"','authority.getString("sheetId")==expectedSheet'])assert.ok(n.includes(x),x);
});
