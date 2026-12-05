import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";

test("school navigation shows feedback while the next page is still loading", async ({ page, context }) => {
  const school = schoolFixtures();
  let requestStarted = false;
  const releaseResponse = Promise.withResolvers<void>();
  try {
    await school.seed();
    const token = await school.bearer("teacher", "teacher");
    await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);

    await page.route(/\/ar\/school\/messages(?:\?|$)/, async (route) => {
      requestStarted = true;
      await releaseResponse.promise;
      await route.continue();
    });

    await page.goto("/ar/school/home");
    await expect(page.locator("main h1").first()).toContainText("مرحبًا");
    const messages = page.locator('.school-nav > a[href*="/school/messages"]');
    const click = messages.click({ timeout: 10_000 });
    // Observe the withheld request before awaiting the click, which may await navigation in WebKit.
    void click.catch(() => undefined);
    await expect.poll(() => requestStarted, {timeout: 10_000, message:"messages route requested"}).toBe(true);
    await expect.poll(async () => await messages.locator(".school-link-pending").isVisible() ||
      await page.locator(".school-route-loading").isVisible(), { timeout: 5_000 }).toBe(true);
    await expect(page.locator('.school-nav > a[href*="/school/more"]')).toBeEnabled();

    releaseResponse.resolve();
    await click;
    await expect(page.locator("main h1").first()).toHaveText("التواصل");
    await expect(messages).toHaveAttribute("aria-current", "page");
    await expect(messages.locator(".school-link-pending")).toHaveCount(0);
  } finally {
    releaseResponse.resolve();
    await school.close();
  }
});


test("opening Students does not dispatch a redundant router history update",async({page,context})=>{
  test.setTimeout(90_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.setViewportSize({width:390,height:844});
    await page.goto("/ar/school/home");
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
    await page.evaluate(()=>{
      const previous=history.replaceState.bind(history);
      document.documentElement.dataset.qaDirectoryNoop="0";
      history.replaceState=(state,title,url)=>{
        if(state===null&&url!=null&&location.pathname.endsWith("/school/students")&&new URL(url,location.href).href===location.href)
          document.documentElement.dataset.qaDirectoryNoop=String(Number(document.documentElement.dataset.qaDirectoryNoop??"0")+1);
        previous(state,title,url);
      };
    });
    const students=page.locator('.school-nav > a[href*="/school/students"]');
    const messages=page.locator('.school-nav > a[href*="/school/messages"]');
    for(let i=0;i<2;i++){
      await students.click();
      await expect(page).toHaveURL(/\/school\/students(?:\?.*)?$/);
      await expect(page.getByRole("searchbox",{name:"بحث بالاسم أو رقم الطالب"})).toBeVisible();
      // Observe the entire documented 250 ms search debounce on an unchanged query.
      await page.waitForTimeout(350);
      await expect(page.locator("html")).toHaveAttribute("data-qa-directory-noop","0");
      await messages.click();
      await expect(page).toHaveURL(/\/school\/messages(?:\?.*)?$/);
      await expect(messages).toHaveAttribute("aria-current","page");
    }
  }finally{await school.close();}
});
