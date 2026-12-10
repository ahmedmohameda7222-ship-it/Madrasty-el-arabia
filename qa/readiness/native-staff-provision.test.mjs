import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";

const root="apps/android/app/src/main/java/de/madrasty/app";
const invitations=readFileSync(root+"/identity/InvitationScreens.kt","utf8");
const workspace=readFileSync(root+"/identity/SchoolWorkspace.kt","utf8");
const staff=readFileSync(root+"/school/StaffAssignmentsScreen.kt","utf8");

test("native invitations are guardian-only, never an obsolete teacher invitation action",()=>{
  assert.doesNotMatch(invitations,/\/invitations\/teachers|fun TeacherInvitation\(/);
  assert.match(workspace,/is WorkspacePage\.Invitations -> students\b/);
  assert.match(invitations,/\/invitations\/batches/);
  assert.match(invitations,/\/reissue/);
});
test("native staff account creation uses the existing direct Auth-backed API, not legacy profile creation",()=>{
  assert.match(staff,/schoolRequest\("\/staff\/provision",\s*input,\s*"POST"\)/);
  assert.match(staff,/PasswordField\(password,/);
  assert.doesNotMatch(staff,/if \(item == null\) "POST" else "PATCH"/);
  assert.match(workspace,/StaffAssignmentsScreen\(model,page\.classTarget,rights\.access,/);
});
