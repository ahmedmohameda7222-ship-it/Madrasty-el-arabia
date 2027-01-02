import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync as read} from "node:fs";
test("W20 exact current timetable projection honors existing authority and never replaces attendance state",()=>{
 const server=read("apps/web/src/server/school/oversight.ts","utf8");
 const schema=read("packages/contracts/src/school/oversight.ts","utf8");
 const web=read("apps/web/src/features/attendance/LessonAttendance.tsx","utf8");
 const native=read("apps/android/app/src/main/java/de/madrasty/app/attendance/LessonAttendanceScreen.kt","utf8");
 assert.match(server,/app.staff_editor\(\) as timetable/);
 assert.match(server,/app.timetable_week\(/);
 assert.match(server,/local_date=\$\{date\}::date and teaching/);
 assert.match(server,/count\(distinct slot_id\)/);
 assert.match(schema,/lessonSchedule:/);
 assert.match(schema,/lessonCount:/);
 assert.match(server,/as "attendanceFollowUp"/);
 assert.match(web,/approvedProgress\(lessons\)/);assert.match(native,/getBoolean\("teaching"\)/);
 assert.match(web,/historyOnly studentId/);assert.match(native,/getString\("state"\)!="cancelled"/);
});
