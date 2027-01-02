import {mkdirSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {fixtureApi} from "../support/api";
import {expect,test,type Response} from "@playwright/test";
import {directoryEntrySchema} from "../../packages/contracts/src/account";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_DIRECTORY_SEARCH_CLEAR_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

// The older contact-picker case checks exact authorized query results. This
// probe checks the single authorized mine directory through Clear and keyboard reuse.
test("UI-T06-04 Guardian Directory Clear restores scoped teachers and administration with retained focus",async({page,context,browserName})=>{
  test.setTimeout(150_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    const bind=async(token:string,locale:"de"|"ar")=>context.addCookies([{
      name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,
      url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax",
    },{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
    const mutations:string[]=[];
    await context.route(url=>url.origin===localOrigin,async route=>{
      const request=route.request(),method=request.method();
      const path=new URL(request.url()).pathname;
      if(path.startsWith("/api/v1/")&&method!=="GET"&&method!=="HEAD"){
        mutations.push(method+" "+path);
        await route.abort();
      }else await route.continue();
    });
    const fromChannel=(channel:"people"|"office",term:string|null,mode="mine")=>page.waitForResponse((response:Response)=>{
      const u=new URL(response.url());
      const rightChannel=channel==="people"?u.searchParams.get("view")===mode:u.searchParams.get("role")==="office";
      return u.origin===localOrigin&&u.pathname==="/api/v1/directory"&&rightChannel&&
        u.searchParams.get("query")===term&&response.request().method()==="GET";
    });
    const rows=async(response:Response)=>{
      expect(response.ok()).toBe(true);
      return directoryEntrySchema.array().parse((await response.json()).data);
    };
    const readPeople=(term:string|null)=>fromChannel("people",term).then(rows);

    // A real unlinked Guardian before any canonical staff/admin/family fixtures
    // are provisioned: neither directory channel is mocked or filtered.
    expect(await school.references()).toEqual({});
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    mkdirSync("qa-artifacts/ui-manifests",{recursive:true});
    const observations:Record<string,unknown>[]=[];
    const shot=async(stage:string)=>{
      const path="qa-artifacts/ui-after/directory-search-clear-"+adapter+"-"+stage+".png";
      const png=await page.locator(".comms-directory").screenshot({path,animations:"disabled"});
      return {path,sha256:createHash("sha256").update(png).digest("hex")};
    };
    const emptyFixture=await school.unlinkedGuardian();
    try{
      const auth={token:emptyFixture.token,persona:"guardian" as const};
      for(const path of ["/directory?view=mine&limit=30","/directory?view=all&limit=30","/directory?role=office&limit=10"]){
        expect(directoryEntrySchema.array().parse((await fixtureApi(school,path,auth)).payload.data)).toEqual([]);
      }
      for(const locale of ["de","ar"] as const){
        await bind(emptyFixture.token,locale);
        const pending=readPeople(null);
        await page.goto("/"+locale+"/directory");
        expect(await pending).toEqual([]);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
        await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
        const owner=page.locator(".comms-directory");
        const notice=owner.locator('.comms-people > [data-async-state="empty"][role="status"]');
        await expect(notice).toBeVisible();
        const raster=await shot("true-empty-"+locale);
        expect.soft(await notice.getAttribute("data-async-state")).toBe("empty");
        expect.soft(await notice.getAttribute("role")).toBe("status");
        expect.soft((await notice.innerText()).trim()).toBe(locale==="de"?"Es gibt noch keine Einträge":"لا توجد سجلات بعد");
        await expect(owner.locator(".comms-person-row")).toHaveCount(0);
        await expect(notice.locator("a,button")).toHaveCount(0);
        observations.push({locale,kind:"true-empty",people:0,offices:0,noRecoveryWrites:true,raster});
      }
    }finally{
      await page.goto("about:blank");
      await context.clearCookies();
      await emptyFixture.cleanup();
    }
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    const token=await school.bearer("guardian-de","guardian");
    await bind(token,"de");
    await page.goto("/de/school/messages");
    await page.getByRole("link",{name:/^(Neue Nachricht|Unterhaltung beginnen)$/}).click();
    const caller=page.url();
    const allowed=directoryEntrySchema.array().parse((await fixtureApi(school,"/directory?view=mine&limit=30",{token,persona:"guardian"})).payload.data);
    const teacherName="يوسف عبد الرحمن محمود";
    const expectedTeacher=allowed.find(row=>row.displayName===teacherName&&row.role==="teacher"&&row.contexts.length>0);
    expect(expectedTeacher).toBeTruthy();
    for(const locale of ["de","ar"] as const){
      await bind(token,locale);await page.goto(`/${locale}/directory`);
      const directory=page.locator(".comms-directory"),search=directory.getByRole("searchbox",{name:locale==="de"?"Person suchen":"ابحث عن شخص",exact:true});
      await expect(directory.locator(".comms-segments,.comms-office-group")).toHaveCount(0);
      await expect(directory.locator(".comms-person-row").filter({hasText:teacherName})).toBeVisible();
      const origin=await page.evaluate(()=>performance.timeOrigin);
      const matching=readPeople(teacherName);await search.fill(teacherName);
      expect((await matching).map(row=>row.id)).toEqual([expectedTeacher!.id]);
      const missing="QA Kein Kontakt 8642031",noMatches=readPeople(missing);await search.fill(missing);expect(await noMatches).toEqual([]);
      const empty=directory.locator('.comms-people > [data-async-state="filtered-empty"][role="status"]');
      await expect(empty).toBeVisible();await expect(directory.locator(".comms-person-row")).toHaveCount(0);await expect(empty.locator("a,button")).toHaveCount(0);
      const clear=directory.getByRole("button",{name:locale==="de"?"Suche leeren":"مسح البحث",exact:true});await expect(clear).toBeVisible();
      const bounds=await clear.boundingBox();expect(bounds!.width).toBeGreaterThanOrEqual(adapter==="android"?48:44);expect(bounds!.height).toBeGreaterThanOrEqual(adapter==="android"?48:44);
      const raster=await shot("query-empty-"+locale),restore=readPeople(null);
      if(adapter==="web")await clear.click();else await clear.tap();
      expect((await restore).map(row=>row.id)).toEqual(allowed.map(row=>row.id));await expect(search).toHaveValue("");await expect(search).toBeFocused();
      await expect(directory.locator(".comms-person-row").filter({hasText:teacherName})).toBeVisible();await expect(empty).toHaveCount(0);
      expect(await page.evaluate(()=>performance.timeOrigin)).toBe(origin);observations.push({locale,kind:"filtered-empty",people:0,offices:0,restored:true,raster});await shot("restored-"+locale);
    }
    expect(mutations).toEqual([]);
    writeFileSync("qa-artifacts/ui-manifests/directory-empty-"+adapter+".json",JSON.stringify({
      candidate:process.env.GITHUB_SHA,fixture:school.run,emptyFixture:school.collisionRun,caseId:"UI-T09-08",owner:"WF-051",adapter,writes:0,observations,
    }));
  }finally{await school.close();}
});

// Exact empty-state acceptance runs independently in each locked browser lane.

// Preserve the exact RED assertions for the product correction retest.
