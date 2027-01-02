import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolClock } from "../fixtures/clock";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";
import { fixtureEmail, localOrigin, performanceProduction } from "../support/target";
import {isolateOfflineDevHotReload} from "../support/offline-hmr";

// The first case exercises live-document offline edits and API reconciliation.
 // The following case independently requires the actual installed service
 // worker and its offline navigation fallback. Do not mix document contracts.
test.describe("live attendance reconciliation",()=>{
  test.use({serviceWorkers:"block"});
test("desktop web reconnects one safe attendance edit and surfaces the conflicting row", async ({ page, context }) => {
  const school = schoolFixtures();
  try {
    await school.seed();
    const admin = await school.bearer("admin", "admin");
    const { apple, ids } = await setUpCalendar(school, admin);
    const [teacher, guardian] = await Promise.all([school.bearer("teacher", "teacher"), school.bearer("guardian-ar", "guardian")]);
    const date = schoolClock.nextMonth + "-19";
    const path = `/attendance/classes/${apple.id}/days/${date}`;
    const opened = await fixtureApi(school, `${path}/open`, {
      method: "POST", token: teacher, persona: "teacher", key: `${school.run}.offline-sheet.${date}`,
    });
    const first = opened.payload.data.rows.find((row: { studentId: string }) => row.studentId === ids.ahmed);
    const second = opened.payload.data.rows.find((row: { studentId: string }) => row.studentId === ids.omar);
    expect([first?.studentId, second?.studentId]).toEqual([ids.ahmed, ids.omar]);
    expect(first.status).toBeNull();
    expect(second.status).toBeNull();
    // Keep actual Next hydration/debug traffic and application transports.
    // Only the dev hot-reload control is suspended while intentionally offline.
    let intentionalOffline=false;
    if(!performanceProduction)await isolateOfflineDevHotReload(page,()=>intentionalOffline);
    await page.route("**/*", (route) => new URL(route.request().url()).origin === localOrigin ? route.continue() : route.abort());
    await page.goto("/de/account/sign-in");
    await expect(page.locator("form.auth-form")).toHaveAttribute("aria-busy","false",{timeout:15_000});
    await expect(page.locator('input[name="password"]')).toBeEnabled();
    await page.locator('input[name="email"]').fill(fixtureEmail(school.run, "teacher"));
    await page.locator('input[name="password"]').fill(school.password);
    await page.locator("form button[type=submit],form button:not([type])").first().click();
    // A cold isolated dev runner compiles Home on the first successful login.
    await expect(page).toHaveURL(/\/de\/school\/home$/, {timeout:30_000});
    await page.goto(`/de/school/attendance?class=${apple.id}&date=${date}`);
    const firstMark = page.getByRole("combobox", { name: first.displayName, exact: true });
    const secondMark = page.getByRole("combobox", { name: second.displayName, exact: true });
    await expect(firstMark).toBeEnabled({timeout:15_000});
    await expect(secondMark).toBeEnabled();
    intentionalOffline=true;
    await context.setOffline(true);
    await firstMark.selectOption("present");
    await secondMark.selectOption("present");
    await page.getByRole("button", { name: "Entwurf speichern" }).click();
    await expect(page.getByText("Der Entwurf wurde auf dem Gerät gespeichert und wartet auf Abgleich.")).toBeVisible();
    // A focus event must not start automatic refresh over a dirty saved draft.
    // The reconnect path below still requires real, authorized read-back.
    const triggeredReads:string[]=[];
    const observeFocusRead=(request:import("@playwright/test").Request)=>{
      const pathname=new URL(request.url()).pathname;
      if(pathname==="/api/v1/attendance/classes"||pathname==="/api/v1"+path)triggeredReads.push(pathname);
    };
    page.on("request",observeFocusRead);
    await page.evaluate(()=>new Promise<void>(resolve=>{
      window.dispatchEvent(new Event("focus"));
      requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()));
    }));
    page.off("request",observeFocusRead);
    expect(triggeredReads,"dirty offline draft blocks automatic focus refresh").toHaveLength(0);
    await expect(page.getByText("Der Entwurf wurde auf dem Gerät gespeichert und wartet auf Abgleich.")).toBeVisible();
    const offline = await fixtureApi(school, path, { token: teacher });
    expect(offline.payload.data.rows.find((row: { studentId: string }) => row.studentId === ids.omar).status).toBeNull();
    await fixtureApi(school, `/children/${ids.ahmed}/attendance/excuses`, {
      method: "POST", token: guardian, persona: "guardian", key: randomUUID(), status: 201,
      body: { schoolDate: date, reason: "Synthetic offline conflict" },
    });
    await context.setOffline(false);
    intentionalOffline=false;
    await expect.poll(async () => {
      const latest = await fixtureApi(school, path, { token: teacher });
      return latest.payload.data.rows.find((row: { studentId: string }) => row.studentId === ids.omar).status;
    }, { timeout: 15_000 }).toBe("present");
    const result = await fixtureApi(school, path, { token: teacher });
    expect(result.payload.data.rows.find((row: { studentId: string }) => row.studentId === ids.ahmed).status).toBe("absent_excused");
    await expect(page.getByRole("button", { name: "Gespeicherten Status übernehmen" })).toBeVisible();
  } finally {
    try{await context.setOffline(false);}finally{await school.close();}
  }
});
});

test("installed service worker separates Home connection failure from empty attendance and reconnects",async({page,context})=>{
  test.setTimeout(120_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const teacher=await school.bearer("teacher","teacher");
    await context.addCookies([
      {name:"madrasty-session",value:teacher,url:localOrigin,httpOnly:true,sameSite:"Lax"},
      {name:"madrasty-ui-locale",value:"de",url:localOrigin,sameSite:"Lax"},
    ]);
    await page.setViewportSize({width:390,height:844});
    await page.goto("/ar/school/home");
    await expect(page.locator(".school-nav")).toBeVisible({timeout:30_000});
    await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:30_000}).toBe(true);
    const script=await page.evaluate(()=>navigator.serviceWorker.controller?.scriptURL);
    expect(new URL(script!).pathname).toBe("/school-sw.js");
    // Use independent controlled documents for the retry and attendance
    // scenarios. A location.reload() in the first must not cancel the
    // attendance navigation in the second.
    const attendancePage=await context.newPage();
    await attendancePage.setViewportSize({width:390,height:844});
    await attendancePage.goto("/ar/school/home");
    await expect(attendancePage.locator(".school-nav")).toBeVisible();
    await expect.poll(()=>attendancePage.evaluate(()=>Boolean(navigator.serviceWorker.controller)),{timeout:30_000}).toBe(true);
    await context.setOffline(true);
    await expect.poll(()=>page.evaluate(()=>navigator.onLine)).toBe(false);
    await expect.poll(()=>attendancePage.evaluate(()=>navigator.onLine)).toBe(false);
    const home=await page.goto("/ar/school/home?qaOffline=1",{waitUntil:"domcontentloaded"});
    expect(home?.fromServiceWorker(),"Home navigation must be served by installed worker").toBe(true);
    await expect(page.getByRole("heading",{name:"Keine Verbindung zur Schule",exact:true})).toBeVisible();
    await expect(page.locator("#attendance-offline")).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("lang","de");
    await expect(page.locator("html")).toHaveAttribute("dir","ltr");
    await expect(page.getByRole("link",{name:"Zurück zur App"})).toHaveAttribute("href","/de/account/sign-in");
    const [retried]=await Promise.all([
      page.waitForNavigation({url:/\/ar\/school\/home\?qaOffline=1$/,waitUntil:"load"}),
      page.getByRole("button",{name:"Erneut versuchen",exact:true}).click(),
    ]);
    expect(retried?.fromServiceWorker(),"retry must complete a worker-served navigation").toBe(true);
    await expect(page.getByRole("heading",{name:"Keine Verbindung zur Schule",exact:true})).toBeVisible();
    await page.close();
    const attendance=await attendancePage.goto("/de/school/attendance?qaOffline=1",{waitUntil:"load"});
    expect(attendance?.fromServiceWorker(),"attendance navigation must be served by installed worker").toBe(true);
    await expect.poll(()=>attendancePage.evaluate(()=>navigator.onLine)).toBe(false);
    await expect(attendancePage).toHaveURL(/\/de\/school\/attendance\?qaOffline=1$/);
    await expect(attendancePage.locator("#attendance-offline")).toBeAttached();
    await expect(attendancePage.getByRole("heading",{name:"Anwesenheitsentwürfe auf dem Gerät",exact:true})).toBeVisible();
    await expect(attendancePage.getByText("Vor dem Anzeigen gespeicherter Listen ist eine Verbindung erforderlich.",{exact:true})).toBeVisible();
    await expect(attendancePage.getByRole("button",{name:"Erneut versuchen",exact:true})).toBeVisible();
    await attendancePage.getByRole("button",{name:"Zur Startseite",exact:true}).click();
    await expect(attendancePage).toHaveURL(/\/de\/school\/home$/);
    await expect(attendancePage.getByRole("heading",{name:"Keine Verbindung zur Schule",exact:true})).toBeVisible();
    await context.addCookies([{name:"madrasty-ui-locale",value:"ar",url:localOrigin,sameSite:"Lax"}]);
    await attendancePage.reload({waitUntil:"domcontentloaded"});
    await expect(attendancePage.getByRole("heading",{name:"تعذّر الاتصال بالمدرسة",exact:true})).toBeVisible();
    await expect(attendancePage.locator("html")).toHaveAttribute("dir","rtl");
    const cached=await attendancePage.evaluate(async()=>{
      const names=await caches.keys();
      const entries=await Promise.all(names.filter(n=>n.startsWith("madrasty-attendance-shell-")).map(async name=>(await (await caches.open(name)).keys()).map(request=>new URL(request.url).pathname)));
      return entries.flat().sort();
    });
    expect(cached).toContain("/offline/connection.html");
    expect(cached).toContain("/offline/attendance.html");
    expect(cached.every(path=>path.startsWith("/offline/")||path==="/attendance-vault.mjs"||path==="/school-192.png")).toBe(true);
    await context.setOffline(false);
    await expect(attendancePage.locator(".school-nav")).toBeVisible({timeout:30_000});
    await expect(attendancePage.locator("#connection-title")).toHaveCount(0);
    await expect(attendancePage.locator("html")).toHaveAttribute("lang","ar");
  }finally{
    await context.setOffline(false);
    await school.close();
  }
});
