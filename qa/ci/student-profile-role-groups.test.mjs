import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("W19 keeps the exact authorized child actions once and prioritizes the three frequent tasks",()=>{
 const w=read("apps/web/src/features/school/Families.tsx");
 const child=w.slice(w.indexOf("function ChildDetail("));
 const start=child.indexOf('title: ar ? "إجراءات سريعة" : "Schnellzugriff"');
 const learn=child.indexOf('title: ar ? "التقدم الدراسي" : "Lernfortschritt"');
 assert.ok(start>=0&&learn>start);
 const quick=child.slice(start,learn);
 for(const link of ['childLink("more/homework", "child")','childLink(`children/${id}/excuse`)','childLink("more/finance-reports", "student")']){
  assert.ok(quick.includes(link));assert.equal(child.split(link).length,2);
 }
 assert.match(child,/if \(scope\) search\.set\(scope,id\)/);
 assert.match(child,/canAct&&<Link/);
 const n=read("apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt").split("internal fun ChildrenScreen(")[1];
 const q=n.indexOf('ChildActionGroup(fm("Schnellzugriff"'),l=n.indexOf('ChildActionGroup(fm("Lernfortschritt"');
 assert.ok(q>=0&&l>q);
 for(const action of ["openHomework(id)","openExcuse(id)","openFinance(id)"]){
  assert.ok(n.slice(q,l).includes(action));assert.equal(n.split(action).length,2);
 }
 assert.match(n,/enabled=activeChild==id/);
});
test("W19 student admin groups precede edit form and teacher presentation uses only a verified academic report",()=>{
 const w=read("apps/web/src/features/school/Families.tsx");
 const a=w.indexOf('data-student-action-group="academic"'),f=w.indexOf('data-student-action-group="finance"'),edit=w.indexOf('<ProfileForm key=',a);
 assert.ok(a>=0&&f>a&&edit>f);
 assert.match(w.slice(a,edit),/access\.oversight&&currentStudent\.currentClass/);
 assert.match(w.slice(a,edit),/access\.financeIssue&&<Link/);
 assert.match(w.slice(a,edit),/access\.financeRead&&<Link/);
 const report=read("apps/web/src/features/academics/AcademicReport.tsx");
 const panel=report.slice(report.indexOf("function ReportPanel"),report.indexOf("function ReportBody"));
 assert.match(panel,/data-teacher-pupil-summary/);
 assert.match(panel,/value\.enrollments\.map/);
 assert.doesNotMatch(panel,/\/finance\/|\/school\/students\//);
});
