import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
const read=(path)=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
const web=read("apps/web/src/features/school/FamilyGroups.tsx");
const profile=web.slice(web.indexOf("export function FamilyGroupProfile"));
const native=read("apps/android/app/src/main/java/de/madrasty/app/school/FamilyGroupScreen.kt");
test("ordinary family profile add opens new child or guardian directly, never a person association picker",()=>{
  assert.doesNotMatch(profile,/ExistingPersonPicker|familyGroupAttach|switchMode|family-segments|\/members/);
  assert.match(profile,/view==="student"\?<GroupChild/);
  assert.match(profile,/\/new-child/);
  assert.match(profile,/\/new-guardian/);
  assert.doesNotMatch(native,/AttachStudent|AttachGuardian|NativeGroupMemberPicker|\/members/);
  assert.match(native,/GroupMode.CreateStudent/);
  assert.match(native,/GroupMode.CreateGuardian/);
  assert.match(native,/\/new-child/);
  assert.match(native,/\/new-guardian/);
});
test("direct add continues to guard the write, revision, explicit child access and existing record detail links",()=>{
  for(const signal of ["draft.current","flight.current","requestExit","revision:group.revision","guardianLinks","approved","openPerson","group.guardians","group.children"])assert.ok(profile.includes(signal),signal);
  for(const signal of ["gate.guardedWrite","gate.dirty","gate.requestLocal","groupRevision","guardianLinks","approved","openPerson","children","adults"])assert.ok(native.includes(signal),signal);
  // Repair endpoint and contracts remain, not exposed by the everyday add forms.
  assert.match(read("apps/web/src/app/api/v1/school/families/[id]/members/route.ts"),/requireActor[\s\S]*attachFamilyMember/);
  assert.match(read("packages/contracts/src/school/families.ts"),/familyGroupAttach=z.object/);
});

test("family root renders only real member rows and compact direct actions, not profile avatars or duplicated access and finance",()=>{
  assert.match(profile,/family-group-header/);
  assert.match(profile,/aria-expanded=\{optionsOpen\}/);
  assert.match(profile,/name="more"/);
  assert.doesNotMatch(profile,/family-group-identity|family-avatar|group\.links|financeIssue|fee-settings/);
  assert.match(profile,/child\.officialNumber\?\?child\.studentNumber/);
  assert.match(profile,/adult\.linkedAccount\?t\.active:t\.inactive/);
  assert.match(native,/SchoolIconButton/);
  assert.match(native,/DropdownMenu\(/);
  assert.match(native,/studentReference\(\)/);
  assert.match(native,/linkedAccount/);
  assert.doesNotMatch(native,/SchoolAvatar|openPayer|familyLinkLabel|getJSONArray\("links"\)/);
});

test("a direct add always reveals the editor on small screens without waiting for keyboard input",()=>{
  assert.match(profile,/editor\.current\?\.scrollIntoView/);
  assert.match(native,/taskPlacement\.bringIntoView\(\)/);
  assert.match(native,/Modifier\.bringIntoViewRequester\(taskPlacement\)/);
});
