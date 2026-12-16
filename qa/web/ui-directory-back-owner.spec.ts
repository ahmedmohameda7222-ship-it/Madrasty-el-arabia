import {createHash} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {directoryEntrySchema} from "../../packages/contracts/src/account";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const active=process.env.QA_V3_DIRECTORY_BACK_ACTIVE==="1";
const profile=process.env.QA_V3_DIRECTORY_BACK_ADAPTER??"web";
if(!["ios","android","web"].includes(profile))throw Error("Expected established Directory Back profile");

if(active)test("UI-T03-02 signed Directory detail keeps only its immediate Back owner and returns to Contact",async({browser,browserName})=>{
 test.setTimeout(180_000);
 expect(browserName).toBe(profile==="ios"?"webkit":"chromium");
 const school=schoolFixtures(),observations:Record<string,unknown>[]=[],shots:{path:string;sha256:string}[]=[];
 const dir="qa-artifacts/ui-after",manifests="qa-artifacts/ui-manifests";
 await mkdir(dir,{recursive:true});await mkdir(manifests,{recursive:true});
 try{
  await school.seed();await setUpCalendar(school,await school.bearer("admin","admin"));
  for(const locale of ["de","ar"] as const){
   const auth={token:await school.bearer(locale==="de"?"guardian-de":"guardian-ar","guardian"),persona:"guardian" as const};
   const contacts=directoryEntrySchema.array().parse((await fixtureApi(school,"/directory?limit=100",auth)).payload.data);
   const person=contacts.find(row=>row.target.kind==="person"&&row.displayName==="يوسف عبد الرحمن محمود");
   expect(person).toBeTruthy();
   const read=async()=>directoryEntrySchema.parse((await fixtureApi(school,"/directory/"+person!.id,auth)).payload.data);
   const before=await read();
   for(const width of [320,840]){
    const ctx=await browser.newContext({...browserOptionsFor(profile),baseURL:localOrigin,ignoreHTTPSErrors:performanceProduction,
      serviceWorkers:"block",viewport:{width,height:844},locale:locale==="de"?"de-DE":"ar-EG"});
    let writes=0;
    try{
     await ctx.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:auth.token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
       {name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
     await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/"),async route=>{
      if(["GET","HEAD","OPTIONS"].includes(route.request().method()))return route.continue();
      writes++;await route.abort();
     });
     const page=await ctx.newPage(),directory=page.locator(".comms-directory");
     const capture=async(stage:string)=>{
      const path=dir+"/directory-back-"+profile+"-"+locale+"-"+width+"-"+stage+".png";
      const png=await page.screenshot({animations:"disabled"});await writeFile(path,png);shots.push({path,sha256:createHash("sha256").update(png).digest("hex")});
     };
     await page.goto("/"+locale+"/directory?contact="+person!.id);
     await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",profile);
     await expect(directory.locator(".comms-contact-detail").getByRole("heading",{name:before.displayName!,exact:true})).toBeVisible();
     const local=directory.getByRole("button",{name:locale==="de"?"Zurück zu Personen":"العودة إلى الأشخاص",exact:true});
     const outer=page.locator("#school-content > .more-back-link");
     await expect(local).toBeVisible();
     const duplicate=await outer.isVisible();
     await capture("detail");
     expect.soft(duplicate,"Selected Directory detail must not expose two Back owners").toBe(false);
     await local.click();
     await expect(directory.locator(".comms-people")).toBeVisible();
     await expect(directory.locator(".comms-contact-detail")).toHaveCount(0);
     expect(new URL(page.url()).searchParams.has("contact")).toBe(false);
     await expect(local).toHaveCount(0);await expect(outer).toBeVisible();
     await capture("list");
     await outer.click();
     await expect.poll(()=>new URL(page.url()).pathname).toBe("/"+locale+"/school/messages");
     await expect(page.locator(".school-shell")).toHaveAttribute("data-view","contact");
     await capture("contact");
     expect(writes).toBe(0);expect(await read()).toEqual(before);
     observations.push({locale,width,duplicate,immediateBackRestored:true,contactCallerRestored:true,mutations:writes});
    }finally{await ctx.close();}
   }
  }
  await writeFile(manifests+"/directory-back-"+profile+".json",JSON.stringify({candidate:process.env.GITHUB_SHA??null,caseId:"UI-T03-02",profile,owner:"WF-051",observations,shots}));
 }finally{await school.close();}
});
