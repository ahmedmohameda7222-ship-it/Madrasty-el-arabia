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

test("UI-T11-01 archived authorized Inbox row shows localized status without adding actions",async({page,context,browserName})=>{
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
      {locale:"de",dir:"ltr",filter:"Archiviert",menu:"Chat-Aktionen",
        icons:["Angeheftet","Stumm","Für dich archiviert"],actions:["Nicht mehr anheften","Ton einschalten","Zurückholen"]},
      {locale:"ar",dir:"rtl",filter:"الأرشيف",menu:"خيارات المحادثة",
        icons:["مثبتة","مكتومة","مؤرشفة لديك"],actions:["إلغاء التثبيت","إلغاء الكتم","إرجاع"]},
    ]){
      await context.addCookies([
        {...cookies,name:prefix+"madrasty-session",value:token,httpOnly:true},
        {...cookies,name:prefix+"madrasty-csrf",value:csrf},
        {...cookies,name:"madrasty-ui-locale",value:entry.locale},
      ]);
      await page.goto(`/${entry.locale}/school/messages`);
      await expect(page.locator("html")).toHaveAttribute("dir",entry.dir);
      await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
      const inbox=page.locator(".inbox-panel");
      // Bind the visible archive row to its backend identity, not to the full
      // message body, which only belongs to the opened Conversation.
      const row=inbox.locator(".comms-swipe-row").filter({
        has:page.locator(`a.comms-thread-row[href*="thread=${threadId}"]`),
      });
      const filter=inbox.getByRole("button",{name:entry.filter,exact:true});
      await filter.click();
      await expect(filter).toHaveAttribute("aria-pressed","true");
      await expect(row).toBeVisible();
      const link=row.locator(".comms-thread-row");
      expect(new URL((await link.getAttribute("href"))!,localOrigin).searchParams.get("thread")).toBe(threadId);
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(adapter==="android"?80:76);
      const avatar=link.locator(".native-avatar[data-size='48']");
      expect((await avatar.boundingBox())?.width).toBe(48);
      expect((await avatar.boundingBox())?.height).toBe(48);
      await expect(link.locator("time")).toHaveCSS("font-size","12px");
      const small=link.locator(".comms-thread-copy small");
      await expect(small).toHaveText(archived!.latestPreview!);
      const unread=await page.evaluate(({locale,count})=>new Intl.NumberFormat(locale).format(count),
        {locale:entry.locale,count:archived!.unread});
      const badge=link.locator(".notice-count");
      await expect(badge).toBeVisible();
      await expect(badge).toHaveText(unread);
      await expect(badge).toHaveAccessibleName((entry.locale==="ar"?"الرسائل غير المقروءة":"Ungelesene Nachrichten")+": "+unread);
      const badgeFit=await badge.evaluate(el=>{
        const node=el.firstChild!;
        const text=document.createRange();
        text.selectNodeContents(node);
        const box=el.getBoundingClientRect(),ink=text.getBoundingClientRect();
        return {width:box.width,height:box.height,left:ink.left-box.left,right:box.right-ink.right};
      });
      expect(badgeFit.width).toBeGreaterThanOrEqual(20);
      expect(badgeFit.height).toBeGreaterThanOrEqual(20);
      expect(badgeFit.left).toBeGreaterThanOrEqual(3);
      expect(badgeFit.right).toBeGreaterThanOrEqual(3);
      await expect(small).toHaveCSS("-webkit-line-clamp","2");
      const strip=link.locator(".comms-thread-indicators");
      await expect(strip.getByRole("img")).toHaveCount(3);
      for(const name of entry.icons){
        const marker=strip.getByRole("img",{name,exact:true});
        await expect(marker).toBeVisible();
        const rect=await marker.boundingBox();
        expect(rect?.width).toBe(16);
        expect(rect?.height).toBe(16);
      }
      expect((await strip.boundingBox())?.width).toBe(56);
      await expect(strip).toHaveCSS("gap","4px");
      const meta=link.locator(".comms-thread-meta");
      const [m,g]=await Promise.all([meta.boundingBox(),strip.boundingBox()]);
      expect(g!.x).toBeGreaterThanOrEqual(m!.x-1);
      expect(g!.x+g!.width).toBeLessThanOrEqual(m!.x+m!.width+1);
      await row.screenshot({path:`qa-artifacts/ui-after/inbox-archive-${adapter}-${entry.locale}.png`,animations:"disabled"});
      const opener=row.getByRole("button",{name:entry.menu,exact:true});
      if(adapter==="web")await opener.press("Enter");
      else await opener.tap();
      const menu=row.getByRole("group",{name:entry.menu,exact:true});
      await expect(menu.getByRole("button")).toHaveCount(3);
      for(const name of entry.actions)await expect(menu.getByRole("button",{name,exact:true})).toBeEnabled();
      expect(writes).toEqual([]);
      if(entry.locale==="ar"){
        const response=page.waitForResponse(r=>match(r.request().method(),r.url()));
        await menu.getByRole("button",{name:entry.actions[2],exact:true}).click();
        const result=await response;
        expect(result.ok()).toBe(true);
        expect(threadReaderState.parse((await result.json()).data)).toMatchObject({archived:false,pinned:true,muted:true});
        await expect(row).toHaveCount(0);
        expect(writes).toEqual([{archived:false}]);
        await filter.click();
        await expect(row).toBeVisible();
        await expect(row.getByRole("img",{name:entry.icons[2],exact:true})).toHaveCount(0);
      }
    }
  }finally{await school.close();}
});
