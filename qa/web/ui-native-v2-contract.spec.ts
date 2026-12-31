import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import {provisionPopulatedInboxEntry} from "../fixtures/populated-inbox-entry";
import { localOrigin, performanceProduction } from "../support/target";

test.use({ colorScheme: "dark", viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: "block" });

test("UI-T01-01 dark New Chat semantic foreground", async ({ page, context }) => {
  const school = schoolFixtures();
  try {
    await school.seed();
    const token = await provisionPopulatedInboxEntry(school);
    await context.addCookies([{ name: performanceProduction ? "__Host-madrasty-session" : "madrasty-session", value: token, url: localOrigin, httpOnly: true, secure: performanceProduction, sameSite: "Lax" }]);
    await page.goto("/de/school/messages");
    const action = page.getByRole("link", { name: "Neue Nachricht", exact: true });
    await expect(action).toBeVisible();
    await expect(action).toHaveClass(/final-new-chat/);
    await expect(action).toHaveCSS("background-color", "rgb(139, 222, 192)");
    await expect(action).toHaveCSS("color", "rgb(7, 56, 46)");
  } finally { await school.close(); }
});
