import {createHash} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_CALENDAR_CAPTIONS_ADAPTER??"android";
const labels={
  de:{title:"Schuljahr und Kalender",top:"SCHULORGANISATION",day:"AUSGEWÄHLTER TAG",
    date:"AUSGEWÄHLTER TAG",weekday:["Mo","Di","Mi","Do","Fr","Sa","So"]},
  ar:{title:"السنة الدراسية والتقويم",top:"تنظيم المدرسة",day:"اليوم المحدد",
    date:"اليوم المحدد",weekday:["إث","ثل","أر","خم","جم","سب","أح"]},
} as const;

test("UI-T12-11 signed Calendar captions and visible weekday labels stay readable at actual compact width and large text",async({browser,browserName})=>{
  test.setTimeout(110_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures(),shots:{path:string;sha256:string}[]=[],results:unknown[]=[];
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),auth={token:admin,persona:"admin" as const};
    const {year}=await setUpCalendar(school,admin);
    const read=async()=> (await fixtureApi(school,"/school/years",auth)).payload.data;
    const before=await read();
    expect(before.some((row:{id:string})=>row.id===year.id)).toBe(true);
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    const metric=async(node:Locator)=>node.evaluate(el=>{
      const r=el.getBoundingClientRect(),css=getComputedStyle(el),rang=document.createRange();
      rang.selectNodeContents(el);
      const ink=Array.from(rang.getClientRects()).filter(rect=>rect.width>0&&rect.height>0);
      return {size:parseFloat(css.fontSize),line:parseFloat(css.lineHeight),ink:ink.length,
        contained:ink.length>0&&ink.every(k=>k.left>=r.left-1&&k.right<=r.right+1&&k.top>=r.top-1&&k.bottom<=r.bottom+1),
        withinPage:r.left>=-1&&r.right<=document.documentElement.clientWidth+1};
    });
    for(const locale of ["de","ar"] as const){
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,serviceWorkers:"block",viewport:{width:320,height:844}});
      try{
        const t=labels[locale];
        await ctx.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,url:localOrigin,
          httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
        let writes=0;
        await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/school/"),async route=>{
          if(!["GET","HEAD","OPTIONS"].includes(route.request().method())){writes++;await route.abort("failed");return;}
          await route.continue();
        });
        const page=await ctx.newPage();
        const signedYear=page.waitForResponse(response=>{
          const u=new URL(response.url());
          return u.origin===localOrigin&&u.pathname==="/api/v1/school/years"&&
            response.request().method()==="GET"&&response.status()===200;
        });
        expect((await page.goto("/"+locale+"/school/more/calendar",{waitUntil:"domcontentloaded"}))?.status()).toBe(200);
        const shell=page.locator(".school-shell"),heading=shell.getByRole("heading",{level:1,name:t.title,exact:true});
        await expect(shell).toHaveAttribute("data-platform",adapter);
        await expect(shell).toHaveAttribute("data-persona","admin");
        await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
        await expect(heading).toBeVisible();
        const top=heading.locator("..").getByText(t.top,{exact:true});
        const panel=shell.locator('section[class*="dayPanel"]'),
          detail=panel.getByText(t.day,{exact:true});
        const week=shell.locator('div[class*="weekHead"]');
        const date=shell.locator('label[class*="calendarDateFallback"]').getByLabel(t.date,{exact:true});
        await expect(top).toBeVisible();
        await expect(detail).toBeVisible();
        // This read is cookie-authorized through the real signed Admin
        // workspace; Calendar does not attach a persona header to this GET.
        const loadedYears=(await (await signedYear).json()).data;
        expect(Array.isArray(loadedYears)&&loadedYears.some((row:{id:string})=>row.id===year.id)).toBe(true);
        const capture=async(tag:string,active:Locator)=>{
          const path="qa-artifacts/ui-after/calendar-captions-"+adapter+"-"+locale+"-"+tag+".png";
          const bytes=await active.screenshot({path,animations:"disabled",timeout:8_000});
          shots.push({path,sha256:createHash("sha256").update(bytes).digest("hex")});
        };
        for(const scale of [100,200] as const){
          await page.setViewportSize({width:320,height:844});
          await page.evaluate(value=>{document.documentElement.style.fontSize=value+"%";},scale);
          await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
          const ratio=scale/100;
          const values=[await metric(top),await metric(detail)];
          const info=locale+" "+scale+"% "+JSON.stringify(values);
          for(const value of values){
            expect.soft(value.size,info).toBeGreaterThanOrEqual(12*ratio-.01);
            expect.soft(value.line,info).toBeGreaterThanOrEqual(16*ratio-.01);
            if(locale==="ar")expect.soft(value.line,info).toBeGreaterThanOrEqual(1.5*value.size-.05);
            expect.soft(value.contained&&value.withinPage,info).toBe(true);
          }
          // The approved genuinely cramped pane may use the existing date
          // input instead of the seven-column grid. Do not require a hidden
          // weekday to render, or count fallback as a weekday measurement.
          const fallback=await date.isVisible();
          if(!await week.isVisible())await expect(date).toBeVisible();
          const docOver=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
          expect.soft(docOver,"Calendar document narrow "+info).toBeLessThanOrEqual(1);
          await capture(scale+"-narrow",heading.locator(".."));
          // At 200%, the approved 15.125rem month threshold needs 484px
          // of calendar content. Keep the compact fallback check above and
          // independently exercise all seven real labels where the grid fits.
          const visibleWeekdayViewport=scale===100?430:640;
          await page.setViewportSize({width:visibleWeekdayViewport,height:844});
          await expect(week).toBeVisible();
          const weekday=week.locator(":scope > span");
          await expect(weekday).toHaveText([...t.weekday]);
          const weekdays=[];
          for(let index=0;index<t.weekday.length;index++){
            const item=await metric(weekday.nth(index));
            weekdays.push(item);
            expect.soft(item.size,locale+" weekday "+index+" "+scale).toBeGreaterThanOrEqual(12*ratio-.01);
            expect.soft(item.contained&&item.withinPage,locale+" weekday "+index+" "+scale).toBe(true);
          }
          await capture(scale+"-weekdays",week);
          results.push({locale,scale,compactViewport:320,visibleWeekdayViewport,fallback,values,weekdays,docOver});
        }
        expect(writes).toBe(0);
      }finally{await ctx.close();}
    }
    expect(await read()).toEqual(before);
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/calendar-captions-"+adapter+".json",JSON.stringify({
      candidate:process.env.GITHUB_SHA??null,caseId:"UI-T12-11",owner:"WF-061",adapter,fixture:school.run,
      selectedWrites:0,results,shots,
    },null,2)+"\n");
    expect(shots).toHaveLength(8);
  }finally{await school.close();}
});
