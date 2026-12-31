import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
test("W27 both clients preserve subject disclosure but partition all loaded unassessed before assessed history",()=>{
 const w=read("apps/web/src/features/academics/Homework.tsx"),n=read("apps/android/app/src/main/java/de/madrasty/app/academics/HomeworkScreen.kt");
 assert.ok(w.includes('guardianHomeworkSections(guardianHomeworkGroups((scoped??[]).filter'));
 assert.match(w,/groupKey=section.kind\+":"\+subjectId/);
 assert.ok(w.includes('page.visible?.cursor'));
 assert.ok(w.includes('knownSchoolDay'));
 assert.ok(n.includes('listOf("today","past","upcoming","unassessed","received","assessed")'));
 assert.ok(n.includes('row.optJSONObject("submission")?.optString("state")=="received"'));
 assert.ok(n.includes('guardianHomeworkGroups(phase)'));
 assert.ok(n.includes('if(page.nextCursor!=null)'));
 assert.ok(n.includes('familySchoolDay'));

});
test("W09 authoritative school-day visibility preview distinguishes immediate from midnight and never promises notification delivery",()=>{
 const w=read("apps/web/src/features/academics/Homework.tsx");
 assert.match(w,/data-homework-family-preview/);
 assert.match(w,/sofort, wenn das Ausgabedatum erreicht ist, sonst ab 00:00 Uhr Schulzeit/);
 assert.match(read("apps/android/app/src/main/res/values-de/academic-workflow-context.xml"),/sofort, wenn das Ausgabedatum erreicht ist, sonst ab 00:00 Uhr Schulzeit/);
 assert.match(w,/Ein Benachrichtigungszeitpunkt wird damit nicht zugesichert/);
 assert.match(read("supabase/migrations/20261120024817_homework_roster.sql"),/greatest\(row_joined,assigned\)<=snapshot_day/);
});
