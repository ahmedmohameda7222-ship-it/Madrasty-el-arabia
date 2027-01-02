import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";

// Only the disposable local Supabase fixture is permitted. No deployed school login.
test("guardian's visible child names are human names, not QA identifiers", async ({ page, context }) => {
  const school = schoolFixtures();
  try {
    const ids=await school.seed();
    const token = await school.bearer("guardian-ar", "guardian");
    await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
    await page.route("**/*", (route) => new URL(route.request().url()).origin === localOrigin ? route.continue() : route.abort());

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/ar/school/home");
    const cards=page.locator('.role-hero[data-persona="guardian"]');
    await expect(cards).toHaveCount(1,{timeout:30_000});
    const hero=cards.locator(":scope > div > h2");
    await expect(hero).toBeVisible();
    const trigger=hero.locator(".guardian-child-trigger");
    await expect(page.locator('.school-nav a[href*="/school/children"]')).toHaveAttribute("href",`/ar/school/children?child=${ids.ahmed}`);
    const name = (await trigger.locator("bdi").textContent())?.trim() ?? "";
    await trigger.click();
    await expect(cards.getByRole("button",{name:"نور",exact:true})).toBeVisible();
    await cards.getByRole("button",{name:"نور",exact:true}).click();
    await expect(page.locator('.school-nav a[href*="/school/children"]')).toHaveAttribute("href",`/ar/school/children?child=${ids.omar}`);
    await expect(page.locator(".school-content dialog.scope-sheet")).toHaveCount(0);
    expect(name, "fixture run ID must never be displayed as a child's name").not.toMatch(/qa-[a-f0-9]{32}/i);
    expect([...name].length, "long realistic name must be supplied through the fixture data boundary").toBeGreaterThanOrEqual(90);
    expect([...name].length).toBeLessThanOrEqual(120);
    mkdirSync("qa-artifacts/ui-after", { recursive: true });
    await page.screenshot({ path: "qa-artifacts/ui-after/UIX02-guardian-ar-home-390-ready.png", animations: "disabled" });

    await page.goto("/de/school/more/homework");
    const children = page.locator("label.auth-card > select option");
    await expect(children.first()).toBeAttached({ timeout: 30_000 });
    const names = await children.allTextContents();
    expect(names.join(" "), "child selector must contain human names only").not.toMatch(/qa-[a-f0-9]{32}/i);
    expect(names.some((name) => name.trim().split(/\s+/).length === 1), "single-word names should be in the fixture").toBe(true);
    await expect(page.locator("html")).toHaveAttribute("lang", "de");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await page.screenshot({ path: "qa-artifacts/ui-after/UIX02-guardian-de-homework-390-ready.png", animations: "disabled" });
  } finally {
    await school.close();
  }
});
