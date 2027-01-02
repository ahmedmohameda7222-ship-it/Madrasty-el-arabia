import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
const wizard=read("apps/web/src/features/school/NewFamily.tsx").split("export function NewFamilyForm")[1].split("export function AddFamilyChildForm")[0];
const group=read("apps/web/src/features/school/FamilyGroups.tsx");
test("new family UI contains exactly direct new-person registration, visible number/nationality fields and scoped success",()=>{
 assert.doesNotMatch(wizard,/ExistingPersonPicker|existingId|pickerPanel|openPicker/);
 assert.match(wizard,/OfficialStudentNumberField/);
 assert.match(wizard,/nationality/);
 assert.match(wizard,/saved\(response.guardianIds\[0\],response.familyId\)/);
 assert.match(wizard,/guardianIndex:i/);
 assert.match(wizard,/financeIssue&&c.payer/);
 assert.match(group,/OfficialStudentNumberField/);
 assert.match(group,/officialNumber/);
 assert.match(group,/nationality/);
});
test("duplicate number advisory and final conflict are bounded, scoped and preserve draft",()=>{
 const helper=read("apps/web/src/features/school/OfficialStudentNumber.tsx");
 assert.match(helper,/official-number-availability/);
 assert.match(helper,/AbortController/);
 assert.match(helper,/actor.accountId,actor.sessionId,actor.persona/);
 assert.match(helper,/error.student_number_taken/);
 assert.match(wizard,/numberCheck.blocked/);
 assert.match(wizard,/isOfficialNumberConflict/);
 assert.match(group,/numberCheck.blocked/);
});
