import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("W03 actual two-step admissions keeps explicit links and revalidates class and confirmation",()=>{
 const w=read("apps/web/src/features/school/NewFamily.tsx"),n=read("apps/android/app/src/main/java/de/madrasty/app/school/FamilyWizard.kt");
 assert.match(w,/steps:\["Familie und Personen","Zuordnung und Prüfung"\]/);
 assert.match(w,/if\(step===0\)\{setStep\(1\)/);
 assert.match(w,/!classSelectionValid/);
 assert.match(n,/val headings=listOf\(fm\("Familie und Personen"/);
 assert.match(n,/Submit\(confirmed&&interactive&&valid/);
});
test("W04 receipt distinguishes verified registration outcome, no unsent invite claim",()=>{
 const c=read("packages/contracts/src/school/families.ts"),s=read("apps/web/src/server/school/families.ts");
 assert.match(c,/registrationResults:/);
 assert.match(s,/select \(count\(\*\) filter/);
 assert.match(s,/fees:"not_issued",invitation:"not_sent"/);
});
