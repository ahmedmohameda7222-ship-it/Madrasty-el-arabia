import {test} from "node:test";
import assert from "node:assert/strict";
import {noticeDestination,noticeRecord,noticeTarget} from "../../packages/contracts/src/comms/notifications";
import {schoolResourceLinkSchema} from "../../packages/contracts/src/resourceLinks";
import {readFileSync} from "node:fs";
const id="00000000-0000-4000-8000-000000000001";
test("moderation notice is an exact internal report identity, never a private message payload",()=>{
 const target={kind:"message_report",id};
 assert.deepEqual(noticeTarget.parse(target),target);
 assert.equal(noticeTarget.safeParse({...target,reason:"private"}).success,false);
 assert.equal(noticeTarget.safeParse({...target,body:"private"}).success,false);
 assert.equal(noticeTarget.safeParse({...target,childId:id}).success,false);
 assert.equal(schoolResourceLinkSchema.safeParse(target).success,false,"no external deep link or generated native model mutation");
 assert.equal(noticeDestination.safeParse({state:"open",targets:[target]}).success,true);
 assert.equal(noticeRecord.safeParse({id,template:"message_report_assigned",title:"Gemeldete Nachricht zur Prüfung",createdAt:"2027-01-02T00:00:00Z",readAt:null,superseded:false}).success,true);
});
test("standalone moderation navigation retired, authorized exact route and report submission retained",()=>{
 const source=(path:string)=>readFileSync(new URL("../../"+path,import.meta.url),"utf8");
 const route=source("apps/web/src/app/[locale]/school/more/message-reports/page.tsx");
 assert.match(route,/search.report===undefined\)redirect/);
 assert.match(route,/readMessageReport\(/);
 assert.match(route,/exactReport=\{report.data\}/);
 assert.doesNotMatch(source("apps/web/src/app/[locale]/school/[tab]/page.tsx"),/\/more\/message-reports/);
 const native=source("apps/android/app/src/main/java/de/madrasty/app/identity/SchoolWorkspace.kt");
 assert.match(native,/"message_report"->WorkspacePage.MessageReports\(id\)/);
 assert.match(native,/exactReport=page.id/);
 assert.doesNotMatch(native,/add\(ManagementEntry\(R.string.chat_reports/);
 assert.match(source("apps/web/src/features/comms/ReportQueue.tsx"),/requestApi\("\/message-reports",messageReportReceipt/);
});
