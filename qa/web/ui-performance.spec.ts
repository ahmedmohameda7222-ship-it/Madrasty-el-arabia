import { execFileSync } from "node:child_process";
import {mkdirSync,writeFileSync} from "node:fs";
import {expect,test,type Request} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {localOrigin,performanceProduction} from "../support/target";

for(const scenario of [
  {principal:"admin",persona:"admin",tab:"students",locale:"ar"},
  {principal:"teacher",persona:"teacher",tab:"attendance",locale:"de"},
  {principal:"guardian-ar",persona:"guardian",tab:"children",locale:"ar"},
] as const){
  test("record mobile navigation timings: "+scenario.persona,async({page,context},testInfo)=>{
    test.setTimeout(240_000);
    const school=schoolFixtures();
    const samples:{tab:string;iteration:number;navigationMs:number;urlMs:number;feedbackMs:number|null;resourceCount:number|null;longTasks:{count:number;durationMs:number}|null;requests:number;apiRequests:number;duplicateReads:number}[]=[];
    const baselineDiagnostic=process.env.QA_PERFORMANCE_BASELINE==="1";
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
        const cdp=await context.newCDPSession(page);
        await cdp.send("Network.enable");
        await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:100,downloadThroughput:625000,uploadThroughput:250000,connectionType:"cellular4g"});
      }
      await page.evaluate(()=>performance.setResourceTimingBufferSize(3000));
      for(let iteration=0;iteration<2;iteration++)for(const tab of [scenario.tab,"messages","calendar","more","home"]){
        const link=page.locator('.school-nav > a[href*="/school/'+tab+'"]');
        await expect(link).toBeVisible();
        console.log(`Navigation ${scenario.persona} ${iteration} ${tab}`);
        // Browser-monotonic click-to-DOM-feedback proxy (not physical display latency).
        await link.evaluate(target=>{
          const win=window as Window & {qaNavProbe?:{start:number|null;feedback:number|null;longTasks:PerformanceEntry[]|null;dispose:()=>void}};
          win.qaNavProbe?.dispose();
          const tasks:PerformanceEntry[]|null=typeof PerformanceObserver!=="undefined"&&PerformanceObserver.supportedEntryTypes.includes("longtask")?[]:null;
          const observer=tasks?new PerformanceObserver(list=>tasks.push(...list.getEntries())):null;
          observer?.observe({entryTypes:["longtask"]});
          const probe={start:null as number|null,feedback:null as number|null,longTasks:tasks,dispose:()=>{mutations.disconnect();observer?.disconnect();target.removeEventListener("click",start,true);}};
          const update=()=>{
            if(probe.start!==null&&probe.feedback===null&&(target.getAttribute("aria-current")==="page"||target.querySelector(".school-link-pending"))){
              requestAnimationFrame(()=>{if(probe.feedback===null)probe.feedback=performance.now();});
            }
          };
          const mutations=new MutationObserver(update);
          mutations.observe(document.querySelector(".school-nav")??target,{attributes:true,childList:true,subtree:true});
          function start(){probe.start=performance.now();update();}
          target.addEventListener("click",start,{capture:true,once:true});
          win.qaNavProbe=probe;
        });
        requests.clear();counting=true;
        const started=performance.now();
        await link.click({timeout:10_000});
        try{
          await expect(page).toHaveURL(new RegExp("/school/"+tab+"(?:\\?.*)?$"),{timeout:30_000});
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
        await expect(link).toHaveAttribute("aria-current","page");
        await expect(main).toBeVisible();
        await expect(main.locator(".school-route-loading")).toHaveCount(0);
        await expect(main.locator('[data-async-state="loading"]')).toHaveCount(0,{timeout:30_000});
        const navigationMs=Math.round(performance.now()-started);
        counting=false;
        const probe=await page.evaluate(()=>{
          const win=window as Window & {qaNavProbe?:{start:number|null;feedback:number|null;longTasks:PerformanceEntry[]|null;dispose:()=>void}};
          const p=win.qaNavProbe;
          if(!p||p.start===null)return {feedbackMs:null,resourceCount:null,longTasks:null};
          const start=p.start;
          const tasks=p.longTasks?.filter(entry=>entry.startTime>=start);
          const result={feedbackMs:p.feedback===null?null:Math.round(p.feedback-start),resourceCount:performance.getEntriesByType("resource").filter(entry=>entry.startTime>=start).length,longTasks:tasks?{count:tasks.length,durationMs:Math.round(tasks.reduce((sum,entry)=>sum+entry.duration,0))}:null};
          p.dispose();delete win.qaNavProbe;return result;
        });
        const entries=[...requests.entries()];
        samples.push({tab,iteration,navigationMs,urlMs,...probe,requests:entries.reduce((sum,[,count])=>sum+count,0),apiRequests:entries.filter(([key])=>new URL(key.slice(key.indexOf(" ")+1)).pathname.startsWith("/api/v1/")).reduce((sum,[,count])=>sum+count,0),duplicateReads:entries.filter(([key])=>key.startsWith("GET ")).reduce((sum,[,count])=>sum+Math.max(0,count-1),0)});
        await expect(main.locator('[data-async-state="error"],[data-async-state="forbidden"]')).toHaveCount(0);
      }
      expect(errors,"uncaught browser errors").toEqual([]);
    }finally{
      mkdirSync("qa-artifacts/performance",{recursive:true});
      writeFileSync("qa-artifacts/performance/navigation-"+scenario.persona+"-"+testInfo.project.name+"-"+network+".json",JSON.stringify({
        head:execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim(),eventSha:process.env.GITHUB_SHA??null,harnessSha:process.env.QA_PERFORMANCE_HARNESS_SHA??null,network,initial,environment:performanceProduction?"isolated synthetic QA (Next production, verified TLS)":"isolated synthetic QA (Next dev)",viewport:390,scenario,baselineDiagnostic,samples,failedNavigation,api,errors
      },null,2)+"\n");
      await school.close();
    }
  });
}
