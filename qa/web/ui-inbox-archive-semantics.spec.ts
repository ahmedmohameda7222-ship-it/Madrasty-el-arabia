import {randomUUID} from "node:crypto";
import {mkdir} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {threadReaderState} from "../../packages/contracts/src/comms/messages";
import {threadSummary} from "../../packages/contracts/src/comms/threads";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_INBOX_ARCHIVE_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T11-01 historic archived parent thread remains in combined inbox without archive UI or preference write",async({page,context,browserName})=>{
  test.setTimeout(110_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    await setUpCalendar(school,await school.bearer("admin","admin"));
    const token=await school.bearer("guardian-de","guardian"),teacher=await school.bearer("teacher","teacher");
    const auth={token,persona:"guardian" as const};
    const contacts=(await fixtureApi(school,"/directory",auth)).payload.data;
    const target=contacts.find((item:{displayName:string})=>item.displayName==="يوسف عبد الرحمن محمود")?.target;
    expect(target).toBeTruthy();
    const threadId=(await fixtureApi(school,"/threads",{...auth,method:"POST",key:randomUUID(),body:{target},status:[200,201]})).payload.data.threadId;
    const clientMessageId=randomUUID();
    const preview=("QA Nachricht مرحبا Schule "+clientMessageId.slice(0,8)+" ").repeat(13).trim();
    await fixtureApi(school,`/threads/${threadId}/messages`,{token:teacher,persona:"teacher",method:"POST",
      key:clientMessageId,status:201,body:{clientMessageId,body:preview}});
    const stateEndpoint=`/threads/${threadId}/state`;
    const initial=threadReaderState.parse((await fixtureApi(school,stateEndpoint,{...auth,method:"PATCH",
      body:{archived:true,pinned:true,muted:true}})).payload.data);
    expect(initial).toMatchObject({archived:true,pinned:true,muted:true});
    // The authoritative Inbox intentionally only supplies a bounded preview.
    const archived=threadSummary.array().parse((await fixtureApi(school,"/threads?limit=30&includeEmpty=false&archived=true",auth)).payload.data)
      .find(row=>row.id===threadId);
    expect(archived).toMatchObject({archived:true,pinned:true,muted:true});
    expect(archived?.latestPreview).toBe(preview.slice(0,140));
    expect(archived?.unread).toBeGreaterThan(0);
    const cookies={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
    const prefix=performanceProduction?"__Host-":"";
    const csrf=randomUUID().replaceAll("-","")+randomUUID().replaceAll("-","");
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    const writes:unknown[]=[];
    const match=(m:string,u:string)=>m==="PATCH"&&new URL(u).pathname===`/api/v1${stateEndpoint}`;
    page.on("request",r=>{if(match(r.method(),r.url()))writes.push(r.postDataJSON());});
    for(const entry of [
      {locale:"de",dir:"ltr",filter:"Archiviert",menu:"Chat-Aktionen",archiveIcon:"Für dich archiviert",actions:["Nicht mehr anheften","Ton einschalten"]},
      {locale:"ar",dir:"rtl",filter:"الأرشيف",menu:"خيارات المحادثة",archiveIcon:"مؤرشفة لديك",actions:["إلغاء التثبيت","إلغاء الكتم"]},
    ]){
      await context.addCookies([{...cookies,name:prefix+"madrasty-session",value:token,httpOnly:true},
        {...cookies,name:prefix+"madrasty-csrf",value:csrf},{...cookies,name:"madrasty-ui-locale",value:entry.locale}]);
      await page.goto(`/${entry.locale}/school/messages?archived=1`);
      await expect(page.locator("html")).toHaveAttribute("dir",entry.dir);
      const inbox=page.locator(".inbox-panel"),row=inbox.locator(".comms-swipe-row").filter({has:page.locator(`a.comms-thread-row[href*="thread=${threadId}"]`)});
      await expect(row).toBeVisible();await expect(inbox.getByRole("button",{name:entry.filter,exact:true})).toHaveCount(0);
      const link=row.locator(".comms-thread-row");expect(new URL((await link.getAttribute("href"))!,localOrigin).searchParams.get("thread")).toBe(threadId);
      await expect(link.locator(".native-avatar")).toHaveCount(0);
      await expect(link.locator(".comms-thread-copy small")).toHaveText(archived!.latestPreview!);
      await expect(link.locator(".notice-count")).toBeVisible();await expect(link.getByRole("img",{name:entry.archiveIcon,exact:true})).toHaveCount(0);
      await row.screenshot({path:`qa-artifacts/ui-after/inbox-archive-${adapter}-${entry.locale}.png`,animations:"disabled"});
      await row.getByRole("button",{name:entry.menu,exact:true}).click();
      const menu=row.getByRole("group",{name:entry.menu,exact:true});await expect(menu.getByRole("button")).toHaveCount(2);
      for(const name of entry.actions)await expect(menu.getByRole("button",{name,exact:true})).toBeEnabled();
      expect(writes).toEqual([]);
      const combined=threadSummary.array().parse((await fixtureApi(school,"/threads?limit=30&includeEmpty=false&includeArchived=true",auth)).payload.data);
      expect(combined.find(r=>r.id===threadId)).toMatchObject({archived:true,pinned:true,muted:true});
    }
  }finally{await school.close();}
});
