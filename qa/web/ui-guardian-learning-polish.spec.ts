import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin, performanceProduction } from "../support/target";
import {fixtureApi} from "../support/api";

test.use({
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  reducedMotion: "reduce",
  colorScheme: "light",
});

test("Parent learning selector keeps child scope and legacy report is retired", async ({ page, context, browserName }) => {
  test.setTimeout(90_000);
  const school = schoolFixtures();
  try {
    await school.seed();
    await setUpCalendar(school,await school.bearer("admin","admin"));
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
    const stage = process.env.POLISH_CAPTURE_STAGE;
    const directory = `qa-artifacts/parent-teacher-polish/guardian/ios-${browserName}/de/light`;
    if (stage === "before" || stage === "after") mkdirSync(directory, { recursive: true });

    await page.goto("/de/school/more/homework");
    const scope = page.locator("main .guardian-inline-scope bdi").first();
    await expect(scope).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(".guardian-academic-list :is(.group-list, [data-async-state=empty])")).toBeVisible({ timeout: 25_000 });
    if (stage === "before" || stage === "after") {
      await page.screenshot({ path: `${directory}/homework-child-scope-${stage}.png`, animations: "disabled" });
    }
    const children=(await fixtureApi(school,"/me/children?limit=100",{token})).payload.data;
    expect(children).toHaveLength(1);
    await expect(scope).toHaveText(children[0].displayName);
    await expect(page.locator("main .guardian-child-trigger")).toHaveCount(0);

    // Next can stream its server redirect as a 200 response with a client-side
    // redirect instruction. Verify the actual browser destination, not the
    // intermediate HTTP status. Both unscoped and exact child aliases are real
    // direct document visits; neither is allowed to read retired report data.
    for(const childAlias of [false,true]){
      const report=await context.newPage(),reportReads:string[]=[];
      report.on("request",request=>{
        const path=new URL(request.url()).pathname;
        if(path.startsWith("/api/v1/academics/reports"))reportReads.push(path);
      });
      try {
        await report.goto(`/de/school/more/reports${childAlias?"?child="+children[0].id:""}`);
        await expect(report).toHaveURL(url=>url.pathname==="/de/school/children"&&url.searchParams.get("child")===(childAlias?children[0].id:null),{timeout:performanceProduction?5000:30000});
        const panel=report.locator(".guardian-child-panel");
        await expect(panel).toHaveAttribute("data-children-scope",children[0].id,{timeout:20000});
        await expect(panel.locator(".guardian-child-identity h2")).toHaveText(children[0].displayName);
        await expect(panel.getByRole("link",{name:"Hausaufgaben",exact:true})).toHaveAttribute("href",`/de/school/more/homework?returnChild=${children[0].id}&child=${children[0].id}`);
        await expect(report.getByRole("link",{name:"Lernbericht",exact:true})).toHaveCount(0);
        await expect(report.locator(".reference-report-panel,[data-async-state=forbidden]")).toHaveCount(0);
        expect(reportReads).toEqual([]);
      }finally{await report.close();}
    }

  } finally {
    await school.close();
  }
});

test("Parent attendance history keeps the full child scope and filters inside a narrow viewport", async ({ page, context, browserName }) => {
  const school = schoolFixtures();
  try {
    const ids = await school.seed();
    await setUpCalendar(school, await school.bearer("admin", "admin"));
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto(`/de/school/children/${ids.ahmed}/attendance`);

    const scope=page.locator("main .guardian-inline-scope bdi").first();
    const child=(await fixtureApi(school,"/me/children/"+ids.ahmed,{token})).payload.data;
    await expect(scope).toHaveText(child.displayName,{timeout:20000});
    const main = page.getByRole("main");
    await expect(main.locator(".guardian-attendance-history")).toBeVisible({ timeout: 25_000 });
    const heading=main.getByRole("heading",{name:"Anwesenheitsverlauf",exact:true});
    await expect(heading).toBeVisible();
    expect(await heading.evaluate(el=>{
      const range=document.createRange();range.selectNodeContents(el);
      return new Set(Array.from(range.getClientRects()).filter(rect=>rect.width>0&&rect.height>0).map(rect=>Math.round(rect.top))).size;
    }),"normal-scale attendance heading must fit without an orphan").toBe(1);
    const stage = process.env.POLISH_CAPTURE_STAGE;
    if (stage === "before" || stage === "after") {
      const directory = `qa-artifacts/parent-teacher-polish/guardian/ios-${browserName}/de/light`;
      mkdirSync(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/attendance-history-filters-320-${stage}.png`, animations: "disabled" });
    }

    expect(await main.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    await expect(scope).toBeVisible();
    await page.getByRole("combobox",{name:"Zeitraum",exact:true}).selectOption("custom");
    const date = page.getByLabel("Ab Datum", { exact: true });
    const from = "2026-01-01";
    await date.fill(from);
    await expect(page).toHaveURL(new RegExp(`[?&]from=${from}`));
    await expect(scope).toHaveText(child.displayName);
  } finally {
    await school.close();
  }
});

test("Arabic Parent curriculum keeps the course selector inside the viewport", async ({ page, context, browserName }) => {
  const school = schoolFixtures();
  try {
    const ids = await school.seed();
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto(`/ar/school/more/curriculum?child=${ids.ahmed}`);

    const scope=page.locator("main .guardian-inline-scope bdi").first();
    const main = page.getByRole("main");
    await expect(scope).toBeVisible({ timeout: 20_000 });
    await expect(main.locator("[data-async-state=loading]")).toHaveCount(0, { timeout: 25_000 });
    await scope.scrollIntoViewIfNeeded();
    const stage = process.env.POLISH_CAPTURE_STAGE;
    if (stage === "before" || stage === "after") {
      const directory = `qa-artifacts/parent-teacher-polish/guardian/ios-${browserName}/ar/light`;
      mkdirSync(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/curriculum-scope-320-${stage}.png`, animations: "disabled" });
    }
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    expect(await main.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
    const child=(await fixtureApi(school,"/me/children/"+ids.ahmed,{token})).payload.data;
    await expect(scope).toHaveText(child.displayName);
    const offerings=(await fixtureApi(school,`/academics/offerings?childId=${ids.ahmed}`,{token,persona:"guardian"})).payload.data;
    const fiqh=offerings.find((item:{subjectNameAr:string;currentEnrollment:boolean})=>item.subjectNameAr==="الفقه"&&item.currentEnrollment);
    expect(fiqh).toBeTruthy();
    const subject=main.getByRole("button",{name:"الفقه",exact:true});
    await expect(subject).toHaveAttribute("id",`curriculum-${fiqh.id}-history`);
    await expect(subject).toBeEnabled();
    expect((await subject.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await subject.click();
    const history=main.locator("[data-curriculum-history]");
    await expect(history.getByRole("heading",{name:"الفقه",exact:true})).toBeVisible();
    await expect(history.locator(":is(.parent-curriculum-history-groups,[data-async-state=empty])")).toBeVisible({timeout:25000});
    expect(await main.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    await expect(scope).toHaveText(child.displayName);
    const back=page.locator('button[data-academic-back="curriculum"]:visible');
    await back.click();
    await expect(subject).toBeVisible();
    await expect(scope).toHaveText(child.displayName);
  } finally {
    await school.close();
  }
});


test("Parent pause summary remains readable before explicit confirmation", async ({ page, context, browserName }) => {
  const school = schoolFixtures();
  try {
    const ids = await school.seed();
    await setUpCalendar(school, await school.bearer("admin", "admin"));
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto(`/de/school/more/enrollment-stops?student=${ids.ahmed}`);
    const summary = page.locator(".guardian-stop-months");
    await expect(summary).toBeVisible({ timeout: 25_000 });
    await expect(summary.locator("dt")).toHaveText(["Letzter Teilnahmemonat","Beginn der Pause","Dauer der Pause","Wiederaufnahme ab"]);
    const options=(await fixtureApi(school,"/enrollment-stops/options",{token,persona:"guardian"})).payload.data;
    const start=new Date(`${options.schoolMonth}-01T12:00:00Z`);
    start.setUTCMonth(start.getUTCMonth()+1);
    const pauseMonth=start.toISOString().slice(0,7);
    start.setUTCMonth(start.getUTCMonth()+1);
    await expect(summary.locator("dd")).toHaveText([options.schoolMonth,pauseMonth,"Ein Monat",start.toISOString().slice(0,7)]);
    await expect(page.locator("#stop-request-child")).toHaveValue(ids.ahmed);
    const warning=page.locator("#stop-request-warning");
    await expect(warning).toContainText("ohne Genehmigung erfasst");
    await expect(warning).toContainText("Der Beitrag für diesen Monat bleibt unverändert");
    await expect(warning).toContainText("Für den Pausenmonat fällt kein regulärer Monatsbeitrag an");
    await expect(warning).toContainText("Danach beginnt die Teilnahme automatisch wieder");
    await expect(page.getByRole("button", {name:"Antrag genehmigen",exact:true})).toHaveCount(0);
    await expect(page.getByRole("button", {name:"Pause mitteilen",exact:true})).toBeEnabled();
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await page.getByRole("main").evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
    if (process.env.POLISH_CAPTURE_STAGE === "after") {
      const directory = `qa-artifacts/parent-teacher-polish/guardian/ios-${browserName}/de/light`;
      mkdirSync(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/enrollment-stop-summary-320-after.png`, animations: "disabled" });
      await page.getByRole("button", { name: "Pause mitteilen" }).scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${directory}/enrollment-stop-confirmation-320-after.png`, animations: "disabled" });
    }
  } finally { await school.close(); }
});
