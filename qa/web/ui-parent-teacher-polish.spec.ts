import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";

test.use({
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  reducedMotion: "reduce",
  colorScheme: "light",
});

test("Parent iPhone nav floats clear of the last action and keeps all tabs operable", async ({ page, context, browserName }) => {
  const school = schoolFixtures();
  try {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await school.seed();
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
    await page.goto("/de/school/children");
    const shell = page.locator(".school-shell");
    const navigation = page.locator(".school-nav");
    await expect.poll(async () => ({
      platform: await shell.getAttribute("data-platform"),
      errors,
    }), { timeout: 15_000 }).toEqual({ platform: "ios", errors: [] });
    await expect(page.getByRole("link", { name: "Kinder", exact: true })).toHaveAttribute("aria-current", "page");
    const actions = page.locator(".school-content a");
    await actions.last().scrollIntoViewIfNeeded();

    const capture = process.env.POLISH_CAPTURE_STAGE;
    if (capture === "before" || capture === "after") {
      const directory = `qa-artifacts/parent-teacher-polish/guardian/ios-${browserName}/de/light`;
      mkdirSync(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/children-final-action-${capture}.png`, animations: "disabled" });
    }

    const nav = (await navigation.boundingBox())!;
    const lastAction = (await actions.last().boundingBox())!;
    expect(nav.x).toBeGreaterThanOrEqual(12);
    expect(390 - (nav.x + nav.width)).toBeGreaterThanOrEqual(12);
    expect(lastAction.y + lastAction.height).toBeLessThanOrEqual(nav.y);
    for (const tab of await navigation.getByRole("link").all()) {
      const bounds = (await tab.boundingBox())!;
      expect(bounds.width).toBeGreaterThanOrEqual(44);
      expect(bounds.height).toBeGreaterThanOrEqual(44);
    }

    await navigation.getByRole("link", { name: "Mehr" }).click();
    await expect(page.getByRole("heading", { name: "Mehr", exact: true })).toBeVisible();
    await navigation.getByRole("link", { name: "Kinder" }).click();
    await expect(actions.last()).toBeInViewport();
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await navigation.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  } finally {
    await school.close();
  }
});
