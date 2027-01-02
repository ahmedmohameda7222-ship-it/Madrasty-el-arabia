import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
const web=read("apps/web/src/features/school/StaffAssignments.tsx"),classPage=read("apps/web/src/features/school/ClassTeachersPanel.tsx");
test("one class assignment workspace owns exact subject creation and no duplicate staff directory",()=>{
 assert.doesNotMatch(web.split("function AssignmentCard")[0],/setMode\(|<ProfileForm|<DirectStaffForm/);
 assert.match(web,/kind:"subject"/);assert.match(web,/subjectId:data.get\("subjectId"\)/);
 assert.match(web,/subjectAssignmentCapabilities/);assert.match(web,/assignmentWindow/);
 assert.match(web,/groupAssignmentsBySubject/);
 assert.doesNotMatch(classPage,/useAdminCommand|method:"POST"|\/assignments`,"POST"/);
 assert.match(classPage,/advanced=1&year=\$\{year.id\}&class=\$\{schoolClass.id\}/);
});
