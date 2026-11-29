import {visualCheckpoint} from "../support/visual-evidence";
import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";

test.use({serviceWorkers:"block"});

test("pending async screen exposes a reliable loading marker for screenshot acceptance", async ({ page, context }) => {
  const school = schoolFixtures();
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  try {
    await school.seed();
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([{ name:"madrasty-session", value:token, url:localOrigin, httpOnly:true, sameSite:"Lax" }]);
    // Deliberately hold the isolated /me/children response, so state inspection cannot race hydration.
    await context.route(url=>url.origin===localOrigin&&url.pathname==="/api/v1/me/children", async route => {
      await hold;
      try { await route.continue(); } catch { /* test teardown may already close page */ }
    });
    await page.goto("/de/school/home", { waitUntil:"domcontentloaded" });
    const loadingStatus = page.locator(".school-content p[role='status'].screen-reader-only").first();
    await expect(loadingStatus).toBeAttached({ timeout:20_000 });
    await expect(loadingStatus).toHaveAttribute("data-async-state", "loading");
    await expect(page.locator(".school-content .skeleton").first()).toBeVisible({timeout:10000});
    await visualCheckpoint(page,"terminal-state","held-children-skeleton","guardian-de","intentionally held real children API");
    await expect(page.locator('.school-content [data-async-state="loading"]:not(.screen-reader-only)').first()).toBeVisible({timeout:20000});
    await visualCheckpoint(page,"terminal-state","slow-loading-status","guardian-de","intentional slow API loading state");
    release();
    await expect(page.locator('.school-content [data-async-state="loading"]')).toHaveCount(0,{timeout:30000});
    await visualCheckpoint(page,"terminal-state","children-response-released","guardian-de","real response released");
  } finally {
    release();
    await school.close();
  }
});
