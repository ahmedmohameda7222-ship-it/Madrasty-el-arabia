import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
test("W27 both clients preserve subject disclosure but partition all loaded unassessed before assessed history",()=>{
 const w=read("apps/web/src/features/academics/Homework.tsx"),n=read("apps/android/app/src/main/java/de/madrasty/app/academics/HomeworkScreen.kt");
 assert.match(w,/guardianHomeworkSections\(guardianHomeworkGroups\(scoped\?\?\[\]\)\)/);
 assert.match(w,/groupKey=section.kind\+":"\+subjectId/);
 assert.match(w,/Angezeigt werden die geladenen Hausaufgaben/);
 assert.match(n,/listOf\("unassessed","received","assessed"\)\.forEach\{kind->/);
 assert.match(n,/page.data.filter\{row->\(if\(!row.isNull\("score"\)\)"assessed" else if\(row.optJSONObject\("submission"\)\?\.optString\("state"\)=="received"\)"received" else "unassessed"\)==kind\}/);
 assert.match(n,/guardianHomeworkGroups\(phase\)/);
 assert.match(n,/R.string.homework_loaded_submission_unknown/);
});
test("W09 authoritative school-day visibility preview distinguishes immediate from midnight and never promises notification delivery",()=>{
 const w=read("apps/web/src/features/academics/Homework.tsx");
 assert.match(w,/data-homework-family-preview/);
 assert.match(w,/sofort, wenn das Ausgabedatum erreicht ist, sonst ab 00:00 Uhr Schulzeit/);
 assert.match(read("apps/android/app/src/main/res/values-de/academic-workflow-context.xml"),/sofort, wenn das Ausgabedatum erreicht ist, sonst ab 00:00 Uhr Schulzeit/);
 assert.match(w,/Ein Benachrichtigungszeitpunkt wird damit nicht zugesichert/);
 assert.match(read("supabase/migrations/20261120024817_homework_roster.sql"),/greatest\(row_joined,assigned\)<=snapshot_day/);
});
