import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {u12HomeUpdateSources} from "../fixtures/u12-home-update-sources";
import {localOrigin,performanceProduction} from "../support/target";

test("U12 signed Parent Home updates show full ordered distinct publications with dates in both locales and themes, not redundant labels",async({browser},info)=>{
 test.setTimeout(180_000);const school=schoolFixtures();
 try{
  await school.seed();const admin=await school.bearer("admin","admin"),calendar=await setUpCalendar(school,admin);
  const fixture=await u12HomeUpdateSources(school,admin,calendar.apple.id,true);
  for(const locale of ["ar","de"] as const)for(const colorScheme of ["light","dark"] as const){
   const context=await browser.newContext({baseURL:localOrigin,viewport:{width:390,height:844},serviceWorkers:"block",colorScheme,ignoreHTTPSErrors:performanceProduction});
   try{
    const bind=async(token:string)=>context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
    const page=await context.newPage();await bind(fixture.reader);
    let exerciseDuplicate=true;
    let genuine: {id:string;kind:string;publishedAt:string}[]=[];
    // Real signed fixture projections only. Reorder and repeat the same exact
    // authorized row in transport to reproduce a duplicate without inventing
    // any feed identity, title, body or permission.
    await context.route(url=>url.pathname==="/api/v1/comms/feed",async route=>{
      if(!exerciseDuplicate){await route.continue();return;}
      const response=await route.fetch(); expect(response.ok()).toBe(true);
      const payload=await response.json();
      genuine=payload.data.filter((row:{id:string})=>[fixture.announcement.id,fixture.news.id].includes(row.id));
      expect(genuine).toHaveLength(2);
      await route.fulfill({response,json:{...payload,data:[genuine[1],genuine[1],genuine[0],...payload.data.filter((row:{id:string})=>!genuine.some(item=>item.id===row.id))]}});
    });
    await page.goto(`/${locale}/school/home`);
    const feed=page.locator(".home-updates");
    await expect(page.locator("[data-home-guide]")).toHaveCount(0);
    for(const entry of [{...fixture.announcement,kind:"announcement"},{...fixture.news,kind:"news"}]){
     const article=feed.locator(`[data-parent-home-update="${entry.kind}:${entry.id}"]`);
     await expect(article).toHaveCount(1,{timeout:30000});
     await expect(article.locator("strong")).toHaveText(entry.copy[locale].title);
     await expect(article.locator("p")).toHaveText(entry.copy[locale].body);
     await expect(article.locator("time")).toHaveAttribute("datetime",genuine.find(row=>row.id===entry.id)!.publishedAt);
     await expect(article.locator("[data-home-update-source]")).toHaveCount(0);
     await expect(article).not.toContainText(locale==="ar"?"آخر تأكيد":"Zuletzt bestätigt");
     const geometry=await article.locator("p").evaluate(el=>({full:el.scrollHeight<=el.clientHeight+1,clamp:getComputedStyle(el).webkitLineClamp,wrap:getComputedStyle(el).whiteSpace}));
     expect(geometry.full).toBe(true);expect(geometry.clamp).toBe("none");expect(geometry.wrap).toBe("pre-wrap");
    }
    const visibleOrder=await feed.locator("article").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("data-parent-home-update")));
    expect(new Set(visibleOrder)).toEqual(new Set(genuine.map(row=>`${row.kind}:${row.id}`)));
    const visibleTimes=visibleOrder.map(identity=>Date.parse(genuine.find(row=>`${row.kind}:${row.id}`===identity)!.publishedAt));
    expect(visibleTimes).toEqual([...visibleTimes].sort((a,b)=>b-a));
    const day=page.locator("[data-parent-home] .home-lesson-date");
    if(await day.count()){
     await day.scrollIntoViewIfNeeded();
     const bounds=await day.evaluate(el=>({date:el.getBoundingClientRect().top,header:document.querySelector(".school-header")!.getBoundingClientRect().bottom}));
     expect(bounds.date).toBeGreaterThanOrEqual(bounds.header-1);
    }
    await feed.scrollIntoViewIfNeeded();
    await page.screenshot({path:info.outputPath(`u12-${locale}-${colorScheme}-parent-full-updates.png`),animations:"disabled",fullPage:true});
    exerciseDuplicate=false;
    await bind(fixture.outsider);
    const outsiderRead=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/comms/feed"&&r.ok());
    await page.goto(`/${locale}/school/home`);
    const outsiderData=(await (await outsiderRead).json()).data as {id:string}[];
    expect(outsiderData.some(row=>[fixture.announcement.id,fixture.news.id].includes(row.id))).toBe(false);
    await expect(feed.getByRole("link",{name:locale==="ar"?"عرض الكل":"Alle ansehen",exact:true})).toBeVisible();
    await expect(feed.getByText(fixture.announcement.copy[locale].title,{exact:true})).toHaveCount(0);
    await expect(feed.getByText(fixture.news.copy[locale].title,{exact:true})).toHaveCount(0);
   }finally{await context.close();}
  }
 }finally{await school.close();}
});
