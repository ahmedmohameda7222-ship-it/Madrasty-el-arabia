import {mkdirSync,writeFileSync} from "node:fs";
import {expect,test,type Page} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {localOrigin,performanceProduction} from "../support/target";

// B00 measurements only. No UI-T case credit or physical-device claim.
// Use the actual authorized school routes and existing synthetic fixture.
async function measure(page:Page){
  return page.evaluate(async()=>{
    await document.fonts.ready;
    const rect=(r:DOMRect)=>({x:r.x,y:r.y,width:r.width,height:r.height});
    const nodes=["h1",".guardian-child-identity h2",".guardian-child-action",".school-nav a","input[type=search]"];
    const samples=nodes.flatMap(selector=>{
      const node=document.querySelector<HTMLElement>(selector);
      if(!node)return [];
      const style=getComputedStyle(node),range=document.createRange();range.selectNodeContents(node);
      return [{selector,fontFamily:style.fontFamily,fontSize:style.fontSize,lineHeight:style.lineHeight,direction:style.direction,whiteSpace:style.whiteSpace,overflowX:style.overflowX,overflowY:style.overflowY,bounds:rect(node.getBoundingClientRect()),textBounds:rect(range.getBoundingClientRect()),textLines:Array.from(range.getClientRects(),rect),clientWidth:node.clientWidth,scrollWidth:node.scrollWidth,clientHeight:node.clientHeight,scrollHeight:node.scrollHeight}];
    });
    const main=document.querySelector<HTMLElement>(".school-content")!,shell=document.querySelector<HTMLElement>(".school-shell")!,nav=document.querySelector<HTMLElement>(".school-nav");
    const navStyle=nav&&getComputedStyle(nav);
    const shellStyle=getComputedStyle(shell);
    return {adapter:shell.dataset.platform,language:document.documentElement.lang,direction:document.documentElement.dir,rootFontSize:getComputedStyle(document.documentElement).fontSize,devicePixelRatio,viewport:{width:innerWidth,height:innerHeight},visualViewport:visualViewport?{width:visualViewport.width,height:visualViewport.height,scale:visualViewport.scale,offsetTop:visualViewport.offsetTop}:null,features:{backdropFilter:CSS.supports("backdrop-filter","blur(12px)"),webkitBackdropFilter:CSS.supports("-webkit-backdrop-filter","blur(12px)"),dvh:CSS.supports("height","100dvh"),pointerEvents:typeof PointerEvent!=="undefined",touchPoints:navigator.maxTouchPoints,coarsePointer:matchMedia("(pointer:coarse)").matches,hover:matchMedia("(hover:hover)").matches},safeAreaApplied:{top:shellStyle.paddingTop,bottom:shellStyle.paddingBottom,left:shellStyle.paddingLeft,right:shellStyle.paddingRight},nav:nav&&navStyle?{bounds:rect(nav.getBoundingClientRect()),background:navStyle.backgroundColor,backdropFilter:navStyle.backdropFilter,position:navStyle.position}:null,main:{scrollTop:main.scrollTop,scrollHeight:main.scrollHeight,clientHeight:main.clientHeight,scrollWidth:main.scrollWidth,clientWidth:main.clientWidth},fonts:Array.from(document.fonts).map(f=>({family:f.family,status:f.status,weight:f.weight})),samples};
  });
}
test("B00 G4 G6 browser characterization",async({browser,browserName},info)=>{
  test.setTimeout(240_000);
  const school=schoolFixtures();
  const directory="qa-artifacts/native-ui-v3/compatibility/"+info.project.name;
  mkdirSync(directory,{recursive:true});
  const evidence:unknown[]=[];
  const profiles=browserName==="webkit"?[{id:"WI",adapter:"ios",width:390,height:844,mobile:true,ua:"Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"}]:browserName==="chromium"?[
    {id:info.project.name==="chromium"?"WA":"android-browser-regression",adapter:"android",width:390,height:844,mobile:true,ua:"Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"},
    {id:info.project.name==="chromium"?"WD":"desktop-regression",adapter:"web",width:1280,height:900,mobile:false,ua:undefined}
  ]:[{id:"desktop-regression",adapter:"web",width:1280,height:900,mobile:false,ua:undefined}];
  try{
    await school.seed();
    await setUpCalendar(school,await school.bearer("admin","admin"));
    for(const locale of ["de","ar"] as const){
      const token=await school.bearer(locale==="de"?"guardian-de":"guardian-ar","guardian");
      for(const profile of profiles){
        const context=await browser.newContext({baseURL:localOrigin,viewport:{width:profile.width,height:profile.height},deviceScaleFactor:1,hasTouch:profile.mobile,isMobile:profile.mobile,userAgent:profile.ua,locale:locale==="ar"?"ar-EG":"de-DE",colorScheme:locale==="ar"?"dark":"light",reducedMotion:"reduce"});
        try{
          await context.route(url=>url.origin!==localOrigin,route=>route.abort());
          await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
          const page=await context.newPage();
          await page.goto("/"+locale+"/school/home");
          const shell=page.locator(".school-shell");
          await expect(shell).toHaveAttribute("data-platform",profile.adapter,{timeout:30000});
          const openChild=page.getByRole("link",{name:locale==="ar"?"افتح بيانات الطفل":"Kind öffnen",exact:true});
          await expect(openChild).toBeVisible({timeout:30000});
          await openChild.click();
          await expect(page.locator(".guardian-child-identity h2")).toBeVisible({timeout:30000});
          const actions=page.locator(".guardian-child-panel a");
          await expect(actions).toHaveCount(13,{timeout:30000});
          await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
          const initial=await measure(page);
          const base=parseFloat(initial.rootFontSize);
          expect(base).toBeGreaterThan(0);
          for(const scale of [100,200]){
            // CSS root-font scaling is a lab probe, not the physical OS accessibility setting.
            await page.evaluate(size=>{document.documentElement.style.fontSize=size+"px";},base*scale/100);
            await page.locator(".school-content").evaluate(el=>{el.scrollTop=0;});
            const sample=await measure(page);
            expect(parseFloat(sample.rootFontSize)).toBeCloseTo(base*scale/100,2);
            expect(sample.adapter).toBe(profile.adapter);
            const stem=profile.id+"-"+locale+"-font-"+scale;
            await page.screenshot({path:directory+"/"+stem+".png",animations:"disabled"});
            await actions.last().scrollIntoViewIfNeeded();
            const bottom=await measure(page);
            await page.screenshot({path:directory+"/"+stem+"-bottom.png",animations:"disabled"});
            evidence.push({gate:"G4",profile:profile.id,locale,scale,scaleMethod:"CSS root font size; not OS text scale",browserVersion:browser.version(),sample,bottom,images:[stem+".png",stem+"-bottom.png"]});
          }
          await page.evaluate(()=>document.documentElement.style.removeProperty("font-size"));
          const main=page.locator(".school-content");
          await main.evaluate(el=>{el.scrollTop=0;});
          const beforeScroll=await measure(page);
          const bounds=await main.boundingBox();
          expect(bounds).not.toBeNull();
          // Playwright mobile WebKit rejects mouse.wheel. Characterize actual
          // scroll-container geometry through the existing last child action;
          // this is not physical swipe or scroll-input acceptance.
          const scrollInput=browserName==="webkit"&&profile.mobile?"scroll-into-view geometry only":"pointer wheel";
          if(scrollInput==="scroll-into-view geometry only"){
            await actions.last().scrollIntoViewIfNeeded();
          }else{
            await page.mouse.move(bounds!.x+bounds!.width/2,bounds!.y+bounds!.height/2);
            await page.mouse.wheel(0,480);
          }
          if(beforeScroll.main.scrollHeight>beforeScroll.main.clientHeight+1)await expect.poll(()=>main.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);
          const afterScroll=await measure(page);
          await page.goto("/"+locale+"/school/messages");
          await expect(shell).toHaveAttribute("data-platform",profile.adapter,{timeout:30000});
          const input=page.getByRole("searchbox",{name:locale==="ar"?"البحث في المحادثات":"Nachrichten durchsuchen",exact:true});
          await expect(input).toBeEnabled({timeout:30000});
          await input.focus();
          await expect(input).toBeFocused();
          const query=locale==="ar"?"QA بحث":"QA Suche";
          const searched=page.waitForResponse(r=>r.url().includes("/api/v1/threads?")&&new URL(r.url()).searchParams.get("q")===query&&r.request().method()==="GET");
          await input.fill(query);
          expect((await searched).ok()).toBe(true);
          await expect.poll(()=>new URL(page.url()).searchParams.get("q")).toBe(query);
          const focused=await measure(page);
          // Simulate reduced visible viewport; no claim of an actual software IME.
          await page.setViewportSize({width:profile.width,height:Math.round(profile.height*0.62)});
          const reducedViewport=await measure(page);
          const stem=profile.id+"-"+locale+"-search-reduced-viewport";
          await page.screenshot({path:directory+"/"+stem+".png",animations:"disabled"});
          await input.blur();
          await expect(input).not.toBeFocused();
          await page.setViewportSize({width:profile.width,height:profile.height});
          await input.fill("");
          await expect.poll(()=>new URL(page.url()).searchParams.has("q")).toBe(false);
          const menu=page.locator(".comms-publish-menu summary");
          await menu.click();
          const refresh=page.getByRole("button",{name:locale==="ar"?"تحديث":"Aktualisieren",exact:true});
          await expect(refresh).toBeVisible();
          const refreshed=page.waitForResponse(r=>r.url().includes("/api/v1/threads?")&&r.request().method()==="GET");
          await refresh.click();
          expect((await refreshed).ok()).toBe(true);
          evidence.push({gate:"G6",profile:profile.id,locale,browserVersion:browser.version(),beforeScroll,afterScroll,focused,reducedViewport,restored:await measure(page),interaction:"real search and refresh; "+scrollInput+"; simulated viewport reduction; physical IME/gesture unsupported-path evidence pending",scrollInput,images:[stem+".png"]});
        }finally{await context.close();}
      }
    }
  }finally{
    writeFileSync(directory+"/measurements.json",JSON.stringify({scope:"B00 partial browser characterization only",sha:process.env.EXPECTED_SHA??null,project:info.project.name,browser:browserName,browserVersion:browser.version(),physicalDevice:false,records:evidence},null,2));
    await school.close();
  }
});
