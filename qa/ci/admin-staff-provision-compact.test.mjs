import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
test("Compact provisioning retains authority, optional class and exact confirmed new profile",()=>{
 const form=read("apps/web/src/features/school/DirectStaffForm.tsx"),web=read("apps/web/src/features/school/StaffWorkspace.tsx"),native=read("apps/android/app/src/main/java/de/madrasty/app/school/StaffAssignmentsScreen.kt");
 assert.match(form,/newPasswordSchema.safeParse/);assert.match(form,/assignmentBlocked/);
 assert.match(form,/capabilities:role==="admin"\?\[\.\.\.adminOperationalCapabilities\]/);
 assert.match(form,/if\(role==="admin"&&!canCreateAdmin\)/);assert.doesNotMatch(form,/adminOperationalCapabilities.map\(key=>/);
 assert.match(web,/profileDestination\(receipt.staffId\)/);
 assert.match(web,/chosen.accountId===currentCreated.accountId/);
 assert.match(native,/selectedId=receipt.staffId/);assert.match(native,/row.optString\("accountId"\)==receipt.accountId/);
 assert.match(native,/readyToSubmit\(checkedClass\)/);assert.match(native,/check\(created.getString\("role"\) == submittedRole\)/);
 assert.match(native,/if\(role=="teacher"&&canAssignClass&&assign&&checkedClass\) input.put\("assignment"/);
});
