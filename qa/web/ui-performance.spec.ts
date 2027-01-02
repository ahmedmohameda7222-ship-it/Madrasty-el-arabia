import { execFileSync } from "node:child_process";
import {mkdirSync,writeFileSync} from "node:fs";
import {expect,test,type Request} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {localOrigin,performanceProduction} from "../support/target";
import {installNavigationProbe,collectNavigationProbe,primarySelector} from "../performance/navigation-probe.mjs";
import {assessLatency} from "../performance/acceptance-budget.mjs";
import {sampleRange} from "../performance/production-shards.mjs";

async function waitForPrimary(page:import("@playwright/test").Page,selector:string,path:string){
  await page.waitForFunction(({selector,path})=>{
    const main=document.querySelector(".school-content");
    return location.pathname===path&&!!main&&
      [...main.querySelectorAll(selector)].some(el=>el.getClientRects().length>0&&getComputedStyle(el).visibility!=="hidden")&&
      !main.querySelector(".school-route-loading,[data-async-state=loading],[data-async-state=error],[data-async-state=forbidden]");
  },{selector,path},{timeout:30_000});
}
async function throttle(context:import("@playwright/test").BrowserContext,page:import("@playwright/test").Page){
  const cdp=await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:100,downloadThroughput:625000,uploadThroughput:250000,connectionType:"cellular4g"});
}


for(const scenario of [
  {principal:"admin",persona:"admin",tab:"students",locale:"ar"},
  {principal:"teacher",persona:"teacher",tab:"attendance",locale:"de"},
  {principal:"guardian-ar",persona:"guardian",tab:"children",locale:"ar"},
] as const){
  test("record mobile navigation timings: "+scenario.persona,async({page,context,browser},testInfo)=>{
    const strict=performanceProduction&&process.env.QA_PR43_PERFORMANCE==="1";
    // Whole benchmark allowance only; the per-navigation timeout and latency
    // budgets are unchanged. Strict production executes 20 observations per route.
    const sampleBatch=strict&&process.env.QA_PERFORMANCE_SAMPLE_BATCH!==undefined?Number(process.env.QA_PERFORMANCE_SAMPLE_BATCH):null;
    const range=sampleBatch===null?{start:0,end:strict?20:2}:sampleRange(sampleBatch);
    test.setTimeout(sampleBatch!==null?150_000:strict?1_200_000:240_000);
    const school=schoolFixtures();
    const samples:{tab:string;iteration:number;navigationMs:number;urlMs:number;feedbackMs:number|null;resourceCount:number|null;longTasks:{count:number;durationMs:number}|null;requests:number;apiRequests:number;duplicateReads:number;routeCommitMs:number|null;firstReadyFrameMs:number|null;finalReadyFrameMs:number|null;observedAtMs:number|null;blockedTransitions:number|null;rollbacks:number|null;frameGapP95Ms:number|null}[]=[];
    const baselineDiagnostic=process.env.QA_PERFORMANCE_BASELINE==="1";
    const cold:{tab:string;iteration:number;readyMs:number|null;failure?:string}[]=[];
    const acceptance:Record<string,unknown>[]=[];
    const failedNavigation:{tab:string;iteration:number;elapsedMs:number;actualPath:string;reason:string}[]=[];
    const network=process.env.QA_PERFORMANCE_NETWORK==="throttled"?"throttled":"normal";
    let initial:Record<string,number>|null=null;
    const requests=new Map<string,number>();
    let counting=false;
    const requestListener=(request:Request)=>{
      if(!counting||new URL(request.url()).origin!==localOrigin)return;
      const key=request.method()+" "+request.url();
      requests.set(key,(requests.get(key)??0)+1);
    };
    page.on("request",requestListener);
    const api:{path:string;status:number;timing:string}[]=[];
    const errors:string[]=[];
    page.setDefaultTimeout(10_000);
    page.setDefaultNavigationTimeout(20_000);
    page.on("pageerror",error=>{errors.push(error.message);console.error("Browser runtime error:",error.message);});
    page.on("console",message=>{if(message.type()==="error")console.error("Browser console:",message.text());});
    try{
      await school.seed();
      const admin=await school.bearer("admin","admin");
      await setUpCalendar(school,admin);
      const token=scenario.persona==="admin"?admin:await school.bearer(scenario.principal,scenario.persona);
      const cookieName=performanceProduction?"__Host-madrasty-session":"madrasty-session";
      await context.addCookies([{name:cookieName,value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      if(performanceProduction){
        const secure=(await context.cookies(localOrigin)).find(cookie=>cookie.name===cookieName);
        expect(Boolean(secure?.secure&&secure.httpOnly&&secure.path==="/")).toBe(true);
      }
      await page.setViewportSize({width:390,height:844});
      page.on("response",response=>{
        const url=new URL(response.url());
        if(url.origin!==localOrigin||!url.pathname.startsWith("/api/v1/"))return;
        const path=url.pathname.replace(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gi,":id");
        api.push({path,status:response.status(),timing:response.headers()["server-timing"]??""});
      });
      const root="/"+scenario.locale+"/school/";
      const initialStart=performance.now();
      await page.goto(root+"home");
      const main=page.locator(".school-content");
      await expect(main).toBeVisible();
      await expect(main.locator(".school-route-loading,[data-async-state=loading]")).toHaveCount(0,{timeout:30_000});
      initial=await page.evaluate(()=>{
        const entry=performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming|undefined;
        return entry?{responseStart:Math.round(entry.responseStart),domInteractive:Math.round(entry.domInteractive),domContentLoaded:Math.round(entry.domContentLoadedEventEnd),load:Math.round(entry.loadEventEnd)}:{};
      });
      initial.usableMs=Math.round(performance.now()-initialStart);
      // Start throttling after the initial document. This intentionally measures
      // warm client navigation under a controlled slower connection, not a cold server.
      if(network==="throttled"){
        if(testInfo.project.name!=="chromium")throw Error("Throttled diagnostic requires Chromium");
        await throttle(context,page);
      }
      await page.evaluate(()=>performance.setResourceTimingBufferSize(3000));
      const tabs=[scenario.tab,"messages","calendar","more","home"];
      const headerSettings=scenario.persona==="guardian"&&await page.locator(".school-header a.account-settings-action").count()>0;
      const accountMenuSettings=scenario.persona==="guardian"&&!headerSettings;
      const destination=(tab:string)=>scenario.persona==="guardian"&&tab==="more"?`/${scenario.locale}/account/${baselineDiagnostic?"preferences":"profile"}`:root+tab;
      for(let iteration=range.start;iteration<range.end;iteration++)for(const tab of tabs){
        if(accountMenuSettings&&tab==="home"){
          // The approved standalone Settings screen has no main tabs. Return
          // to the recorded caller before the next, independent tab sample.
          const back=page.locator("a.more-back-link:visible").first();
          await expect(back).toBeVisible();
          await back.click();
          await expect(page).toHaveURL(new RegExp(root+"calendar(?:\\?.*)?$"));
        }
        let link=page.locator('.school-nav > a[href*="/school/'+tab+'"]');
        if(scenario.persona==="guardian"&&tab==="more"){
          if(headerSettings)link=page.locator(".school-header a.account-settings-action");
          else {
            const header=page.locator(".school-shell > .school-header");
            const profile=header.locator("button.account-profile-action");
            await expect(profile).toBeVisible();
            await profile.click();
            link=header.locator(baselineDiagnostic?'dialog.account-actions[open] a[href*="/account/preferences"]':'dialog.account-actions[open] a[href*="/account/profile"]');
          }
        }
        await expect(link).toBeVisible();
        console.log(`Navigation ${scenario.persona} ${iteration} ${tab}`);
        // Browser-monotonic click-to-DOM-feedback proxy (not physical display latency).
        await link.evaluate(installNavigationProbe,{
          primarySelector:strict?primarySelector(scenario.persona,tab,baselineDiagnostic):undefined,
          standalonePreferences:accountMenuSettings&&tab==="more",
          standalonePath:destination(tab),
        });
        requests.clear();counting=true;
        const started=performance.now();
        await link.click({timeout:10_000});
        try{
          await expect(page).toHaveURL(new RegExp(destination(tab)+"(?:\\?.*)?$"),{timeout:30_000});
        }catch(error){
          // The original main revision has a reproduced Students -> Messages
          // dead navigation under network throttling. Record it as a failed
          // observation, not a latency sample. Candidate assertions remain strict.
          if(!baselineDiagnostic||scenario.persona!=="admin"||tab!=="messages"||
             !new URL(page.url()).pathname.endsWith("/school/students"))throw error;
          failedNavigation.push({tab,iteration,elapsedMs:Math.round(performance.now()-started),
            actualPath:new URL(page.url()).pathname,reason:"Expected Messages; remained on Students"});
          console.warn("Historical baseline navigation failed; remaining samples for this role not attempted",failedNavigation[0]);
          expect(errors,"uncaught browser errors").toEqual([]);
          return;
        }
        const urlMs=Math.round(performance.now()-started);
        if(accountMenuSettings&&tab==="more"){
          await expect(page.locator(".school-nav")).toHaveCount(0);
        }else await expect(link).toHaveAttribute("aria-current","page");
        await expect(main).toBeVisible();
        await expect(main.locator(".school-route-loading")).toHaveCount(0);
        await expect(main.locator('[data-async-state="loading"]')).toHaveCount(0,{timeout:30_000});
        if(strict){
          try{
            await waitForPrimary(page,primarySelector(scenario.persona,tab,baselineDiagnostic),destination(tab));
            await page.waitForFunction(()=>((window as any).qaNavProbe?.readyFrames??0)>=2,undefined,{timeout:30_000});
            await expect(page).toHaveURL(new RegExp(destination(tab)+"(?:\\?.*)?$"));
          }catch(error){
            failedNavigation.push({tab,iteration,elapsedMs:Math.round(performance.now()-started),
              actualPath:new URL(page.url()).pathname,reason:"Primary readiness: "+primarySelector(scenario.persona,tab,baselineDiagnostic)});
            throw error;
          }
        }
        const navigationMs=Math.round(performance.now()-started);
        counting=false;
        const probe=await page.evaluate(collectNavigationProbe);
        const entries=[...requests.entries()];
        samples.push({tab,iteration,navigationMs,urlMs,...probe,requests:entries.reduce((sum,[,count])=>sum+count,0),apiRequests:entries.filter(([key])=>new URL(key.slice(key.indexOf(" ")+1)).pathname.startsWith("/api/v1/")).reduce((sum,[,count])=>sum+count,0),duplicateReads:entries.filter(([key])=>key.startsWith("GET ")).reduce((sum,[,count])=>sum+Math.max(0,count-1),0)});
        await expect(main.locator('[data-async-state="error"],[data-async-state="forbidden"]')).toHaveCount(0);
      }
      if(strict){
        // Cold = new isolated browser context with empty HTTP cache/storage,
        // authenticated using the same real session cookie. No prewarming.
        // Chromium shaping also starts before the initial document request.
        for(let iteration=range.start;iteration<range.end;iteration++)for(const tab of tabs){
          const fresh=await browser.newContext({viewport:{width:390,height:844}});
          try{
            await fresh.addCookies([{name:cookieName,value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
            const coldPage=await fresh.newPage();
            coldPage.on("pageerror",error=>errors.push(error.message));
            if(network==="throttled")await throttle(fresh,coldPage);
            await coldPage.goto(localOrigin+destination(tab),{waitUntil:"domcontentloaded",timeout:20_000});
            await waitForPrimary(coldPage,primarySelector(scenario.persona,tab,baselineDiagnostic),destination(tab));
            // Browser-monotonic document navigation to a rendered primary-content frame.
            const readyMs=await coldPage.evaluate(()=>new Promise<number>(resolve=>requestAnimationFrame(()=>resolve(Math.round(performance.now())))));
            await expect(coldPage).toHaveURL(new RegExp(destination(tab)+"(?:\\?.*)?$"));
            cold.push({tab,iteration,readyMs});
          }catch(error){cold.push({tab,iteration,readyMs:null,failure:String(error).slice(0,200)});}
          finally{await fresh.close();}
        }
        // Explicit slower mobile profile budget (100 ms RTT, 5 Mbps down,
        // 2 Mbps up). Local tap feedback remains the normal 100 ms target.
        if(sampleBatch===null){
        const warmBudget=network==="throttled"?2500:500,coldBudget=network==="throttled"?4000:1000;
        for(const tab of tabs){
          const warm=samples.filter(s=>s.tab===tab);
          const fresh=cold.filter(s=>s.tab===tab);
          const failures=failedNavigation.filter(s=>s.tab===tab).length;
          acceptance.push({tab,metric:"feedback",...assessLatency(warm.map(s=>s.feedbackMs),100,failures)});
          acceptance.push({tab,metric:"warm-primary",...assessLatency(warm.map(s=>s.finalReadyFrameMs),warmBudget,failures)});
          acceptance.push({tab,metric:"cold-primary",...assessLatency(fresh.map(s=>s.readyMs),coldBudget,fresh.filter(s=>s.failure).length)});
          const duplicates=warm.reduce((sum,s)=>sum+s.duplicateReads,0),rollbacks=warm.reduce((sum,s)=>sum+(s.rollbacks??1),0);
          acceptance.push({tab,metric:"duplicate-reads-and-rollbacks",count:warm.length,duplicates,rollbacks,pass:warm.length>=20&&duplicates===0&&rollbacks===0});
        }
        for(const result of acceptance)console.log("NAVIGATION ACCEPTANCE",JSON.stringify(result));
        if(!baselineDiagnostic)expect(acceptance.filter(result=>!result.pass),"production latency or completeness budget").toEqual([]);
        }
      }
      expect(errors,"uncaught browser errors").toEqual([]);
    }finally{
      mkdirSync("qa-artifacts/performance",{recursive:true});
      writeFileSync("qa-artifacts/performance/navigation-"+scenario.persona+"-"+testInfo.project.name+"-"+network+".json",JSON.stringify({
        head:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),eventSha:process.env.GITHUB_SHA??null,harnessSha:process.env.QA_PERFORMANCE_HARNESS_SHA??null,network,initial,environment:performanceProduction?"isolated synthetic QA (Next production, verified TLS)":"isolated synthetic QA (Next dev)",viewport:390,scenario,baselineDiagnostic,sampleBatch,samples,cold,acceptance,failedNavigation,api,errors
      },null,2)+"\n");
      await school.close();
    }
  });
}
