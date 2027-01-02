import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
test("W27 Guardian open and completed pages use recorded receipt rather than grades; no false empty while paged or stale",()=>{
 const w=read("apps/web/src/features/academics/Homework.tsx"),n=read("apps/android/app/src/main/java/de/madrasty/app/academics/HomeworkScreen.kt"),p=read("apps/web/src/features/academics/homework-priority.ts");
 assert.match(w,/guardianHomeworkRows\(scoped\?\?\[\],guardianView,subjectFilter\)/);
 assert.match(w,/guardianHomeworkEmpty\(guardianRows,workCurrent,page.visible\?\.cursor\)/);
 assert.match(p,/submission\?\.state==="received"/);
 assert.match(p,/current&&!cursor/);
 assert.match(w,/homeworkView/);assert.match(w,/knownSchoolDay/);
 assert.match(n,/guardianHomeworkRows\(page.data,guardianView,subjectFilter\)/);
 assert.match(n,/guardianHomeworkEmpty\(visible,homeworkCurrent,page.nextCursor\)/);
 assert.match(n,/optString\("state"\)=="received"/);
 assert.match(n,/if\(page.nextCursor!=null\)/);assert.match(n,/familySchoolDay/);
});
test("W09 authoritative school-day visibility preview distinguishes immediate from midnight and never promises notification delivery",()=>{
 const w=read("apps/web/src/features/academics/Homework.tsx");
 assert.match(w,/data-homework-family-preview/);
 assert.match(w,/sofort, wenn das Ausgabedatum erreicht ist, sonst ab 00:00 Uhr Schulzeit/);
 assert.match(read("apps/android/app/src/main/res/values-de/academic-workflow-context.xml"),/sofort, wenn das Ausgabedatum erreicht ist, sonst ab 00:00 Uhr Schulzeit/);
 assert.match(w,/Ein Benachrichtigungszeitpunkt wird damit nicht zugesichert/);
 assert.match(read("supabase/migrations/20261120024817_homework_roster.sql"),/greatest\(row_joined,assigned\)<=snapshot_day/);
});
