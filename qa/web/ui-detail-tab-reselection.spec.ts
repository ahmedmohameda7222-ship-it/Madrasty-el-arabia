import { mkdir,writeFile } from "node:fs/promises";
import { expect,test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { ensureReferenceSchool } from "../fixtures/native-reference";
import { localOrigin,performanceProduction } from "../support/target";
import { browserOptionsFor } from "../support/editor-platform";

const adapter=process.env.QA_V3_RESELECT_ADAPTER??"web";
const base=browserOptionsFor(adapter);
test.use({...base,viewport:adapter==="web"?{width:1280,height:720}:base.viewport,serviceWorkers:"block"});

test("UI-T04-04 reselecting Kinder from the real clean Finance detail returns to the same authorized child",async({page,context})=>{
  test.setTimeout(75_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    await ensureReferenceSchool(school);
    const token=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.goto("/de/school/home",{timeout:25_000});
    const shell=page.locator(".school-shell"),main=page.locator("#school-content");
    const active=shell.locator("nav.school-nav").getByRole("link",{name:"Kinder",exact:true});
    const finance=main.getByRole("link",{name:"Finanzen",exact:true});
    await expect(shell).toHaveAttribute("data-platform",adapter);
    await expect(shell).toHaveAttribute("data-persona","guardian");
    const startHistory=await page.evaluate(()=>{
      Reflect.set(window,"__qaDetailReselectDocument",true);
      return history.length;
    });
    let documents=0;
    page.on("request",request=>{if(request.resourceType()==="document")documents++;});
    const tap=(target:typeof active)=>adapter==="web"?target.click():target.tap();
    await tap(active);
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/children");
    await expect(active).toHaveAttribute("aria-current","page");
    await expect(finance).toHaveAttribute("href",/returnChild=[^&]+$/);
    const owner=await finance.getAttribute("href");
    await tap(finance);
    await expect(page).toHaveURL(/\/finance-reports\?returnChild=/);
    await expect(shell).toHaveAttribute("data-platform",adapter);
    await expect(active).toHaveAttribute("aria-current","page");
    await expect(main.locator("[data-parent-open-invoices]")).toBeVisible();
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/detail-reselect-"+adapter+"-before.png",animations:"disabled"});
    const detailHistory=await page.evaluate(()=>history.length);
    expect(detailHistory).toBe(startHistory+2);
    await tap(active);
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/children");
    await expect(shell).toHaveAttribute("data-platform",adapter);
    await expect(active).toHaveAttribute("aria-current","page");
    await expect(main.locator("[data-parent-open-invoices]")).toHaveCount(0);
    await expect(finance).toHaveAttribute("href",owner!);
    await page.screenshot({path:"qa-artifacts/ui-after/detail-reselect-"+adapter+"-after.png",animations:"disabled"});
    expect(await page.evaluate(()=>history.length)).toBe(detailHistory);
    // The outlet is a replacement, not a forward push that returns to the
    // old private detail on Back. The prior originally visited Kinder root
    // is still legitimate. Forward must also resolve to Kinder, never Finance.
    const atKinder=async()=>{
      await expect(page).toHaveURL(url=>url.pathname==="/de/school/children");
      await expect(active).toHaveAttribute("aria-current","page");
      await expect(finance).toHaveAttribute("href",owner!);
      await expect(main.locator("[data-parent-open-invoices]")).toHaveCount(0);
    };
    await page.goBack();await atKinder();
    await page.goForward();await atKinder();
    await page.goBack();await atKinder();
    await page.goBack();
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/home");
    await expect(shell).toHaveAttribute("data-persona","guardian");
    expect(await page.evaluate(()=>[history.length,Reflect.get(window,"__qaDetailReselectDocument")])).toEqual([detailHistory,true]);
    expect(documents).toBe(0);
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/detail-reselect-"+adapter+".json",JSON.stringify({
      profile:adapter,sameDocument:true,documentRequests:documents,oneDetailReplacement:true,forwardCannotRestoreDetail:true,priorAuthorizedHomeReachable:true,
    }));
  }finally{await school.close();}
});
