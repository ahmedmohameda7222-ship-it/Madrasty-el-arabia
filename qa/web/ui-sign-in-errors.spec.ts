import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { fixtureEmail } from "../support/target";

for (const scenario of [
  { locale: "de", button: "Anmelden", message: "E-Mail-Adresse oder Passwort ist falsch." },
  { locale: "ar", button: "تسجيل الدخول", message: "البريد الإلكتروني أو كلمة المرور غير صحيحة." },
] as const) {
  test("invalid sign-in credentials have a clear " + scenario.locale + " message", async ({ page }) => {
    test.setTimeout(90_000);
    const school = schoolFixtures();
    try {
      await school.seed();
      await page.goto("/" + scenario.locale + "/account/sign-in");
      await page.locator('input[name="email"]').fill(fixtureEmail(school.run, "guardian-de"));
      await page.locator('input[name="password"]').fill(school.password + "-incorrect");
      const button = page.getByRole("button", { name: scenario.button, exact: true });
      const responsePromise = page.waitForResponse(response =>
        new URL(response.url()).pathname === "/api/v1/auth/sign-in" &&
        response.request().method() === "POST");
      await button.click();
      const response = await responsePromise;
      expect(response.status()).toBe(401);
      expect((await response.json()).error.code).toBe("unauthenticated");
      await expect(page.locator("#sign-in-error")).toHaveText(scenario.message);
      await expect(button).toBeEnabled();
      await expect(page).toHaveURL(new RegExp("/account/sign-in(?:\\?.*)?$"));
    } finally {
      await school.close();
    }
  });
}
