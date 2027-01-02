import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";
import {fixtureEmail, localOrigin, performanceProduction} from "../support/target";

for (const [principal, persona] of [["guardian-de", "guardian"], ["teacher", "teacher"]] as const) {
  test(`${persona} sees a newly granted Admin role without reloading`, async ({ page }) => {
    test.setTimeout(150000);
    const school = schoolFixtures();
    try {
      await school.seed();
      const root = await school.bearer("admin", "admin");
      const options = { token: root, persona: "admin" as const };
      const email = encodeURIComponent(fixtureEmail(school.run, principal));
      const candidate = async () => (await fixtureApi(school, "/staff/admin-candidates?q=" + email, options)).payload.data[0];
      const changeMembership = async (enabled: boolean) => {
        const { accountId, revision } = await candidate();
        await fixtureApi(school, "/staff/" + accountId + "/admin-membership", {
          ...options, method: "PATCH", key: randomUUID(), body: { enabled, revision },
        });
      };
      if ((await candidate()).personas.includes("admin")) await changeMembership(false);
      try {
        await page.goto("/de/account/sign-in");
        await page.locator('input[name="email"]').fill(fixtureEmail(school.run, principal));
        await page.locator('input[name="password"]').fill(school.password);
        const mounted = page.waitForResponse(response => new URL(response.url()).pathname === "/api/v1/auth/session" && response.ok());
        await page.getByRole("button", { name: "Anmelden", exact: true }).click();
        await (await mounted).finished();
        const nav = page.getByRole("navigation", { name: "Hauptnavigation" });
        await expect(nav).toBeVisible();
        const admin = page.locator(".school-header").getByRole("button", { name: "Zur Verwaltung wechseln", exact: true });
        await expect(admin).toHaveCount(0);
        await expect(page.locator(".school-header .account-role-action")).toHaveCount(0);
        const readSession=async()=>{const r=await page.request.get("/api/v1/auth/session");expect(r.status()).toBe(200);return (await r.json()).data;};
        const original=await readSession();
        const scopePath=persona==="guardian"?"/api/v1/me/children":"/api/v1/me/teaching";
        const readScope=async()=>{const r=await page.request.get(scopePath);expect(r.status()).toBe(200);return (await r.json()).data;};
        const scopeBefore=await readScope();
        expect((await page.request.get("/api/v1/school/staff",{headers:{"x-school-persona":"admin"}})).status()).toBe(403);

        await changeMembership(true);
        await page.evaluate(() => window.dispatchEvent(new Event("focus")));
        await expect(admin).toBeEnabled();
        await expect(nav.getByRole("button", { name: "Admin", exact: true })).toHaveCount(0);
        let release!: () => void;
        const barrier = new Promise<void>(resolve => { release = resolve; });
        await page.route("**/api/v1/auth/persona", async route => {
          await barrier;
          await route.continue();
        }, { times: 1 });
        await admin.click();
        try {
          await expect(page.getByRole("status").filter({ hasText: /zu Verwaltung/ })).toBeVisible();
        } finally {
          release();
        }
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
        const elevated=await readSession();
        expect(elevated.accountId).toBe(original.accountId);
        expect(elevated.sessionId).toBe(original.sessionId);
        expect(elevated.assurance).toBe("aal1");
        expect(elevated.activePersona).toBe("admin");
        expect((await page.request.get("/api/v1/school/staff")).status()).toBe(200);
        await page.locator(".school-header").getByRole("button",{name:/Zur Ansicht für .* wechseln/}).click();
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona",persona);
        expect((await readSession()).accountId).toBe(original.accountId);
        expect(await readScope()).toEqual(scopeBefore);
        expect((await page.request.get("/api/v1/school/staff",{headers:{"x-school-persona":"admin"}})).status()).toBe(403);
        await changeMembership(false);
        await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
        await expect(admin).toHaveCount(0);
      } finally {
        if ((await candidate()).personas.includes("admin")) await changeMembership(false);
      }
    } finally {
      await school.close();
    }
  });
}

test("main admin can choose an existing or new account from the staff workspace", async ({ page, context }) => {
  const school = schoolFixtures();
  try {
    await school.seed();
    const token = await school.bearer("admin", "admin");
    await context.addCookies([{ name:performanceProduction?"__Host-madrasty-session":"madrasty-session", value: token, url: localOrigin, httpOnly:true,secure:performanceProduction,sameSite: "Lax" }]);
    await page.goto("/de/school/more/assignments");
    await page.getByRole("button", {name:"Admins",exact:true}).click();
    await page.getByRole("button", { name: "Admin hinzufügen", exact: true }).click();
    await expect(page.getByRole("button", { name: "Bestehendes Konto", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Neues Konto erstellen", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Bestehendes Konto", exact: true }).click();
    await expect(page.getByRole("searchbox", { name: "Nach Name oder E-Mail suchen" })).toBeVisible();
    await expect(page.locator("input[type=password]")).toHaveCount(0);
    const legacy=await context.newPage();
    try{
      await legacy.goto("/de/staff/access");
      await expect(legacy).toHaveURL(/\/de\/school\/more\/assignments$/);
      await legacy.getByRole("button",{name:"Admins",exact:true}).click();
      await expect(legacy.getByRole("button",{name:"Admin hinzufügen",exact:true})).toBeVisible();
    }finally{await legacy.close();}
  } finally {
    await school.close();
  }
});

test("teacher and parent toggle directly, then see both other roles after an Admin grant", async ({ page }) => {
  const school = schoolFixtures();
  try {
    await school.seed();
    const principal = "dual-role";
    const email = fixtureEmail(school.run, principal);
    const root = await school.bearer("admin", "admin");
    const options = { token: root, persona: "admin" as const };
    const getCandidate = async () => (await fixtureApi(school, "/staff/admin-candidates?q=" + encodeURIComponent(email), options)).payload.data[0];
    const setAdmin = async (enabled: boolean) => {
      const account = await getCandidate();
      if (account.personas.includes("admin") !== enabled) {
        await fixtureApi(school, "/staff/" + account.accountId + "/admin-membership", {
          ...options, method: "PATCH", key: randomUUID(), body: { enabled, revision: account.revision },
        });
      }
    };
    await setAdmin(false);
    try {
      await page.goto("/de/account/sign-in");
      await page.locator('input[name="email"]').fill(email);
      await page.locator('input[name="password"]').fill(school.password);
      await page.getByRole("button", { name: "Anmelden", exact: true }).click();
      const shell = page.locator(".school-shell");
      await expect(shell).toHaveAttribute("data-persona", /^(guardian|teacher)$/);
      const original = await shell.getAttribute("data-persona");
      const other = original === "teacher" ? "guardian" : "teacher";
      const header = page.locator(".school-header");
      await header.getByRole("button", { name: /Zur Ansicht für .* wechseln/ }).click();
      await expect(shell).toHaveAttribute("data-persona", other);
      await header.getByRole("button", { name: /Zur Ansicht für .* wechseln/ }).click();
      await expect(shell).toHaveAttribute("data-persona", original!);

      await setAdmin(true);
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await header.getByRole("button", { name: "Ansicht wechseln", exact: true }).click();
      const chooser = page.getByRole("dialog", { name: "Ansicht wechseln" });
      await expect(chooser.getByRole("button", { name: "Verwaltung", exact: true })).toBeVisible();
      await chooser.getByRole("button", { name: other === "teacher" ? "Lehrkraft" : "Elternteil", exact: true }).click();
      await expect(shell).toHaveAttribute("data-persona", other);
    } finally {
      await setAdmin(false);
    }
  } finally {
    await school.close();
  }
});

// A pending destructive confirmation must never follow an exact direct-profile Back/search transition.
for (const label of ["Konto löschen", "Konto deaktivieren"]) {
  test(`staff direct profile cancels stale ${label} confirmation when leaving identity`, async ({ page, context }) => {
    const school = schoolFixtures();
    try {
      await school.seed();
      const token = await school.bearer("admin", "admin");
      await context.addCookies([{ name:performanceProduction?"__Host-madrasty-session":"madrasty-session", value: token, url: localOrigin, httpOnly:true,secure:performanceProduction,sameSite: "Lax" }]);
      await page.goto("/de/school/more/assignments");
      const search = page.getByRole("searchbox", { name: "Lehrkraft oder Admin suchen" });
      const searchFor = async (principal: "teacher" | "teacher-other") => {
        const email = fixtureEmail(school.run, principal);
        const loaded = page.waitForResponse(response => {
          const url = new URL(response.url());return url.pathname==="/api/v1/school/staff"&&url.searchParams.get("query")===email&&response.ok();
        });
        await search.fill(email);await (await loaded).finished();
        const row=page.locator("main ul button[id^=staff-row-]");await expect(row).toHaveCount(1);const id=await row.getAttribute("id");
        await row.click();await expect(page.locator("[data-staff-detail]")).toHaveAttribute("data-staff-detail",id!.replace("staff-row-",""));
        return id;
      };
      const original=await searchFor("teacher");
      await page.getByRole("button", { name: label, exact: true }).click();
      const confirm=page.getByRole("button",{name:"Bestätigen",exact:true});await expect(confirm).toBeVisible();
      await page.goBack();await expect(search).toBeVisible();
      const other=await searchFor("teacher-other");expect(other).not.toBe(original);await expect(confirm).toHaveCount(0);
    } finally { await school.close(); }
  });
}
