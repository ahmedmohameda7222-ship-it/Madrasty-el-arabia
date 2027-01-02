import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";

test("90+ character synthetic child name fits guardian hero and academic selector", async ({ page, context }) => {
  test.setTimeout(180_000);
  const school = schoolFixtures();
  try {
    const ids=await school.seed();
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
    await page.route("**/*", route => new URL(route.request().url()).origin === localOrigin ? route.continue() : route.abort());
    mkdirSync("qa-artifacts/ui-after", { recursive: true });

    for (const locale of ["ar", "de"]) {
      for (const width of [320, 390, 430]) {
        await page.setViewportSize({ width, height: 844 });
        await page.goto("/" + locale + "/school/home");
        const hero = page.locator('.role-hero[data-persona="guardian"]');
        await expect(hero).toHaveCount(1,{timeout:30_000});
        const heading=hero.locator(":scope > div > h2");
        await expect(heading).toBeVisible();
        const fullName=(await heading.locator(".parent-home-child-copy bdi").innerText()).trim();
        expect([...fullName].length).toBeGreaterThanOrEqual(90);
        await expect(hero).toHaveAttribute("aria-label", fullName);
        await expect(hero.locator("a.hero-action")).toHaveCount(0);
        const kinder=page.locator('.school-nav a[href*="/school/children"]');
        await expect(kinder).toHaveAttribute("href",`/${locale}/school/children?child=${ids.ahmed}`);
        await expect(page.locator(".school-content dialog.scope-sheet")).toHaveCount(0);
        const heroBounds = await hero.evaluate(el => {
          const bounds=el.getBoundingClientRect();
          const text=el.querySelector("div");
          const button=el.querySelector(".guardian-child-trigger").getBoundingClientRect();
          const main=document.querySelector(".school-content");
          return {left:bounds.left,right:bounds.right,scroll:el.scrollWidth-el.clientWidth,
            textScroll:text.scrollWidth-text.clientWidth,actionLeft:button.left,actionRight:button.right,
            mainScroll:main.scrollWidth-main.clientWidth};
        });
        expect(heroBounds.left).toBeGreaterThanOrEqual(-1);
        expect(heroBounds.right).toBeLessThanOrEqual(width+1);
        expect(heroBounds.scroll, "hero overflow " + locale + width).toBeLessThanOrEqual(1);
        expect(heroBounds.textScroll, "hero text overflow " + locale + width).toBeLessThanOrEqual(1);
        expect(heroBounds.actionLeft).toBeGreaterThanOrEqual(heroBounds.left-1);
        expect(heroBounds.actionRight).toBeLessThanOrEqual(heroBounds.right+1);
        expect(heroBounds.mainScroll, "main overflow from hero").toBeLessThanOrEqual(1);
        await hero.screenshot({path:"qa-artifacts/ui-after/UIX06-"+locale+"-home-"+width+"-hero.png",animations:"disabled"});

        await kinder.click();
        await expect(page).toHaveURL(url=>url.pathname===`/${locale}/school/children`&&url.searchParams.get("child")===ids.ahmed);
        const childProfile=page.locator(".guardian-child-identity h2");
        await expect(childProfile).toHaveText(fullName);
        await page.locator(`a.guardian-child-action[href*="/more/homework?returnChild=${ids.ahmed}"]`).click();
        await expect(page).toHaveURL(url=>url.pathname===`/${locale}/school/more/homework`&&url.searchParams.get("child")===ids.ahmed);
        const select=page.locator("label.auth-card > select").first();
        await expect(select).toBeVisible();
        await expect(select).toHaveValue(ids.ahmed);
        const labels=await select.locator("option").allTextContents();
        expect(labels.some(label=>label.includes(fullName)), "full name stays available in select").toBe(true);
        const bounds=await select.evaluate(el=>{
          const rect=el.getBoundingClientRect();
          const main=document.querySelector(".school-content");
          return {left:rect.left,right:rect.right,scroll:main.scrollWidth-main.clientWidth};
        });
        expect(bounds.left).toBeGreaterThanOrEqual(-1);
        expect(bounds.right, "select runs off viewport " + locale + width).toBeLessThanOrEqual(width+1);
        expect(bounds.scroll, "main overflow from select").toBeLessThanOrEqual(1);
        await select.screenshot({path:"qa-artifacts/ui-after/UIX06-"+locale+"-homework-"+width+"-select.png"});

        if (width === 320) {
          await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
          const large = await select.evaluate(el => {
            const rect=el.getBoundingClientRect();
            const main=document.querySelector(".school-content");
            return {right:rect.right,scroll:main.scrollWidth-main.clientWidth};
          });
          expect(large.right).toBeLessThanOrEqual(width+1);
          expect(large.scroll).toBeLessThanOrEqual(1);
          await select.screenshot({path:"qa-artifacts/ui-after/UIX06-"+locale+"-homework-320-200pct.png"});
          await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
        }
      }
    }
  } finally {
    await school.close();
  }
});
