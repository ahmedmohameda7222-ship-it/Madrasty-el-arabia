import fs from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
const read=path=>fs.readFileSync(path,"utf8");
test("staff assignment day projection stays in editor-scoped list and preserves date/cover authority",()=>{
 const s=read("apps/web/src/server/school/assignments.ts");
 const list=s.slice(s.indexOf("export function listStaff"),s.indexOf("export function readStaff"));
 assert.match(list,/await editor\(ctx, tx\)/);assert.match(list,/assignmentToday/);assert.match(list,/app.school_today\(\)/);assert.match(list,/t\.revoked_at is null and t\.effective_from<=app\.school_today\(\) and app\.school_today\(\)<t\.effective_until/);assert.match(list,/d\.revoked_at is null and d\.effective_from<=app\.school_today\(\) and app\.school_today\(\)<d\.effective_until/);assert.match(list,/join app\.teaching_assignment t on t\.id=d\.assignment_id/);assert.doesNotMatch(list,/app\.teacher_applies\(/);
 assert.match(read("packages/contracts/src/school/assignments.ts"),/assignmentToday: z\.object\(\{asOf:schoolDateSchema,state:z\.enum\(\["assigned","missing","inactive"\]\)\}\)\.nullable\(\)\.optional\(\)/);
 assert.match(read("apps/web/src/features/school/StaffWorkspace.tsx"),/viewStatus==="ready"&&person\.assignmentToday\?\.state==="missing"/);
 assert.match(read("apps/android/app/src/main/java/de/madrasty/app/school/StaffAssignmentsScreen.kt"),/visiblePeople is AsyncState\.Ready&&assignmentToday\?\.optString\("state"\)=="missing"/);
});

test("unconfigured school keeps assignment day unavailable rather than leaking invalid date or false missing",()=>{
 const s=read("apps/web/src/server/school/assignments.ts");
 const list=s.slice(s.indexOf("export function listStaff"),s.indexOf("export function readStaff"));
 assert.match(list,/case when p\.role <> 'teacher' or app\.school_today\(\) is null then null else jsonb_build_object\(/);
 assert.doesNotMatch(list,/coalesce\(app\.school_today\(\),\s*current_date\)/);
});
