import {createHash} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type BrowserContext,type Page} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";
import {browserOptionsFor} from "../support/editor-platform";

const active=process.env.QA_V3_THEME_CONTINUITY_ACTIVE==="1";
const profile=process.env.QA_V3_THEME_CONTINUITY_ADAPTER??"android";
const prefsPath="/api/v1/account/preferences";
const imageDir="qa-artifacts/ui-after";
const manifestDir="qa-artifacts/ui-manifests";
const colors=(value:string)=>value.match(/[\d.]+/g)?.slice(0,3).map(Number)??[];
const lightness=(rgb:number[])=>rgb.length===3?(rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722):-1;
const dark=(rgb:number[])=>lightness(rgb)>=0&&lightness(rgb)<64;
const light=(rgb:number[])=>lightness(rgb)>200;

if(active)test("UI-T01-12 signed Theme continuity retains dirty Profile and cold paints persisted dark before hydration",async({browser,browserName})=>{
  test.setTimeout(180_000);
  expect(browserName).toBe(profile==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  const options={...browserOptionsFor(profile),serviceWorkers:"block" as const};
  const browsing=await browser.newContext({...options,colorScheme:"dark"});
  let cold:BrowserContext|undefined,release=()=>{};
  const shots:{path:string;sha256:string}[]=[];
  const observed:Record<string,unknown>={};
  let allowedPatch=false;
  const unexpected:string[]=[];
  let writes=0,expected=0;
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {ids}=await setUpCalendar(school,admin);
    const token=await school.bearer("guardian-de","guardian");
    const auth={token,persona:"guardian" as const};
    const prefix=performanceProduction?"__Host-":"";
    const cookie={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
    const signedCookies=[
      {...cookie,name:prefix+"madrasty-session",value:token,httpOnly:true},
      {...cookie,name:prefix+"madrasty-csrf",value:"a".repeat(64)},
    ];
    const prefs=async()=>(await fixtureApi(school,"/account/preferences?locale=de",auth)).payload.data;
    const authority=async()=>(await fixtureApi(school,"/account/profile",auth)).payload.data;
    const claims=async()=>(await fixtureApi(school,"/auth/session",{token})).payload.data;
    const initialClaims=await claims();
    const initialPrefs=await prefs();
    const initialProfile=await authority();
    const wholeScope="/de/school/children?child="+ids.ahmed;
    const owner="/de/account/profile?returnTo="+encodeURIComponent(wholeScope);
    const settings="/de/account/preferences?returnTo="+encodeURIComponent(wholeScope);
    const contextualBack=(page:Page)=>page.locator('a.more-back-link[href='+JSON.stringify(wholeScope)+']:visible').first();
    const clean=async(page:Page,hydrated=true)=>{
      await expect(page,"Return to the exact previously authorized child").toHaveURL(new URL(wholeScope,localOrigin).href);
      await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
      await expect(page.locator("#school-content h1").first()).toBeVisible();
      if(hydrated)await expect(page.locator(".guardian-child-panel .guardian-child-identity")).toBeVisible();
    };
    const returnFromSettings=async(page:Page)=>{
      await expect(page.locator("form.reference-preference-form")).toHaveAttribute("aria-busy","false");
      const back=contextualBack(page);
      await expect(back).toBeVisible();
      await back.click();
      await clean(page);
    };
    const exactAuthority=async()=>{
      expect(await claims()).toMatchObject({accountId:initialClaims.accountId,sessionId:initialClaims.sessionId,activePersona:"guardian"});
      expect(await authority()).toEqual(initialProfile);
    };
    const watch=async(ctx:BrowserContext)=>{
      await ctx.addCookies(signedCookies);
      await ctx.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/"),async route=>{
        const req=route.request(),path=new URL(req.url()).pathname;
        if(!["GET","HEAD","OPTIONS"].includes(req.method())&&!path.startsWith("/api/v1/auth/")){
          if(path===prefsPath&&req.method()==="PATCH"&&allowedPatch){writes++;return route.continue();}
          unexpected.push(path===prefsPath?"unexpected-preference-mutation":"unexpected-domain-mutation");
          return route.abort();
        }
        await route.continue();
      });
    };
    await watch(browsing);
    await mkdir(imageDir,{recursive:true});
    await mkdir(manifestDir,{recursive:true});
    const capture=async(page:Page,phase:string,held=false)=>{
      if(!held&&profile==="ios")await page.evaluate(async()=>{
        await Promise.race([document.fonts.ready,new Promise((_,reject)=>
          window.setTimeout(()=>reject(new Error("Resolved document fonts are required outside the held cold paint")),7_000))]);
      });
      console.log("Theme checkpoint: capture "+phase);
      const bytes=await page.screenshot({timeout:8_000,caret:"initial",scale:"css"});
      const path=imageDir+"/theme-continuity-"+profile+"-"+phase+".png";
      await writeFile(path,bytes);
      shots.push({path,sha256:createHash("sha256").update(bytes).digest("hex")});
    };
    const bg=async(page:Page,scheme:"light"|"dark")=>{
      const match=scheme==="dark"?dark:light;
      await expect.poll(async()=>match(colors(await page.locator("#school-content").evaluate(el=>getComputedStyle(el).backgroundColor)))).toBe(true);
      return colors(await page.locator("#school-content").evaluate(el=>getComputedStyle(el).backgroundColor));
    };
    const page=await browsing.newPage();
    const openAccountDestination=async(label:"Profil"|"App-Einstellungen",url:string)=>{
      const header=page.locator(".school-header");
      const opener=header.getByRole("button",{name:"Profil",exact:true});
      const activate=async(control:typeof opener)=>profile==="web"?await control.click():await control.tap();
      await expect(opener).toBeEnabled();
      await activate(opener);
      const panel=header.getByRole("dialog",{name:"Profil",exact:true});
      await expect(panel).toBeVisible();
      const link=panel.getByRole("link",{name:label,exact:true});
      await expect(link).toHaveAttribute("href",url);
      await activate(link);
      await expect(page).toHaveURL(new URL(url,localOrigin).href);
    };
    async function setTheme(theme:"system"|"light"|"dark"){
      if(page.url()==="about:blank")await page.goto(settings);
      else await openAccountDestination("App-Einstellungen",settings);
      const select=page.getByRole("combobox",{name:"Darstellung",exact:true});
      await expect(select).toBeEnabled();
      if(await select.inputValue()!==theme){
        await select.selectOption(theme);
        const response=page.waitForResponse(r=>new URL(r.url()).pathname===prefsPath&&r.request().method()==="PATCH");
        allowedPatch=true;expected++;
        try{
          await page.getByRole("button",{name:"Einstellungen speichern",exact:true}).click();
          expect((await response).status()).toBe(200);
          await expect(select).toBeEnabled();
        }finally{allowedPatch=false;}
      }
      expect(await prefs()).toMatchObject({theme,uiLocale:initialPrefs.uiLocale,correspondenceLocale:initialPrefs.correspondenceLocale});
      expect(writes).toBe(expected);
    }
    const switchOs=async(page:Page,scheme:"dark"|"light")=>{
      await page.emulateMedia({colorScheme:scheme});
      expect(await page.evaluate(()=>matchMedia("(prefers-color-scheme: dark)").matches)).toBe(scheme==="dark");
    };
    await test.step("System follows the browser media condition through the same dirty actual Profile",async()=>{
      await setTheme("system");
      await returnFromSettings(page);
      await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",profile);
      const cleanSystemDark=await bg(page,"dark");
      await openAccountDestination("Profil",owner);
      await expect(page.locator(".school-shell")).toHaveAttribute("data-theme","system");
      const main=page.locator("#school-content");
      await main.getByRole("button",{name:"Bearbeiten",exact:true}).first().click();
      const phone=main.locator('input[name="phone"]'),staged="+491700000073";
      await phone.fill(staged);
      await expect(phone).toBeFocused();
      const liveInput=await phone.elementHandle();
      expect(liveInput).not.toBeNull();
      const before=writes,route=page.url();
      const dirtyColors=[];
      for(const scheme of ["dark","light","dark"] as const){
        await switchOs(page,scheme);
        dirtyColors.push(await bg(page,scheme));
        await expect(page).toHaveURL(route);
        expect(new URL(page.url()).searchParams.get("returnTo")).toBe(wholeScope);
        await expect(phone).toHaveValue(staged);
        await expect(phone).toBeFocused();
        expect(await liveInput!.evaluate(el=>el.isConnected&&el===document.activeElement)).toBe(true);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
        expect(writes).toBe(before);
        expect(unexpected).toEqual([]);
      }
      await capture(page,"system-dirty");
      await exactAuthority();
      observed.system={cleanSystemDark,dirtyColors,originalInputRetained:true,focusRetained:true,unchangedCaller:true,osMutationCount:0};
      const back=contextualBack(page);
      await expect(back).toBeVisible();
      await back.click();
      const dialog=main.getByRole("dialog",{name:"Nicht gespeicherte Änderungen verwerfen?",exact:true});
      await dialog.getByRole("button",{name:"Änderungen verwerfen",exact:true}).click();
      await clean(page);
      await exactAuthority();
    });
    await test.step("Explicit light overrides dark and live system changes on the authorized detail",async()=>{
      await setTheme("light");
      await returnFromSettings(page);
      const before=writes,painted=[];
      for(const scheme of ["dark","light","dark"] as const){
        await switchOs(page,scheme);
        painted.push(await bg(page,"light"));
        await clean(page);
        expect(writes).toBe(before);
        expect(unexpected).toEqual([]);
      }
      expect((await prefs()).theme).toBe("light");
      observed.explicit={painted,osMutationCount:0,authorizedCallerRetained:true};
      await exactAuthority();
      await capture(page,"explicit-light");
    });
    await test.step("Fresh authorized light-system document paints persisted dark with client scripts still held",async()=>{
      await setTheme("dark");
      expect((await prefs()).theme).toBe("dark");
      cold=await browser.newContext({...options,colorScheme:"light"});
      await watch(cold);
      const first=await cold.newPage();
      const gate=new Promise<void>(resolve=>{release=resolve;});
      let held=0,released=false;
      // Preserve signed SSR bytes/styles and all actual script files. Delay only
      // external Next JS arrival, so Shell effects cannot choose the theme yet.
      await first.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/_next/static/")&&url.pathname.endsWith(".js"),
        async route=>{held++;await gate;await route.continue();});
      await first.addInitScript(()=>{
        type Frame={t:number;attr:string|null;rgb:string;htmlTheme:string|null;platform:string|null};
        const frames:Frame[]=[];
        let before=0,after=0;
        Object.assign(window,{__v3ThemeObserved:frames});
        function witness(t:number){
          const shell=document.querySelector<HTMLElement>(".school-shell"),main=document.querySelector<HTMLElement>("#school-content");
          if(shell&&main&&main.querySelector("h1")&&main.getBoundingClientRect().height>0&&frames.length<240){
            const style=getComputedStyle(main),rgb=style.backgroundColor;
            const htmlTheme=document.documentElement.getAttribute("data-theme"),platform=shell.getAttribute("data-platform");
            const hydrated=htmlTheme!==null&&platform!==null;
            if(style.getPropertyValue("--canvas").trim()&&rgb!=="rgba(0, 0, 0, 0)"&&rgb!=="transparent"&&
              (hydrated?after<80:before<160)){
              frames.push({t,attr:shell.getAttribute("data-theme"),rgb,htmlTheme,platform});
              if(hydrated)after++;else before++;
            }
          }
          if(frames.length<240)requestAnimationFrame(witness);
        }
        requestAnimationFrame(witness);
      });
      const readFrames=()=>first.evaluate(()=>(window as unknown as {__v3ThemeObserved:
        {t:number;attr:string|null;rgb:string;htmlTheme:string|null;platform:string|null}[]}).__v3ThemeObserved);
      console.log("Theme checkpoint: navigate signed cold document");
      await first.goto(wholeScope,{waitUntil:"commit",timeout:15_000});
      console.log("Theme checkpoint: signed cold document committed");
      await expect.poll(()=>held).toBeGreaterThan(0);
      await clean(first,false);
      await expect(first.locator(".school-shell")).toHaveAttribute("data-theme","dark");
      expect(await first.evaluate(()=>matchMedia("(prefers-color-scheme: dark)").matches)).toBe(false);
      await expect.poll(async()=> (await readFrames()).length).toBeGreaterThanOrEqual(3);
      await bg(first,"dark");
      const noHydration=()=>first.evaluate(()=>!document.documentElement.hasAttribute("data-theme")&&
        !document.querySelector(".school-shell")?.hasAttribute("data-platform"));
      expect(await noHydration()).toBe(true);
      // A native screenshot actually paints SSR pixels. Decode a real canvas
      // area separately (pure, no DOM changes); not just a computed color.
      const area=await first.locator("#school-content").evaluate(el=>{
        const r=el.getBoundingClientRect(),x=Math.round(r.left)+2,y=Math.round(r.top)+4;
        if(document.elementFromPoint(x+2,y+2)!==el)throw Error("Need an unobscured real school content pixel");
        return {x,y,width:4,height:4};
      });
      console.log("Theme checkpoint: capture exact cold pixel");
      const before=await first.screenshot({clip:area,timeout:6_000,caret:"initial",scale:"css"});
      console.log("Theme checkpoint: decode cold pixel");
      const pixel=await first.evaluate(async(data)=>{
        const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
        const bit=await createImageBitmap(new Blob([bytes],{type:"image/png"}));
        try{
          const ctx=document.createElement("canvas").getContext("2d");
          if(!ctx)throw Error("Native raster decoder unavailable");
          ctx.drawImage(bit,0,0);
          return [...ctx.getImageData(1,1,1,1).data].slice(0,3);
        }finally{bit.close();}
      },before.toString("base64"));
      expect(dark(pixel)).toBe(true);
      await capture(first,"persisted-dark-prehydrate",true);
      expect(await noHydration()).toBe(true);
      expect(released).toBe(false);
      const heldFrames=await readFrames();
      expect(heldFrames.every(frame=>frame.attr==="dark"&&frame.htmlTheme===null&&frame.platform===null&&dark(colors(frame.rgb)))).toBe(true);
      console.log("Theme checkpoint: release real held scripts");
      released=true;release();
      await expect(first.locator("html")).toHaveAttribute("data-theme","dark");
      await expect(first.locator(".school-shell")).toHaveAttribute("data-platform",profile);
      await bg(first,"dark");
      await capture(first,"persisted-dark-hydrated");
      const allFrames=(await readFrames()).slice(0,240);
      expect(allFrames.some(frame=>frame.htmlTheme==="dark"&&frame.platform===profile)).toBe(true);
      expect(allFrames.every(frame=>frame.attr==="dark"&&dark(colors(frame.rgb)))).toBe(true);
      observed.cold={initialOppositeSystem:"light",heldScripts:held,preHydrationFrameSamples:heldFrames.length,
        preHydrationActualPixel:pixel,frames:allFrames,sampledStableShellOnly:true,
        compositorAllFramesClaim:false,postHydrationPlatform:profile};
      await exactAuthority();
      expect(writes).toBe(expected);
      expect(unexpected).toEqual([]);
    });
    await writeFile(manifestDir+"/theme-continuity-"+profile+".json",JSON.stringify({
      caseId:"UI-T01-12",fixture:"authorized-synthetic-guardian-theme",profile,observationOnly:true,
      intentionalPreferenceWrites:writes,unexpectedMutationCount:unexpected.length,expected,
      observed,screenshots:shots,
    },null,2)+"\n");
  }finally{release();await cold?.close();await browsing.close();await school.close();}
});
