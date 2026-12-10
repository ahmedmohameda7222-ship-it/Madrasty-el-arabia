import { expect, test } from "@playwright/test";
import { schoolFixtures, totp } from "../fixtures/school";
import { fixtureEmail, localOrigin } from "../support/target";

test("the unhydrated sign-in form keeps credentials out of URL submissions", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(`${localOrigin}/de/account/sign-in`);
    await expect(page.locator("form.auth-form")).toHaveAttribute("method", "post");
    await expect(page.getByRole("button", { name: "Anmelden", exact: true })).toBeDisabled();
  } finally {
    await context.close();
  }
});

test("a new administrator can render the provider QR and verify the first TOTP on a laptop", async ({ page }) => {
  const school = schoolFixtures();
  try {
    await school.seed();
    await page.route("**/*", (route) => new URL(route.request().url()).origin === localOrigin ? route.continue() : route.abort());
    await page.goto("/de/account/sign-in");
    await page.locator('input[name="email"]').fill(fixtureEmail(school.run, "admin-two"));
    await page.locator('input[name="password"]').fill(school.password);
    await page.locator("form button[type=submit],form button:not([type])").first().click();
    await expect(page).toHaveURL(/\/de\/account\/security$/, { timeout: 15_000 });

    const [enrolled] = await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname === "/api/v1/auth/mfa/enroll"),
      page.getByRole("button", { name: "Authenticator einrichten" }).click(),
    ]);
    expect(enrolled.status()).toBe(201);
    const image = page.getByRole("img", { name: "QR-Code für die Zwei-Faktor-Verifizierung" });
    await expect(image).toBeVisible();
    await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth > 0)).toBe(true);
    const { data } = await enrolled.json() as { data: { id: string; totp: { secret: string } } };
    await page.locator('input[name="code"]').fill(totp(data.totp.secret));
    await page.getByRole("button", { name: "Bestätigen", exact: true }).click();
    await expect(page).toHaveURL(/\/de\/school\/home$/);
    await school.rememberLocalMfa("admin-two",{id:data.id,secret:data.totp.secret});
    await expect(page.getByRole("main")).toBeVisible();
  } finally {
    await school.close();
  }
});

test("an already enrolled administrator must complete a fresh MFA challenge",async({page})=>{
  test.setTimeout(90000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin-two","admin");
    const expected=await fetch(school.origin+"/api/v1/auth/session",{headers:{authorization:"Bearer "+token}});
    expect(expected.status).toBe(200);
    const accountId=(await expected.json()).data.accountId;
    const factor=await school.localMfa("admin-two"),previous=factor.code();
    await page.goto("/de/account/sign-in");
    await page.locator('input[name="email"]').fill(fixtureEmail(school.run,"admin-two"));
    await page.locator('input[name="password"]').fill(school.password);
    await page.getByRole("button",{name:"Anmelden",exact:true}).click();
    await expect(page).toHaveURL(/\/de\/account\/security$/);
    await expect(page.locator('input[name="code"]')).toBeVisible();
    await expect(page.getByRole("button",{name:"Authenticator einrichten"})).toHaveCount(0);
    // Use a fresh time step rather than replay the fixture's just-used OTP.
    await expect.poll(()=>factor.code(),{timeout:35000,intervals:[500]}).not.toBe(previous);
    await page.locator('input[name="code"]').fill(factor.code());
    const verified=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/auth/mfa/verify");
    await page.getByRole("button",{name:"Bestätigen",exact:true}).click();
    expect((await verified).status()).toBe(200);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
    const session=await page.request.get("/api/v1/auth/session");expect(session.status()).toBe(200);
    expect((await session.json()).data).toMatchObject({accountId,assurance:"aal2",activePersona:"admin"});
    await expect(page.locator(".school-header .account-role-action")).toHaveCount(0);
  }finally{await school.close();}
});
