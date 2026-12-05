import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { setUpCalendar } from "../fixtures/calendar";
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
    await setUpCalendar(school, await school.bearer("admin", "admin"));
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
    const actions = page.locator(".guardian-child-panel a");
    await actions.last().evaluate(action => action.scrollIntoView({ block: "end" }));

    const capture = process.env.POLISH_CAPTURE_STAGE;
    if (capture === "before" || capture === "after") {
      const directory = `qa-artifacts/parent-teacher-polish/guardian/ios-${browserName}/de/light`;
      mkdirSync(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/children-final-action-${capture}.png`, animations: "disabled" });
      await page.getByRole("main").evaluate(main => {
        main.scrollTop = (main.scrollHeight - main.clientHeight) / 2;
      });
      await page.screenshot({ path: `${directory}/children-scroll-under-nav-${capture}.png`, animations: "disabled" });
      await actions.last().evaluate(action => action.scrollIntoView({ block: "end" }));
    }

    const scrollport = (await page.getByRole("main").boundingBox())!;
    const floatingBar = (await navigation.boundingBox())!;
    expect(scrollport.y + scrollport.height - (floatingBar.y + floatingBar.height)).toBeGreaterThanOrEqual(8);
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
    await expect(page).toHaveURL(/\/de\/school\/children(?:\?|$)/, { timeout: 20_000 });
    await expect(actions.last()).toBeInViewport({ timeout: 15_000 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await navigation.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.getByRole("main").evaluate(main => { main.scrollTop = 0; });
    await actions.last().focus();
    await expect(actions.last()).toBeFocused();
    await expect.poll(async () => {
      const [action, bar] = await Promise.all([actions.last().boundingBox(), navigation.boundingBox()]);
      return !!action && !!bar && action.y + action.height <= bar.y;
    }).toBe(true);
    await page.evaluate(() => { document.documentElement.style.removeProperty("font-size"); });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/de\/school\/calendar(?:\?|$)/, { timeout: 20_000 });
    const classPicker = page.getByRole("combobox", { name: "Klasse", exact: true });
    await expect(classPicker).toHaveCSS("border-top-left-radius", "14px", { timeout: 15_000 });
    expect((await classPicker.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  } finally {
    await school.close();
  }
});
