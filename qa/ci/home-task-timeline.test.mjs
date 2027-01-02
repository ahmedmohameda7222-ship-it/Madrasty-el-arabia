import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
test("U10 remaining tasks preserve exact compact shortcuts and preview only current signed category",()=>{
 const w=read("apps/web/src/features/school/WorkQueues.tsx");
 assert.match(w,/const active=queues.filter\(row=>row.state==="ready"&&row.count>0\)/);
 assert.match(w,/active\.map\(row=><HomeAction key=\{row.key\} allowed=\{ready\}/);
 assert.match(w,/preview=current&&taskDisclosureScope&&taskPreview\?\.scope===taskDisclosureScope/);
 assert.match(w,/taskRoute\(locale,preview\)/);
 const n=read("apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt");
 assert.match(n,/val positive=queues.filter\{it.optString\("state"\)=="ready"&&it.getInt\("count"\)>0\}/);
 assert.match(n,/positive.forEach\{row->/);
 assert.doesNotMatch(n.slice(n.indexOf("private fun AdminHome("),n.indexOf("private fun DashboardPanel(")),/AdminRoleHero\(/);
 assert.match(n,/enabled=ready&&\(target==null\|\|singleAttendanceRoutingReady\)/);
});
test("U11 elapsed windows are clock-derived, not completed records",()=>{
 const w=read("apps/web/src/features/school/SchoolHome.tsx");
 assert.match(w,/knownClock=current&&clock\?\.day===day&&clock\.timezone===week\.timezone/);
 assert.match(w,/row\.end<=knownClock\.minutes/);
 assert.match(w,/Zeitfenster beendet/);
 const n=read("apps/android/app/src/main/java/de/madrasty/app/school/SchoolHomeScreen.kt");
 assert.match(n,/verifiedClock=clock\?\.takeIf\{dayRead\.current&&it\.day==day&&it\.timezone==zone\}/);
 assert.match(n,/row\.getInt\("end"\)<=verifiedClock\.minute/);
});
