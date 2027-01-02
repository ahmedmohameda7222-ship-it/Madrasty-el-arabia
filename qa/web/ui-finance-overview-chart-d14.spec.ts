import {createHash} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {receiptMutation} from "../../packages/contracts/src/finance/receipts";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_FINANCE_CHART_D14_ADAPTER??"android";
if(!["android","ios","web"].includes(adapter))throw Error("Unknown Finance chart adapter");
const imageDir="qa-artifacts/ui-after", manifestDir="qa-artifacts/ui-manifests";
const path="/api/v1/finance/overview", fixture="v3-finance-receipt-chart-d14-magnitude-and-motion";
const copy={
  de:{title:"Finanzübersicht",details:"Zahlungen der letzten 6 Monate",filters:"Bericht filtern",month:"Abrechnungsmonat",
    submit:"Bericht anzeigen",cash:"Bar",bank:"Überweisung"},
  ar:{title:"نظرة مالية",details:"المدفوعات آخر ٦ شهور",filters:"تصفية التقرير",month:"شهر إصدار الرسوم",
    submit:"عرض التقرير",cash:"نقدي",bank:"تحويل بنكي"},
} as const;
type Trace={events:{kind:string;t:number;elapsed:number}[];frames:{t:number;size:number;running:number;paintFraction:number}[]};
type Row={month:string;cash:number;bank:number};
type Overview={month:string;schoolMonth:string;currency:string;months:Row[]};
const monthsBefore=(month:string,offset:number)=>{
  const [year,value]=month.split("-").map(Number);
  return new Date(Date.UTC(year,value-1-offset,1,12)).toISOString().slice(0,7);
};
const clean=(value:string)=>value.replace(/[\u061c\u200e\u200f\u2066-\u2069]/g,"").replace(/\s+/gu," ").trim();

test("UI-T12-13 signed Admin FinanceOverview D14 common magnitude, meaningful motion, and quiet refresh",async({browser,browserName})=>{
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
      return {month:key,cash:populated?(key===current?2100:key===previous?700:0):0,bank:populated&&key===current?700:0};
    });
    // Fail if the supposedly disposable ledger contains other activity.
    // The subsequent expected values are hand-derived from these commands,
    // never from the browser payload nor from the component's computed bars.
    expect(before.months).toEqual(expected(current,false));
    expect(prior.months).toEqual(expected(previous,false));
    const issued:string[]=[];
    for(const entry of [{method:"cash",amountMinor:2100,month:current},{method:"bank",amountMinor:700,month:current},{method:"cash",amountMinor:700,month:previous}] as const){
      const recorded=receiptMutation.parse((await fixtureApi(school,"/finance/receipts",{
        token:finance,persona:"admin",method:"POST",status:201,key:school.run+".v3-chart-d14."+entry.month+"."+entry.method,
        body:{method:entry.method,amountMinor:entry.amountMinor,externalReceiptRef:school.run+"-V3-CHART-D14-"+entry.month+"-"+entry.method,receivedDate:entry.month+"-01",
          currency:"EUR",verified:true},
      })).payload.data);
      issued.push(recorded.id);
    }
    expect(new Set(issued).size).toBe(3);
    expect((await overview(current)).months).toEqual(expected(current,true));
    expect((await overview(previous)).months).toEqual(expected(previous,true));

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
        // Only observed native CSS/WAAPI state, paint frames and trusted events;
        // never animate or alter app DOM from the witness itself.
        await page.addInitScript(()=>{
          type Motion={kind:string;t:number;elapsed:number};
          type Frame={t:number;size:number;running:number;paintFraction:number};
          const value={events:[] as Motion[],frames:[] as Frame[]};
          Object.assign(window,{__v3ChartD14:value});
          const selector="main details > ul > li > div[aria-hidden=true]";
          for(const kind of ["animationstart","animationend","transitionrun","transitionstart","transitionend"]){
            document.addEventListener(kind,event=>{
              if(event.isTrusted&&event.target instanceof Element&&event.target.closest(selector))
                value.events.push({kind,t:performance.now(),elapsed:(event as AnimationEvent).elapsedTime});
            },true);
          }
          function record(t:number){
            const tracks=[...document.querySelectorAll(selector)].filter(track=>track.getBoundingClientRect().width>0);
            const row=tracks[tracks.length-1];
            if(row&&value.frames.length<2000){
              const segments=[...row.querySelectorAll(":scope > span")],at=row.getBoundingClientRect();
              value.frames.push({t,size:tracks.length,running:tracks.reduce((n,track)=>n+track.getAnimations({subtree:true})
                .filter(animation=>animation.playState==="running").length,0),
                paintFraction:segments.reduce((n,segment)=>n+segment.getBoundingClientRect().width,0)/at.width});
            }
            requestAnimationFrame(record);
          }
          requestAnimationFrame(record);
        });
        const checkpoint=()=>page.evaluate(()=>performance.now());
        const observe=(start:number)=>page.evaluate(start=>{
          const value=(window as unknown as {__v3ChartD14:{events:{kind:string;t:number;elapsed:number}[];
            frames:{t:number;size:number;running:number;paintFraction:number}[]}}).__v3ChartD14;
          return {events:value.events.filter(item=>item.t>=start),frames:value.frames.filter(item=>item.t>=start)};
        },start);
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
        const initialStart=await checkpoint();
        await summary.click();
        await expect(detail).toHaveAttribute("open","");
        const capture=async(tag:string)=>{
          const screenshot=await detail.screenshot();
          const name=imageDir+"/finance-overview-chart-d14-"+adapter+"-"+locale+"-"+tag+".png";
          await writeFile(name,screenshot);
          screenshots.push({path:name,sha256:createHash("sha256").update(screenshot).digest("hex")});
        };
        const assertChart=async(rows:Row[],motion:"no-preference"|"reduce")=>{
          const chart=detail.getByRole("list");
          await expect(chart.getByRole("listitem")).toHaveCount(6);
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
            const max=Math.max(...rows.map(value=>value.cash+value.bank),1);
            const share=[row.cash/max,row.bank/max];
            const [cash,bank]=geometry.bars;
            expect(Math.abs(cash[0]-geometry.left)).toBeLessThanOrEqual(1);
            expect(Math.abs(bank[0]-cash[0]-cash[1])).toBeLessThanOrEqual(1);
            for(const [idx,bar] of geometry.bars.entries())expect(Math.abs(bar[1]-geometry.span*share[idx])).toBeLessThanOrEqual(1.5);
            if(motion==="reduce")expect(geometry.running).toBe(0);
            trackWidths.push(geometry.bars.map(bar=>Math.round(bar[1])));
          }
          return trackWidths;
        };
        const settle=async(start:number)=>{
          // The caller has witnessed the opened or newly confirmed chart.
          // Observe a full D14 target window after that readiness checkpoint,
          // without dropping earlier frames/events captured since the action.
          // Pre-submit network/render latency must not consume this window.
          const ready=await checkpoint();
          await expect.poll(async()=>{const {frames}=await observe(ready);
            return frames.length>1?frames.at(-1)!.t-frames[0].t:0;
          },{timeout:4_000}).toBeGreaterThanOrEqual(550);
          return observe(start);
        };
        const initialTrace=await settle(initialStart);
        const normal=await assertChart(expected(current,true),"no-preference");
        await capture("current");
        const filter=page.getByRole("dialog",{name:labels.filters,exact:true});
        const openFilter=page.getByRole("button",{name:labels.filters,exact:true});
        const field=filter.getByLabel(labels.month,{exact:true});
        const submit=filter.getByRole("button",{name:labels.submit,exact:true});
        const apply=async(month:string)=>{
          // The approved filter sheet closes on Apply, even on quiet refresh.
          await expect(openFilter).toBeVisible();
          await openFilter.click();
          await expect(filter).toBeVisible();
          await field.fill(month);
          await expect(field).toHaveValue(month);
          const request=respond(month),start=await checkpoint();
          await submit.click();
          await expect(filter).toBeHidden();
          expect((await request).status()).toBe(200);
          await expect(page).toHaveURL(url=>url.searchParams.get("period")===month);
          await expect(summary).toBeVisible();
          if(await detail.getAttribute("open")===null)await summary.click();
          await expect(detail.getByRole("listitem").last().locator(":scope > bdi")).toHaveText(month);
          return start;
        };
        const periodTrace=await settle(await apply(previous));
        const priorWidths=await assertChart(expected(previous,true),"no-preference");
        await capture("changed-period");
        const quietTrace=await settle(await apply(previous));
        expect(await assertChart(expected(previous,true),"no-preference")).toEqual(priorWidths);
        await page.emulateMedia({reducedMotion:"reduce"});
        const reducedTrace=await settle(await apply(current));
        expect(await assertChart(expected(current,true),"reduce")).toEqual(normal);
        await capture("reduced");
        expect(reads).toEqual([current,previous,previous,current]);
        expect(writes).toEqual([]);
        samples.push({locale,initial:expected(current,true),previous:expected(previous,true),normal,priorWidths,
          initialTrace,periodTrace,quietTrace,reducedTrace,overviewReads:reads,financialBrowserWrites:writes,pendingUnknownWasNotChart:true});
      }finally{release();await ctx.close();}
    }
    expect((await overview(current)).months).toEqual(expected(current,true));
    expect((await overview(previous)).months).toEqual(expected(previous,true));
    await mkdir(manifestDir,{recursive:true});
    await writeFile(manifestDir+"/finance-overview-chart-d14-"+adapter+".json",JSON.stringify({
      caseId:"UI-T12-13",scope:"Web Admin FinanceOverview chart only",fixture,adapter,browserName,
      assertionCount:1,samples,screenshots,confirmedReceiptCount:issued.length,
      noDataApplicability:"provider generates six rows; true zero proven, pending data remains unknown; empty payload not fabricated",
    },null,2)+"\n");
    // All four measurements must publish on a failure; diagnostics never
    // satisfy the gate themselves. Declared D14 400 ms is a target, not a
    // required exact frame; use a bounded 300–500 ms motion window.
    for(const sample of samples as {locale:string;initialTrace:Trace;periodTrace:Trace;quietTrace:Trace;reducedTrace:Trace}[]){
      for(const [phase,trace] of [["initial",sample.initialTrace],["period",sample.periodTrace]] as const){
        expect.soft(trace.frames.some(frame=>frame.running>0&&frame.paintFraction>0&&frame.paintFraction<0.98),
          sample.locale+" "+phase+" must paint intermediate bars").toBe(true);
        expect.soft(trace.events.some(event=>/end$/.test(event.kind)&&event.elapsed>=.3&&event.elapsed<=.5),
          sample.locale+" "+phase+" must end a trusted 300–500ms bar motion").toBe(true);
      }
      for(const [phase,trace] of [["quiet",sample.quietTrace],["reduced",sample.reducedTrace]] as const){
        expect.soft(trace.events,sample.locale+" "+phase+" events").toEqual([]);
        expect.soft(trace.frames.every(frame=>frame.running===0&&frame.paintFraction>=.98),
          sample.locale+" "+phase+" must paint full magnitude immediately").toBe(true);
      }
    }
  }finally{await school.close();}
});
