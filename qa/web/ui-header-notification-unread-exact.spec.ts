import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {noticeCount} from "../../packages/contracts/src/comms/notifications";
import {headerNoticeCountFixture} from "../fixtures/header-notice-count";
import {schoolFixtures} from "../fixtures/school";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_HEADER_NOTICE_COUNT_ADAPTER??"android";
const text={
  de:{title:"Benachrichtigungen",unread:"Ungelesen",profile:"Profil"},
  ar:{title:"الإشعارات",unread:"غير المقروءة",profile:"الملف الشخصي"},
} as const;

test("UI-T01-08 signed header notification bell exposes exact 0 1 99 100 independently of Inbox badges",async({browser,browserName})=>{
  test.setTimeout(300_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  const contexts:Awaited<ReturnType<typeof browser.newContext>>[]=[];
  try{
    const fixture=await headerNoticeCountFixture(school);
    const targets=[];
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    for(const locale of ["de","ar"] as const){
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,viewport:{width:320,height:844},serviceWorkers:"block"});
      contexts.push(ctx);
      await ctx.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:fixture.viewer.token,
        url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
      const page=await ctx.newPage();
      const quiet={writes:0};
      await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/"),async route=>{
        if(["GET","HEAD","OPTIONS"].includes(route.request().method()))return route.continue();
        quiet.writes++; await route.abort();
      });
      targets.push({locale,page,quiet});
    }
    const observations=[];
    for(const count of [0,1,99,100] as const){
      await fixture.advance(count);
      for(const {locale,page,quiet} of targets){
        await page.bringToFront();
        const t=text[locale];
        const actual=page.waitForResponse(r=>{
          const u=new URL(r.url());
          return u.origin===localOrigin&&u.pathname==="/api/v1/notifications/count"&&r.request().method()==="GET";
        });
        await page.goto("/"+locale+"/school/home",{waitUntil:"domcontentloaded"});
        const response=await actual;
        expect(response.status()).toBe(200);
        expect(response.request().headers()["x-school-persona"]).toBe("guardian");
        expect(noticeCount.parse((await response.json()).data).unread).toBe(count);
        const shell=page.locator(".school-shell"),header=shell.locator(":scope > .school-header");
        await expect(shell).toHaveAttribute("data-platform",adapter);
        await expect(shell).toHaveAttribute("data-persona","guardian");
        await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
        const amount=await page.evaluate(({locale,count})=>new Intl.NumberFormat(locale).format(count),{locale,count});
        const bellName=count>0?t.title+" · "+t.unread+" "+amount:t.title;
        const bell=header.getByRole("link",{name:bellName,exact:true});
        await expect(bell).toBeVisible();
        const profile=header.getByRole("button",{name:t.profile,exact:true});
        await expect(profile).toBeVisible();
        const badge=bell.locator(".notice-count");
        if(count>0){
          await expect(badge).toHaveText(count>99?"99+":amount);
          await expect(badge).toHaveAttribute("aria-hidden","true");
        }else await expect(badge).toHaveCount(0);
        await expect(shell.locator("nav.school-nav .chat-nav-count")).toHaveCount(0);
        const geometry=await bell.evaluate((el,locale)=>{
          const parent=el.closest(".school-header");
          const actions=el.closest(".header-actions");
          const brand=parent?.querySelector(".brand"),profile=actions?.querySelector(".account-profile-action");
          if(!parent||!actions||!brand||!profile)throw Error("Actual two-action SchoolHeader required");
          const badge=el.querySelector(".notice-count"),svg=el.querySelector("svg");
          if(!svg)throw Error("Actual notification icon required");
          const a=el.getBoundingClientRect(),p=profile.getBoundingClientRect(),l=brand.getBoundingClientRect();
          const scoped=parent.getBoundingClientRect(),b=badge?.getBoundingClientRect(),g=svg.getBoundingClientRect();
          const inBox=(inner:DOMRect,outer:DOMRect)=>inner.left>=outer.left-1&&inner.right<=outer.right+1&&inner.top>=outer.top-1&&inner.bottom<=outer.bottom+1;
          const apart=(a:DOMRect,b:DOMRect)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)<=1||Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)<=1;
          const range=document.createRange();if(badge)range.selectNodeContents(badge);
          const ink=badge?range.getBoundingClientRect():null;
          return {
            visibleActions:Array.from(actions.querySelectorAll(":scope > :is(a,button)")).filter(node=>node.getBoundingClientRect().width>0).length,
            declaredOrder:actions.firstElementChild===el&&el.nextElementSibling===profile,
            mirrored:locale==="ar"?a.left>p.left:a.left<p.left,
            separate:inBox(a,scoped)&&inBox(p,scoped)&&apart(a,p)&&apart(a,l)&&apart(p,l),
            intact:!b||(!!ink&&ink.width>0&&inBox(b,a)&&inBox(ink,b)&&apart(b,g)&&apart(b,p)&&apart(b,l)),
          };
        },locale);
        const detail=locale+" "+count+" "+JSON.stringify(geometry);
        expect.soft(geometry.visibleActions,detail).toBe(2);
        expect.soft(geometry.declaredOrder,detail).toBe(true);
        expect.soft(geometry.mirrored,detail).toBe(true);
        expect.soft(geometry.separate,detail).toBe(true);
        expect.soft(geometry.intact,detail).toBe(true);
        if(count===100||count===0)await header.screenshot({path:"qa-artifacts/ui-after/header-notice-"+adapter+"-"+locale+"-"+count+".png",animations:"disabled"});
        expect(quiet.writes).toBe(0);
        observations.push({locale,count,geometry,writes:quiet.writes});
      }
      expect(await fixture.unread()).toBe(count);
    }
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/header-notice-"+adapter+".json",JSON.stringify({
      caseId:"UI-T01-08",owner:"WU-013-notification-action",profile:adapter,width:320,
      fixture:"one-isolated-class-real-distinct-news-projections",...fixture.summary(),observations,
    }));
  }finally{
    try{for(const context of contexts)await context.close();}finally{await school.close();}
  }
});
