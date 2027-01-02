import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync as read} from "node:fs";
const base="apps/android/app/src/main/java/de/madrasty/app/";
test("teacher history is one explicit approved occurrence list with exact roster and bounded pagination",()=>{
 const h=read(base+"attendance/TeacherLessonHistory.kt","utf8");
 const r=read(base+"attendance/LessonAttendanceScreen.kt","utf8");
 assert.match(h,/\/attendance\/lesson-history\?limit=25/);
 assert.match(h,/row.getString\("state"\)=="approved"/);
 assert.match(h,/combined.map\(::rowKey\).distinct\(\).size==combined.size/);
 assert.match(h,/if\(page.legacyAvailable\)/);
 assert.match(r,/historySelected.*TeacherLessonHistory/);
 assert.match(r,/if\(history\)"\/attendance\/lessons\//);
 assert.match(r,/if\(history\)catalog.getJSONObject\("lesson"\).takeIf\{it.getString\("state"\)=="approved"\}/);
});
test("hidden routine draft entry preserves contextual pending recovery and original offline store",()=>{
 const w=read(base+"identity/SchoolWorkspace.kt","utf8");
 const d=read(base+"attendance/DailySheetScreen.kt","utf8");
 const r=read(base+"attendance/LessonAttendanceScreen.kt","utf8");
 assert.match(w,/if\(rights.persona!=Persona.Teacher\)add\(ManagementEntry\(R.string.drafts_on_device\)/);
 assert.doesNotMatch(d,/Text\(stringResource\(R.string.drafts_on_device\)\)/);
 assert.match(r,/model.listAttendanceDrafts\(\)/);
 assert.match(r,/record.optJSONObject\("drafts"\).*record.optBoolean\("sync"\).*record.has\("inFlight"\)/);
 assert.match(w,/TeacherAttendanceRecord\(slot,date\)/);
});
test("signed history witness covers both approved slots, exact correction reason, unaffected sibling and guardian denial",()=>{
 const qa=read("apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeTeacherAttendanceHistoryTest.kt","utf8");
 assert.match(qa,/assertEquals\(listOf\(second,first\),history\(\).map/);
 assert.match(qa,/performTextReplacement\("QA tatsächliche verspätete Ankunft"\)/);
 assert.match(qa,/assertEquals\(otherBefore.toString\(\),sheet\(second\).toString\(\)\)/);
 assert.match(qa,/Guardian may not access teacher attendance history/);
});
