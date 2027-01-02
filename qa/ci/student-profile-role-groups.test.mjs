import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("Kinder root has precisely nine authorized child actions without duplicate news",()=>{
 const w=read("apps/web/src/features/school/Families.tsx");
 const child=w.slice(w.indexOf("function ChildDetail("));
 const ordered=['childLink("more/timetable", "child")','childLink("more/curriculum", "child")','childLink("more/homework", "child")','childLink("more/exams", "child")','childLink("more/evaluations", "child")','childLink(`children/${id}/attendance`)','childLink(`children/${id}/excuse`)','childLink("more/enrollment-stops", "student")','childLink("more/finance-reports", "student")'];
 assert.deepEqual(ordered.map(link=>child.indexOf(link)),ordered.map(link=>child.indexOf(link)).sort((a,b)=>a-b));
 for(const link of ordered){assert.ok(child.includes(link));assert.equal(child.split(link).length,2);}
 assert.equal(child.match(/childLink\(/g)?.length,10);
 assert.doesNotMatch(child,/Schnellzugriff|NativeAvatar|studentNumber|officialNumber|more\/news/);
 assert.match(child,/if \(scope\) search\.set\(scope,id\)/);
 assert.match(child,/canAct&&<Link/);
 const n=read("apps/android/app/src/main/java/de/madrasty/app/school/FamiliesScreen.kt").split("internal fun ChildrenScreen(")[1];
 assert.equal(n.match(/ChildAction\(R.string./g)?.length,9);
 assert.doesNotMatch(n,/Schnellzugriff|SchoolAvatar|school_news|drafts_on_device/);
 for(const action of ["openHomework(id)","openExcuse(id)","openFinance(id)"])assert.equal(n.split(action).length,2);
 assert.match(n,/enabled=activeChild==id/);
});
test("Canonical Home updates retain selected-child news and old article routes",()=>{
 const home=read("apps/web/src/features/school/SchoolHome.tsx"),updates=read("apps/web/src/features/comms/HomeUpdates.tsx"),feed=read("apps/web/src/server/comms/feed.ts"),hub=read("apps/web/src/features/comms/CommunicationHub.tsx"),publishing=read("apps/web/src/features/comms/SchoolPublishing.tsx");
 assert.match(home,/key=\{child.id\} childId=\{child.id\}/);
 assert.match(updates,/childId=/);assert.match(updates,/\?child=/);
 assert.match(feed,/app.has_child_link\(id\)/);
 assert.match(feed,/class_id is null or class_id=/);
 assert.match(feed,/cursor.childId!==input.childId/);
 assert.match(hub,/from=updates/);assert.match(publishing,/returnChild/);
});
test("W19 student admin groups retain scoped routes with explicit compact editing and retired teacher report redirects",()=>{
 const w=read("apps/web/src/features/school/Families.tsx");
 const a=w.indexOf('data-student-action-group="academic"'),f=w.indexOf('data-student-action-group="finance"'),edit=w.indexOf('{compactStudent&&editingStudent&&profileForm}'),end=w.indexOf('{!compactStudent&&!compactGuardian&&profileForm}',f);
 assert.ok(edit>=0&&a>edit&&f>a&&end>f);
 assert.match(w.slice(0,edit),/compactStudent&&!editingStudent&&<button/);
 assert.match(w.slice(a,f),/access\.oversight&&currentStudent\.currentClass/);
 assert.match(w.slice(f,end),/access\.financeIssue&&<Link/);
 assert.match(w.slice(f,end),/access\.financeRead&&<Link/);
 assert.match(w.slice(f,end),/access\.stops&&<Link/);
 const report=read("apps/web/src/app/[locale]/school/more/reports/page.tsx");
 assert.doesNotMatch(report,/<AcademicReport locale=/);
 assert.match(report,/redirect\(\x60\/\$\{locale\}\/school\/more\/oversight\x60\)/);

});
