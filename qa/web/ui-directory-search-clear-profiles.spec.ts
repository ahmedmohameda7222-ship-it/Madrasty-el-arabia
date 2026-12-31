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
// probe checks the two real directory channels through Clear and keyboard reuse.
test("UI-T06-04 Guardian Directory Clear restores scoped people and school office with retained focus",async({page,context,browserName})=>{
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
    const fromChannel=(channel:"people"|"office",term:string|null,mode="all")=>page.waitForResponse((response:Response)=>{
      const u=new URL(response.url());
      const rightChannel=channel==="people"?u.searchParams.get("view")===mode:u.searchParams.get("role")==="office";
      return u.origin===localOrigin&&u.pathname==="/api/v1/directory"&&rightChannel&&
        u.searchParams.get("query")===term&&response.request().method()==="GET";
    });
    const rows=async(response:Response)=>{
      expect(response.ok()).toBe(true);
      return directoryEntrySchema.array().parse((await response.json()).data);
    };
    const readBoth=(term:string|null)=>Promise.all([
      fromChannel("people",term).then(rows),fromChannel("office",term).then(rows),
    ]);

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
        const pending=Promise.all([fromChannel("people",null,"mine").then(rows),fromChannel("office",null).then(rows)]);
        await page.goto("/"+locale+"/directory");
        expect(await pending).toEqual([[],[]]);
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
    const officeBaseline=fromChannel("office",null).then(rows);
    await page.getByRole("link",{name:/^(Neue Nachricht|Unterhaltung beginnen)$/}).click();
    await expect(page).toHaveURL(url=>url.pathname==="/de/directory"&&!url.search);
    const caller=page.url();
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    const directory=page.locator(".comms-directory");
    const search=directory.getByRole("searchbox",{name:"Person suchen",exact:true});
    const clear=directory.getByRole("button",{name:"Suche leeren",exact:true});
    const all=directory.getByRole("button",{name:"Alle Personen",exact:true});
    const personRow=directory.locator(".comms-people-group:not(.comms-office-group) .comms-person-row");
    const officeRow=directory.locator(".comms-office-group .comms-person-row");
    const teacherName="يوسف عبد الرحمن محمود";
    const officeName="Schulverwaltung";
    const teacher=personRow.filter({hasText:teacherName}),office=officeRow.filter({hasText:officeName});
    await expect(search).toBeEditable();
    const peopleBaseline=fromChannel("people",null).then(rows);
    await all.click();
    await expect(all).toHaveAttribute("aria-pressed","true");
    const [people,offices]=await Promise.all([peopleBaseline,officeBaseline]);
    const expectedTeacher=people.find(row=>row.displayName===teacherName&&row.target.kind==="person");
    const expectedOffice=offices.find(row=>row.titleDe===officeName&&row.target.kind==="office");
    expect(expectedTeacher,"fixture Guardian must have an assigned teacher").toBeTruthy();
    expect(expectedOffice,"fixture Guardian must have the school office").toBeTruthy();
    await expect(teacher).toBeVisible();
    await expect(office).toBeVisible();
    await expect(personRow).toHaveCount(people.length);
    await expect(officeRow).toHaveCount(offices.length);
    const origin=await page.evaluate(()=>performance.timeOrigin);

    const matching=readBoth(teacherName);
    await search.fill(teacherName);
    const [teacherHits,officeHits]=await matching;
    expect(teacherHits.map(row=>row.id)).toEqual([expectedTeacher!.id]);
    expect(officeHits).toEqual([]);
    await expect(teacher).toBeVisible();
    await expect(officeRow).toHaveCount(0);

    const missing="QA Kein Kontakt 8642031";
    const noMatches=readBoth(missing);
    await search.fill(missing);
    expect(await noMatches).toEqual([[],[]]);
    const empty=directory.locator('.comms-people > [data-async-state="filtered-empty"][role="status"]');
    await expect(empty).toBeVisible();
    await expect(personRow).toHaveCount(0);
    await expect(officeRow).toHaveCount(0);
    await expect(clear).toBeVisible();
    const [searchBox,clearBox]=await Promise.all([search.boundingBox(),clear.boundingBox()]);
    expect(searchBox!.height).toBeGreaterThanOrEqual(adapter==="android"?56:48);
    const target=adapter==="android"?48:44;
    expect(clearBox!.width).toBeGreaterThanOrEqual(target);
    expect(clearBox!.height).toBeGreaterThanOrEqual(target);
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    const capture=(stage:string)=>directory.screenshot({
      path:"qa-artifacts/ui-after/directory-search-clear-"+adapter+"-"+stage+".png",animations:"disabled",
    });
    await capture("no-match");
    expect.soft(await empty.getAttribute("data-async-state")).toBe("filtered-empty");
    expect.soft(await empty.getAttribute("role")).toBe("status");
    expect.soft((await empty.innerText()).trim()).toBe("Keine passenden Kontakte.");
    await expect(empty.locator("a,button")).toHaveCount(0);

    const restore=readBoth(null);
    if(adapter==="web")await clear.click();
    else await clear.tap();
    await expect(search).toHaveValue("");
    await expect(search).toBeFocused();
    await expect(clear).toHaveCount(0);
    const [restoredPeople,restoredOffices]=await restore;
    expect(restoredPeople.map(row=>row.id)).toEqual(people.map(row=>row.id));
    expect(restoredOffices.map(row=>row.id)).toEqual(offices.map(row=>row.id));
    await expect(teacher).toBeVisible();
    await expect(office).toBeVisible();
    await expect(all).toHaveAttribute("aria-pressed","true");
    await capture("restored");

    const retyped=readBoth(officeName);
    await page.keyboard.type(officeName);
    const [peopleAfterTyping,officeAfterTyping]=await retyped;
    expect(peopleAfterTyping).toEqual([]);
    expect(officeAfterTyping.map(row=>row.id)).toEqual([expectedOffice!.id]);
    await expect(search).toHaveValue(officeName);
    await expect(search).toBeFocused();
    await expect(office).toBeVisible();
    await expect(personRow).toHaveCount(0);
    await expect(all).toHaveAttribute("aria-pressed","true");
    await expect(page).toHaveURL(caller);
    expect(await page.evaluate(()=>performance.timeOrigin)).toBe(origin);
    await expect(empty).toHaveCount(0);
    const germanOffice=await shot("office-only-de");
    observations.push({locale:"de",kind:"office-only",people:0,offices:1,raster:germanOffice});

    // Same exact populated fixture, independent Arabic document and real
    // committed queries. Office-only is not an empty Directory result.
    await bind(token,"ar");
    const initial=Promise.all([fromChannel("people",null,"mine").then(rows),fromChannel("office",null).then(rows)]);
    await page.goto("/ar/directory");
    await initial;
    await expect(page.locator("html")).toHaveAttribute("dir","rtl");
    const ar=page.locator(".comms-directory");
    const arSearch=ar.getByRole("searchbox",{name:"ابحث عن شخص",exact:true});
    const arAll=ar.getByRole("button",{name:"كل الأشخاص",exact:true});
    const arBaseline=fromChannel("people",null).then(rows);
    await arAll.click();
    expect((await arBaseline).map(row=>row.id)).toEqual(people.map(row=>row.id));
    const missAr=readBoth(missing);
    await arSearch.fill(missing);
    expect(await missAr).toEqual([[],[]]);
    const arNotice=ar.locator('.comms-people > [data-async-state="filtered-empty"][role="status"]');
    await expect(arNotice).toBeVisible();
    const arMiss=await shot("query-empty-ar");
    expect.soft(await arNotice.getAttribute("data-async-state")).toBe("filtered-empty");
    expect.soft(await arNotice.getAttribute("role")).toBe("status");
    expect.soft((await arNotice.innerText()).trim()).toBe("لا توجد جهات اتصال مطابقة.");
    await expect(arNotice.locator("button,a")).toHaveCount(0);
    await expect(ar.locator(".comms-person-row")).toHaveCount(0);
    const arRestore=readBoth(null);
    const arClear=ar.getByRole("button",{name:"مسح البحث",exact:true});
    if(adapter==="web")await arClear.click();else await arClear.tap();
    const [arPeople,arOffices]=await arRestore;
    expect(arPeople.map(row=>row.id)).toEqual(people.map(row=>row.id));
    expect(arOffices.map(row=>row.id)).toEqual(offices.map(row=>row.id));
    await expect(arSearch).toBeFocused();
    await expect(arSearch).toHaveValue("");
    await expect(arNotice).toHaveCount(0);
    observations.push({locale:"ar",kind:"filtered-empty",people:0,offices:0,restored:true,raster:arMiss});
    const onlyAr=readBoth("إدارة المدرسة");
    await arSearch.fill("إدارة المدرسة");
    const [onlyPeople,onlyOffice]=await onlyAr;
    expect(onlyPeople).toEqual([]);
    expect(onlyOffice.map(row=>row.id)).toEqual([expectedOffice!.id]);
    await expect(ar.locator(".comms-office-group .comms-person-row")).toHaveCount(1);
    await expect(arNotice).toHaveCount(0);
    observations.push({locale:"ar",kind:"office-only",people:0,offices:1,raster:await shot("office-only-ar")});
    expect(mutations).toEqual([]);
    writeFileSync("qa-artifacts/ui-manifests/directory-empty-"+adapter+".json",JSON.stringify({
      candidate:process.env.GITHUB_SHA,fixture:school.run,emptyFixture:school.collisionRun,caseId:"UI-T09-08",owner:"WF-051",adapter,writes:0,observations,
    }));
  }finally{await school.close();}
});

// Exact empty-state acceptance runs independently in each locked browser lane.

// Preserve the exact RED assertions for the product correction retest.
