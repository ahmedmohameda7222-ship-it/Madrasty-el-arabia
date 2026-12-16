import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {directoryEntrySchema,threadCount,threadDetail,threadReceipt} from "../../packages/contracts/src";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_UNREAD_COUNT_ADAPTER??"android";
const labels={
  de:{nav:"Kontakt",row:"Ungelesene Nachrichten",description:(n:number)=>n+" ungelesene Nachrichten"},
  ar:{nav:"التواصل",row:"الرسائل غير المقروءة",description:(n:number)=>n+" رسائل غير مقروءة"},
} as const;

async function boxRelations(badge:Locator,ownerSelector:string,peerSelectors:string[]){
  return badge.evaluate((el,{ownerSelector,peerSelectors})=>{
    const owner=el.closest(ownerSelector);
    if(!owner)throw Error("Badge has no real owning control");
    const b=el.getBoundingClientRect(),a=owner.getBoundingClientRect();
    const overlap=(r:DOMRect)=>Math.max(0,Math.min(r.right,b.right)-Math.max(r.left,b.left))
      *Math.max(0,Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top));
    const peers=peerSelectors.map(selector=>Array.from((owner.parentElement??owner).querySelectorAll(selector))
      .filter(node=>node!==el&&!node.contains(el)&&node.getClientRects().length>0)
      .map(node=>overlap(node.getBoundingClientRect())));
    const range=document.createRange();range.selectNodeContents(el);
    const ink=range.getBoundingClientRect();
    return {width:b.width,height:b.height,
      inside:b.left>=a.left-1&&b.right<=a.right+1&&b.top>=a.top-1&&b.bottom<=a.bottom+1,
      inkInside:ink.width>0&&ink.left>=b.left-1&&ink.right<=b.right+1&&ink.top>=b.top-1&&ink.bottom<=b.bottom+1,
      overlaps:peers,
    };
  },{ownerSelector,peerSelectors});
}

test("UI-T01-08 signed Inbox row and Contact tab expose real unread 0 1 99 and 100 without overlap",async({browser,browserName})=>{
  test.setTimeout(240_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  const contexts:Awaited<ReturnType<typeof browser.newContext>>[]=[];
  try{
    await school.seed();
    await setUpCalendar(school,await school.bearer("admin","admin"));
    const guardian={token:await school.bearer("guardian-de","guardian"),persona:"guardian"} as const;
    const teacher={token:await school.bearer("teacher","teacher"),persona:"teacher"} as const;
    const directory=directoryEntrySchema.array().parse((await fixtureApi(school,"/directory?limit=100",guardian)).payload.data);
    const target=directory.find(item=>item.target.kind==="person"&&item.displayName==="يوسف عبد الرحمن محمود");
    expect(target).toBeTruthy();
    const first=randomUUID();
    // The viewer's own real message makes the exact row visible at zero unread.
    const id=threadReceipt.parse((await fixtureApi(school,"/threads",{
      ...guardian,method:"POST",key:first,status:[200,201],
      body:{target:target!.target,firstMessage:{clientMessageId:first,body:"QA synthetic unread-count fixture"}},
    })).payload.data).threadId;
    const path="/threads/"+id, messageIds=new Set<string>();
    const peek=async()=>threadDetail.parse((await fixtureApi(school,path,guardian)).payload.data);
    const total=async()=>threadCount.parse((await fixtureApi(school,"/threads/count",guardian)).payload.data).unread;
    expect((await peek()).unread).toBe(0);
    expect(await total()).toBe(0);
    // Confirm real sender participation; do not make a DB role or browser response override.
    await fixtureApi(school,path,teacher);
    const pages=[];
    for(const locale of ["de","ar"] as const){
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,viewport:{width:320,height:844},serviceWorkers:"block"});
      contexts.push(ctx);
      await ctx.addCookies([
        {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:guardian.token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
        {name:"madrasty-ui-locale",value:locale,url:localOrigin},
      ]);
      pages.push({locale,page:await ctx.newPage()});
    }
    const before=(await peek()).readThroughSeq, observations=[];
    const png="qa-artifacts/ui-after";
    await mkdir(png,{recursive:true});
    let sent=0;
    for(const count of [0,1,99,100]){
      // Exactly one outstanding real provider send; preserve idempotency per message.
      for(;sent<count;sent++){
        const key=randomUUID();
        const posted=(await fixtureApi(school,path+"/messages",{...teacher,method:"POST",key,status:201,
          body:{clientMessageId:key,body:"QA unread-count synthetic message "+(sent+1)},
        })).payload.data as {id:string};
        expect(posted.id).toBeTruthy();
        expect(messageIds.has(posted.id)).toBe(false);
        messageIds.add(posted.id);
      }
      const detail=await peek();
      expect(detail.unread).toBe(count);
      expect(detail.readThroughSeq).toBe(before);
      expect(await total()).toBe(count);
      for(const {locale,page} of pages){
        // Isolate this document's authoritative count: bringing a prior Inbox
        // forward can start its focus revalidation just before navigation.
        await page.goto("about:blank");
        await page.bringToFront();
        const t=labels[locale],authority=page.waitForResponse(r=>{
          const u=new URL(r.url());
          return u.origin===localOrigin&&u.pathname==="/api/v1/threads/count"&&r.request().method()==="GET";
        });
        await page.goto("/"+locale+"/school/messages");
        const response=await authority;
        expect(response.status()).toBe(200);
        expect(threadCount.parse((await response.json()).data).unread).toBe(count);
        await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
        const shell=page.locator(".school-shell");
        await expect(shell).toHaveAttribute("data-platform",adapter);
        await expect(shell).toHaveAttribute("data-persona","guardian");
        const row=page.locator(".comms-thread-row").filter({hasText:target!.displayName});
        await expect(row).toHaveCount(1);
        await expect(row).toHaveAttribute("href",new RegExp("[?&]thread="+id+"(?:&|$)"));
        await expect(row).toBeVisible();
        const tab=page.locator("nav.school-nav").getByRole("link",{name:t.nav,exact:true});
        await expect(tab).toBeVisible();
        const rowBadge=row.locator(".notice-count"),tabBadge=tab.locator(".chat-nav-count");
        const header=shell.locator(":scope > .school-header .header-actions").locator(":scope > :is(a,button):visible");
        const headerActions=await header.count();
        expect(headerActions).toBeGreaterThan(0);
        expect(headerActions).toBeLessThanOrEqual(2);
        // NotificationLink is a distinct /notifications/count consumer. Its
        // visible header slot is counted here, not claimed as a chat-count witness.
        if(count===0){
          await expect(rowBadge).toHaveCount(0);
          await expect(tabBadge).toHaveCount(0);
          await expect(tab).toHaveAccessibleDescription("");
          observations.push({locale,count,headerActions,rowBadge:false,tabBadge:false});
        }else{
          const shown=await page.evaluate(({locale,count})=>new Intl.NumberFormat(locale).format(count),{locale,count});
          await expect(row.getByRole("img",{name:t.row+": "+shown,exact:true})).toBeVisible();
          await expect(rowBadge).toHaveText(count>99?"99+":shown);
          await expect(tabBadge).toHaveText(count>99?"99+":String(count));
          await expect(tabBadge).toHaveAttribute("aria-hidden","true");
          await expect(tab).toHaveAccessibleDescription(t.description(count));
          const ink=await boxRelations(rowBadge,".comms-thread-row",[".comms-thread-copy",".comms-thread-row time",".comms-row-menu"]);
          const navInk=await boxRelations(tabBadge,"nav.school-nav > a",["a > span:not(.chat-nav-icon)","a > svg"]);
          for(const [kind,result] of [["row",ink],["tab",navInk]] as const){
            const detail=locale+" "+count+" "+kind+" "+JSON.stringify(result);
            expect.soft(result.inside,detail).toBe(true);
            expect.soft(result.inkInside,detail).toBe(true);
            expect.soft(result.overlaps.flat().length,detail).toBeGreaterThan(0);
            expect.soft(result.overlaps.flat().every(area=>area<=1),detail).toBe(true);
          }
          if(count===100){
            await row.screenshot({path:png+"/inbox-unread-row-"+adapter+"-"+locale+"-100.png",animations:"disabled"});
            await tab.screenshot({path:png+"/inbox-unread-tab-"+adapter+"-"+locale+"-100.png",animations:"disabled"});
          }
          observations.push({locale,count,headerActions,ink,navInk,rowAccessible:shown,tabAccessible:t.description(count)});
        }
      }
      expect(await total()).toBe(count);
      expect((await peek()).readThroughSeq).toBe(before);
    }
    expect(sent).toBe(100);
    expect(messageIds.size).toBe(100);
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/inbox-unread-"+adapter+".json",JSON.stringify({
      caseId:"UI-T01-08",profile:adapter,width:320,fixture:"one-authorized-teacher-to-guardian-thread",observations,
    }));
  }finally{
    try{for(const context of contexts)await context.close();}finally{await school.close();}
  }
});
