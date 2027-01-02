import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const ts=createRequire(new URL("../../apps/web/package.json",import.meta.url))("typescript");
const source=readFileSync(new URL("../../apps/web/src/features/school/AdminAttendanceReview.tsx",import.meta.url),"utf8");
const native=readFileSync(new URL("../../apps/android/app/src/main/java/de/madrasty/app/attendance/LessonAttendanceScreen.kt",import.meta.url),"utf8");
const code=source.slice(source.indexOf("function officialUnmarkedCount"),source.indexOf("function LegacyAttendance"));
const {officialUnmarkedCount}=new Function(ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText+"\nreturn {officialUnmarkedCount};")();
test("W20 open/private/unknown rows never become pupil count, approved official zero is real",()=>{
 assert.equal(officialUnmarkedCount({attendanceFollowUp:"approved",attendanceState:"approved",unmarkedCount:0}),0);
 assert.equal(officialUnmarkedCount({attendanceFollowUp:"approved",attendanceState:"approved",unmarkedCount:2}),2);
 assert.equal(officialUnmarkedCount({attendanceFollowUp:"awaiting_approval",attendanceState:"open",unmarkedCount:9}),undefined);
 assert.equal(officialUnmarkedCount({attendanceFollowUp:"not_started",attendanceState:"not_started",unmarkedCount:null}),undefined);
 assert.equal(officialUnmarkedCount({attendanceFollowUp:"approved",attendanceState:"approved",unmarkedCount:null}),undefined);
 assert.equal(officialUnmarkedCount(undefined),undefined);
});
test("W20 canonical review displays confirmed facts only; pending rows never open private roster",()=>{
 assert.match(source,/current&&officialUnmarkedCount\(row\)!==undefined/);
 assert.match(source,/row.teacherName/);
 assert.match(source,/data.date!==date/);
 assert.match(native,/if\(state=="approved"\)TextButton\(enabled=current/);
 assert.match(native,/authority.getString\("state"\)=="approved"/);
 assert.match(native,/studentId==null\|\|it.getString\("studentId"\)==studentId/);
});
