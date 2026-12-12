import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin, performanceProduction } from "../support/target";

test("UI-T06-04 inbox clear retains search focus and keyboard entry", async ({ page, context }) => {
  const school = schoolFixtures();
  try {
    await school.seed();
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([
      { name: performanceProduction ? "__Host-madrasty-session" : "madrasty-session", value: token,
        url: localOrigin, httpOnly: true, secure: performanceProduction, sameSite: "Lax" },
      { name: "madrasty-ui-locale", value: "de", url: localOrigin, sameSite: "Lax" },
    ]);
    await page.goto("/de/school/messages");
    const search = page.locator(".inbox-panel").getByRole("searchbox");
    await expect(search).toBeEnabled();
    await search.fill("kein-treffer-v3");
    await expect(page).toHaveURL(url => url.searchParams.get("q") === "kein-treffer-v3");
    const clear = page.getByRole("button", { name: "Suche leeren", exact: true });
    await expect(clear).toBeVisible();
    await clear.click();
    await expect(search).toHaveValue("");
    await expect(search).toBeFocused();
    await expect(page).toHaveURL(url => !url.searchParams.has("q"));
    await page.keyboard.type("weiter");
    await expect(search).toHaveValue("weiter");
    await expect(page).toHaveURL(url => url.searchParams.get("q") === "weiter");
  } finally { await school.close(); }
});
