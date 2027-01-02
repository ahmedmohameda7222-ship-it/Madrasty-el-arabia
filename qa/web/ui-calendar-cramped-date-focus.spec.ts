import {createHash} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_CALENDAR_CRAMPED_DATE_ADAPTER??"android";
const browserOptions=browserOptionsFor(adapter);
test.use({...browserOptions,serviceWorkers:"block"});
const copy={
  de:{heading:"Schuljahr und Kalender",newYear:"Neues Schuljahr",from:"Beginn des Schuljahres",
    to:"Letzter Tag des Schuljahres",next:"Weiter",dir:"ltr"},
  ar:{heading:"السنة الدراسية والتقويم",newYear:"سنة دراسية جديدة",from:"بداية السنة الدراسية",
    to:"آخر يوم في السنة الدراسية",next:"التالي",dir:"rtl"},
} as const;

test("UI-T07-06 actual Calendar date overlay keeps keyboard focus and scroll access at cramped browser height",async({page,context,browserName})=>{
  test.setTimeout(110_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures(),snapshots:{path:string;sha256:string}[]=[],observations:unknown[]=[];
  let writes=0;
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),auth={token:admin,persona:"admin" as const};
    const {year}=await setUpCalendar(school,admin);
    const read=async()=>(await fixtureApi(school,"/school/years",auth)).payload.data;
    const before=await read();
    expect(before.some((entry:{id:string})=>entry.id===year.id)).toBe(true);
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,url:localOrigin,
      httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/school/"),async route=>{
      if(!["GET","HEAD","OPTIONS"].includes(route.request().method())){writes++;return route.abort();}
      return route.continue();
    });
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    const roomy=browserOptions.viewport,short={width:adapter==="web"?1280:320,height:260};
    for(const locale of ["de","ar"] as const){
      const labels=copy[locale];
      await page.setViewportSize(roomy);
      await context.addCookies([{name:"madrasty-ui-locale",value:locale,url:localOrigin,
        secure:performanceProduction,sameSite:"Lax"}]);
      const path="/"+locale+"/school/more/calendar";
      expect((await page.goto(path,{waitUntil:"domcontentloaded"}))?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("dir",labels.dir);
      await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
      await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
      await expect(page.getByRole("heading",{level:1,name:labels.heading,exact:true})).toBeVisible();
      const opener=page.getByRole("button",{name:locale==="de"?"Schuljahr-Optionen":"خيارات السنة الدراسية",exact:true});
      if(adapter==="web")await opener.click();else await opener.tap();
      const create=page.getByRole("button",{name:labels.newYear,exact:true});
      const dialog=page.getByRole("dialog",{name:labels.newYear,exact:true});
      const from=dialog.getByLabel(labels.from,{exact:true}),to=dialog.getByLabel(labels.to,{exact:true});
      const next=dialog.getByRole("button",{name:labels.next,exact:true});
      if(adapter==="web")await create.click();else await create.tap();
      await expect(dialog).toBeVisible();
      await expect(from).toHaveAttribute("type","date");
      await expect(to).toHaveAttribute("type","date");
      const values=await Promise.all([from.inputValue(),to.inputValue()]);
      const focusByTab=async(target:Locator)=>{
        // Date controls may have multiple built-in keyboard segments.
        for(let i=0;i<14;i++){
          if(await target.evaluate(el=>el===el.ownerDocument.activeElement))return;
          await page.keyboard.press("Tab");
          expect(await dialog.evaluate(el=>el.contains(el.ownerDocument.activeElement))).toBe(true);
        }
        await expect(target).toBeFocused();
      };
      const visibleAndReachable=async(target:Locator)=>{
        const measured=await target.evaluate(el=>{
          const rect=el.getBoundingClientRect(),panel=el.closest("dialog")!;
          const bounds=panel.getBoundingClientRect();
          const w=window.visualViewport?.width??window.innerWidth,h=window.visualViewport?.height??window.innerHeight;
          const vx=window.visualViewport?.offsetLeft??0,vy=window.visualViewport?.offsetTop??0;
          const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
          const hit=document.elementFromPoint(x,y);
          return {width:w,height:h,scroll:Math.round(panel.scrollTop),overflow:panel.scrollHeight-panel.clientHeight,
            inside:rect.width>0&&rect.height>0&&rect.top>=Math.max(vy,bounds.top)-1&&rect.left>=vx-1&&
              rect.bottom<=Math.min(vy+h,bounds.bottom)+1&&rect.right<=vx+w+1,
            reachable:hit===el||!!hit&&el.contains(hit)};
        });
        expect(measured.inside).toBe(true);
        expect(measured.reachable).toBe(true);
        return measured;
      };
      const capture=async(tag:string)=>{
        const png=await page.screenshot({animations:"disabled",timeout:8_000});
        const file=`qa-artifacts/ui-after/calendar-cramped-date-${adapter}-${locale}-${tag}.png`;
        await writeFile(file,png);
        snapshots.push({path:file,sha256:createHash("sha256").update(png).digest("hex")});
      };

      await focusByTab(from);
      // Actual browser resize to a bounded viewport; no fabricated
      // VisualViewport event or claim that a system soft keyboard appeared.
      await page.setViewportSize(short);
      await expect.poll(()=>page.evaluate(()=>window.innerHeight)).toBe(short.height);
      await expect(from).toBeFocused();
      const focusedMeasure=await visibleAndReachable(from);
      expect(focusedMeasure.overflow).toBeGreaterThan(0);
      await capture("focused-date");
      await focusByTab(to);
      await visibleAndReachable(to);
      await focusByTab(next);
      await expect(next).toBeEnabled();
      const actionMeasure=await visibleAndReachable(next);
      expect(actionMeasure.scroll).toBeGreaterThan(focusedMeasure.scroll);
      await capture("reachable-action");
      expect(await Promise.all([from.inputValue(),to.inputValue()])).toEqual(values);
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(opener).toBeFocused();
      await expect(opener).toBeVisible();
      await expect(page).toHaveURL(new URL(path,localOrigin).href);
      observations.push({locale,focusedMeasure,actionMeasure,exactReturn:true,noDraftMutation:true});
    }
    expect(await read()).toEqual(before);
    expect(writes).toBe(0);
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile(`qa-artifacts/ui-manifests/calendar-cramped-date-${adapter}.json`,JSON.stringify({
      caseId:"UI-T07-06",owner:"WF-061",adapter,condition:"cramped-browser-viewport-fallback-not-os-ime",
      fixture:"signed-isolated-admin-calendar",observations,screenshots:snapshots,writes,
    }));
  }finally{await school.close();}
});
