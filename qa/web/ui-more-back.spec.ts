import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";

test("Arabic More pages return to the menu from a link or direct visit", async ({ page, context }) => {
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

    for (const route of ["/ar/school/more/calendar", "/ar/staff/access", "/ar/account/security", "/ar/account/preferences"]) {
      const direct = await context.newPage();
      try {
        await direct.goto(route);
        const directBack = direct.getByRole("link", { name: "رجوع للمزيد", exact: true });
        await expect(directBack).toHaveAttribute("href", "/ar/school/more");
        // WebKit can deliver the final document while the navigation-event
        // waiter tracks a superseded load. Verify the actual destination and
        // rendered menu, regardless of how the browser reports its transition.
        await expect(directBack).toBeVisible();
        await directBack.click();
        await expect(direct, `Direct return from ${route}`).toHaveURL("/ar/school/more", {timeout:20_000});
        await expect(direct.getByRole("heading", { name: "المزيد", exact: true })).toBeVisible();
      } finally {
        await direct.close();
      }
    }
  } finally {
    await school.close();
  }
});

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
