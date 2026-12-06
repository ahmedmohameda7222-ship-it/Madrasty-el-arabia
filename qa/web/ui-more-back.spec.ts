import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";

test("Arabic More pages return to the menu from a link or direct visit: linked entry", async ({ page, context }) => {
  test.setTimeout(60_000);
  const school = schoolFixtures();
  try {
    await school.seed();
    const token = await school.bearer("admin", "admin");
    await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
    await page.setViewportSize({ width: 390, height: 844 });

    const back = page.getByRole("link", { name: "رجوع للمزيد", exact: true });
    await page.goto("/ar/school/more");
    await expect(back).toHaveCount(0);
    await page.locator("summary").getByText("التعليم والحضور", { exact: true }).click();
    await page.getByRole("link", { name: "متابعة الفصول", exact: true }).click();
    await expect(page).toHaveURL("/ar/school/more/oversight");
    await expect(back).toBeVisible();
    await back.press("Enter");
    await expect(page).toHaveURL("/ar/school/more");
    const menuHeading = page.getByRole("heading", { name: "المزيد", exact: true });
    await expect(menuHeading).toBeVisible();
    await expect(page.locator("details").filter({hasText:"التعليم والحضور"})).toHaveAttribute("open","");


  } finally {
    await school.close();
  }
});

// Each direct entry gets a fresh browser context and a separate test budget.
// The previous 40s aggregate test expired while WebKit completed the actual
// Security -> More document transition. Keep strict visible destination checks
// and capture safe navigation timing if any individual transition still fails.
for (const route of ["/ar/school/more/calendar", "/ar/staff/access", "/ar/account/security", "/ar/account/preferences"]) {
  test("Arabic More pages return to the menu from a link or direct visit: "+route, async ({page,context})=>{
    test.setTimeout(75_000);
    const school=schoolFixtures();
    const started=performance.now();
    const trace:string[]=[];
    const stamp=(message:string)=>trace.push(Math.round(performance.now()-started)+"ms "+message);
    page.on("framenavigated",frame=>{if(frame===page.mainFrame())stamp("document "+new URL(frame.url()).pathname);});
    page.on("response",response=>{
      if(response.request().isNavigationRequest())stamp("navigation response "+response.status()+" "+new URL(response.url()).pathname);
    });
    page.on("requestfailed",request=>{
      if(request.isNavigationRequest())stamp("navigation failed "+new URL(request.url()).pathname+" "+request.failure()?.errorText);
    });
    try {
      await school.seed();
      const token=await school.bearer("admin","admin");
      await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
      await page.setViewportSize({width:390,height:844});
      await page.goto(route,{waitUntil:"domcontentloaded",timeout:30_000});
      await expect(page).toHaveURL(route);
      const back=page.getByRole("link",{name:"رجوع للمزيد",exact:true});
      await expect(back).toHaveAttribute("href","/ar/school/more");
      await expect(back).toBeVisible();
      stamp("click Back");
      await back.click();
      await expect(page,"Direct return from "+route).toHaveURL("/ar/school/more",{timeout:20_000});
      await expect(page.getByRole("heading",{name:"المزيد",exact:true})).toBeVisible();
      await expect(page.locator(".more-index")).toBeVisible();
      stamp("More ready");
    }finally{
      console.log("Direct Back diagnostics",route,trace);
      await school.close();
    }
  });
}

test("German More navigation works on mobile", async ({ page, context }) => {
  const school = schoolFixtures();
  try {
    await school.seed();
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
    await page.setViewportSize({ width: 320, height: 844 });

    const back = page.getByRole("link", { name: "Zurück zu „Mehr“", exact: true });
    await page.goto("/de/school/more/homework");
    await expect(back).toBeVisible();
    expect((await back.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await back.click();
    await expect(page).toHaveURL("/de/school/more");

    await expect(page.getByRole("heading",{name:"Mehr",exact:true})).toBeVisible();

    // A direct-entry fallback is a separate document, not a navigation
    // racing the preceding history restoration in WebKit.
    const direct=await context.newPage();
    try{
      await direct.setViewportSize({width:320,height:844});
      await direct.goto("/de/directory");
      const contactBack = direct.getByRole("link", { name: "Zurück zu Kontakt", exact: true });
      await expect(contactBack).toHaveAttribute("href", "/de/school/messages?section=chat");
      await contactBack.click();
      await expect(direct).toHaveURL("/de/school/messages?section=chat");
      await expect(direct.locator(".school-content")).toBeVisible();
    }finally{await direct.close();}

  } finally {
    await school.close();
  }
});
