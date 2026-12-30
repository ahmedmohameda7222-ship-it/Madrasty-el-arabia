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
 assert.match(web,/setProvisionedTeacher\(newRole==="teacher"\)/);
 assert.match(native,/provisionedTeacher=activeProvisionMode=="teacher"/);
 assert.match(native,/assigning=true;provisioningCreated=false;provisionedTeacher=false/);
});
test("native one-student invoice must show verified preview before issue",()=>{
 const native=read("apps/android/app/src/main/java/de/madrasty/app/finance/IssueInvoices.kt");
 assert.match(native,/Submit\(ready,R\.string\.fee_preview/);
 assert.doesNotMatch(native,/singleOrNull\(\)\?\.getString\("outcome"\)=="ready"\)commit\(claim\)/);
 assert.match(native,/payerRepaired=false\s+preview=claim/);
});
