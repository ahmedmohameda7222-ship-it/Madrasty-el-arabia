import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {u12HomeUpdateSources} from "../fixtures/u12-home-update-sources";
import {localOrigin,performanceProduction} from "../support/target";

test("U12 signed Home updates show institutional broadcast sender and school-news channel in both locales, not private publisher identity",async({browser},info)=>{
 test.setTimeout(180_000);const school=schoolFixtures();
 try{
  await school.seed();const admin=await school.bearer("admin","admin"),calendar=await setUpCalendar(school,admin);
  const fixture=await u12HomeUpdateSources(school,admin,calendar.apple.id);
  for(const locale of ["ar","de"] as const){
   const context=await browser.newContext({baseURL:localOrigin,viewport:{width:390,height:844},serviceWorkers:"block",ignoreHTTPSErrors:performanceProduction});
   try{
    const bind=async(token:string)=>context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
    const page=await context.newPage();await bind(fixture.reader);await page.goto(`/${locale}/school/home`);
    const feed=page.locator(".home-updates");
    for(const entry of [{...fixture.announcement,kind:"announcement",label:locale==="ar"?"إدارة المدرسة":"Schulverwaltung"},{...fixture.news,kind:"news",label:locale==="ar"?"أخبار المدرسة":"Schulnachrichten"}]){
     const article=feed.locator("article").filter({hasText:entry.copy[locale].title});
     await expect(article).toHaveCount(1,{timeout:30000});
     await expect(article.locator(`[data-home-update-source=${entry.kind}]`)).toHaveText(entry.label);
     await expect(article.locator("time")).toHaveCount(1);
    }
    await page.screenshot({path:info.outputPath(`u12-${locale}-official-update-sources.png`),animations:"disabled",fullPage:true});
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
