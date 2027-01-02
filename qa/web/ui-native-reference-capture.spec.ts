import {devices,expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {ensureReferenceSchool} from "../fixtures/native-reference";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";
import {writeFile} from "node:fs/promises";

test("capture authenticated Kinder reference evidence",async({browser},info)=>{
  test.setTimeout(240_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    await ensureReferenceSchool(school);
    for(const locale of ["de","ar"] as const){
      const token=await school.bearer(locale==="de"?"guardian-de":"guardian-ar","guardian");
      for(const colorScheme of ["light","dark"] as const){
        for(const width of [320,393,430]){
          const context=await browser.newContext({...devices["iPhone 13"],viewport:{width,height:852},deviceScaleFactor:1,baseURL:localOrigin,locale:locale==="de"?"de-DE":"ar-EG",colorScheme});
          try{
            await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
            const page=await context.newPage();
            await page.goto("/"+locale+"/school/children");
            await expect(page.locator(".guardian-child-identity")).toBeVisible({timeout:30_000});
            await page.evaluate(()=>document.fonts.ready);
            const shell=page.locator(".school-shell");
            await expect(shell).toHaveAttribute("data-reference-kinder","true");
            await expect(shell).toHaveAttribute("data-platform","ios");
            const heading=page.getByRole("heading",{level:1});
            await expect(heading).toHaveCSS("font-size","34px");
            const brand=page.locator(".school-header a.brand");
            await expect(brand).toBeVisible();
            await expect(brand).toHaveAttribute("href",`/${locale}/school/home`);
            await expect(page.locator(".guardian-child-identity")).toHaveCSS("border-radius","20px");
            const list=page.locator(".guardian-child-group .group-list").first();
            await expect(list).toHaveCSS("border-radius","16px");
            await expect(list).toHaveCSS("border-top-width","0px");
            const firstRow=list.locator(".guardian-child-action").first();
            expect((await firstRow.boundingBox())!.height).toBeGreaterThanOrEqual(52);
            const multiLineRows=await page.locator(".guardian-child-action").evaluateAll(rows=>rows.flatMap(row=>{
              const label=row.querySelector("span");
              if(!label)return [];
              const lineHeight=Number.parseFloat(getComputedStyle(label).lineHeight);
              return label.getBoundingClientRect().height>lineHeight*1.5?[row.getBoundingClientRect().height]:[];
            }));
            for(const height of multiLineRows)expect(height).toBeGreaterThanOrEqual(68);
            await expect(page.locator(".guardian-child-group h3").first()).toHaveCSS("font-size","14px");
            const nav=page.locator(".school-nav");
            await expect(nav).toHaveAttribute("data-nav-fit","pill");
            const pill=(await nav.boundingBox())!;
            const shape=await nav.evaluate(node=>{
              const css=getComputedStyle(node);
              const corners=[css.borderTopLeftRadius,css.borderTopRightRadius,css.borderBottomLeftRadius,css.borderBottomRightRadius];
              const full=css.getPropertyValue("--reference-nav-radius").trim();
              const height=node.getBoundingClientRect().height;
              return {tokenAligned:corners.every(radius=>radius===full),fullyRounded:corners.every(radius=>radius.endsWith("px")&&Number.parseFloat(radius)>=height/2)};
            });
            expect(shape).toEqual({tokenAligned:true,fullyRounded:true});
            expect(pill.height).toBeGreaterThanOrEqual(64);
            expect(pill.x).toBeGreaterThanOrEqual(12);
            expect(width-pill.x-pill.width).toBeGreaterThanOrEqual(12);
            expect(await page.locator(".school-content").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
            // Long synthetic names and single-child accounts remain real; only
            // structural geometry is compared across nonidentical fixtures.

            const stem="kinder-"+locale+"-"+colorScheme+"-"+width;
            const metrics=await page.evaluate(()=>{
              const nodes=[".school-header",".school-content",".school-nav",".guardian-child-identity",".guardian-child-panel h3",".guardian-child-panel .guardian-child-group"];
              return {viewport:{width:innerWidth,height:innerHeight},documentScroll:document.scrollingElement?.scrollTop,scheme:getComputedStyle(document.documentElement).colorScheme,nodes:nodes.map(selector=>{
                const element=document.querySelector(selector);if(!element)return {selector,missing:true};
                const rect=element.getBoundingClientRect(),style=getComputedStyle(element);
                return {selector,x:rect.x,y:rect.y,width:rect.width,height:rect.height,radius:style.borderRadius,fontSize:style.fontSize,fontWeight:style.fontWeight,background:style.backgroundColor,scrollHeight:element.scrollHeight,clientHeight:element.clientHeight};
              })};
            });
            await page.screenshot({path:info.outputPath(stem+".png"),animations:"disabled"});
            await writeFile(info.outputPath(stem+".json"),JSON.stringify(metrics,null,2));
            if(locale==="de"&&colorScheme==="light"&&width===393){
              console.log("NATIVE_REFERENCE_GEOMETRY "+JSON.stringify(metrics));
              console.log("NATIVE_REFERENCE_IMAGE "+(await page.screenshot({type:"jpeg",quality:45,animations:"disabled"})).toString("base64"));
            }
          }finally{await context.close();}
        }
      }
    }
  }finally{await school.close();}
});


// Record actual root and child routes beyond the Kinder hub. The school is
// the disposable authenticated QA school, not the static HTML's demo records.
// Each visual artifact is explicit about that difference.
test("capture authenticated parent root and academic states",async({browser},info)=>{
  test.setTimeout(360_000);
  const backOnly=process.env.QA_V3_REFERENCE_FINANCE_BACK_ONLY==="1";
  const school=schoolFixtures();
  try{
    const ids=await school.seed();
    const {year}=await setUpCalendar(school,await school.bearer("admin","admin"));
    const token=await school.bearer("guardian-ar","guardian");
    const years=(await fixtureApi(school,`/academics/reports/students/${ids.ahmed}/years`,{token,persona:"guardian"})).payload.data;
    expect(years.some((option:{id:string})=>option.id===year.id)).toBe(true);
    for(const locale of ["de","ar"] as const)for(const colorScheme of ["light","dark"] as const){
      const context=await browser.newContext({...devices["iPhone 13"],viewport:{width:393,height:852},deviceScaleFactor:1,baseURL:localOrigin,locale:locale==="de"?"de-DE":"ar-EG",colorScheme});
      try{
        await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
        for(const [name,path,selector,owner] of [
          ["start","home",".role-hero[data-persona=guardian]","home"],
          ["settings","more",".reference-preferences","more"],
          ["calendar","calendar",".comms-month-picker","calendar"],
          ["report","more/reports?child="+ids.ahmed+"&returnChild="+ids.ahmed+"&yearId="+year.id,".guardian-child-panel","children"],
          ["finance","more/finance-reports?returnChild="+ids.ahmed,"[data-parent-open-invoices]","children"],
          ["inbox","messages",".comms-hub-heading","messages"],
        ].filter(([name])=>!backOnly||name==="report"||name==="finance")){
          const page=await context.newPage();
          try{
          await page.goto("/"+locale+"/school/"+path,{timeout:30000});
          await expect(page.locator(selector).first()).toBeVisible({timeout:30000});
          if(name==="calendar")await expect(page.locator(".school-month-grid")).toHaveAttribute("data-calendar-ready","true",{timeout:30000});
          if(name==="report"){
            await expect(page).toHaveURL(url=>url.pathname===`/${locale}/school/children`&&url.searchParams.get("child")===ids.ahmed&&!url.searchParams.has("yearId"));
            await expect(page.locator(".reference-report-panel")).toHaveCount(0);
          }
          await expect(page.locator("#school-content [data-async-state=loading]")).toHaveCount(0,{timeout:30000});
          await page.evaluate(()=>document.fonts.ready);
          const nav=page.locator(".school-nav [aria-current=page]");
          if(name==="settings"){
            // Guardian More now forwards to standalone App Settings. The
            // settings capture still requires its own document and Back.
            await expect(page).toHaveURL("/"+locale+"/account/preferences");
            await expect(page.locator(".school-nav")).toHaveCount(0);
            const back=page.locator("a.more-back-link:visible");
            await expect(back).toHaveCount(1);
            await expect(back).toHaveAttribute("href","/"+locale+"/school/home");
          }else{
            await expect(nav).toHaveCount(1);
            await expect(nav).toHaveAttribute("href",new RegExp("/school/"+owner+"(?:\\?|$)"));
          }
          if(name==="finance"){
            const back=page.getByRole("link",{name:locale==="de"?"Zurück zum Kinderprofil":"العودة إلى ملف الطفل",exact:true});
            await expect(back).toBeVisible();
            await expect(back).toHaveAttribute("href",`/${locale}/school/children?child=${ids.ahmed}`);
            const fit=await back.evaluate(anchor=>{
              const label=[...anchor.childNodes].find(node=>node.nodeType===Node.TEXT_NODE&&node.textContent?.trim());
              if(!label)throw new Error("Missing visible contextual Back label text");
              const text=document.createRange();text.selectNodeContents(label);
              const fragments=[...text.getClientRects()].filter(rect=>rect.width>0);
              const box=anchor.getBoundingClientRect();
              const actions=anchor.closest("header")?.querySelector(".header-actions")?.getBoundingClientRect();
              const bands:{top:number;bottom:number}[]=[];
              for(const fragment of fragments.sort((a,b)=>a.top-b.top)){
                const band=bands.find(b=>fragment.top<b.bottom-1&&fragment.bottom>b.top+1);
                if(band){band.top=Math.min(band.top,fragment.top);band.bottom=Math.max(band.bottom,fragment.bottom);}
                else bands.push({top:fragment.top,bottom:fragment.bottom});
              }
              return {lines:bands.length,compactChild:anchor.hasAttribute("data-compact-child-back"),
                width:box.width,height:box.height,
                fits:fragments.every(rect=>rect.left>=box.left-1&&rect.right<=box.right+1),
                clearOfActions:!actions||actions.width===0||box.right<=actions.left+1||actions.right<=box.left+1};
            });
            if(backOnly&&(!fit.fits||!fit.clearOfActions||fit.lines!==1||fit.width<44||fit.height<44)){
              // Synthetic layout diagnostic only; no actor data.
              console.log("REFERENCE_BACK_GEOMETRY "+JSON.stringify({name,locale,colorScheme,...fit}));
              await page.screenshot({path:info.outputPath(`diagnostic-${name}-${locale}-${colorScheme}.png`),animations:"disabled"});
            }
            expect(fit.lines).toBe(1);
            expect(fit.width).toBeGreaterThanOrEqual(44);
            expect(fit.height).toBeGreaterThanOrEqual(44);
            expect(fit.fits&&fit.clearOfActions).toBe(true);
          }
          expect(await page.locator(".school-content").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
          const stem=name+"-"+locale+"-"+colorScheme+"-393";
          await page.screenshot({path:info.outputPath(stem+".png"),animations:"disabled"});
          if(!backOnly&&locale==="de"&&colorScheme==="light")
            console.log("REFERENCE_SURFACE "+name+" "+(await page.screenshot({type:"jpeg",quality:42,animations:"disabled"})).toString("base64"));
          }finally{await page.close({runBeforeUnload:false});}
        }
      }finally{await context.close();}
    }
  }finally{await school.close();}
});
