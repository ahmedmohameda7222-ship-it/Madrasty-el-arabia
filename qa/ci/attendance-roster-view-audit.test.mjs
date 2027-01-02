import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
const web="apps/web/src/features/attendance/DailySheet.tsx", native="apps/android/app/src/main/java/de/madrasty/app/attendance/DailySheetScreen.kt";
test("U13 roster filters affect display only, not verified bulk and approval scope",()=>{
 assert.match(read(web),/const visibleRows=value\.rows\.filter/);
 assert.match(read(web),/visibleRows\.map/);
 assert.match(read(web),/rows:value\.rows\.map/);
 assert.match(read(web),/rows:bulk\.map/);
 assert.match(read(native),/val visibleRows=rows\.filter/);
 assert.match(read(native),/visibleRows\.forEach/);
 assert.match(read(native),/reviewedRows\(bulk\)/);
 assert.match(read(native),/reviewedRows\(rows\)/);
});
test("U01 U06 compact roster tally and explicit full-roster scope",()=>{
 assert.match(read(web),/className=\{styles\.tally\}/);
 assert.match(read(web),/text\.allRosterScope/);
 assert.match(read(native),/R\.string\.attendance_filter_scope/);
 assert.match(read(native),/affectedCount=request\.rows\.length\(\)/);
});

test("U22 secondary native picker distinguishes class lookup failure and blocks stale results",()=>{
 const s=read("apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt");
 const picker=s.slice(s.indexOf("internal fun RecordPicker"),s.indexOf("internal class NativeStudentEditGate"));
 assert.match(picker,/AsyncSurface\(classes,SkeletonShape.List\)/);
 assert.match(picker,/confirmedScope=requestScope/);
 assert.match(picker,/confirmedScope==Triple\(filter,status,classId\)&&query.trim\(\)==filter/);
});

test("U15 admission makes optional fields explicit and keeps class ahead of optional birth",()=>{
 const w=read("apps/web/src/features/school/NewFamily.tsx"),n=read("apps/android/app/src/main/java/de/madrasty/app/school/FamilyWizard.kt");
 assert.match(w,/<details className="auth-form" onInvalid=/);
 assert.match(w,/<ClassPicker[^\n]+child\.classId[^\n]+\n\s*<label>\{w.birth\}/);
 assert.match(n,/R.string.family_optional_phone/);
 assert.match(n,/PolishDateField\(R.string.family_optional_birth,c.birth[\s\S]*?Field\(R.string.student_metadata_nationality[\s\S]*?OfficialNumberField\([\s\S]*?NativeStudentScope\(fm\("Klasse"/);
 assert.match(n,/enabled=interactive&&classes is AsyncState.Ready\)\{child\(i,c.copy\(classroom=it\)\)\}/);
});
