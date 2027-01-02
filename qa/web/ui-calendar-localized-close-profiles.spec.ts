import {mkdir} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_CALENDAR_LOCALIZED_CLOSE_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T12-05 A03 Arabic Calendar Close and UI-T01-10 A09 bilingual eyebrow use the real adapter",async({context,browserName})=>{
  test.setTimeout(90_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  const writes:string[]=[];
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {year}=await setUpCalendar(school,admin);
    const readYear=async()=>{
      const {payload}=await fixtureApi(school,"/school/years",{token:admin,persona:"admin"});
      const item=(payload.data as {id:string;revision:number;teachingWeekdays:number[]}[]).find(row=>row.id===year.id);
      expect(item,"the exact authorized synthetic year").toBeTruthy();
      return item!;
    };
    const before=await readYear();
    await context.addCookies([{
      name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,
      url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax",
    }]);
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/school/"),async route=>{
      const request=route.request(),method=request.method();
      if(method!=="GET"&&method!=="HEAD"){
        writes.push(method+" "+new URL(request.url()).pathname);
        await route.abort();
      }else await route.continue();
    });

    await mkdir("qa-artifacts/ui-after",{recursive:true});
    for(const sample of [
      {locale:"de",dir:"ltr",eyebrow:"SCHULORGANISATION",title:"Schuljahr und Kalender"},
      {locale:"ar",dir:"rtl",eyebrow:"تنظيم المدرسة",title:"السنة الدراسية والتقويم"},
    ] as const){
      const route=`/${sample.locale}/school/more/calendar`;
      // Each adapter represents the corresponding installed UI language;
      // a leftover German device cookie correctly overrides the Arabic URL.
      await context.addCookies([{name:"madrasty-ui-locale",value:sample.locale,url:localOrigin}]);
      // This case verifies each localized surface, not a live language switch.
      // Let the previous document close before booting the next locale.
      const page=await context.newPage();
      try{
        const response=await page.goto(route);
        expect(response?.status()).toBe(200);
        const shell=page.locator(".school-shell");
        await expect(shell).toHaveAttribute("data-platform",adapter);
        await expect(page.locator("html")).toHaveAttribute("lang",sample.locale);
        await expect(page.locator("html")).toHaveAttribute("dir",sample.dir);
        const heading=page.getByRole("heading",{level:1,name:sample.title,exact:true});
        const eyebrow=page.getByText(sample.eyebrow,{exact:true});
        await expect(heading).toBeVisible();
        await expect(eyebrow).toBeVisible();
        const bounds=await eyebrow.evaluate(async node=>{
          await document.fonts.ready;
          const style=getComputedStyle(node);
          const box=node.getBoundingClientRect();
          const range=document.createRange();range.selectNodeContents(node);
          const ink=range.getBoundingClientRect();
          const title=node.nextElementSibling?.getBoundingClientRect(),group=node.parentElement?.getBoundingClientRect();
          const intro=node.closest('[data-calendar-ready]')?.querySelector('p[class*="yearRange"]');
          if(!title||!group||!intro)throw Error("Calendar eyebrow must be sampled in its real heading group");
          const support=getComputedStyle(intro);
          return {
            font:parseFloat(style.fontSize),line:parseFloat(style.lineHeight),family:style.fontFamily,
            supportFont:parseFloat(support.fontSize),supportLine:parseFloat(support.lineHeight),
            box:{left:box.left,right:box.right,top:group.top,titleTop:title.top},
            ink:{left:ink.left,right:ink.right,top:ink.top,bottom:ink.bottom},
          };
        });
        expect(bounds.font,"A09 live Calendar eyebrow font").toBeGreaterThanOrEqual(12);
        expect(bounds.line,"A09 live Calendar eyebrow line height").toBeGreaterThanOrEqual(16);
        expect(bounds.ink.right).toBeGreaterThan(bounds.ink.left);
        expect(bounds.ink.left).toBeGreaterThanOrEqual(bounds.box.left-1);
        expect(bounds.ink.right).toBeLessThanOrEqual(bounds.box.right+1);
        expect(bounds.ink.top).toBeGreaterThanOrEqual(bounds.box.top-1);
        expect(bounds.ink.bottom).toBeLessThanOrEqual(bounds.box.titleTop+1);
        if(sample.locale==="ar"){
          // The eyebrow is a caption (A09), not a 1.5× supporting role.
          // Measure the actual confirmed year date range for P1-04.
          expect(bounds.supportLine+.05,"Arabic Calendar year date range leading").toBeGreaterThanOrEqual(bounds.supportFont*1.5);
          expect(bounds.family).toContain("IBM Plex Sans Arabic");
        }
        await heading.locator("..").screenshot({
          path:`qa-artifacts/ui-after/calendar-eyebrow-${adapter}-${sample.locale}.png`,animations:"disabled",timeout:8000,
        });

        // The exact German modal Close already passed R222 in all adapters.
        // The Arabic Close in R159 was the language sheet, not this modal.
        if(sample.locale==="de") continue;
        const opener=page.getByRole("button",{name:"تعديل أيام الدراسة",exact:true});
        await expect(opener).toBeEnabled();
        if(adapter==="web")await opener.click();else await opener.tap();
        const dialog=page.getByRole("dialog",{name:"تعديل أيام الدراسة",exact:true});
        await expect(dialog).toBeVisible();
        const close=dialog.getByRole("button",{name:"إغلاق",exact:true});
        await expect(close).toBeVisible();
        await expect(close).toHaveAccessibleName("إغلاق");
        await expect(close).toHaveText("×");
        await expect(dialog.getByRole("button",{name:/^Close$/i})).toHaveCount(0);
        await close.locator("..").screenshot({
          path:`qa-artifacts/ui-after/calendar-localized-close-${adapter}-ar.png`,animations:"disabled",timeout:8000,
        });
        if(adapter==="web"){
          await close.focus();
          await close.press("Enter");
        }else await close.tap();
        await expect(dialog).toHaveCount(0);
        await expect(opener).toBeFocused();
        await expect(page).toHaveURL(new URL(route,localOrigin).href);
        await expect(heading).toBeVisible();
        await expect(shell).toHaveAttribute("data-platform",adapter);
      }finally{await page.close();}
    }
    expect(await readYear()).toEqual(before);
  }finally{
    try{expect(writes,"no browser Calendar or school writes during localized Close").toEqual([]);}
    finally{await school.close();}
  }
});
