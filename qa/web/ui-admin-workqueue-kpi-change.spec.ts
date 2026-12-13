import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {workQueuesSchema} from "../../packages/contracts/src/school/work-queues";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_HOME_KPI_NUMERIC_ADAPTER??"android";
const api="/school/work-queues";
const pathname="/api/v1"+api;
const kpi=".admin-start-hero .role-hero-summary";
const motionArm=process.env.QA_V3_HOME_KPI_MOTION;
if(motionArm!==undefined&&motionArm!=="no-preference"&&motionArm!=="reduce")
  throw Error("Expected one isolated authoritative KPI motion arm");

test("UI-T08-06 signed Admin Home characterizes a mounted confirmed WorkQueue total change and reduced motion",async({browser,browserName})=>{
  test.setTimeout(150_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  test.skip(motionArm===undefined,"Each motion arm requires its own signed isolated fixture and work queue");
  const results=[];
  for(const motion of [motionArm==="reduce"?"reduce":"no-preference"] as const){
    const school=schoolFixtures();
    try{
      await school.seed();
      const admin=await school.bearer("admin","admin"),auth={token:admin,persona:"admin" as const};
      const {berry,ids,command}=await setUpCalendar(school,admin);
      const read=async()=>workQueuesSchema.parse((await fixtureApi(school,api,auth)).payload.data);
      const calendarBaseline=await read();
      if(calendarBaseline.setupRequired)throw Error("Expected configured signed Admin workspace");
      // The shared Calendar fixture gives B a primary teacher only. Clear
      // its actual subject-assignment task through the ordinary signed API.
      expect(calendarBaseline.queues.find(row=>row.key==="class_assignments")).toMatchObject({state:"ready",count:1});
      const {payload:staff}=await fixtureApi(school,"/school/staff",auth);
      const {payload:subjects}=await fixtureApi(school,"/school/subjects",auth);
      const teacher=staff.data.find((row:{accountId:string})=>row.accountId===ids["teacher-other"]);
      const subject=subjects.data.find((row:{code:string})=>row.code==="FIQH");
      expect(teacher?.id).toBeTruthy();
      expect(subject?.id).toBeTruthy();
      await command("/school/classes/"+berry.id+"/assignments","kpi-complete-b-subject",{
        staffId:teacher.id,kind:"subject",subjectId:subject.id,from:clock.startsOn,untilExclusive:clock.endsExclusive,
        capabilities:["academics.plan","academics.log","academics.grade","academics.publish"],
      });
      const before=await read();
      if(before.setupRequired)throw Error("Expected configured signed Admin workspace");
      expect(before.queues).toEqual(calendarBaseline.queues.map(row=>row.key==="class_assignments"?{...row,count:0}:row));
      expect(before.queues.every(row=>row.state==="ready")).toBe(true);
      const queue="family_imports";
      expect(before.queues.find(row=>row.key===queue)).toMatchObject({state:"ready",count:0});
      const base=before.queues.reduce((sum,row)=>sum+(row.state==="ready"&&row.key!=="noncontinuation_requests"?row.count:0),0);
      expect(base).toBe(0);
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,viewport:{width:320,height:844},
        reducedMotion:motion,serviceWorkers:"block"});
      try{
        await ctx.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,url:localOrigin,
          httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:"de",url:localOrigin}]);
        let writes=0;
        await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/"),route=>{
          if(!["GET","HEAD","OPTIONS"].includes(route.request().method())){writes++;return route.abort();}
          return route.continue();
        });
        const page=await ctx.newPage();
        const href="/de/school/home";
        const readFromPage=()=>page.waitForResponse(r=>new URL(r.url()).origin===localOrigin&&new URL(r.url()).pathname===pathname&&r.request().method()==="GET");
        const signed=async(p:ReturnType<typeof readFromPage>)=>{
          const response=await p;
          expect(response.status()).toBe(200);
          expect(response.request().headers()["x-school-persona"]).toBe("admin");
          return workQueuesSchema.parse((await response.json()).data);
        };
        const initial=readFromPage();
        await page.goto(href,{waitUntil:"domcontentloaded"});
        expect(await signed(initial)).toEqual(before);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
        const value=page.locator(kpi);
        await expect(value).toHaveText("Alles erledigt");
        await expect(value).toMatchAriaSnapshot("- paragraph: Alles erledigt");
        expect(await value.getAttribute("data-primary-kpi")).toBeNull();
        await expect.poll(()=>value.evaluate(el=>el.closest(".admin-start-hero")?.getAnimations({subtree:true})
          .filter(x=>x.playState==="running"||x.pending).length)).toBe(0);
        const initialValue=await value.elementHandle();
        expect(initialValue).not.toBeNull();

        const id=randomUUID();
        const csv=["familyKey,familyName,childKey,childName,guardianKey,guardianName,email,communicationLocale,payerCandidate",
          [id,"QA KPI Family",id+"-child","QA KPI Pupil",id+"-guardian","QA KPI Guardian",id+"@madrasty.invalid","de","yes"].join(",")].join("\n");
        const job=await fixtureApi(school,"/school/family-imports",{...auth,method:"POST",key:id,status:201,
          body:{fileName:"qa-home-kpi.csv",mime:"text/csv",bytesBase64:Buffer.from(csv,"utf8").toString("base64")}});
        const readJob=async()=>(await fixtureApi(school,"/school/family-imports/"+job.payload.data.id+"/status",auth)).payload.data;
        const uncommitted=await readJob();
        expect(uncommitted.state).not.toBe("committed");
        const ready=await read();
        if(ready.setupRequired)throw Error("Expected configured signed Admin workspace after the draft");
        expect(ready.asOf).toBe(before.asOf);
        expect(ready.queues).toEqual(before.queues.map(row=>row.key===queue?{...row,count:1}:row));
        await expect(value).toHaveText("Alles erledigt");

        const observe=async(expected:string)=>{
          // Observe the actual KPI, after any initial dashboard stagger.
          // No test changes text, semantics, animation flags, or read payload.
          await page.evaluate(({selector,expected})=>{
            const frames:{t:number;literal:string;configuredMs:number[]}[]=[];
            let readyAt:number|null=null,frameId=0;
            const start=performance.now();
            const render=()=>{
              const el=document.querySelector<HTMLElement>(selector);
              const t=performance.now();
              const copy=el?.cloneNode(true) as HTMLElement|undefined;
              copy?.querySelectorAll('[aria-hidden=true]').forEach(node=>node.remove());
              const literal=copy?.textContent?.trim()??"";
              if(literal===expected&&readyAt===null)readyAt=t;
              const configuredMs=(el?.getAnimations({subtree:true})??[]).filter(a=>a.playState==="running"||a.pending)
                .map(a=>a.effect?.getComputedTiming().endTime??Number.POSITIVE_INFINITY);
              if(frames.length<4800)frames.push({t,literal,configuredMs});
              if(t-start<20_000&&(readyAt===null||t-readyAt<550))frameId=requestAnimationFrame(render);
            };
            Reflect.set(window,"__qaMountedKpi",{frames,stop:()=>cancelAnimationFrame(frameId)});
            render();
          },{selector:kpi,expected});
        };
        const refresh=async()=>{
          const response=readFromPage();
          // Real browser foregrounding is not supported on every headless
          // runner; stimulate only the opaque existing focus listener.
          await page.evaluate(()=>window.dispatchEvent(new FocusEvent("focus")));
          expect(await signed(response)).toEqual(ready);
          await expect(value).toMatchAriaSnapshot("- paragraph: 1 offene Aufgaben");
          await expect(value).toHaveAttribute("data-primary-kpi","true");
          expect(await initialValue!.evaluate((el,selector)=>el===document.querySelector(selector),kpi)).toBe(true);
          await expect(page).toHaveURL(new URL(href,localOrigin).href);
        };
        const trace=async()=>{
          const frames=await page.evaluate(async()=>{
            const read=()=>Reflect.get(window,"__qaMountedKpi") as {frames:{t:number;literal:string;configuredMs:number[]}[];stop:()=>void};
            await new Promise<void>(resolve=>{
              const until=performance.now()+570;
              const tick=()=>performance.now()>=until?resolve():requestAnimationFrame(tick);
              requestAnimationFrame(tick);
            });
            const state=read();state.stop();return state.frames;
          });
          expect(frames.length).toBeGreaterThan(2);
          const firstFinal=frames.findIndex(x=>x.literal==="1 offene Aufgaben");
          expect(firstFinal).toBeGreaterThanOrEqual(0);
          expect(frames.slice(firstFinal).every(x=>x.literal==="1 offene Aufgaben")).toBe(true);
          const decorated=frames.filter(x=>x.configuredMs.length);
          const firstMotion=frames.findIndex(x=>x.configuredMs.length>0);
          if(firstMotion>=0)expect(firstFinal).toBeLessThanOrEqual(firstMotion);
          const configuredMs=decorated.flatMap(x=>x.configuredMs);
          expect(configuredMs.every(x=>Number.isFinite(x)&&x<=500)).toBe(true);
          return {firstFinal,distinctLiterals:[...new Set(frames.map(x=>x.literal))],sampledMotionFrames:decorated.length,
            configuredMs:[...new Set(configuredMs)],sampledMotionSpanMs:decorated.length?decorated.at(-1)!.t-decorated[0].t:0};
        };
        await observe("1 offene Aufgaben");
        await refresh();
        const changed=await trace();
        expect(changed.firstFinal).toBeGreaterThan(0);
        expect(changed.distinctLiterals).toEqual(["Alles erledigt","1 offene Aufgaben"]);
        if(motion==="reduce")expect(changed.sampledMotionFrames).toBe(0);
        await observe("1 offene Aufgaben");
        await refresh();
        const unchanged=await trace();
        expect(unchanged.distinctLiterals).toEqual(["1 offene Aufgaben"]);
        expect(unchanged.sampledMotionFrames).toBe(0);
        expect(writes).toBe(0);
        expect(await readJob()).toEqual(uncommitted);
        expect(await read()).toEqual(ready);
        await mkdir("qa-artifacts/ui-after",{recursive:true});
        await value.screenshot({path:"qa-artifacts/ui-after/admin-workqueue-kpi-change-"+adapter+"-de-"+motion+".png"});
        results.push({motion,signedTotals:[0,1,1],changed,unchanged,writes});
      }finally{await ctx.close();}
    }finally{await school.close();}
  }
  await mkdir("qa-artifacts/ui-manifests",{recursive:true});
  expect(results).toHaveLength(1);
  await writeFile("qa-artifacts/ui-manifests/admin-workqueue-kpi-change-"+adapter+"-"+motionArm+".json",JSON.stringify({
    caseId:"UI-T08-06",owner:"WF-077",profile:adapter,width:320,fixture:"signed-isolated-open-import-draft",
    trigger:"isolated-focus-lifecycle-signal-not-physical-focus",results,
  }));
});
