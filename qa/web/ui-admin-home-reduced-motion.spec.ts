import {createHash} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Page} from "@playwright/test";
import {workQueuesSchema} from "../../packages/contracts/src/school/work-queues";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_HOME_REDUCED_MOTION_ADAPTER??"android";
if(!["android","ios","web"].includes(adapter))throw Error("Unknown Admin Home reduced-motion adapter");
const imageDir="qa-artifacts/ui-after",manifestDir="qa-artifacts/ui-manifests";
const route="/de/school/home";
const locale="de";
const kpis=[["Schüler","students"],["Klassen","classes"],["Lehrkräfte","teachers"]] as const;

// A locally delayed read only: let the genuine fixture server answer, then
// check the initial actual ready frame and final DOM rather than animating a
// fabricated count or setting the app's motion verification flag from the test.
test("UI-T08-12 actual Admin Home retains loading announcements and identical final KPI state with reduced motion",async({browser,browserName})=>{
  test.setTimeout(110_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  const observations:unknown[]=[];
  const screenshots:{path:string;sha256:string}[]=[];
  let equivalencePassed=false;
  async function capture(page:Page,motion:"no-preference"|"reduce",stage:"held"|"ready"){
    const path=`${imageDir}/admin-home-reduced-motion-${adapter}-${motion}-${stage}.png`;
    const image=await page.screenshot({path});
    screenshots.push({path,sha256:createHash("sha256").update(image).digest("hex")});
  }
  try{
    await mkdir(imageDir,{recursive:true});
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    const auth={token:admin,persona:"admin" as const};
    const authority=workQueuesSchema.parse((await fixtureApi(school,"/school/work-queues",auth)).payload.data);
    if(authority.setupRequired)throw Error("Isolated Admin work-queues must be ready");
    const number=new Intl.NumberFormat(locale);
    const expected=kpis.map(([label,key])=>{
      const value=authority.overview?.[key];
      expect(typeof value,`fixture must supply real work-queue KPI ${key}`).toBe("number");
      return {label,value:number.format(value!)};
    });

    const sample=async(motion:"no-preference"|"reduce")=>{
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,serviceWorkers:"block",
        ignoreHTTPSErrors:performanceProduction,reducedMotion:motion});
      let release=()=>{};
      let reads=0;
      const writes:string[]=[];
      try{
        await ctx.addCookies([{
          name:(performanceProduction?"__Host-":"")+"madrasty-session",value:admin,url:localOrigin,httpOnly:true,
          secure:performanceProduction,sameSite:"Lax",
        },{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
        const page=await ctx.newPage();
        const gate=new Promise<void>(resolve=>{release=resolve;});
        const isRead=(url:string,method:string)=>{
          const u=new URL(url);
          return u.origin===localOrigin&&u.pathname==="/api/v1/school/work-queues"&&method==="GET";
        };
        await ctx.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/school/"),async request=>{
          const req=request.request();
          if(isRead(req.url(),req.method())){reads++;await gate;}
          if(!["GET","HEAD","OPTIONS"].includes(req.method())){
            writes.push(req.method()+" "+new URL(req.url()).pathname);
            await request.abort();return;
          }
          await request.continue();
        });
        await page.addInitScript(()=>{
          const key="__qaFrozenDashboardFirst";
          const read=()=>{
            const root=document.querySelector<HTMLElement>(".admin-start");
            const rows=root?.querySelectorAll<HTMLDivElement>("[data-admin-home-card]:not([data-admin-home-card=finance])");
            if(!root||rows?.length!==3)return;
            if(Reflect.has(window,key))return;
            Reflect.set(window,key,{
              ms:performance.now(),
              values:[...rows].map(row=>({label:row.querySelector("[data-admin-home-label]")?.textContent?.trim(),value:row.querySelector("[data-admin-home-value]")?.textContent?.trim()})),
            });
          };
          const observe=new MutationObserver(read);
          observe.observe(document,{subtree:true,childList:true});
          requestAnimationFrame(read);
        });
        const response=page.waitForResponse(item=>isRead(item.url(),item.request().method()));
        expect((await page.goto(route,{waitUntil:"domcontentloaded"}))?.status()).toBe(200);
        const shell=page.locator(".school-shell"),main=page.locator("#school-content");
        await expect(shell).toHaveAttribute("data-platform",adapter);
        await expect(shell).toHaveAttribute("data-persona","admin");
        const selected=page.locator(".school-nav [aria-current=page]");
        await expect(selected).toHaveText("Start");
        await expect.poll(()=>reads).toBe(1);
        const profile=page.locator(".school-header").getByRole("button",{name:"Profil",exact:true});
        await profile.focus();
        await expect(profile).toBeFocused();
        const loading=main.getByRole("status").filter({hasText:"Daten werden weiterhin geladen"});
        const skeleton=main.locator(".skeleton-home");
        await expect(skeleton).toBeVisible();
        await expect(skeleton).toHaveAttribute("aria-hidden","true");
        await expect(loading).toBeVisible({timeout:10_000});
        const held=await skeleton.evaluate(el=>{
          const spans=[...el.querySelectorAll(".skeleton-row span")];
          const bounds=el.getBoundingClientRect();
          return {width:bounds.width,height:bounds.height,
            pulses:spans.map(node=>({name:getComputedStyle(node).animationName,animations:node.getAnimations().length}))};
        });
        expect(held.pulses.length).toBeGreaterThan(0);
        if(motion==="reduce")expect(held.pulses.every(item=>item.name==="none"&&item.animations===0)).toBe(true);
        else expect(held.pulses.every(item=>item.name==="pulse"&&item.animations>0)).toBe(true);
        const dashboard=main.locator(".admin-start");
        await expect(dashboard).toHaveCount(0);
        expect(reads).toBe(1);
        await capture(page,motion,"held");

        release();
        const refreshed=await response;
        expect(refreshed.ok()).toBe(true);
        const payload=workQueuesSchema.parse((await refreshed.json()).data);
        if(payload.setupRequired)throw Error("Real browser response was not a ready dashboard");
        expect(kpis.map(([,key])=>payload.overview?.[key])).toEqual(kpis.map(([,key])=>authority.overview?.[key]));
        const tasks=dashboard.getByRole("link",{name:"Alle Aufgaben",exact:true});
        await expect(tasks).toBeVisible();
        await expect(skeleton).toHaveCount(0);
        await expect(loading).toHaveCount(0);
        await expect(profile).toBeFocused();
        await expect(selected).toHaveText("Start");
        await expect(page).toHaveURL(new URL(route,localOrigin).href);
        const first=await page.evaluate(()=>Reflect.get(window,"__qaFrozenDashboardFirst") as {ms:number;values:{label:string;value:string}[]});
        expect(first?.values).toEqual(expected);
        expect(first.ms).toBeGreaterThan(0);
        const moving=()=>dashboard.evaluate(el=>el.getAnimations({subtree:true}).filter(animation=>animation.playState==="running").length);
        if(motion==="reduce")expect(await moving(),"no ready-state stagger or KPI animation in reduced motion").toBe(0);
        await expect.poll(moving).toBe(0);
        await page.evaluate(()=>document.fonts.ready);
        const settled=await dashboard.evaluate(el=>{
          const bounds=(node:Element)=>{
            const {left,top,width,height}=node.getBoundingClientRect();return {left,top,width,height};
          };
          return {
            values:[...el.querySelectorAll("[data-admin-home-card]:not([data-admin-home-card=finance])")].map(row=>({label:row.querySelector("[data-admin-home-label]")?.textContent?.trim(),
              value:row.querySelector("[data-admin-home-value]")?.textContent?.trim(),bounds:bounds(row)})),
            hero:bounds(el.querySelector("[data-admin-home-tasks]")!),
            mainScroll:el.closest("main")?.scrollTop,
          };
        });
        expect(settled.values.map(({label,value})=>({label,value}))).toEqual(expected);
        expect(settled.mainScroll).toBe(0);
        expect(writes).toEqual([]);
        expect(reads).toBe(1);
        await capture(page,motion,"ready");
        observations.push({motion,visibleLoading:true,held,first,settled,reads,writeAttempts:writes.length});
        return {held,settled};
      }finally{release();await ctx.close();}
    };
    const normal=await sample("no-preference");
    const reduced=await sample("reduce");
    // Skeleton shape and eventual placement are stable; only its optional
    // animation behavior differs. A one-pixel tolerance permits font rounding.
    for(const key of ["width","height"] as const)expect(Math.abs(normal.held[key]-reduced.held[key])).toBeLessThanOrEqual(1);
    const normalBoxes=[normal.settled.hero,...normal.settled.values.map(item=>item.bounds)];
    const reducedBoxes=[reduced.settled.hero,...reduced.settled.values.map(item=>item.bounds)];
    expect(normalBoxes).toHaveLength(reducedBoxes.length);
    for(let i=0;i<normalBoxes.length;i++)for(const key of ["left","top","width","height"] as const)
      expect(Math.abs(normalBoxes[i]![key]-reducedBoxes[i]![key])).toBeLessThanOrEqual(1);
    equivalencePassed=true;
  }finally{
    try{
      // The bounded reporter does not preserve anonymous attachments.
      // Persist only fixed screenshots/metrics of the isolated synthetic UI.
      const candidate=process.env.GITHUB_SHA??"";
      const evidence=JSON.stringify({
        candidate:/^[a-f0-9]{40}$/.test(candidate)?candidate:null,
        fixture:school.run,adapter,equivalencePassed,screenshots,observations,
      });
      if(Buffer.byteLength(evidence)>12*1024)throw Error("Admin Home motion evidence exceeded its safe bound");
      await mkdir(manifestDir,{recursive:true});
      await writeFile(`${manifestDir}/admin-home-reduced-motion-${adapter}.json`,evidence);
    }finally{await school.close();}
  }
});
