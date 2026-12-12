import {mkdirSync} from "node:fs";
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
  test.setTimeout(85_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await setUpCalendar(school,admin);
    const token=await school.bearer("guardian-de","guardian");
    await context.addCookies([{
      name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,
      url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax",
    },{name:"madrasty-ui-locale",value:"de",url:localOrigin}]);
    const mutations:string[]=[];
    await context.route(url=>url.origin===localOrigin,async route=>{
      const request=route.request(),method=request.method();
      const path=new URL(request.url()).pathname;
      if(path.startsWith("/api/v1/")&&method!=="GET"&&method!=="HEAD"){
        mutations.push(method+" "+path);
        await route.abort();
      }else await route.continue();
    });
    const fromChannel=(channel:"people"|"office",term:string|null)=>page.waitForResponse((response:Response)=>{
      const u=new URL(response.url());
      const rightChannel=channel==="people"?u.searchParams.get("view")==="all":u.searchParams.get("role")==="office";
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

    await page.goto("/de/school/messages");
    const officeBaseline=fromChannel("office",null).then(rows);
    await page.getByRole("link",{name:"Neue Nachricht",exact:true}).click();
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
    const empty=directory.locator(".comms-people > p");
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
    expect(mutations).toEqual([]);
  }finally{await school.close();}
});
