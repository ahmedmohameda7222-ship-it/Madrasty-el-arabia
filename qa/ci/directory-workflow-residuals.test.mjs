import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("transfer identifies the student, source and destination; capacity is not claimed as availability",()=>{
 const web=read("apps/web/src/features/school/Enrollments.tsx");
 const native=read("apps/android/app/src/main/java/de/madrasty/app/school/EnrollmentScreen.kt");
 assert.match(web,/rows\.find\(row=>row\.enrollment\.id===move\.record\.id\)\?\.displayName/);
 assert.match(web,/moveReview\.target&&moveReview\.date&&moveReview\.reason\.trim\(\)/);
 assert.match(native,/studentName: String|studentName:String/);
 assert.match(native,/classes\.any\{it\.optString\("id"\)==to\}/);
});
test("confirmed teacher provisioning has a context-specific assignment completion action",()=>{
 const web=read("apps/web/src/features/school/StaffWorkspace.tsx");
 const native=read("apps/android/app/src/main/java/de/madrasty/app/school/StaffAssignmentsScreen.kt");
 const advanced=read("apps/web/src/features/school/StaffAssignments.tsx");
 const narrow=read("apps/web/src/features/school/StaffProvisionOnly.tsx");
 assert.match(web,/setCreatedStaff\(\{scope:receiptScope,receipt\}\)/);
 assert.match(web,/chosen\?\.id===currentCreated.staffId&&chosen.accountId===currentCreated.accountId&&chosen.role===currentCreated.role&&!chosen.disabled&&chosen.role==="teacher"/);
 assert.match(web,/currentCreated&&confirmedTeacher\?/);assert.match(web,/advanced:"1",staff:confirmedTeacher.id/);
 assert.match(advanced,/data.id===initialStaff&&data.role==="teacher"&&!!data.accountId&&!data.disabled/);
 assert.match(narrow,/role="teacher" canCreateAdmin=\{false\} canAssignClasses=\{false\} standalone/);
 assert.doesNotMatch(narrow,/requestApi\(|href=/);
 assert.match(native,/provisionedTeacher=activeProvisionMode=="teacher"/);
 assert.match(native,/directSaved:\(NativeStaffProvisionReceipt\)->Unit/);
 assert.match(native,/assignmentClassTarget=target\?:expected\?\.let/);
 assert.match(native,/assignmentExpectedAccountId=row.getString\("accountId"\)/);
 assert.match(native,/row.optString\("accountId"\)==assignmentExpectedAccountId/);
});
test("native one-student invoice must show verified preview before issue",()=>{
 const native=read("apps/android/app/src/main/java/de/madrasty/app/finance/IssueInvoices.kt");
 assert.match(native,/Submit\(ready,R\.string\.fee_preview/);
 assert.doesNotMatch(native,/singleOrNull\(\)\?\.getString\("outcome"\)=="ready"\)commit\(claim\)/);
 assert.match(native,/payerRepaired=false\s+preview=claim/);
});
