import {mkdirSync,writeFileSync} from "node:fs";
import {expect,test} from "@playwright/test";
import {schoolFixtures,type Principal,type Persona} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {localOrigin} from "../support/target";

const out="qa-artifacts/route-denial-findings";
const cases:[Principal,Persona,string][]=[
  ["admin-two","admin","staff/access"],
  ["teacher","teacher","school/more/attendance"],
  ["teacher-other","teacher","school/more/attendance"],
  ["substitute","teacher","school/more/attendance"],
  ["dual-role","teacher","school/more/attendance"]
];
test("record permission-inconsistent visible destinations on the unchanged baseline",async({browser})=>{
  test.setTimeout(300000);
  const school=schoolFixtures();
  mkdirSync(out,{recursive:true});
  const findings:Record<string,unknown>[]=[];
  try {
    await school.seed();
    await setUpCalendar(school,await school.bearer("admin","admin"));
    for(const [principal,persona,route] of cases){
      const token=await school.bearer(principal,persona);
      for(const locale of ["ar","de"] as const){
        const context=await browser.newContext({baseURL:localOrigin,viewport:{width:390,height:844},serviceWorkers:"block",locale:locale==="ar"?"ar-EG":"de-DE"});
        try {
          await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
          const page=await context.newPage();
          const base=out+"/"+principal+"-"+locale;
          await page.goto("/"+locale+"/school/more");
          await expect(page.locator(".more-index")).toBeVisible({timeout:30000});
          for(const summary of await page.locator(".more-index details:not([open]) > summary").all())await summary.click();
          const link=page.locator('.more-index a[href="/'+locale+'/'+route+'"]').first();
          const advertised=await link.count()>0&&await link.isVisible();
          if(advertised)await page.screenshot({path:base+"-visible-menu.png",animations:"disabled"});
          const response=await page.goto("/"+locale+"/"+route,{waitUntil:"load"});
          const status=response?.status();
          const html=await response?.text().catch(()=>"")??"";
          const denied=status===403||status===404||html.includes("NEXT_HTTP_ERROR_FALLBACK;404")||html.includes("NEXT_HTTP_ERROR_FALLBACK;403");
          await page.screenshot({path:base+"-destination.png",animations:"disabled"});
          findings.push({principal,persona,locale,route,advertised,documentStatus:status,streamedNotFound:html.includes("NEXT_HTTP_ERROR_FALLBACK;404"),state:denied?"permission-denial":"unclassified",finalPath:new URL(page.url()).pathname,screen:base+"-destination.png",menu:advertised?base+"-visible-menu.png":null});
          // This is a diagnostic reproduction test, not permission to count a denied destination as a successfully captured application screen.
          writeFileSync(out+"/findings.json",JSON.stringify(findings,null,2));
          expect(denied,principal+" "+locale+" must produce independently verified denial evidence; otherwise investigate the changed behavior").toBe(true);
        }finally{await context.close();}
      }
    }
  }finally{writeFileSync(out+"/findings.json",JSON.stringify(findings,null,2));await school.close();}
});
