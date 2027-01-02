import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const web=readFileSync(new URL("../apps/web/src/features/school/Families.tsx",import.meta.url),"utf8"),
  family=readFileSync(new URL("../apps/web/src/features/school/FamilyGroups.tsx",import.meta.url),"utf8"),
  native=readFileSync(new URL("../apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt",import.meta.url),"utf8");
test("Admin root opens direct student profile; compact rows avoid avatars, preview and duplicate metrics",()=>{
  assert.match(web,/const compactDirectory=actor.persona==="admin"&&!legacy/);
  assert.match(web,/compactDirectory\|\|creating\|\|group\|\|target\?null:"\/school\/families\/summary"/);
  assert.match(web,/<RecordPicker key="students"[^>]*compact=\{compactDirectory\}/);
  assert.match(web,/mode==="students"&&!compact\?"family-directory-desktop":"family-directory-single"/);
  assert.match(web,/\{!compact&&<NativeAvatar name=\{row.displayName\}/);
  assert.match(web,/!compact&&mode==="students"&&"studentNumber" in row&&<button/);
  assert.match(family,/\{!compact&&<span className="family-avatar"/);
  assert.match(native,/val compactDirectory=actor\?\.persona==Persona.Admin&&closeWorkspace==null/);
  assert.match(native,/if\(!compactDirectory\)AsyncSurface\(overview/);
  assert.match(native,/leading=if\(compact\)null else \{\{SchoolAvatar\(name\)\}\}/);
  assert.match(native,/if\(compact\).*row.getString\("state"\)/);
});
test("Admin root retains search number/guardian and exact class filter, status as optional filter; guardian option only in Families; import retired",()=>{
  assert.match(web,/mode==="students"&&\(showFilters\|\|compact\)\?"\/school\/classes\?limit=100"/);
  assert.match(web,/mode==="students"&&compact&&<div className="family-directory-class"/);
  assert.match(web,/\{!compact&&classSelector\}/);
  assert.match(web,/className="family-directory-options plain-button"/);
  assert.match(web,/\{optionsMenu&&mode==="guardians"&&<div[^>]*id="family-directory-options"/);
  assert.match(web,/compactDirectory&&mode==="guardians"/);
  assert.match(native,/if\(compact\)SchoolSearchField/);
  assert.match(native,/if\(compact\)Row[\s\S]*NativeStudentScope\(fm\("Klasse"/);
  assert.match(native,/DropdownMenu\(expanded=directoryOptions/);
  assert.match(native,/if\(mode=="families"\)DropdownMenuItem/);
  assert.doesNotMatch(web,/students\/import|Familien importieren/);
  assert.doesNotMatch(native,/openImport|import_families/);
});
