import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";
import { fixtureApi } from "../support/api";

test("linked guardian child is explicit on first visit and switch updates the summary",async({page,context})=>{
  const school=schoolFixtures();
  try {
    await school.seed();
    const token=await school.bearer("guardian-ar","guardian");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.setViewportSize({width:390,height:844});
    await page.goto("/ar/school/children");
    const heading=page.locator(".school-content .auth-card h2 bdi").first();
    await expect(heading).toBeVisible({timeout:30_000});
    expect([...(await heading.textContent()??"")].length).toBeGreaterThan(2);
    await expect(page.locator(".school-content .auth-card p").filter({hasText:"رقم الطالب"})).toBeVisible();
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/UIX09-guardian-ar-children-390-initial.png",animations:"disabled"});
    const rows=page.locator(".guardian-child-directory .guardian-child-choice");
    await expect(rows).toHaveCount(2);
    const row=rows.filter({hasText:"نور"});
    await expect(row).toBeVisible();
    await row.click();
    await expect(heading).toHaveText("نور");
    await expect(row).toHaveAttribute("aria-pressed","true");
    const id=new URL(page.url()).searchParams.get("child");
    expect(id).toBeTruthy();
    await expect(page.getByRole("link",{name:"الواجبات",exact:true})).toHaveAttribute("href",new RegExp("returnChild="+id+"&child="+id+"$"));
    await expect(page.locator(".school-content dialog.scope-sheet:not(.app-settings-sheet)")).not.toBeVisible();
    await page.screenshot({path:"qa-artifacts/ui-after/UIX09-guardian-ar-children-390-switched.png",animations:"disabled"});
  } finally {await school.close();}
});

test("single linked child has context on German desktop",async({page,context})=>{
  const school=schoolFixtures();
  try {
    await school.seed();
    const token=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.setViewportSize({width:1280,height:900});
    await page.goto("/de/school/children");
    const heading=page.locator(".school-content .auth-card h2 bdi").first();
    await expect(heading).toBeVisible({timeout:30_000});
    expect([...(await heading.textContent()??"")].length).toBeGreaterThan(80);
    await expect(page.locator(".guardian-child-directory")).toHaveCount(0);
    await expect(page.getByRole("link",{name:"Hausaufgaben",exact:true})).toBeVisible();
    await expect(page.locator(".school-content .auth-card p").filter({hasText:"Schülernummer"})).toBeVisible();
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/UIX09-guardian-de-children-1280-initial.png",animations:"disabled"});
  } finally {await school.close();}
});

test("unlinked guardian receives an explanation and no create-child permission",async({page,context})=>{
  const school=schoolFixtures();
  let cleanup: (()=>Promise<number>) | undefined;
  try {
    await school.seed();
    const isolated=await school.unlinkedGuardian();
    cleanup=isolated.cleanup;
    const token=isolated.token;
    const {payload}=await fixtureApi(school,"/me/children?limit=100",{token,persona:"guardian"});
    expect(payload.data).toEqual([]);
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.setViewportSize({width:320,height:700});
    await page.goto("/de/school/children");
    const empty=page.locator(".school-content [data-async-state='empty']");
    await expect(empty).toContainText("Mit Ihrem Konto sind derzeit keine Kinder verknüpft.",{timeout:30_000});
    await expect(empty.locator("button,a")).toHaveCount(0);
    await expect(page.locator(".school-content h2 bdi")).toHaveCount(0);
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/UIX09-guardian-de-children-320-empty.png",animations:"disabled"});
  } finally {
    try { await page.close(); if (cleanup) expect(await cleanup()).toBe(1); }
    finally { await school.close(); }
  }
});

test("invalid child deep link does not show another child's protected details",async({page,context})=>{
  const school=schoolFixtures();
  try {
    await school.seed();
    const token=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.setViewportSize({width:390,height:844});
    await page.goto("/de/school/children?child=00000000-0000-4000-8000-000000000000");
    const forbidden=page.locator(".school-content [data-async-state='forbidden']");
    await expect(forbidden).toBeVisible({timeout:30_000});
    await expect(page.locator(".school-content .auth-card h2 bdi")).toHaveCount(0);
    await expect(page.locator(".guardian-child-directory .guardian-child-choice")).toHaveCount(1);
    await expect(page.locator(".guardian-child-action")).toHaveCount(0);
  } finally {await school.close();}
});

test("initial child reads do not send duplicate GETs and focus refresh re-authorizes the selected record",async({page,context})=>{
  const school=schoolFixtures();
  try{
    const ids=await school.seed();
    const token=await school.bearer("guardian-ar","guardian");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    const reads:string[]=[];
    page.on("request",request=>{
      const url=new URL(request.url());
      if(request.method()==="GET"&&url.origin===localOrigin&&url.pathname.startsWith("/api/v1/me/children"))reads.push(url.pathname);
    });
    await page.goto(`/de/school/children?child=${ids.ahmed}`);
    const identity=page.locator(".guardian-child-identity h2");
    await expect(identity).toBeVisible({timeout:30_000});
    const firstName=await identity.innerText();
    expect([...firstName].length).toBeGreaterThanOrEqual(90);
    expect(reads.filter(path=>path==="/api/v1/me/children")).toHaveLength(1);
    expect(reads.filter(path=>path===`/api/v1/me/children/${ids.ahmed}`)).toHaveLength(1);
    const second=page.locator(".guardian-child-choice").filter({hasText:"نور"});
    await second.click();
    await expect(identity).toHaveText("نور");
    expect(reads.filter(path=>path===`/api/v1/me/children/${ids.omar}`)).toHaveLength(1);
    const listRefresh=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/me/children"&&response.status()===200);
    const detailRefresh=page.waitForResponse(response=>new URL(response.url()).pathname===`/api/v1/me/children/${ids.omar}`&&response.status()===200);
    await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
    await Promise.all([listRefresh,detailRefresh]);
    await expect(identity).toHaveText("نور");
    expect(reads.filter(path=>path==="/api/v1/me/children")).toHaveLength(2);
    expect(reads.filter(path=>path===`/api/v1/me/children/${ids.omar}`)).toHaveLength(2);
  }finally{await school.close();}
});

// Hold only the first real list revalidation: the already authorized child
// links must remain usable while this same-scope read is in flight.
test("guardian report link remains usable during a focus revalidation",async({page,context})=>{
  const school=schoolFixtures();
  let release!:()=>void;
  const barrier=new Promise<void>(resolve=>{release=resolve;});
  let started!:()=>void;
  const intercepted=new Promise<void>(resolve=>{started=resolve;});
  try{
    const ids=await school.seed();
    const token=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.setViewportSize({width:390,height:844});
    await page.goto(`/de/school/children?child=${ids.ahmed}`);
    const report=page.getByRole("link",{name:"Lernbericht",exact:true});
    await expect(report).toBeVisible({timeout:30_000});
    await page.route(url=>url.origin===localOrigin&&url.pathname==="/api/v1/me/children",async route=>{
      started();
      await barrier;
      await route.continue();
    },{times:1});
    await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
    await intercepted;
    await expect(report).toBeVisible({timeout:2_000});
    await report.click();
    release();
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/more/reports"&&url.searchParams.get("child")===ids.ahmed&&url.searchParams.get("returnChild")===ids.ahmed);
    await expect(page.locator(".assessment-child-scope select")).toHaveValue(ids.ahmed);
    const back=page.getByRole("main").getByRole("link",{name:"Zurück zum Kinderprofil",exact:true});
    await expect(back).toBeVisible();
    await expect(back).toHaveAttribute("href",`/de/school/children?child=${ids.ahmed}`);
    await back.click({timeout:10_000});
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/children"&&url.searchParams.get("child")===ids.ahmed);
    await expect(report).toBeVisible();
  }finally{release();await school.close();}
});
