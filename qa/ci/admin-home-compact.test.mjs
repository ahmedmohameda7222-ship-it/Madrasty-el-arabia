import {readFileSync} from "node:fs";import {test} from "node:test";import assert from "node:assert/strict";
const read=p=>readFileSync(p,"utf8"),home=read("apps/web/src/features/school/WorkQueues.tsx"),page=read("apps/web/src/app/[locale]/school/[tab]/page.tsx");const screen=home.slice(home.indexOf("function AdminHomeWork"),home.indexOf("function action("));
test("Admin Home overview cards are exact authorized routes, no duplicated shortcuts or art hero",()=>{
 for(const x of ['students:placement','classes:calendar||placement||academic','teachers:calendar||academic','finance:finance||posting','attendance:attendance&&academic'])assert.ok(page.includes(x));
 for(const x of ['href:`${base}/students`','href:`${base}/more/classes`','href:`${base}/more/assignments`','href:`${base}/more/finance-reports','filter(card=>card.allowed)','data-admin-home-card','aria-disabled="true"'])assert.ok(screen.includes(x));
 assert.doesNotMatch(screen,/admin-start-actions|admin-start-hero/);assert.match(screen,/if\(summary.setupRequired===true\)return <><RoleHero/);
});
test("Admin Home does not conflate legacy class days, lesson counts, collected money, outstanding or unknown task completion",()=>{
 for(const x of ['overview?.lessonAttendance!==undefined','lessonMode?undefined:overview?.attendance','row.key!=="noncontinuation_requests"','lessons.pendingApprovals','outstanding>0','finance.cash+finance.bank','finance?.outstanding','unknown?t.partial:knownTasks?t.done:d.empty','next.nextSlotCount==null?t.unknown','adminAccess.pause&&','<AdminPauseNotice','presentation="admin-home"'])assert.ok(screen.includes(x),x);
 assert.match(screen,/more\/attendance-review\?date=\$\{slotDay\}/);assert.match(screen,/state=open&period=\$\{finance!\.month\}/);
});
