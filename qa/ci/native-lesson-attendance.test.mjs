import {readFileSync as read} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";
const base="apps/android/app/src/main/java/de/madrasty/app";
test("lesson attendance routes use authoritative slot and date, not daily class ownership",()=>{
 const nav=read(base+"/identity/SchoolWorkspace.kt","utf8");
 const timetable=read(base+"/school/TimetableScreen.kt","utf8");
 assert.match(nav,/attendanceSlot/);
 assert.match(timetable,/teacher&&openLesson!=null&&row.getBoolean\("teaching"\)/);
 assert.match(timetable,/openLesson\?\.invoke\(id,date\)/);
 assert.match(nav,/state\.open\(WorkspacePage\.Unterricht\(slot,date\)\)/);
 assert.match(nav,/TeacherLessonAttendanceDetail\(model,page\.slotId,page\.date,state::back\)/);
 assert.match(nav,/TeacherLessonAttendanceEntry/);
 assert.match(nav,/SupervisorLessonAttendanceEntry/);
});
test("parent history and excuse switch only on authoritative active gate",()=>{
 const nav=read(base+"/identity/SchoolWorkspace.kt","utf8");
 assert.match(nav,/GuardianLessonHistoryEntry/);
 assert.match(nav,/GuardianLessonExcuseEntry/);
 const source=read(base+"/attendance/LessonAttendanceScreen.kt","utf8")+read(base+"/attendance/GuardianLessonAttendance.kt","utf8");
 assert.match(source,/lesson-day/);
 assert.match(source,/lesson-excuses/);
 assert.match(source,/attendance\/lessons/);
 assert.match(source,/existing\.getBoolean\("active"\)/);
 assert.match(source,/confirmed!=null/);
 assert.match(source,/pending_excuse/);
 assert.match(source,/confirmed_arrival/);
 assert.match(source,/nextCursor/);
 assert.match(source,/lesson-attendance/);
});

test("legacy staff archive disables all correction and cancellation authority after cutover",()=>{
 const history=read(base+"/attendance/AttendanceHistoryScreen.kt","utf8");
 assert.match(history,/val canCorrect=!legacyReadOnly&&/);
 assert.match(history,/val canCancel=!legacyReadOnly&&/);
});

test("guardian notification row identity is forwarded and never falls back to another record",()=>{
 const nav=read(base+"/identity/SchoolWorkspace.kt","utf8");
 const history=read(base+"/attendance/GuardianLessonAttendance.kt","utf8");
 assert.match(nav,/GuardianLessonHistoryEntry\(model,page.child,page.rowId/);
 assert.match(history,/exactRow\?\.let\{"rowId="\+Uri.encode\(it\)\}/);
 assert.match(history,/row.getString\("rowId"\)==exactRow/);
 assert.match(history,/exactRow!=null\)check\(cursor==null\)/);
});
