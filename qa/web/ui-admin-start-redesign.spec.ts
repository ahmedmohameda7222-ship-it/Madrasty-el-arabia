import {mkdirSync} from "node:fs";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {schoolClock as clock} from "../fixtures/clock";
import {localOrigin,performanceProduction} from "../support/target";

test("admin dashboard is compact, localized, theme-safe and uses real notebook and data",async({context})=>{
  test.setTimeout(180_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const teacher=await school.bearer("teacher","teacher");
    const {apple}=await setUpCalendar(school,admin);
    const path=`/attendance/classes/${apple.id}/days/${clock.day}`;
    const write=(suffix:string)=>({method:"POST" as const,token:teacher,persona:"teacher" as const,key:school.run+".visual."+suffix});
    const sheet=(await fixtureApi(school,path+"/open",{...write("open"),body:{},status:[200,201]})).payload.data;
    // A standalone visual run can prepare an open sheet; after overview.test.ts,
    // reuse the real immutable approved record rather than reopening or modifying it.
    if(sheet.state!=="approved"){
      await fixtureApi(school,`/attendance/sheets/${sheet.id}/mark-present`,{...write("mark"),body:{rows:sheet.rows.map((row:{id:string;revision:number})=>({rowId:row.id,revision:row.revision}))}});
      const current=(await fixtureApi(school,path,{token:teacher})).payload.data;
      await fixtureApi(school,`/attendance/sheets/${sheet.id}/approve`,{...write("approve"),body:{approvalRevision:current.approvalRevision,expectedRows:current.rows.map((row:{id:string;revision:number})=>({rowId:row.id,revision:row.revision}))}});
    }
    const dashboard=(await fixtureApi(school,"/school/work-queues",{token:admin})).payload.data;
    expect(dashboard.overview.attendance.present).toBeGreaterThan(0);
    const sessionCookie=performanceProduction?"__Host-madrasty-session":"madrasty-session";
    await context.addCookies([{name:sessionCookie,value:admin,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    mkdirSync("qa-artifacts/admin-start",{recursive:true});
    for(const locale of ["de","ar"] as const){
      const page=await context.newPage();
      try{
      await page.setViewportSize({width:320,height:844});
      await page.goto(`/${locale}/school/home`,{waitUntil:"domcontentloaded"});
      await expect(page.locator("html")).toHaveAttribute("lang",locale);
      for(const width of [320,390])for(const theme of ["light","dark"] as const){
      await page.setViewportSize({width,height:844});
      await page.emulateMedia({colorScheme:theme});
      const main=page.locator(".school-content");
      await expect(main.locator(".admin-start-hero .role-hero img")).toHaveAttribute("src","/notebook-admin.svg",{timeout:30000});
      await expect(main.locator(".admin-start-metrics > div")).toHaveCount(3);
      await expect(main.locator(".admin-start-ring")).toBeVisible();
      await expect(main.locator(".admin-start-split")).toBeVisible();
      await expect(main.locator(".admin-start-actions a")).toHaveCount(6);
      await expect(main.locator('.admin-start-actions a[href$="/more/invoices?view=all&state=open"]')).toBeVisible();
      const points=await main.evaluate(el=>({actions:el.querySelector('.admin-start-actions')!.getBoundingClientRect().top,metrics:el.querySelector('.admin-start-metrics')!.getBoundingClientRect().top}));
      expect(points.actions).toBeLessThan(points.metrics);
      await expect(main.locator("a.group-row")).toHaveCount(0);
      await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},theme);
      await main.evaluate(el=>el.scrollTop=0);
      if(width===390){
        await page.waitForFunction(()=>{const group=document.querySelector(".admin-start-actions");return !!group&&group.getAnimations({subtree:true}).every(a=>a.playState!=="running"&&!a.pending);});
        // Strict first viewport: no scrollIntoView, no clipping by the pinned
        // mobile navigation, exact action coverage before the long task hero.
        const first=await main.evaluate(el=>{
          const nav=document.querySelector(".school-nav")!.getBoundingClientRect();
          const clip=el.getBoundingClientRect();
          const links=[...el.querySelectorAll<HTMLAnchorElement>(".admin-start-actions a")];
          const bounds=links.slice(0,3).map(a=>{const r=a.getBoundingClientRect();return {href:a.getAttribute("href"),left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};});
          return {bounds,scroll:el.scrollTop,width:window.innerWidth,top:clip.top,bottom:Math.min(clip.bottom,nav.top,window.innerHeight),
            hero:el.querySelector(".admin-start-hero")!.getBoundingClientRect().top};
        });
        expect(first.scroll).toBe(0);
        expect(first.bounds.map(b=>b.href)).toEqual([`/${locale}/school/students`,`/${locale}/school/students?add=family`,`/${locale}/school/more/invoices?view=all&state=open`]);
        for(const box of first.bounds){
          expect(box.width).toBeGreaterThanOrEqual(44);expect(box.height).toBeGreaterThanOrEqual(44);
          expect(box.left).toBeGreaterThanOrEqual(0);expect(box.right).toBeLessThanOrEqual(first.width);
          expect(box.top).toBeGreaterThanOrEqual(first.top);
          expect(box.bottom).toBeLessThanOrEqual(Math.min(first.bottom,first.hero));
        }
      }
      const sizes=await main.evaluate(el=>({client:el.clientWidth,scroll:el.scrollWidth}));
      expect(sizes.scroll-sizes.client).toBeLessThanOrEqual(1);
      await page.screenshot({path:`qa-artifacts/admin-start/${locale}-${width}-${theme}-top.png`,animations:"disabled"});
      await main.evaluate(el=>el.scrollTop=el.scrollHeight);
      await page.screenshot({path:`qa-artifacts/admin-start/${locale}-${width}-${theme}-bottom.png`,animations:"disabled"});
      }
      }finally{await page.close();}
    }
    // Real ordinary Admins share operational permissions under the established
    // membership contract; true non-Admins must never receive the quick actions.
    const rootCaps=(await fixtureApi(school,"/auth/capabilities",{token:admin,persona:"admin"})).payload.data as string[];
    for(const principal of ["finance","office"] as const){
      const token=await school.bearer(principal,"admin");
      const scoped=(await fixtureApi(school,"/school/work-queues",{token,persona:"admin"})).payload.data;
      expect(scoped.overview.students).toBe(dashboard.overview.students);
      const caps=(await fixtureApi(school,"/auth/capabilities",{token,persona:"admin"})).payload;
      expect([...caps.data].sort()).toEqual(rootCaps.filter(key=>key!=="access.manage").sort());
      expect(caps.meta.mayManageStaffAccess).toBe(false);
      await context.addCookies([{name:sessionCookie,value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      const page=await context.newPage();
      try{
        await page.setViewportSize({width:390,height:844});
        await page.goto("/de/school/home");
        await expect(page.locator(".admin-start-actions a")).toHaveCount(6,{timeout:30000});
        await expect(page.locator('.admin-start-actions a[href$="/students"]')).toBeVisible();
        await expect(page.locator('.admin-start-actions a[href$="/students?add=family"]')).toBeVisible();
        await expect(page.locator('.admin-start-actions a[href$="/more/invoices?view=all&state=open"]')).toBeVisible();
      }finally{await page.close();}
    }
    for(const [principal,persona] of [["teacher","teacher"],["guardian-de","guardian"]] as const){
      const token=await school.bearer(principal,persona);
      const denied=(await fixtureApi(school,"/school/work-queues",{token,persona})).payload.data;
      expect(denied.queues).toEqual([]);expect(denied.overview).toBeUndefined();
      expect((await fixtureApi(school,"/auth/capabilities",{token,persona})).payload.data).toEqual([]);
      await context.addCookies([{name:sessionCookie,value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      const page=await context.newPage();
      try{
        await page.setViewportSize({width:390,height:844});
        await page.goto("/de/school/home");
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona",persona);
        await expect(page.locator("[data-home-guide]")).toBeVisible({timeout:30000});
        await expect(page.locator(".admin-start-actions")).toHaveCount(0);
      }finally{await page.close();}
    }
  }finally{await school.close();}
});
