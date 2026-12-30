import fs from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
const read=path=>fs.readFileSync(path,"utf8");
test("opening an enrolled pupil from profile is clean while explicit placement drafts remain guarded",()=>{
 const s=read("apps/android/app/src/main/java/de/madrasty/app/school/EnrollmentScreen.kt");
 assert.match(s,/!skipInitialPupil&&data\.has\("currentClass"\)&&data\.isNull\("currentClass"\)\)selected = setOf\(student\)/);
 assert.match(s,/EnrollmentDraft\(selected\.isNotEmpty\(\)\|\|from!=placementBaseline\)/);
 assert.match(s,/interaction\.request \{ entry = enrollment to "transfer"/);
});
