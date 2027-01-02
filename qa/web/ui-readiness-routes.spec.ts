import {execFileSync} from "node:child_process";
import {mkdirSync,writeFileSync} from "node:fs";
import {expect,test,type Page,type Request} from "@playwright/test";
import {schoolFixtures,type Principal,type Persona} from "../fixtures/school";
import {routeCasesForSelection,routeShardIndex,routeShardCount,partitionRouteKeys,routeEvidenceKey} from "../readiness/route-audit-cases.mjs";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {localOrigin} from "../support/target";

// Read-only route traversal, not a substitute for workflow mutation tests.
// All accounts and records are disposable local fixtures. Report every
// observed destination, including failures, without guessing action coverage.
type RouteCase={actor:Principal;persona:Persona;locale:"ar"|"de";batch:string;navCount:number;children?:number};
const roles=routeCasesForSelection(process.env.QA_ROUTE_AUDIT_BATCH,process.env.QA_ROUTE_AUDIT_CASE) as readonly RouteCase[];
const frozenV3=process.env.QA_NATIVE_V3_ROUTE_DISCOVERY==="1";
type Target={href:string;source:string};
type Observation={
  role:string; locale:string; href:string; source:string; finalUrl?:string; routeKey?:string;
  status?:number; headings?:string[]; controls?:{scope:string;kind:string;label:string;href:string|null;disabled:boolean}[];
  api:{method:string;path:string;status:number}[]; asyncStates?:string[];
  outcome:"observed"|"failed"; error?:string; elapsedMs?:number;
};
const relative=(href:string)=>{const u=new URL(href,localOrigin);if(u.origin!==localOrigin)throw Error("Non-local audit destination");return u.pathname+u.search;};

async function linkTargets(page:Page,selector:string,source:string):Promise<Target[]>{
  const hrefs=await page.locator(selector).evaluateAll(nodes=>nodes.map(node=>(node as HTMLAnchorElement).href));
  return hrefs.map(href=>({href:relative(href),source}));
}

for(const role of roles){
  test("readiness route inventory follows "+role.actor+"/"+role.persona+" destinations with real school data",async({context},testInfo)=>{
    const shard=routeShardIndex(process.env.QA_ROUTE_AUDIT_SHARD,role);
    test.setTimeout(shard===null?(role.persona==="guardian"?600_000:420_000):180_000);
    const school=schoolFixtures(), rows:Observation[]=[];
    const unique=new Map<string,Target>();
    const head=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
    mkdirSync("qa-artifacts/readiness",{recursive:true});
    const report=`qa-artifacts/readiness/routes-${role.actor}-${role.persona}-${role.locale}-${testInfo.project.name}${shard===null?"":"-shard-"+shard}.json`;
    let setupComplete=false;
    let initialRoutes:string[]=[],assignedRoutes:string[]=[];
    const save=()=>writeFileSync(report,JSON.stringify({head,actor:role.actor,persona:role.persona,locale:role.locale,batch:role.batch,setupComplete,...(shard===null?{}:{shard,shardCount:routeShardCount(role),initialRoutes,assignedRoutes}),
      limitation:"Read-only route observations. Controls enumerated, not all executed. Mutation and authorization tests remain separate.",
      discovered:unique.size,pending:[...unique.values()].filter(target=>!rows.some(row=>row.href===target.href)),rows},null,2)+"\n");
    try{
      await school.seed();
      const admin=await school.bearer("admin","admin");
      const {ids}=await setUpCalendar(school,admin);
      const token=role.actor==="admin"?admin:await school.bearer(role.actor,role.persona);
      const session=(await fixtureApi(school,"/auth/session",{token})).payload.data;
      expect(session.accountId).toBe(ids[role.actor]);
      expect(session.personas).toContain(role.persona);
      if(session.activePersona!==role.persona){
        expect(role.actor).toBe("dual-role");
        const switched=(await fixtureApi(school,"/auth/persona",{token,persona:session.activePersona,
          method:"POST",body:{persona:role.persona}})).payload.data;
        expect(switched.activePersona).toBe(role.persona);
      }
      expect((await fixtureApi(school,"/auth/session",{token})).payload.data.activePersona).toBe(role.persona);
      await context.addCookies([
        {name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"},
        {name:"madrasty-ui-locale",value:role.locale,url:localOrigin,sameSite:"Lax"},
      ]);
      const root=`/${role.locale}/school`;
      const discovery=await context.newPage();
      const targets:Target[]=[];
      try{
        await discovery.setViewportSize({width:390,height:844});
        await discovery.goto(root+(frozenV3&&role.persona==="guardian"?"/home":"/more"));
        if(role.persona==="guardian"){
          if(frozenV3)await expect(discovery.locator(".school-nav > a").first()).toBeVisible({timeout:30_000});
          else await expect(discovery.getByRole("heading",{name:role.locale==="ar"?"الإعدادات":"Einstellungen",exact:true})).toBeVisible({timeout:30_000});
        }else await expect(discovery.locator(".more-index")).toBeVisible({timeout:30_000});
        await expect(discovery.locator(".school-shell")).toHaveAttribute("data-persona",role.persona);
        targets.push(...await linkTargets(discovery,".school-nav > a","primary navigation"));
        targets.push(...await linkTargets(discovery,".more-index a.more-row","More menu"));
        targets.push(...await linkTargets(discovery,".school-secondary a[href]","secondary navigation"));
        targets.push(...await linkTargets(discovery,".school-header a.notice-link","notification header"));
        expect(targets.filter(x=>x.source==="primary navigation")).toHaveLength(frozenV3&&role.persona==="guardian"?4:role.navCount);
        if(frozenV3){
          const account=discovery.locator(".school-header button.account-profile-action");
          await expect(account).toBeEnabled();
          await account.click();
          const menu=".school-header dialog.account-actions[open]";
          await expect(discovery.locator(menu)).toBeVisible();
          const settings=await linkTargets(discovery,menu+' a[href*="/account/preferences"]',"settings header");
          expect(settings).toHaveLength(1);
          targets.push(...settings,...await linkTargets(discovery,menu+' a[href*="/account/profile"]',"profile header"));
        }else targets.push(...await linkTargets(discovery,".school-header a.account-profile-action","profile header"));
        expect(targets.some(x=>x.source==="More menu")).toBe(role.persona!=="guardian");
        expect(targets.filter(x=>x.source==="profile header")).toHaveLength(1);
        if(role.persona==="guardian"){
          const {payload}=await fixtureApi(school,"/me/children?limit=100",{token,persona:"guardian"});
          expect(payload.data).toHaveLength(role.children!);
          await discovery.goto(root+"/children");
          await expect(discovery.locator(".guardian-family-actions")).toHaveCount(0);
          // Existing family-wide deep links remain supported; they are no longer advertised in Kinder.
          for(const route of ["invoices","finance-reports","enrollment-stops"])targets.push({href:root+"/more/"+route+"?returnFamily=1",source:"legacy family-wide direct route"});
          for(const child of payload.data as {id:string}[]){
            const href=root+"/children?child="+child.id;
            targets.push({href,source:"authorized child directory"});
            const profile=await context.newPage();
            try{
              await profile.setViewportSize({width:390,height:844});
              await profile.goto(href);
              await expect(profile.locator(".guardian-child-panel a.guardian-child-action")).toHaveCount(10,{timeout:30_000});
              targets.push(...await linkTargets(profile,".guardian-child-panel a.guardian-child-action","authorized child profile"));
            }finally{await profile.close();}
          }
        }
        // The communication directory is a secondary destination with its own Back.
        targets.push({href:`/${role.locale}/directory`,source:"communication directory"});
      }finally{await discovery.close();}

      const initial=new Map(targets.map(target=>[target.href,target]));
      const keyOf=(href:string)=>routeEvidenceKey(href,ids);
      initialRoutes=[...initial.keys()].map(keyOf).sort();
      if(shard!==null){
        expect(new Set(initialRoutes).size,"distinct logical fixture routes").toBe(initial.size);
        assignedRoutes=partitionRouteKeys(initialRoutes,role,shard);
        expect(assignedRoutes.length,"every route shard must own actual destinations").toBeGreaterThan(0);
      }
      for(const target of initial.values())if(shard===null||assignedRoutes.includes(keyOf(target.href)))unique.set(target.href,target);
      setupComplete=true;
      save();
      // All initial paths are assigned somewhere; nested-only paths are still
      // followed from each owned root, even if another shard also finds them.
      const queuedPaths=new Set([...initial.keys()].map(href=>new URL(href,localOrigin).pathname));
      // Keep every initially discovered child scope, then also follow new
      // protected page paths advertised by actual nested UI (Home shortcuts,
      // finance navigation, work queues, etc.). Do not follow API/download,
      // external, sign-in or account-security action URLs here.
      for(const target of unique.values()){
        await test.step(target.href,async()=>{
          const started=performance.now();
          const page=await context.newPage();
          page.setDefaultTimeout(30_000);
          const row:Observation={role:role.persona,locale:role.locale,...target,routeKey:keyOf(target.href),api:[],outcome:"failed"};
          rows.push(row);
          const errors:string[]=[];
          const pending=new Set<Request>();
          const isApi=(request:Request)=>{const u=new URL(request.url());return u.origin===localOrigin&&u.pathname.startsWith("/api/v1/");};
          page.on("request",request=>{if(isApi(request))pending.add(request);});
          page.on("requestfinished",request=>pending.delete(request));
          page.on("requestfailed",request=>pending.delete(request));
          page.on("pageerror",error=>errors.push(error.name));
          page.on("response",response=>{
            const url=new URL(response.url());
            if(url.origin===localOrigin&&url.pathname.startsWith("/api/v1/"))
              row.api.push({method:response.request().method(),path:url.pathname,status:response.status()});
          });
          try{
            await page.setViewportSize({width:390,height:844});
            const response=await page.goto(target.href,{waitUntil:"load",timeout:30_000});
            row.status=response?.status();
            expect(row.status,"advertised route must return a real document").toBe(200);
            const requested=new URL(target.href,localOrigin);
            // The legacy administrator attendance route intentionally redirects to
            // the read-only class monitor. Wait for its actual destination, not
            // the transient streamed redirect document.
            const attendanceAlias=role.persona==="admin"&&requested.pathname===root+"/more/attendance";
            const oldMonitor=role.persona==="admin"&&requested.pathname===root+"/more/oversight"&&!requested.searchParams.has("class");
            const finalPath=attendanceAlias||oldMonitor?root+(requested.searchParams.has("date")?"/more/attendance-review":"/more/classes"):requested.pathname;
            await expect(page).toHaveURL(url=>url.pathname===finalPath,{timeout:30_000});
            const main=page.locator("main.school-content,main.public-page");
            await expect(main).toBeVisible({timeout:30_000});
            if((attendanceAlias||oldMonitor)&&finalPath===root+"/more/classes"){
              // Fixtures have real classes. This proves the dependent years ->
              // classes reads finished, even when the loading shell briefly clears.
              await expect(main.getByRole("button",{name:/QA_A/})).toBeVisible({timeout:30_000});
              expect(row.api.some(read=>read.path==="/api/v1/school/classes"&&read.status===200)).toBe(true);
            }
            await expect(main.locator('.school-route-loading,[data-async-state="loading"]')).toHaveCount(0,{timeout:30_000});
            await expect.poll(()=>pending.size,{timeout:30_000,message:"await in-flight protected API requests"}).toBe(0);
            const snapshot=await main.evaluate(el=>{
              const visible=(node:Element)=>node.getClientRects().length>0&&getComputedStyle(node).visibility!=="hidden";
              return {
                headings:[...el.querySelectorAll("h1,h2,h3")].filter(visible).map(node=>node.textContent?.trim()??""),
                controls:[{scope:"main",element:el},{scope:"header",element:el.ownerDocument.querySelector(".school-header")},{scope:"navigation",element:el.ownerDocument.querySelector(".school-nav")}].flatMap(({scope,element})=>
                  [...(element?.querySelectorAll('a[href],button,input,select,textarea,summary,form,details,dialog[open],[role="dialog"],[role="button"],[role="menuitem"],[role="combobox"]')??[])].filter(visible).map(node=>{
                    const labelledBy=node.getAttribute("aria-labelledby")?.split(/\s+/).map(id=>el.ownerDocument.getElementById(id)?.textContent??"").join(" ").trim();
                    const labels=(node instanceof HTMLInputElement||node instanceof HTMLSelectElement||node instanceof HTMLTextAreaElement)?[...(node.labels??[])].map(label=>label.textContent??"").join(" ").trim():"";
                    const label=node.getAttribute("aria-label")||labelledBy||labels||node.getAttribute("placeholder")||node.getAttribute("title")||node.textContent||"";
                    return {scope,kind:node.getAttribute("role")||node.tagName.toLowerCase(),label:label.trim().slice(0,160),
                      href:node instanceof HTMLAnchorElement?new URL(node.href).pathname:null,disabled:node.matches(":disabled,[aria-disabled=true]")};
                  })),
                asyncStates:[...el.querySelectorAll("[data-async-state]")].filter(visible).map(node=>node.getAttribute("data-async-state")??""),
              };
            });
            Object.assign(row,snapshot);
            row.finalUrl=relative(page.url());
            expect(snapshot.headings.length+snapshot.controls.length+snapshot.asyncStates.length,"destination must expose meaningful content").toBeGreaterThan(0);
            expect(snapshot.asyncStates.filter(state=>["error","forbidden","offline","loading"].includes(state)),"advertised destination has a blocking error").toEqual([]);
            expect(new URL(page.url()).pathname,"settled destination").toBe(finalPath);
            for(const [key,value] of requested.searchParams){
              if(["returnChild","child","student"].includes(key)||(attendanceAlias&&["class","date"].includes(key)))expect(new URL(page.url()).searchParams.get(key),key+" context").toBe(value);
            }
            expect(row.api.filter(read=>read.status>=500),"server errors while opening destination").toEqual([]);
            expect(errors,"uncaught client errors").toEqual([]);
            const nested=await page.locator("main.school-content a[href]:visible,main.public-page a[href]:visible,.school-header a[href]:visible,.school-nav a[href]:visible").evaluateAll(nodes=>nodes.map(node=>(node as HTMLAnchorElement).href));
            for(const href of nested){
              const url=new URL(href);
              if(url.origin!==localOrigin||queuedPaths.has(url.pathname))continue;
              if(!url.pathname.startsWith(root+"/")&&!url.pathname.startsWith("/"+role.locale+"/staff/")&&
                ![ "/"+role.locale+"/directory","/"+role.locale+"/account/profile","/"+role.locale+"/account/preferences","/"+role.locale+"/account/security"].includes(url.pathname))continue;
              expect(unique.size,"unexpected growth of route traversal").toBeLessThan(150);
              queuedPaths.add(url.pathname);
              const next=relative(href);
              unique.set(next,{href:next,source:"visible nested link from "+requested.pathname});
            }
            row.outcome="observed";
          }catch(error){
            row.error=error instanceof Error?error.message.slice(0,800):String(error).slice(0,800);
          }finally{
            row.elapsedMs=Math.round(performance.now()-started);
            console.log("Observed route",target.href.split("?")[0],row.outcome,row.elapsedMs+"ms");
            save();
            await page.close();
          }
        });
      }
      expect(rows.length).toBe(unique.size);
      expect(rows.filter(row=>row.outcome==="failed").map(row=>({href:row.href,error:row.error}))).toEqual([]);
    }finally{
      save();
      await school.close();
    }
  });
}
