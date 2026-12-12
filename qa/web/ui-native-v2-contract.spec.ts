import {mkdirSync,writeFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {schoolClock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {expect,test,type Page} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {schoolClock as clock} from "../fixtures/clock";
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


test("B00 G4 web font fallback comparison",async({browser,browserName},info)=>{
  test.setTimeout(240_000);
  const school=schoolFixtures();
  const directory="qa-artifacts/native-ui-v3/compatibility/"+info.project.name+"/font-fallback";
  mkdirSync(directory,{recursive:true});
  const evidence:unknown[]=[];
  const profiles=browserName==="webkit"?[{id:"WI",adapter:"ios",width:390,height:844,mobile:true,ua:"Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"}]:[
    {id:"WA",adapter:"android",width:390,height:844,mobile:true,ua:"Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"},
    {id:"WD",adapter:"web",width:1280,height:900,mobile:false,ua:undefined}
  ];
  try{
    expect(["chromium","webkit"]).toContain(browserName);
    await school.seed();
    await setUpCalendar(school,await school.bearer("admin","admin"));
    for(const locale of ["de","ar"] as const){
      const token=await school.bearer(locale==="de"?"guardian-de":"guardian-ar","guardian");
      const samples=locale==="ar"?["التَّقْيِيمَاتُ الدَّوْرِيَّةُ","مُحَمَّدٌ عَبْدُ الرَّحْمَنِ – QA MA-000001"]:["Regelmäßige Beurteilungen","Johanna Marie Sophie von Hohenlohe-Langenburg – MA-000001"];
      for(const profile of profiles){
        const context=await browser.newContext({baseURL:localOrigin,viewport:{width:profile.width,height:profile.height},deviceScaleFactor:1,hasTouch:profile.mobile,isMobile:profile.mobile,userAgent:profile.ua,locale:locale==="ar"?"ar-EG":"de-DE",colorScheme:locale==="ar"?"dark":"light",reducedMotion:"reduce"});
        try{
          await context.route(url=>url.origin!==localOrigin,route=>route.abort());
          await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
          const page=await context.newPage();
          await page.goto("/"+locale+"/school/home");
          await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",profile.adapter,{timeout:30000});
          const openChild=page.getByRole("link",{name:locale==="ar"?"افتح بيانات الطفل":"Kind öffnen",exact:true});
          await expect(openChild).toBeVisible({timeout:30000});
          await openChild.click();
          await expect(page.locator(".guardian-child-identity h2")).toBeVisible({timeout:30000});
          await expect(page.locator(".guardian-child-panel a")).toHaveCount(13,{timeout:30000});
          await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
          const base=parseFloat((await measure(page)).rootFontSize);
          expect(base).toBeGreaterThan(0);
          for(const scale of [100,200]){
            await page.evaluate(size=>{document.documentElement.style.fontSize=size+"px";},base*scale/100);
            const actual=await measure(page);
            expect(parseFloat(actual.rootFontSize)).toBeCloseTo(base*scale/100,2);
            expect(actual.adapter).toBe(profile.adapter);
            const metrics=await page.evaluate(async({locale,samples})=>{
              const main=document.querySelector<HTMLElement>(".school-content")!;
              const heading=document.querySelector<HTMLElement>(".guardian-child-identity h2")!;
              const styles=[heading,document.body].map(node=>{
                const s=getComputedStyle(node);
                return {family:s.fontFamily,size:s.fontSize,weight:s.fontWeight,lineHeight:s.lineHeight,color:s.color};
              });
              document.getElementById("qa-v3-font-comparison")?.remove();
              const panel=document.createElement("section");
              panel.id="qa-v3-font-comparison";
              panel.lang=locale;
              panel.dir=locale==="ar"?"rtl":"ltr";
              Object.assign(panel.style,{boxSizing:"border-box",width:"100%",maxWidth:Math.floor(main.clientWidth)+"px",padding:"12px",background:getComputedStyle(document.body).backgroundColor,overflow:"visible"});
              main.prepend(panel);
              const records=[];
              const canvas=document.createElement("canvas").getContext("2d")!;
              for(const variant of ["current","fallback"]){
                const card=document.createElement("div");
                card.id="qa-v3-font-"+variant;
                Object.assign(card.style,{padding:"8px",border:"1px solid "+styles[1].color,marginBottom:"8px",overflow:"visible"});
                const label=document.createElement("div");
                label.textContent=variant;
                card.append(label);
                panel.append(card);
                for(const [index,role] of ["heading","body"].entries()){
                  const style=styles[index];
                  const family=variant==="current"||locale==="de"?style.family:"system-ui, Tahoma, sans-serif";
                  const el=document.createElement("div");
                  el.id="qa-v3-font-"+variant+"-"+role;
                  el.textContent=samples[index];
                  Object.assign(el.style,{fontFamily:family,fontSize:style.size,fontWeight:style.weight,lineHeight:style.lineHeight,color:style.color,whiteSpace:"normal",overflowWrap:"anywhere",overflow:"visible"});
                  card.append(el);
                  const font=style.weight+" "+style.size+" "+family;
                  const loaded=await document.fonts.load(font,samples[index]);
                  await document.fonts.ready;
                  const s=getComputedStyle(el),range=document.createRange();
                  range.selectNodeContents(el);
                  const rect=(r:DOMRect)=>({x:r.x,y:r.y,width:r.width,height:r.height});
                  canvas.font=font;
                  const m=canvas.measureText(samples[index]);
                  records.push({variant,role,text:samples[index],family:s.fontFamily,size:s.fontSize,weight:s.fontWeight,lineHeight:s.lineHeight,loadedFaces:loaded.map(f=>({family:f.family,status:f.status,weight:f.weight})),fontCheck:document.fonts.check(font,samples[index]),bounds:rect(el.getBoundingClientRect()),textBounds:rect(range.getBoundingClientRect()),lines:Array.from(range.getClientRects(),rect),overflowX:el.scrollWidth>el.clientWidth,overflowY:el.scrollHeight>el.clientHeight,canvas:{width:m.width,ascent:m.actualBoundingBoxAscent,descent:m.actualBoundingBoxDescent}});
                }
              }
              return {sourceStyles:styles,records};
            },{locale,samples});
            expect(metrics.records).toHaveLength(4);
            for(const row of metrics.records){
              expect(row.fontCheck).toBe(true);
              expect(row.bounds.width).toBeGreaterThan(0);
              expect(row.canvas.width).toBeGreaterThan(0);
              expect(row.lines.length).toBeGreaterThan(0);
              if(locale==="ar"&&row.variant==="current"){
                expect(row.family).toContain("IBM Plex Sans Arabic");
                expect(row.loadedFaces.some(f=>f.family.includes("IBM Plex Sans Arabic")&&f.status==="loaded")).toBe(true);
              }
            }
            const platformFonts:unknown[]=[];
            let platformFontLimit="WebKit: actual font face loading, text geometry and rendered captures only; no CDP glyph attribution";
            if(browserName==="chromium"){
              const session=await context.newCDPSession(page);
              try{
                await session.send("DOM.enable");
                await session.send("CSS.enable");
                const {root}=await session.send("DOM.getDocument");
                for(const row of metrics.records){
                  const selector="#qa-v3-font-"+row.variant+"-"+row.role;
                  const {nodeId}=await session.send("DOM.querySelector",{nodeId:root.nodeId,selector});
                  expect(nodeId).toBeGreaterThan(0);
                  const {fonts}=await session.send("CSS.getPlatformFontsForNode",{nodeId});
                  expect(fonts.length).toBeGreaterThan(0);
                  platformFonts.push({selector,fonts});
                }
                platformFontLimit="Chromium CDP actual platform-font glyph counts; not per-character attribution or physical-device evidence";
              }finally{await session.detach();}
            }
            const images:string[]=[];
            for(const variant of ["current","fallback"]){
              const image=profile.id+"-"+locale+"-"+scale+"-"+variant+".png";
              await page.locator("#qa-v3-font-"+variant).screenshot({path:directory+"/"+image,animations:"disabled"});
              images.push(image);
            }
            evidence.push({gate:"G4",profile:profile.id,locale,scale,scaleMethod:"CSS root font size; not OS text scale",actual,metrics,platformFonts,platformFontLimit,images});
            await page.locator("#qa-v3-font-comparison").evaluate(el=>el.remove());
          }
          await page.evaluate(()=>document.documentElement.style.removeProperty("font-size"));
        }finally{await context.close();}
      }
    }
  }finally{
    writeFileSync(directory+"/measurements.json",JSON.stringify({scope:"B00 partial G4 current/fallback comparison only",sha:process.env.EXPECTED_SHA??null,project:info.project.name,browser:browserName,browserVersion:browser.version(),physicalDevice:false,records:evidence},null,2));
    await school.close();
  }
});

type RosterRow = {studentId:string;displayName:string;status:string|null;studentNumber:string};
const percentile=(values:number[],p:number)=>{
  const sorted=[...values].sort((a,b)=>a-b);
  if(!sorted.length)throw Error("No measured values");
  return sorted[Math.ceil(sorted.length*p)-1];
};
async function scrollSample(page:Page,delta:number){
  // The recorder observes actual wheel input and scroll movement. It does not
  // synthesize scroll events, insert application delays or infer display FPS.
  await page.evaluate(()=>{
    const main=document.querySelector<HTMLElement>(".school-content")!;
    const anchor=()=>{
      const top=main.getBoundingClientRect().top;
      return [...main.querySelectorAll(".attendance-roster > li")].find(el=>el.getBoundingClientRect().bottom>top)?.textContent?.match(/MA-\d{6,}/)?.[0]??null;
    };
    const before=main.scrollTop,firstAnchor=anchor();
    let wheel:number|null=null,firstMovement:number|null=null;
    const gaps:number[]=[];
    const onWheel=()=>{wheel=performance.now();};
    main.addEventListener("wheel",onWheel,{once:true,passive:true});
    const result=new Promise<{before:number;after:number;firstAnchor:string|null;lastAnchor:string|null;gaps:number[];wheel:number|null;firstMovement:number|null}>(resolve=>{
      let last:number|null=null,frames=0;
      const frame=(now:number)=>{
        if(last!==null&&wheel!==null)gaps.push(now-last);
        last=now;
        if(wheel!==null&&firstMovement===null&&main.scrollTop!==before)firstMovement=Math.max(0,now-wheel);
        if((wheel!==null&&gaps.length>=16)||++frames>=180){
          main.removeEventListener("wheel",onWheel);
          resolve({before,after:main.scrollTop,firstAnchor,lastAnchor:anchor(),gaps,wheel,firstMovement});
        }else requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    (window as unknown as {qaV3ScrollSample:typeof result}).qaV3ScrollSample=result;
  });
  await page.mouse.wheel(0,delta);
  return page.evaluate(()=> (window as unknown as {qaV3ScrollSample:Promise<{before:number;after:number;firstAnchor:string|null;lastAnchor:string|null;gaps:number[];wheel:number|null;firstMovement:number|null}>}).qaV3ScrollSample);
}
test("B00 G5 large roster browser characterization",async({browser,browserName},info)=>{
  test.setTimeout(300_000);
  expect(browserName).toBe("chromium");
  const school=schoolFixtures();
  const directory="qa-artifacts/native-ui-v3/compatibility/"+info.project.name+"/g5-roster";
  mkdirSync(directory,{recursive:true});
  const evidence:{scope:string;sha:string|null;browser:string;buildClass:string;fixture:string;rows:number;viewport:number[];measurements:unknown[];edits:unknown[];refreshIntervalMs:number|null;completed:boolean}={scope:"B00 G5 partial real attendance roster characterization; not UI-T12-08 or field INP",sha:process.env.EXPECTED_SHA??null,browser:browser.version(),buildClass:performanceProduction?"isolated production":"isolated Next development",fixture:"F-W-G5-ROSTER-01",rows:100,viewport:[390,844],measurements:[],edits:[],refreshIntervalMs:null,completed:false};
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {year,ids,command}=await setUpCalendar(school,admin);
    const {payload:staff}=await fixtureApi(school,"/school/staff",{token:admin});
    const member=staff.data.find((entry:{accountId:string})=>entry.accountId===ids.teacher);
    expect(member).toBeTruthy();
    const classroom=await command("/school/classes","g5-roster-class",{yearId:year.id,code:"QA_G5_ROSTER",nameAr:"فصل اختبار الأداء",nameDe:"QA Leistungsprüfung",capacity:128});
    await command("/school/classes/"+classroom.id+"/assignments","g5-roster-assignment",{staffId:member.id,kind:"primary",subjectId:null,from:schoolClock.startsOn,untilExclusive:schoolClock.endsExclusive,capabilities:["attendance.read","attendance.mark","attendance.approve","comms.class"]});
    const studentIds:string[]=[];
    for(let family=0;family<20;family++){
      const children=Array.from({length:5},(_,i)=>({displayName:"QA G5 "+String(family*5+i+1).padStart(3,"0")+" محمد Prüfschüler",classId:classroom.id,guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true}]}));
      const data=await command("/school/families","g5-family-"+family,{guardians:[{displayName:"QA G5 Guardian "+family,contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],children});
      expect(data.children).toHaveLength(5);
      studentIds.push(...data.children.map((c:{id:string})=>c.id));
    }
    expect(new Set(studentIds).size).toBe(100);
    const teacher=await school.bearer("teacher","teacher");
    const actor={token:teacher,persona:"teacher" as const};
    const day=schoolClock.nextMonth+"-23";
    const path="/attendance/classes/"+classroom.id+"/days/"+day;
    const opened=await fixtureApi(school,path+"/open",{...actor,method:"POST",key:school.run+".g5-open"});
    const rows:RosterRow[]=opened.payload.data.rows;
    expect(rows).toHaveLength(100);
    expect(rows.map(r=>r.studentId).sort()).toEqual([...studentIds].sort());
    expect(rows.every(r=>r.status===null)).toBe(true);
    const selected=rows[50];
    const context=await browser.newContext({baseURL:localOrigin,viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true,userAgent:"Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",locale:"de-DE",colorScheme:"light",reducedMotion:"no-preference"});
    try{
      await context.route(url=>url.origin!==localOrigin,route=>route.abort());
      await context.addCookies([
        {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:teacher,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
        {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
      ]);
      const page=await context.newPage();
      const route="/de/school/attendance?date="+day+"&class="+classroom.id;
      const requests={reads:0,mutations:0};
      page.on("request",r=>{if(new URL(r.url()).pathname.startsWith("/api/v1/")){if(r.method()==="GET")requests.reads++;else requests.mutations++;}});
      await page.goto(route);
      await expect(page.locator(".school-shell")).toHaveAttribute("data-platform","android");
      await expect(page.locator(".attendance-roster > li")).toHaveCount(100,{timeout:30000});
      const row=page.getByRole("combobox",{name:selected.displayName,exact:true});
      await expect(row).toBeEnabled();
      await row.scrollIntoViewIfNeeded();
      await row.selectOption("present");
      await row.focus();
      await expect(row).toBeFocused();
      await expect(row).toHaveValue("present");
      const main=page.getByRole("main");
      const bounds=await main.boundingBox();
      expect(bounds).not.toBeNull();
      await page.mouse.move(bounds!.x+12,bounds!.y+bounds!.height/2);
      const idle=await page.evaluate(()=>new Promise<number[]>(resolve=>{
        const times:number[]=[];
        const frame=(now:number)=>{times.push(now);if(times.length===31)resolve(times.slice(1).map((t,i)=>t-times[i]));else requestAnimationFrame(frame);};
        requestAnimationFrame(frame);
      }));
      const interval=percentile(idle,0.5);
      expect(interval).toBeGreaterThan(0);
      evidence.refreshIntervalMs=interval;
      await page.screenshot({path:directory+"/before-scroll.png",animations:"disabled"});
      for(let run=0;run<2;run++){
        const samples:Awaited<ReturnType<typeof scrollSample>>[]=[];
        const warmups:Awaited<ReturnType<typeof scrollSample>>[]=[];
        const before={...requests};
        for(let i=0;i<23;i++){
          const delta=i%2===0?360:-360;
          const sample=await scrollSample(page,delta);
          (i<3?warmups:samples).push(sample);
          evidence.measurements.push({run:run+1,index:i,warmup:i<3,...sample});
          expect(sample.wheel).not.toBeNull();
          expect(sample.firstMovement).not.toBeNull();
          expect((sample.after-sample.before)*delta).toBeGreaterThan(0);
          expect(sample.gaps).toHaveLength(16);
          await expect(row).toHaveValue("present");
          await expect(row).toBeFocused();
          expect(requests.mutations).toBe(before.mutations);
        }
        expect(samples).toHaveLength(20);
        const latency=samples.map(s=>s.firstMovement!);
        const gaps=samples.flatMap(s=>s.gaps);
        const missed=gaps.reduce((sum,g)=>sum+Math.max(0,Math.round(g/interval)-1),0);
        evidence.measurements.push({run:run+1,summary:{warmups:warmups.length,measured:samples.length,latencyP50:percentile(latency,0.5),latencyP95:percentile(latency,0.95),frameGapP50:percentile(gaps,0.5),frameGapP95:percentile(gaps,0.95),estimatedMissedFrames:missed,estimatedMissedProportion:missed/(gaps.length+missed),requestDelta:{reads:requests.reads-before.reads,mutations:requests.mutations-before.mutations}}});
      }
      await row.scrollIntoViewIfNeeded();
      await expect(row).toHaveValue("present");
      await page.screenshot({path:directory+"/after-scroll.png",animations:"disabled"});
      const beforeSave=await fixtureApi(school,path,actor);
      expect(beforeSave.payload.data.rows.every((r:RosterRow)=>r.status===null)).toBe(true);
      await page.getByRole("button",{name:"Entwurf speichern",exact:true}).click();
      await expect.poll(async()=>(await fixtureApi(school,path,actor)).payload.data.rows.find((r:RosterRow)=>r.studentId===selected.studentId)?.status,{timeout:15000}).toBe("present");
      const persisted:RosterRow[]=(await fixtureApi(school,path,actor)).payload.data.rows;
      expect(persisted).toHaveLength(100);
      expect(persisted.filter(r=>r.status!==null).map(r=>[r.studentId,r.status])).toEqual([[selected.studentId,"present"]]);
      evidence.edits.push({studentNumber:selected.studentNumber,status:"present",otherRowsUnchanged:99,focusRetained:true,mutations:requests.mutations,reads:requests.reads});
      await page.screenshot({path:directory+"/after-save.png",animations:"disabled"});
      evidence.completed=true;
    }finally{await context.close();}
  }finally{
    writeFileSync(directory+"/measurements.json",JSON.stringify(evidence,null,2));
    await school.close();
  }
});

/**
 * G5 baseline only: actual authorized large rosters, not generated DOM rows.
 * Programmatic scrolling is a controlled geometry/frame probe, not physical
 * gesture or compositor timing. Both paired passes use the same rendered data.
 */
async function sampleRosterScroll(page:Page){
  return page.evaluate(async()=>{
    const main=document.querySelector<HTMLElement>("main.school-content");
    if(!main)throw new Error("Missing actual school scroll owner");
    const extent=main.scrollHeight-main.clientHeight;
    if(extent<=0)throw new Error("Roster is not scrollable");
    const focus=document.activeElement;
    const frame=()=>new Promise<number>(resolve=>requestAnimationFrame(resolve));
    const passes=[];
    for(let pass=0;pass<2;pass++){
      const warmups=[],samples=[];
      for(let i=0;i<23;i++){
        const from=main.scrollTop;
        const to=Math.round(extent*(i%2===0?.85:.15));
        const start=performance.now();
        main.scrollTop=to;
        const frames=[];
        for(let j=0;j<4;j++)frames.push(await frame());
        const observation={from,to,actual:main.scrollTop,firstFrameMs:frames[0]-start,gapsMs:frames.slice(1).map((value,index)=>value-frames[index]),focusRetained:document.activeElement===focus};
        (i<3?warmups:samples).push(observation);
      }
      passes.push({warmups,samples});
    }
    return {extent,passes,scrollMethod:"programmatic actual scroll owner; requestAnimationFrame lab intervals, not paint/physical input latency"};
  });
}

test("B00 G5 large roster baseline characterization",async({browser,browserName},info)=>{
  test.setTimeout(360_000);
  const school=schoolFixtures(),directory="qa-artifacts/native-ui-v3/compatibility/"+info.project.name;
  mkdirSync(directory,{recursive:true});
  const evidence:unknown[]=[];
  const profile=browserName==="webkit"?{id:"WI",adapter:"ios",ua:"Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"}:{id:"WA",adapter:"android",ua:"Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"};
  let context:Awaited<ReturnType<typeof browser.newContext>>|undefined;
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher");
    const {apple,offering,ids,command}=await setUpCalendar(school,admin);
    const original=(await fixtureApi(school,"/school/classes/"+apple.id,{token:admin})).payload.data;
    const resized=await command("/school/classes/"+apple.id,"g5-capacity",{nameAr:original.nameAr,nameDe:original.nameDe,capacity:64,revision:original.revision},"PATCH");
    const students:{id:string;displayName:string;studentNumber:string}[]=[];
    for(let group=0;group<3;group++){
      const created=await command("/school/families","g5-family-"+group,{
        displayName:"QA G5 Family "+group,situation:"unknown",
        guardians:[{displayName:"QA G5 Guardian "+group,contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
        children:Array.from({length:20},(_,index)=>({displayName:"QA G5 Pupil "+String(group*20+index+1).padStart(3,"0"),guardianLinks:[{guardianIndex:0,relationship:"legal",approved:true}]}))
      });
      expect(created.children).toHaveLength(20);students.push(...created.children);
    }
    expect(new Set(students.map(student=>student.id)).size).toBe(60);
    await command("/school/classes/"+apple.id+"/enrollments","g5-enrollment",{studentIds:students.map(student=>student.id),from:clock.startsOn,revision:resized.revision});
    const day=clock.nextMonth+"-23";
    const roster=(await fixtureApi(school,"/school/classes/"+apple.id+"/roster?date="+day+"&limit=100",{token:admin})).payload.data.rows;
    expect(roster).toHaveLength(62);
    expect(new Set(roster.map((row:{enrollment:{studentId:string}})=>row.enrollment.studentId))).toEqual(new Set([ids.ahmed,ids.omar,...students.map(student=>student.id)]));
    const actor={token:teacher,persona:"teacher"} as const;
    const attendancePath="/attendance/classes/"+apple.id+"/days/"+day;
    const opened=(await fixtureApi(school,attendancePath+"/open",{...actor,method:"POST",key:randomUUID()})).payload.data;
    expect(opened.rows).toHaveLength(62);
    const work=(await fixtureApi(school,"/academics/homework",{...actor,method:"POST",key:randomUUID(),status:201,body:{offeringId:offering.offeringId,title:"QA G5 synthetic roster",instructions:"QA G5 baseline",lessonId:null,issuedOn:clock.day,dueOn:clock.homeworkDue}})).payload.data;
    context=await browser.newContext({baseURL:localOrigin,viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true,userAgent:profile.ua,locale:"de-DE",colorScheme:"light",reducedMotion:"no-preference"});
    await context.route(url=>url.origin!==localOrigin,route=>route.abort());
    await context.addCookies([
      {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:teacher,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
      {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,secure:performanceProduction,sameSite:"Lax"}
    ]);
    const page=await context.newPage();
    try{
      await page.goto("/de/school/attendance?date="+day+"&class="+apple.id);
      await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",profile.adapter,{timeout:30_000});
      const rows=page.locator(".attendance-roster > li");
      await expect(rows).toHaveCount(62,{timeout:30_000});
      const pupil=students[0],field=page.getByRole("combobox",{name:pupil.displayName,exact:true});
      await expect(field).toBeEnabled({timeout:30_000});
      const old=opened.rows.find((row:{studentId:string})=>row.studentId===pupil.id);
      expect(old).toBeTruthy();
      const next=old.status==="present"?"absent_unexcused":"present";
      await field.selectOption(next);
      await field.focus();
      await expect(field).toBeFocused();
      const scroll=await sampleRosterScroll(page);
      await expect(field).toBeFocused();
      await expect(field).toHaveValue(next);
      await expect(rows).toHaveCount(62);
      const unsaved=(await fixtureApi(school,attendancePath,actor)).payload.data;
      expect(unsaved.rows.find((row:{studentId:string})=>row.studentId===pupil.id).status).toBe(old.status);
      await field.scrollIntoViewIfNeeded();
      await page.screenshot({path:directory+"/G5-attendance-draft.png",animations:"disabled"});
      await page.getByRole("button",{name:"Entwurf speichern",exact:true}).click();
      await expect.poll(async()=>(await fixtureApi(school,attendancePath,actor)).payload.data.rows.find((row:{studentId:string})=>row.studentId===pupil.id)?.status,{timeout:25_000}).toBe(next);
      const after=(await fixtureApi(school,attendancePath,actor)).payload.data;
      const beforeOthers=opened.rows.filter((row:{studentId:string})=>row.studentId!==pupil.id).map((row:{studentId:string;status:string|null})=>[row.studentId,row.status]).sort();
      const afterOthers=after.rows.filter((row:{studentId:string})=>row.studentId!==pupil.id).map((row:{studentId:string;status:string|null})=>[row.studentId,row.status]).sort();
      expect(afterOthers).toEqual(beforeOthers);
      evidence.push({surface:"attendance",profile:profile.id,rows:62,scroll,focusRetained:true,editedRowPreserved:true,oneRealPersistedChange:true,image:"G5-attendance-draft.png"});
    }finally{await page.close();}
    const gradesPage=await context.newPage();
    try{
      await gradesPage.goto("/de/school/more/grading?class="+apple.id+"&work="+work.id);
      await expect(gradesPage.locator(".school-shell")).toHaveAttribute("data-platform",profile.adapter,{timeout:30_000});
      const scores=gradesPage.getByRole("textbox",{name:/Punkte von 20/});
      await expect(scores).toHaveCount(35,{timeout:30_000});
      const edited=gradesPage.locator(".teacher-gradebook-entry").first();
      const identity=await edited.locator(".teacher-gradebook-pupil").innerText();
      const score=edited.getByRole("textbox");
      await score.fill("0");
      await gradesPage.getByRole("button",{name:"Weitere anzeigen",exact:true}).click();
      await expect(scores).toHaveCount(62,{timeout:30_000});
      await expect(edited.locator(".teacher-gradebook-pupil")).toHaveText(identity,{useInnerText:true});
      await expect(score).toHaveValue("0");
      await score.focus();
      const scroll=await sampleRosterScroll(gradesPage);
      await expect(score).toBeFocused();
      await expect(score).toHaveValue("0");
      await score.scrollIntoViewIfNeeded();
      await gradesPage.screenshot({path:directory+"/G5-gradebook-draft.png",animations:"disabled"});
      await gradesPage.getByRole("button",{name:/Ausgewählte Punkte speichern.*1/}).click();
      await expect(gradesPage.getByText("Bewertung gespeichert.",{exact:true})).toBeVisible({timeout:30_000});
      const saved=(await fixtureApi(school,"/academics/homework/"+work.id+"/grades?limit=100",actor)).payload.data;
      expect(saved).toHaveLength(62);
      expect(saved.filter((row:{score:number|null})=>row.score!==null)).toHaveLength(1);
      expect(saved.find((row:{score:number|null})=>row.score!==null).score).toBe(0);
      evidence.push({surface:"gradebook",profile:profile.id,initialRows:35,rows:62,scroll,focusRetained:true,editedRowPreserved:true,oneRealPersistedZero:true,image:"G5-gradebook-draft.png"});
    }finally{await gradesPage.close();}
  }finally{
    writeFileSync(directory+"/G5-measurements.json",JSON.stringify({scope:"B00 G5 partial real web roster characterization; no V3 or full gate acceptance",sha:process.env.EXPECTED_SHA??null,project:info.project.name,browser:browserName,browserVersion:browser.version(),buildClass:performanceProduction?"production":"development",physicalDevice:false,records:evidence},null,2));
    await context?.close();await school.close();
  }
});

test("B00 G2 direct student navigation and scope replacement",async({page,context,browser},info)=>{
  test.setTimeout(150_000);
  const school=schoolFixtures(),directory="qa-artifacts/native-ui-v3/compatibility/"+info.project.name+"/g2";
  mkdirSync(directory,{recursive:true});
  const events:unknown[]=[];
  let release!:()=>void;
  const held=new Promise<void>(resolve=>{release=resolve;});
  let intercepted=false;
  const prefix="QA G2 "+randomUUID().slice(0,8);
  const student=prefix+" Student",other=prefix+" Peer";
  const frame=async(stage:string)=>{
    const state=await page.evaluate(([student,other])=>({
      api:typeof document.startViewTransition==="function",
      active:document.getAnimations().some(a=>a.effect instanceof KeyframeEffect&&a.effect.pseudoElement?.startsWith("::view-transition")),
      student:document.body.innerText.includes(student),other:document.body.innerText.includes(other),
      adapter:document.querySelector(".school-shell")?.getAttribute("data-platform")
    }),[student,other]);
    events.push({stage,...state});
    expect(state.active).toBe(false);
    await page.screenshot({path:directory+"/"+stage+".png"});
    return state;
  };
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const guardian=await school.bearer("guardian-de","guardian");
    const created=(await fixtureApi(school,"/school/families",{token:admin,persona:"admin",method:"POST",status:201,key:randomUUID(),body:{
      displayName:"QA G2 Family",situation:"unknown",guardians:[{displayName:"QA G2 Parent",contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
      children:[student,other].map(displayName=>({displayName,guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true}]}))
    }})).payload.data;
    const id=created.children.find((row:{displayName:string})=>row.displayName===student).id;
    const session=(value:string)=>context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await context.route(url=>url.origin!==localOrigin,route=>route.abort());
    // Delay only the selected real read before dispatch. Preserve the
    // caller's AbortSignal and the browser's real response and session.
    await page.exposeFunction("holdStudentRead",async()=>{
      intercepted=true;
      await held;
    });
    await page.addInitScript(path=>{
      const original=window.fetch.bind(window);
      window.fetch=async(input,init)=>{
        const url=new URL(input instanceof Request?input.url:String(input),location.href);
        if(url.origin===location.origin&&url.pathname===path){
          await (window as Window & {holdStudentRead():Promise<void>}).holdStudentRead();
        }
        return original(input,init);
      };
    },"/api/v1/school/students/"+id);
    await session(admin);
    await page.setViewportSize({width:1280,height:900});
    await page.goto("/de/school/students?studentQuery="+encodeURIComponent(prefix));
    const row=(name:string)=>page.locator(".family-list-row").filter({hasText:name});
    const heading=page.locator(".family-person-profile h1");
    await expect(row(student)).toBeVisible({timeout:30_000});
    expect(await frame("list")).toMatchObject({student:true,other:true});
    await row(student).click();
    await expect(heading).toBeVisible();
    await expect.poll(()=>intercepted).toBe(true);
    expect(await frame("held")).toMatchObject({student:false,other:false});
    await page.goBack();
    await expect(row(other)).toBeVisible({timeout:30_000});
    await row(other).click();
    await expect(heading).toHaveText(other,{timeout:30_000});
    release();
    await page.waitForLoadState("domcontentloaded");
    expect(await frame("interrupted")).toMatchObject({student:false,other:true});
    await page.goBack();
    await row(student).click({timeout:30_000});
    await expect(heading).toHaveText(student,{timeout:30_000});
    expect(await frame("ready")).toMatchObject({student:true,other:false});
    await session(guardian);
    await page.goto("/de/school/home");
    await expect(page.getByRole("link",{name:"Kind öffnen",exact:true})).toBeVisible({timeout:30_000});
    expect(await frame("guardian")).toMatchObject({student:false,other:false});
    await expect(page.locator(".family-person-profile")).toHaveCount(0);
  }finally{
    release();
    writeFileSync(directory+"/trace.json",JSON.stringify({sha:process.env.EXPECTED_SHA,browser:browser.version(),events},null,2));
    await school.close();
  }
});
