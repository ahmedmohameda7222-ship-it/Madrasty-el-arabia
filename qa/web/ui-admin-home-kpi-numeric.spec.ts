import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {workQueuesSchema} from "../../packages/contracts/src/school/work-queues";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_HOME_KPI_NUMERIC_ADAPTER??"android";
const text={
  de:{hero:"Aufgaben der Schule",suffix:"offene Aufgaben",cta:"Aufgaben öffnen",pending:"Schulaufgaben im Überblick",dir:"ltr"},
  ar:{hero:"مهام المدرسة",suffix:"مهام مفتوحة",cta:"فتح المهام",pending:"متابعة أعمال المدرسة",dir:"rtl"},
} as const;
const api="/school/work-queues";

test("UI-T12-13 signed Admin Home RoleHero shows one immediately exact primary operational KPI and keeps same-value refresh quiet",async({browser,browserName})=>{
  test.setTimeout(150_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  const observations=[];
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),auth={token:admin,persona:"admin" as const};
    await setUpCalendar(school,admin);
    const read=async()=>workQueuesSchema.parse((await fixtureApi(school,api,auth)).payload.data);
    const before=await read();
    if(before.setupRequired)throw Error("Expected configured signed Admin workspace");
    const reason="family_imports";
    expect(before.queues.find(row=>row.key===reason)).toMatchObject({state:"ready",count:0});
    const id=randomUUID();
    const csv=["familyKey,familyName,childKey,childName,guardianKey,guardianName,email,communicationLocale,payerCandidate",
      [id,"QA KPI Family",id+"-child","QA KPI Pupil",id+"-guardian","QA KPI Guardian",id+"@madrasty.invalid","de","yes"].join(",")].join("\n");
    // Real normal Admin upload creates one open noncommitted batch; no import
    // commit, notification delivery, or app counters/animation overrides.
    const job=await fixtureApi(school,"/school/family-imports",{...auth,method:"POST",key:id,status:201,
      body:{fileName:"qa-home-kpi.csv",mime:"text/csv",bytesBase64:Buffer.from(csv,"utf8").toString("base64")}});
    const readJob=async()=>(await fixtureApi(school,"/school/family-imports/"+job.payload.data.id+"/status",auth)).payload.data;
    const uncommitted=await readJob();
    expect(uncommitted.state).not.toBe("committed");
    const ready=await read();
    if(ready.setupRequired)throw Error("Expected ready isolated school");
    expect(ready.asOf).toBe(before.asOf);
    expect(ready.queues).toEqual(before.queues.map(row=>row.key===reason?{...row,count:1}:row));
    const base=before.queues.reduce((sum,row)=>sum+(row.state==="ready"&&row.key!=="noncontinuation_requests"?row.count:0),0);
    const expected=base+1;
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    for(const locale of ["de","ar"] as const){
      const label=text[locale];
      for(const motion of ["no-preference","reduce"] as const){
        const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,viewport:{width:320,height:844},
          reducedMotion:motion,serviceWorkers:"block"});
        let release!:()=>void;
        const barrier=new Promise<void>(r=>{release=r;});
        let held=false,invalid=false,writes=0,reads=0;
        try{
          await ctx.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
            {name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
          await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/"),async route=>{
            const req=route.request(),u=new URL(req.url());
            if(!["GET","HEAD","OPTIONS"].includes(req.method())){writes++;await route.abort();return;}
            if(u.pathname!=="/api/v1"+api||req.method()!=="GET")return route.continue();
            reads++;
            if(reads!==1)return route.continue();
            try{
              const response=await route.fetch();
              const parsed=workQueuesSchema.parse((await response.json()).data);
              invalid=response.status()!==200||req.headers()["x-school-persona"]!=="admin"||
                parsed.setupRequired===true||parsed.asOf!==ready.asOf||
                JSON.stringify(parsed.queues)!==JSON.stringify(ready.queues);
              held=true;
              await barrier;
              await route.fulfill({response});
            }catch{invalid=true;await route.abort().catch(()=>{});}
          });
          const page=await ctx.newPage();
          await page.addInitScript(()=>{
            const state={first:null as string|null,values:[] as string[],markers:[] as {duration:number;endTime:number}[]};
            Object.assign(window,{__v3HomeKpi:state});
            const record=()=>{
              const el=document.querySelector<HTMLElement>(".admin-start-hero .role-hero-summary");
              const parent=el?.closest(".admin-start-hero");
              const t=el?.textContent?.trim();
              if(t){
                if(state.first===null)state.first=t;
                if(state.values.at(-1)!==t&&state.values.length<30)state.values.push(t);
                for(const animation of parent?.getAnimations({subtree:true})??[]){
                  if(animation.playState!=="running"&&!animation.pending)continue;
                  const timing=animation.effect?.getComputedTiming();
                  if(timing&&typeof timing.duration==="number"&&state.markers.length<200)
                    state.markers.push({duration:timing.duration,endTime:timing.endTime});
                }
              }
              requestAnimationFrame(record);
            };
            requestAnimationFrame(record);
          });
          const href="/"+locale+"/school/home";
          await page.goto(href,{waitUntil:"domcontentloaded"});
          const shell=page.locator(".school-shell"),main=page.locator("#school-content");
          await expect(shell).toHaveAttribute("data-platform",adapter);
          await expect(shell).toHaveAttribute("data-persona","admin");
          await expect(page.locator("html")).toHaveAttribute("dir",label.dir);
          await expect.poll(()=>held||invalid,{timeout:15_000}).toBe(true);
          expect(invalid).toBe(false);
          const hero=main.getByRole("region",{name:label.hero,exact:true});
          await expect(hero.getByText(label.pending,{exact:true})).toBeVisible();
          await expect(hero.locator(".role-hero-summary")).toHaveCount(0);
          release();
          const rendered=page.locator(".admin-start-hero").getByRole("region",{name:label.hero,exact:true});
          const localeValue=await page.evaluate(({locale,expected})=>new Intl.NumberFormat(locale).format(expected),{locale,expected});
          const literal=localeValue+" "+label.suffix;
          const value=rendered.locator(".role-hero-summary");
          await expect(value).toHaveText(literal);
          await expect(value).toHaveAttribute("data-primary-kpi","true");
          const direct=ready.queues.filter(row=>row.key!=="noncontinuation_requests"&&row.state==="ready"&&row.count>0).slice(0,2);
          await expect(rendered.getByRole("link")).toHaveCount(1+direct.length);
          for(const row of direct)await expect(rendered.locator(`a[href="/${locale}${row.route}?asOf=${row.filters.asOf}"]`)).toBeVisible();
          await expect(rendered.getByRole("link",{name:label.cta,exact:true})).toHaveAttribute("href","/"+locale+"/school/home/tasks?asOf="+ready.asOf);
          const trace=()=>page.evaluate(()=>(window as unknown as {__v3HomeKpi:{first:string|null;values:string[];markers:{duration:number;endTime:number}[]}}).__v3HomeKpi);
          await expect.poll(async()=>(await trace()).first).toBe(literal);
          await expect.poll(async()=>rendered.evaluate(el=>el.getAnimations({subtree:true}).filter(x=>x.playState==="running").length)).toBe(0);
          const metrics=await value.evaluate(el=>{
            const cs=getComputedStyle(el),b=el.getBoundingClientRect();
            const r=document.createRange();r.selectNodeContents(el);
            const ink=Array.from(r.getClientRects());
            return {font:Number.parseFloat(cs.fontSize),line:Number.parseFloat(cs.lineHeight),variant:cs.fontVariantNumeric,
              within:ink.length>0&&ink.every(k=>k.left>=b.left-1&&k.right<=b.right+1&&k.top>=b.top-1&&k.bottom<=b.bottom+1)};
          });
          await rendered.screenshot({path:"qa-artifacts/ui-after/admin-home-kpi-"+adapter+"-"+locale+"-"+motion+".png",animations:"disabled"});
          // Real foregrounding can produce window focus on a host with
          // window focus, while these headless runners can report both tabs
          // focused at once. In that case send only the app's opaque focus
          // lifecycle event and require its genuine unchanged signed GET.
          // This is not a trusted OS focus or physical-device assertion.
          const park=await ctx.newPage();
          await park.bringToFront();
          const focusChanges=await page.evaluate(()=>!document.hasFocus());
          const refresh=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1"+api&&r.request().method()==="GET");
          const beforeRefresh=await trace();
          if(focusChanges){
            await page.bringToFront();
            await expect.poll(()=>page.evaluate(()=>document.hasFocus())).toBe(true);
          }else{
            await page.evaluate(()=>window.dispatchEvent(new FocusEvent("focus")));
          }
          const response=await refresh;
          expect(response.status()).toBe(200);
          expect(response.request().headers()["x-school-persona"]).toBe("admin");
          expect(workQueuesSchema.parse((await response.json()).data)).toEqual(ready);
          await expect(page).toHaveURL(new URL(href,localOrigin).href);
          await expect(value).toHaveText(literal);
          await page.evaluate(()=>new Promise<void>(resolve=>{const time=performance.now()+550;function next(){performance.now()>=time?resolve():requestAnimationFrame(next);}requestAnimationFrame(next);}));
          const afterRefresh=await trace();
          expect(afterRefresh.values).toEqual([literal]);
          expect(afterRefresh.markers).toEqual(beforeRefresh.markers);
          expect(beforeRefresh.markers.every(m=>m.endTime<=500)).toBe(true);
          if(motion==="reduce")expect(afterRefresh.markers).toHaveLength(0);
          expect(reads).toBeGreaterThanOrEqual(2);
          expect(writes).toBe(0);
          expect(await readJob()).toEqual(uncommitted);
          expect(await read()).toEqual(ready);
          observations.push({locale,motion,expected,metrics,reads,writes,paintValues:afterRefresh.values,initialMotion:beforeRefresh.markers.length,
            refreshTrigger:focusChanges?"browser-window-focus":"isolated-focus-lifecycle-signal"});
        }finally{release();await ctx.close();}
      }
    }
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/admin-home-kpi-"+adapter+".json",JSON.stringify({
      caseId:"UI-T12-13",owner:"WU-011",profile:adapter,width:320,fixture:"signed-isolated-admin-one-open-import",observations,
    }));
    for(const item of observations){
      // D14/D01 primary KPI token, not a percent placeholder or a label-only proxy.
      expect.soft(item.metrics.font,item.locale+" "+item.motion+" primary KPI 36/44").toBe(36);
      expect.soft(item.metrics.line,item.locale+" "+item.motion+" primary KPI 36/44").toBe(44);
      expect.soft(item.metrics.variant).toContain("tabular-nums");
      expect.soft(item.metrics.within).toBe(true);
    }
  }finally{await school.close();}
});
