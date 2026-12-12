import { mkdir } from "node:fs/promises";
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
    await page.goto("/de/school/children",{timeout:25_000});
    const shell=page.locator(".school-shell"),main=page.locator("#school-content");
    const active=shell.locator("nav.school-nav").getByRole("link",{name:"Kinder",exact:true});
    const finance=main.getByRole("link",{name:"Finanzen",exact:true});
    await expect(shell).toHaveAttribute("data-platform",adapter);
    await expect(active).toHaveAttribute("aria-current","page");
    await expect(finance).toHaveAttribute("href",/returnChild=[^&]+$/);
    const owner=await finance.getAttribute("href");
    await finance.click();
    await expect(page).toHaveURL(/\/finance-reports\?returnChild=/);
    await expect(shell).toHaveAttribute("data-platform",adapter);
    await expect(active).toHaveAttribute("aria-current","page");
    await expect(main.locator("[data-parent-open-invoices]")).toBeVisible();
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/detail-reselect-"+adapter+"-before.png",animations:"disabled"});
    await active.click();
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/children");
    await expect(shell).toHaveAttribute("data-platform",adapter);
    await expect(active).toHaveAttribute("aria-current","page");
    await expect(main.locator("[data-parent-open-invoices]")).toHaveCount(0);
    await expect(finance).toHaveAttribute("href",owner!);
    await page.screenshot({path:"qa-artifacts/ui-after/detail-reselect-"+adapter+"-after.png",animations:"disabled"});
  }finally{await school.close();}
});
