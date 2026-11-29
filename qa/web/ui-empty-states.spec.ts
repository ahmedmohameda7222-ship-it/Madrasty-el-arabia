import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";
import { mkdirSync } from "node:fs";
test.use({serviceWorkers:"block"});
const evidence="qa-artifacts/academic-terminal-states";
mkdirSync(evidence,{recursive:true});

test("genuinely empty academic records announce a distinct, role-safe state in Arabic and German", async ({page,context}) => {
  const school=schoolFixtures();
  try {
    await school.seed();
    const token=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.route("**/*",route=>new URL(route.request().url()).origin===localOrigin?route.continue():route.abort());
    for(const locale of ["de","ar"]) {
      await page.goto("/"+locale+"/school/more/homework");
      const message=locale==="de"?"Für dieses Kind sind derzeit keine Hausaufgaben eingetragen.":"لا توجد واجبات مسجلة لهذا الطفل حاليًا.";
      const empty=page.locator(".school-content .notice").filter({hasText:message}).first();
      await expect(empty).toBeVisible({timeout:25_000});
      await expect(empty).toHaveAttribute("data-async-state","empty");
      await expect(empty).toHaveAttribute("role","status");
      await expect(empty.locator("button, a")).toHaveCount(0);
      await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
      await page.screenshot({path:`${evidence}/guardian-${locale}-homework-empty.png`,animations:"disabled"});
    }
  } finally {await school.close();}
});

test("transient academic HTTP failure stays an error with a retry, not a successful empty screen", async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    let intercepted=0;
    const isHomework=(url:URL)=>url.origin===localOrigin&&url.pathname==="/api/v1/academics/homework";
    await context.route(isHomework,async route=>{
      intercepted++;
      await route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:{code:"unavailable"}})});
    });
    const failedRead=page.waitForResponse(r=>isHomework(new URL(r.url()))&&r.status()===503,{timeout:30000});
    await page.goto("/de/school/more/homework");
    await failedRead;expect(intercepted).toBeGreaterThan(0);
    const error=page.locator(".school-content .notice:has([role='alert'])").first();
    await expect(error).toBeVisible({timeout:25_000});
    await expect(error).toHaveAttribute("data-async-state","error");
    await expect(error.locator("button")).toHaveCount(1);
    await expect(error.locator("[role='alert']")).not.toBeEmpty();
    await page.screenshot({path:`${evidence}/guardian-de-homework-injected-503-error.png`,animations:"disabled"});
  } finally {await school.close();}
});
