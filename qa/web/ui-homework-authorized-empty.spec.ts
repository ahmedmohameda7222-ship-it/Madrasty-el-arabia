import {createHash} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Response} from "@playwright/test";
import {homeworkEntry} from "../../packages/contracts/src/academics/homework";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_HOMEWORK_EMPTY_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});
const entries=[
 {locale:"de",heading:"Hausaufgaben",empty:"Keine offenen Hausaufgaben",create:"Hausaufgabe anlegen"},
 {locale:"ar",heading:"الواجبات",empty:"لا توجد واجبات مفتوحة",create:"إضافة واجب"},
] as const;

test("UI-T09-08 signed Guardian chosen Homework owner has real zero and no create action in both locales",async({page,context,browserName})=>{
 test.setTimeout(110_000);
 expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
 const school=schoolFixtures();
 try{
  // Exactly one selected, independently provisioned browser lane. No business
  // records are inserted, removed or mocked in this fixture.
  const ids=await school.seed();
  const token=await school.bearer("guardian-de","guardian"),auth={token,persona:"guardian" as const};
  const children=(await fixtureApi(school,"/me/children?limit=100",auth)).payload.data as {id:string}[];
  expect(children.map(child=>child.id)).toContain(ids.ahmed);
  const dataset=async()=>homeworkEntry.array().parse((await fixtureApi(school,"/academics/homework?limit=25&childId="+ids.ahmed,auth)).payload.data);
  expect(await dataset()).toEqual([]);
  await context.addCookies([{
   name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,
   url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax",
  }]);
  const writes:string[]=[];
  await context.route(url=>url.origin===localOrigin,async route=>{
   const request=route.request(),path=new URL(request.url()).pathname;
   if(path.startsWith("/api/v1/")&&!["GET","HEAD","OPTIONS"].includes(request.method())){
    writes.push(request.method()+" "+path);await route.abort();
   }else await route.continue();
  });
  const readActual=()=>page.waitForResponse((response:Response)=>{
   const u=new URL(response.url());
   return u.origin===localOrigin&&u.pathname==="/api/v1/academics/homework"&&
    u.searchParams.get("childId")===ids.ahmed&&response.request().method()==="GET";
  });
  await mkdir("qa-artifacts/ui-after",{recursive:true});
  await mkdir("qa-artifacts/ui-manifests",{recursive:true});
  const observations=[];
  for(const entry of entries){
   await context.addCookies([{name:"madrasty-ui-locale",value:entry.locale,url:localOrigin}]);
   const actual=readActual();
   const document=await page.goto("/"+entry.locale+"/school/more/homework?child="+ids.ahmed);
   expect(document?.status()).toBe(200);
   const authority=await actual;
   expect(authority.status()).toBe(200);
   expect(homeworkEntry.array().parse((await authority.json()).data)).toEqual([]);
   await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
   await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
   await expect(page.locator("html")).toHaveAttribute("dir",entry.locale==="ar"?"rtl":"ltr");
   const main=page.locator(".school-content");
   await expect(main.getByRole("heading",{name:entry.heading,exact:true})).toBeVisible();
   const owner=main.locator(".guardian-academic-list");
   const visible=owner.locator('[data-async-state="empty"][role="status"]');
   await expect(visible).toHaveText(entry.empty);
   await expect(owner.locator('[role="alert"],[data-async-state="filtered-empty"]')).toHaveCount(0);
   await expect(owner.locator("button,a,form")).toHaveCount(2);
   const completed=owner.getByRole("button",{name:entry.locale==="ar"?"مكتملة":"Abgeschlossen",exact:true});await completed.click();
   await expect(visible).toHaveText(entry.locale==="ar"?"لا توجد واجبات مكتملة":"Keine abgeschlossenen Hausaufgaben");
   await owner.getByRole("button",{name:entry.locale==="ar"?"مفتوحة":"Offen",exact:true}).click();await expect(visible).toHaveText(entry.empty);
   await expect(main.getByRole("button",{name:entry.create,exact:true})).toHaveCount(0);
   await expect(main.getByRole("link",{name:entry.create,exact:true})).toHaveCount(0);
   const path="qa-artifacts/ui-after/homework-authorized-empty-"+adapter+"-"+entry.locale+".png";
   const png=await owner.screenshot({path,animations:"disabled"});
   observations.push({locale:entry.locale,status:200,authorizedSelectedChild:true,providerCount:0,renderedState:"empty",
    noCreateOrRetry:true,shot:{path,sha256:createHash("sha256").update(png).digest("hex")}});
  }
  expect(observations[0].shot.sha256).not.toBe(observations[1].shot.sha256);
  expect(await dataset()).toEqual([]);
  expect(writes).toEqual([]);
  await writeFile("qa-artifacts/ui-manifests/homework-authorized-empty-"+adapter+".json",JSON.stringify({
   candidate:process.env.GITHUB_SHA,fixture:school.run,caseId:"UI-T09-08",owner:"WF-008",adapter,writes:0,observations,
  }));
 }finally{await school.close();}
});
