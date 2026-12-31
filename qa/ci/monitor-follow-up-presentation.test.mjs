import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const ts=createRequire(new URL("../../apps/web/package.json",import.meta.url))("typescript");
const source=readFileSync(new URL("../../apps/web/src/features/school/AdminClassMonitor.tsx",import.meta.url),"utf8");
const native=readFileSync(new URL("../../apps/android/app/src/main/java/de/madrasty/app/academics/AdminClassMonitorScreen.kt",import.meta.url),"utf8");
const code=source.slice(source.indexOf("function officialUnmarkedCount"),source.indexOf("function Empty"));
const {officialUnmarkedCount,followUpCounts}=new Function(ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText+"\nreturn {officialUnmarkedCount,followUpCounts};")();
test("W20 open/private/unknown rows never become pupil count, approved official zero is real",()=>{
 assert.equal(officialUnmarkedCount({attendanceFollowUp:"approved",attendanceState:"approved",unmarkedCount:0}),0);
 assert.equal(officialUnmarkedCount({attendanceFollowUp:"approved",attendanceState:"approved",unmarkedCount:2}),2);
 assert.equal(officialUnmarkedCount({attendanceFollowUp:"awaiting_approval",attendanceState:"open",unmarkedCount:9}),undefined);
 assert.equal(officialUnmarkedCount({attendanceFollowUp:"not_started",attendanceState:"not_started",unmarkedCount:null}),undefined);
 assert.equal(officialUnmarkedCount({attendanceFollowUp:"approved",attendanceState:"approved",unmarkedCount:null}),undefined);
 assert.equal(officialUnmarkedCount(undefined),undefined);
 assert.deepEqual(followUpCounts([{attendanceFollowUp:"awaiting_approval"},{attendanceFollowUp:"not_started"},{attendanceFollowUp:"approved"},{attendanceFollowUp:"not_available"},{attendanceFollowUp:null}],6),{pending:1,missing:1,unknown:3});
});
test("W20 desktop summary and exact dated teacher require current authorized scope",()=>{
 assert.match(source,/previewRoom=listIsCurrent&&oversightCurrent&&classPreview\?\.scope===dailyScope/);
 assert.match(source,/row\?\.yearId===room\.yearId\?\[row\]:\[\]/);
 assert.match(source,/dailyCounts=listIsCurrent&&oversightCurrent&&selectedClassList/);
 assert.match(native,/row==null\|\|row\.optString\("attendanceFollowUp"\)!="approved"\|\|row\.optString\("attendanceState"\)!="approved"/);
 assert.match(native,/val differentTeacher=daily!=null&&oversight.current&&datedTeacher!=assignedTeacher/);
 assert.match(native,/if\(differentTeacher\)Text\(fm\("Lehrkraft am Tag"/);
 assert.match(source,/const differentTeacher=datedAvailable&&\(daily!\.teacherName\?\?null\)!==\(row.teacherName\?\?null\)/);
 assert.match(source,/data-monitor-confirmed-at/);
 assert.match(source,/data-preview-selected/);
});
