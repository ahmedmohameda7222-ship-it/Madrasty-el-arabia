import { expect, type Page, type BrowserContext } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "./api";
import { localOrigin, performanceProduction } from "./target";

/** App Router may stream a notFound() boundary after sending HTTP 200.
 * Require the rendered denial (not a success page with a permissive status).
 */
async function expectRetiredNotFound(page:Page,path:string,status:number|undefined) {
 expect([200,404]).toContain(status);
 await expect(page).toHaveURL(url=>url.pathname===path);
 await expect(page.getByRole("heading",{name:"404",exact:true,level:1})).toBeVisible();
 await expect(page.getByRole("heading",{name:"This page could not be found.",exact:true,level:2})).toBeVisible();
 await expect(page.locator(".family-workspace,.family-import,input[type=file],a[href*='/students/import'],a[href*='family_imports']")).toHaveCount(0);
}

/** Only disposable signed fixture jobs; the app UI never uploads a file or reads a job. */
export async function witnessRetiredImport(page:Page,context:BrowserContext,locale:"de"|"ar"="de",evidenceStem?:string) {
 const school=schoolFixtures();
 try {
  await school.seed();
  const token=await school.bearer("admin","admin"),auth={token,persona:"admin" as const};
  const key=randomUUID();
  const csv="childKey,childName,guardianKey,guardianName,email,communicationLocale\n"+
    [key+"-child","QA Child",key+"-guardian","QA Guardian",key+"@madrasty.invalid","de"].join(",");
  const created=(await fixtureApi(school,"/school/family-imports",{...auth,method:"POST",key,status:201,
    body:{fileName:"qa-retired-import.csv",mime:"text/csv",bytesBase64:Buffer.from(csv).toString("base64")}})).payload.data;
  const job=created.id as string;
  const before=await fixtureApi(school,`/school/family-imports/${job}/status`,auth);
  const bind=(value:string)=>context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
   {name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
  await bind(token);
  const accesses:string[]=[],writes:string[]=[],shots:{path:string;sha256:string}[]=[];
  page.on("request",r=>{
    const route=new URL(r.url()).pathname;
    if(route.includes("/api/v1/school/family-imports"))accesses.push(r.method());
    if(/^\/api\/v1\/school\/(?:family-imports|families|invitations)(?:\/|$)/.test(route)&&!["GET","HEAD"].includes(r.method()))writes.push(r.method());
  });
  const capture=async(stage:string)=>{if(evidenceStem){
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    const path="qa-artifacts/ui-after/"+evidenceStem+"-"+stage+".png";
    const bytes=await page.screenshot({path,animations:"disabled"});
    shots.push({path,sha256:createHash("sha256").update(bytes).digest("hex")});
  }};
  const route=`/${locale}/school/students`;
  await page.goto(route+"/import?job="+job);
  await expect(page).toHaveURL(url=>url.pathname===route&&!url.searchParams.has("job"));
  await expect(page.locator(".family-workspace")).toBeVisible({timeout:30000});
  await expect(page.locator(".family-import,input[type=file],a[href*='/students/import']")).toHaveCount(0);
  await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
  await expect(page.getByRole("button",{name:locale==="de"?"Optionen":"خيارات",exact:true})).toHaveCount(0);
  await capture("redirect");
  await page.getByRole("button",{name:locale==="de"?"Familien":"الأسر",exact:true}).click();
  await page.getByRole("button",{name:locale==="de"?"Optionen":"خيارات",exact:true}).click();
  await expect(page.locator("#family-directory-options button")).toHaveCount(1);
  await expect(page.locator("#family-directory-options a")).toHaveCount(0);
  await expect(page.locator(".family-import,input[type=file],a[href*='/students/import']")).toHaveCount(0);
  await capture("family-options");
  const after=await fixtureApi(school,`/school/family-imports/${job}/status`,auth);
  expect(after.payload.data).toEqual(before.payload.data);
  expect(accesses).toEqual([]);
  const teacher=await school.bearer("teacher","teacher");await bind(teacher);
  const denied=await page.goto(route+"/import?job="+job);
  await expectRetiredNotFound(page,route+"/import",denied?.status());
  const deniedApi=await fixtureApi(school,`/school/family-imports/${job}/status`,{token:teacher,persona:"teacher",status:403});
  expect(deniedApi.payload.error.code).toBe("forbidden");
  expect((await fixtureApi(school,`/school/family-imports/${job}/status`,auth)).payload.data).toEqual(before.payload.data);
  expect(accesses).toEqual([]);
  await capture("teacher-denied");
  expect(writes).toEqual([]);
  if(evidenceStem){
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/"+evidenceStem+".json",JSON.stringify({
      candidate:process.env.GITHUB_SHA??"local",locale,status:"owner-retired",replacement:"authorized-legacy-redirect",
      authorityReads:[before.response.status,after.response.status],writeAttempts:writes.length,unexpectedImportReads:accesses.length,
      teacherStatus:denied!.status(),teacherRenderedNotFound:true,teacherApiStatus:deniedApi.response.status,shots,
    }));
  }
 } finally {await school.close();}
}

/** Archived upload is owner-scoped but must not affect ordinary Home or task counters. */
export async function witnessRetiredImportQueue(page:Page,context:BrowserContext) {
 const school=schoolFixtures();
 try {
  await school.seed();
  const token=await school.bearer("admin","admin"),auth={token,persona:"admin" as const};
  const {setUpCalendar}=await import("../fixtures/calendar");await setUpCalendar(school,token);
  const read=async()=>((await fixtureApi(school,"/school/work-queues",auth)).payload.data);
  const before=await read();
  expect(before.queues.some((r:{key:string})=>r.key==="family_imports")).toBe(false);
  const key=randomUUID();
  const csv="childKey,childName,guardianKey,guardianName,email,communicationLocale\n"+
    [key+"-child","QA Child",key+"-guardian","QA Guardian",key+"@madrasty.invalid","de"].join(",");
  const created=(await fixtureApi(school,"/school/family-imports",{...auth,method:"POST",key,status:201,
    body:{fileName:"qa-retired-queue.csv",mime:"text/csv",bytesBase64:Buffer.from(csv).toString("base64")}})).payload.data;
  const job=created.id as string;
  const saved=(await fixtureApi(school,`/school/family-imports/${job}/status`,auth)).payload.data;
  const after=await read();
  expect(after.queues).toEqual(before.queues);
  await fixtureApi(school,"/school/work-queues/family_imports",{...auth,status:404});
  await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
  for(const path of ["/de/school/home","/de/school/home/tasks"]){
    await page.goto(path);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
    await expect(page.getByText("Offene Familienimporte",{exact:true})).toHaveCount(0);
    await expect(page.locator('a[href*="family_imports"]')).toHaveCount(0);
  }
  const retiredQueue="/de/school/home/queues/family_imports";
  const deniedQueue=await page.goto(retiredQueue);
  await expectRetiredNotFound(page,retiredQueue,deniedQueue?.status());
  expect((await fixtureApi(school,`/school/family-imports/${job}/status`,auth)).payload.data).toEqual(saved);
 } finally {await school.close();}
}
