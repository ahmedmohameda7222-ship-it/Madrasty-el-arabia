import {createHash} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {receiptMutation} from "../../packages/contracts/src/finance/receipts";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_FINANCE_CHART_ADAPTER??"android";
if(!["android","ios","web"].includes(adapter))throw Error("Unknown Finance chart adapter");
const imageDir="qa-artifacts/ui-after", manifestDir="qa-artifacts/ui-manifests";
const path="/api/v1/finance/overview", fixture="v3-finance-receipt-chart-cash-bank-isolated";
const copy={
  de:{title:"Finanzübersicht",details:"Zahlungen der letzten 6 Monate",filters:"Bericht filtern",month:"Abrechnungsmonat",
    submit:"Bericht anzeigen",cash:"Bar",bank:"Überweisung"},
  ar:{title:"نظرة مالية",details:"المدفوعات آخر ٦ شهور",filters:"تصفية التقرير",month:"شهر إصدار الرسوم",
    submit:"عرض التقرير",cash:"نقدي",bank:"تحويل بنكي"},
} as const;
type Row={month:string;cash:number;bank:number};
type Overview={month:string;schoolMonth:string;currency:string;months:Row[]};
const monthsBefore=(month:string,offset:number)=>{
  const [year,value]=month.split("-").map(Number);
  return new Date(Date.UTC(year,value-1-offset,1,12)).toISOString().slice(0,7);
};
const clean=(value:string)=>value.replace(/[\u061c\u200e\u200f\u2066-\u2069]/g,"").replace(/\s+/gu," ").trim();

test("UI-T12-13 actual Admin FinanceOverview renders authorized cash and bank bars with matching localized text",async({browser,browserName})=>{
  test.setTimeout(180_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  const screenshots:{path:string;sha256:string}[]=[];
  const samples:unknown[]=[];
  await mkdir(imageDir,{recursive:true});
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    // The isolated school has no currency/time zone until Admin configures it.
    await setUpCalendar(school,admin);
    const finance=await school.bearer("finance","admin");
    const auth={token:admin,persona:"admin" as const};
    const overview=async(month?:string):Promise<Overview>=>
      (await fixtureApi(school,"/finance/overview"+(month?"?month="+month:""),auth)).payload.data;
    const before=await overview();
    const current=before.schoolMonth,previous=monthsBefore(current,1);
    expect(before.month).toBe(current);
    expect(before.currency).toBe("EUR");
    const prior=(await overview(previous));
    const expected=(month:string,populated:boolean):Row[]=>Array.from({length:6},(_,index)=>{
      const key=monthsBefore(month,5-index);
      return {month:key,cash:populated&&key===current?2100:0,bank:populated&&key===current?700:0};
    });
    // Fail if the supposedly disposable ledger contains other activity.
    // The subsequent expected values are hand-derived from these commands,
    // never from the browser payload nor from the component's computed bars.
    expect(before.months).toEqual(expected(current,false));
    expect(prior.months).toEqual(expected(previous,false));
    const issued:string[]=[];
    for(const entry of [{method:"cash",amountMinor:2100},{method:"bank",amountMinor:700}] as const){
      const recorded=receiptMutation.parse((await fixtureApi(school,"/finance/receipts",{
        token:finance,persona:"admin",method:"POST",status:201,key:school.run+".v3-chart."+entry.method,
        body:{...entry,externalReceiptRef:school.run+"-V3-CHART-"+entry.method,receivedDate:current+"-01",
          currency:"EUR",verified:true},
      })).payload.data);
      issued.push(recorded.id);
    }
    expect(new Set(issued).size).toBe(2);
    expect((await overview(current)).months).toEqual(expected(current,true));
    expect((await overview(previous)).months).toEqual(expected(previous,false));

    for(const locale of ["de","ar"] as const){
      const labels=copy[locale];
      const format=(minor:number)=>clean(new Intl.NumberFormat(locale==="de"?"de-DE":"ar-EG",
        {style:"currency",currency:"EUR"}).format(minor/100));
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,
        ignoreHTTPSErrors:performanceProduction,serviceWorkers:"block",reducedMotion:"no-preference",
        locale:locale==="de"?"de-DE":"ar-EG"});
      let release=()=>{};
      const gate=new Promise<void>(resolve=>{release=resolve;});
      const reads:string[]=[];
      const writes:string[]=[];
      let firstReached=false;
      try{
        await ctx.addCookies([{name:(performanceProduction?"__Host-":"")+"madrasty-session",value:admin,url:localOrigin,
          httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
        await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/finance/"),async route=>{
          const req=route.request(),u=new URL(req.url());
          if(!["GET","HEAD","OPTIONS"].includes(req.method())){
            writes.push(req.method()+" "+u.pathname);
            await route.abort();return;
          }
          if(u.pathname===path&&req.method()==="GET"){
            reads.push(u.searchParams.get("month")??"default");
            if(!firstReached){firstReached=true;await gate;}
          }
          await route.continue();
        });
        const page=await ctx.newPage();
        const appPath="/"+locale+"/school/more/finance-reports";
        const detail=page.locator("main details").filter({has:page.locator("summary").getByText(labels.details,{exact:true})});
        const respond=(month:string)=>page.waitForResponse(response=>{
          const url=new URL(response.url());
          return url.origin===localOrigin&&url.pathname===path&&response.request().method()==="GET"
            &&(url.searchParams.get("month")??"default")===month;
        });
        const first=page.waitForResponse(response=>{
          const url=new URL(response.url());
          return url.origin===localOrigin&&url.pathname===path&&response.request().method()==="GET";
        });
        await page.goto(appPath+"?period="+current,{waitUntil:"domcontentloaded"});
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
        await expect.poll(()=>firstReached).toBe(true);
        await expect(detail).toHaveCount(0);
        // Inspect the genuinely pending overview region, not unrelated cashbook
        // or ReportBody values that may resolve via their independent GETs.
        const overviewRegion=page.locator("[data-admin-finance-overview]");
        await expect(overviewRegion.locator(".skeleton-card").first()).toBeVisible();
        await expect(overviewRegion.locator('[data-async-state="loading"]')).toHaveCount(1);
        release();
        expect((await first).status()).toBe(200);
        expect(reads[0]).toBe(current);
        await page.getByRole("button",{name:locale==="ar"?"خيارات إضافية":"Weitere Optionen",exact:true}).click();
        const summary=detail.locator(":scope > summary");
        await expect(summary).toBeVisible();
        await summary.click();
        await expect(detail).toHaveAttribute("open","");
        const capture=async(tag:string)=>{
          const screenshot=await detail.screenshot();
          const name=imageDir+"/finance-overview-chart-"+adapter+"-"+locale+"-"+tag+".png";
          await writeFile(name,screenshot);
          screenshots.push({path:name,sha256:createHash("sha256").update(screenshot).digest("hex")});
        };
        const assertChart=async(rows:Row[],motion:"no-preference"|"reduce")=>{
          const chart=detail.getByRole("list");
          await expect(chart.getByRole("listitem")).toHaveCount(6);
          if(motion==="no-preference"){
            // This lane checks the final magnitude. The separate D14 lane
            // checks intermediate paints and actual duration without waiting.
            await expect.poll(()=>chart.evaluate(el=>el.getAnimations({subtree:true})
              .filter(animation=>animation.pending||animation.playState==="running").length)).toBe(0);
          }
          const trackWidths:number[][]=[];
          for(const [index,row] of rows.entries()){
            const item=chart.getByRole("listitem").nth(index);
            await expect(item.locator(":scope > bdi")).toHaveText(row.month);
            await expect.poll(async()=>clean(await item.locator(":scope > strong").innerText())).toBe(format(row.cash+row.bank));
            await expect.poll(async()=>clean(await item.locator(":scope > small").innerText()))
              .toBe(labels.cash+": "+format(row.cash)+" · "+labels.bank+": "+format(row.bank));
            const track=item.locator(":scope > div[aria-hidden=true]");
            const geometry=await track.evaluate(el=>{
              const rect=el.getBoundingClientRect(),bars=[...el.querySelectorAll(":scope > span")].map(node=>node.getBoundingClientRect());
              const parent=el.parentElement!,label=parent.querySelector(":scope > bdi")!;
              return {left:rect.left,span:rect.width,bars:bars.map(bar=>[bar.left,bar.width]),
                labelPx:parseFloat(getComputedStyle(label).fontSize),
                running:el.getAnimations({subtree:true}).filter(animation=>animation.playState==="running").length};
            });
            expect(geometry.span).toBeGreaterThan(0);
            expect(geometry.bars).toHaveLength(2);
            expect(geometry.labelPx).toBeGreaterThanOrEqual(12);
            const share=row.cash||row.bank?[.75,.25]:[0,0];
            const [cash,bank]=geometry.bars;
            expect(Math.abs(cash[0]-geometry.left)).toBeLessThanOrEqual(1);
            expect(Math.abs(bank[0]-cash[0]-cash[1])).toBeLessThanOrEqual(1);
            for(const [idx,bar] of geometry.bars.entries())expect(Math.abs(bar[1]-geometry.span*share[idx])).toBeLessThanOrEqual(1.5);
            if(motion==="reduce")expect(geometry.running).toBe(0);
            trackWidths.push(geometry.bars.map(bar=>Math.round(bar[1])));
          }
          return trackWidths;
        };
        const normal=await assertChart(expected(current,true),"no-preference");
        await page.emulateMedia({reducedMotion:"reduce"});
        const reduced=await assertChart(expected(current,true),"reduce");
        expect(reduced).toEqual(normal);
        await capture("populated-reduced");
        const filter=page.getByRole("dialog",{name:labels.filters,exact:true});
        const openFilter=page.getByRole("button",{name:labels.filters,exact:true});
        await expect(openFilter).toBeVisible();
        await openFilter.click();
        await expect(filter).toBeVisible();
        const field=filter.getByLabel(labels.month,{exact:true});
        await field.fill(previous);
        await expect(field).toHaveValue(previous);
        const filtered=respond(previous);
        await filter.getByRole("button",{name:labels.submit,exact:true}).click();
        await expect(filter).toBeHidden();
        expect((await filtered).status()).toBe(200);
        await expect(page).toHaveURL(url=>url.searchParams.get("period")===previous);
        // Some loaders temporarily replace the <details> node; reopen the real
        // summary if the supported async path remounted it.
        await expect(summary).toBeVisible();
        if(await detail.getAttribute("open")===null)await summary.click();
        await expect(detail.getByRole("listitem").last().locator(":scope > bdi")).toHaveText(previous);
        const priorWidths=await assertChart(expected(previous,false),"reduce");
        await capture("previous-confirmed-zero");
        expect(reads.filter(read=>read===previous)).toHaveLength(1);
        expect(writes).toEqual([]);
        samples.push({locale,motion:["no-preference","reduce"],initial:expected(current,true),previous:expected(previous,false),
          normal,reduced,priorWidths,overviewReads:reads,financialBrowserWrites:writes,pendingUnknownWasNotChart:true});
      }finally{release();await ctx.close();}
    }
    expect((await overview(current)).months).toEqual(expected(current,true));
    expect((await overview(previous)).months).toEqual(expected(previous,false));
    await mkdir(manifestDir,{recursive:true});
    await writeFile(manifestDir+"/finance-overview-chart-"+adapter+".json",JSON.stringify({
      caseId:"UI-T12-13",scope:"Web Admin FinanceOverview chart only",fixture,adapter,browserName,
      assertionCount:1,samples,screenshots,confirmedReceiptCount:issued.length,
      noDataApplicability:"provider generates six rows; true zero proven, pending data remains unknown; empty payload not fabricated",
    },null,2)+"\n");
  }finally{await school.close();}
});
