import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../../"+p,import.meta.url),"utf8");
test("Admin upcoming pause count is scoped, distinct, month-authoritative and not a first-page estimate",()=>{
 const server=read("apps/web/src/server/finance/stops.ts"),route=read("apps/web/src/app/[locale]/school/[tab]/page.tsx");
 assert.match(server,/case when o.may_decide then \(select count\(distinct s.student_id\)::integer/);
 assert.match(server,/app.enrollment_stop_rows\(null,null,'approved'\)/);
 assert.match(server,/s.start_month<=\(o.school_month\+interval '1 month'\)::date/);
 assert.match(server,/s.end_month>\(o.school_month\+interval '1 month'\)::date/);
 assert.match(server,/stopOptions.parse\(row.mayDecide\?row:\{schoolMonth:row.schoolMonth,mayDecide:false\}\)/);
 assert.match(route,/adminAccess=\{session.activePersona==="admin"\?[\s\S]*?pause:stopManager/);
 assert.match(read("apps/web/src/features/school/WorkQueues.tsx"),/adminAccess.pause&&[\s\S]*?<AdminPauseNotice/);
});
test("Admin notice links to authorized upcoming list, refreshes visibly, never invents count or decision",()=>{
 const ui=read("apps/web/src/features/finance/AdminPauseNotice.tsx");
 assert.match(ui,/data.upcomingPauseCount:undefined/);
 assert.match(ui,/count!==undefined/);
 assert.match(ui,/window.setInterval\(update,30_000\)/);
 assert.match(ui,/document.visibilityState==="visible"&&navigator.onLine/);
 assert.match(ui,/browse\?\.forget\(JSON.stringify\(\[true,null\]\)\)/);
 assert.match(ui,/school\/more\/enrollment-stops/);
 assert.doesNotMatch(ui,/canDecide|Genehmigen|Ablehnen/);
 assert.match(read("apps/web/src/server/comms/notifications.ts"),/fee_stop_changed:\{ar:"تحديث التوقف المؤقت",de:"Teilnahmepause aktualisiert"\}/);
});
