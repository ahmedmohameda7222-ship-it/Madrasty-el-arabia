import {mkdirSync} from "node:fs";
import { expect, test } from "@playwright/test";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolClock as clock } from "../fixtures/clock";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";
import { fixtureApi } from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";

test("admin calendar uses the approved visual workflow and can reset a school-wide day", async ({ page, context }) => {
  test.setTimeout(90_000);
  const school = schoolFixtures();
  try {
    await school.seed();
    const admin = await school.bearer("admin", "admin");
    const { year } = await setUpCalendar(school, admin);
    await context.addCookies([
      { name: "madrasty-session", value: admin, url: localOrigin, httpOnly: true, sameSite: "Lax" },
      { name: "madrasty-csrf", value: "a".repeat(64), url: localOrigin, sameSite: "Lax" },
    ]);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/de/school/more/calendar");
    await expect(page.getByRole("heading", { name: "Schuljahr und Kalender" })).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button",{name:"Schuljahr-Optionen",exact:true}).click();
    await expect(page.getByRole("button",{name:"Neues Schuljahr",exact:true})).toBeVisible();
    await page.getByRole("dialog",{name:"Schuljahre",exact:true}).getByRole("button",{name:"Schließen",exact:true}).click();
    // The shared back link must not collide with the calendar's eyebrow/header.
    const backLink = page.getByRole("link", { name: /Zurück.*Mehr/ });
    await expect(backLink).toBeVisible();
    const backBounds = await backLink.boundingBox();
    const eyebrowBounds = await page.getByText("SCHULORGANISATION").boundingBox();
    expect(backBounds).not.toBeNull();
    expect(eyebrowBounds).not.toBeNull();
    expect(eyebrowBounds!.y - (backBounds!.y + backBounds!.height)).toBeGreaterThanOrEqual(12);

    // Dark panels should be blue/navy, not the old green-tinted surfaces.
    await page.evaluate(() => { document.documentElement.dataset.theme = "dark"; });
    const yearCardBackground = await page.locator('div[class*="yearCard"]')
      .evaluate((element) => getComputedStyle(element).backgroundColor);
    const channels = yearCardBackground.match(/\d+/g)?.slice(0, 3).map(Number);
    expect(channels).toHaveLength(3);
    expect(channels![2] - channels![1]).toBeGreaterThanOrEqual(10);

    await expect(page.getByText("Reguläre Unterrichtstage", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Schuleinstellungen")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: new RegExp(clock.startsOn.slice(0, 4)) })).toBeVisible();

    // The fixture year teaches all seven days; change tomorrow as a school-wide exception.
    if (clock.holiday.slice(0, 7) !== clock.day.slice(0, 7)) {
      await page.getByRole("button", { name: "Nächster Monat" }).click();
    }
    const dateLabel = new Intl.DateTimeFormat("de-DE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
      .format(new Date(clock.holiday + "T12:00:00Z"));
    const day = page.getByRole("button", { name: new RegExp("^" + dateLabel) });
    await expect(day).toBeVisible();
    await day.click();
    await page.getByRole("button", { name: "Unterricht fällt aus" }).click();
    await page.getByRole("textbox", { name: "Grund / Notiz" }).fill("QA Schulferien " + school.run.slice(0, 8));
    await page.getByRole("button", { name: "Änderung speichern" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Änderung gespeichert" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Ausnahme entfernen" })).toBeVisible();
    const { payload: stored } = await fixtureApi(school, "/school/years/" + year.id + "/days", { token: admin });
    expect(stored.data.some((entry: {schoolDate: string; classId: string | null}) =>
      entry.schoolDate === clock.holiday && entry.classId === null)).toBe(true);

    await page.getByRole("button", { name: "Ausnahme entfernen" }).click();
    const dialog = page.getByRole("dialog", { name: "Ausnahme wirklich entfernen?" });
    await dialog.getByRole("button", { name: "Ausnahme entfernen" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText("Ausnahme entfernt.")).toBeVisible();
    const { payload: removed } = await fixtureApi(school, "/school/years/" + year.id + "/days", { token: admin });
    expect(removed.data.some((entry: {schoolDate: string; classId: string | null}) =>
      entry.schoolDate === clock.holiday && entry.classId === null)).toBe(false);
  } finally {
    await school.close();
  }
});

test("UI-T04-05 pending regular calendar update cannot dismiss its real modal",async({browser})=>{
  test.setTimeout(100_000);
  const school=schoolFixtures();
  const adapter=process.env.QA_V3_CALENDAR_BUSY_ADAPTER??"web";
  const context=await browser.newContext({baseURL:localOrigin,...browserOptionsFor(adapter),isMobile:adapter!=="web",locale:"de-DE",serviceWorkers:"block"});
  let release=()=>{};
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {year}=await setUpCalendar(school,admin);
    const target="/school/years/"+year.id;
    const updated=async()=>((await fixtureApi(school,"/school/years",{token:admin,persona:"admin"})).payload.data as {id:string;revision:number;teachingWeekdays:number[]}[]).find(row=>row.id===year.id)!;
    const baseline=await updated();
    expect(baseline.teachingWeekdays).toEqual([1,2,3,4,5,6,7]);
    await context.addCookies([
      {name:"madrasty-session",value:admin,url:localOrigin,httpOnly:true,sameSite:"Lax"},
      {name:"madrasty-csrf",value:"a".repeat(64),url:localOrigin,sameSite:"Lax"},
    ]);
    const held=new Promise<void>(resolve=>{release=resolve;});
    const page=await context.newPage();
    let writes=0;
    await context.route(localOrigin+"/api/v1"+target,async route=>{
      if(route.request().method()==="PATCH"){writes++;await held;}
      await route.continue();
    });
    await page.goto("/de/school/more/calendar");
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    const edit=page.getByRole("button",{name:"Reguläre Unterrichtstage",exact:true});
    await expect(edit).toBeVisible({timeout:25_000});
    await edit.click();
    const dialog=page.getByRole("dialog",{name:"Reguläre Unterrichtstage",exact:true});
    const sunday=dialog.locator('button[title="Sonntag"]');
    await expect(sunday).toHaveAttribute("aria-pressed","true");
    await sunday.click();
    await expect(sunday).toHaveAttribute("aria-pressed","false");
    const save=dialog.getByRole("button",{name:"Speichern",exact:true});
    const started=page.waitForRequest(request=>new URL(request.url()).pathname==="/api/v1"+target&&request.method()==="PATCH");
    await save.click();
    await started;
    await expect(save).toBeDisabled();
    await expect(dialog.getByRole("button",{name:"Schließen",exact:true})).toBeDisabled();
    await expect(dialog.getByRole("button",{name:"Abbrechen",exact:true})).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();
    await expect(sunday).toHaveAttribute("aria-pressed","false");
    expect(await updated()).toEqual(baseline);
    expect(writes).toBe(1);
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:`qa-artifacts/ui-after/calendar-weekdays-held-${adapter==="web"?"desktop":adapter}.png`,animations:"disabled"});
    const finished=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1"+target&&response.request().method()==="PATCH");
    release();
    expect((await finished).ok()).toBe(true);
    await expect(dialog).toBeHidden();
    await expect(edit).toBeFocused();
    expect(await updated()).toMatchObject({revision:baseline.revision+1,teachingWeekdays:[1,2,3,4,5,6]});
    expect(writes).toBe(1);
  }finally{release();await context.close();await school.close();}
});

test("UI-T04-05 pending calendar day exception retains its staged edit during Back",async({browser})=>{
  test.setTimeout(100_000);
  const school=schoolFixtures();
  const adapter=process.env.QA_V3_CALENDAR_DAY_BUSY_ADAPTER??"web";
  const context=await browser.newContext({baseURL:localOrigin,...browserOptionsFor(adapter),isMobile:adapter!=="web",locale:"de-DE",serviceWorkers:"block"});
  let release=()=>{};
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {year}=await setUpCalendar(school,admin);
    const dayPath="/school/years/"+year.id+"/days";
    const readDay=async()=>((await fixtureApi(school,dayPath,{token:admin,persona:"admin"})).payload.data as {schoolDate:string;classId:string|null;teaching:boolean;reason:string}[]).filter(row=>row.schoolDate===clock.holiday&&row.classId===null);
    expect(await readDay()).toEqual([]);
    await context.addCookies([
      {name:"madrasty-session",value:admin,url:localOrigin,httpOnly:true,sameSite:"Lax"},
      {name:"madrasty-csrf",value:"a".repeat(64),url:localOrigin,sameSite:"Lax"},
    ]);
    const held=new Promise<void>(resolve=>{release=resolve;});
    let writes=0,observeRealWrite=()=>{};
    const intercepted=new Promise<void>(resolve=>{observeRealWrite=resolve;});
    const path="/api/v1"+dayPath+"/"+clock.holiday;
    await context.route(localOrigin+path,async route=>{
      if(route.request().method()==="PUT"){writes++;observeRealWrite();await held;}
      await route.continue();
    });
    const page=await context.newPage();
    await page.goto("/de/school/more/calendar");
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    if(clock.holiday.slice(0,7)!==clock.day.slice(0,7)){
      await page.getByRole("button",{name:"Nächster Monat"}).click();
    }
    const label=new Intl.DateTimeFormat("de-DE",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"})
      .format(new Date(clock.holiday+"T12:00:00Z"));
    await page.getByRole("button",{name:new RegExp("^"+label)}).click({timeout:25_000});
    await page.getByRole("button",{name:"Unterricht fällt aus"}).click();
    const reason=page.getByRole("textbox",{name:"Grund / Notiz"});
    const staged="Synthetic QA school day exception";
    await reason.fill(staged);
    await page.getByRole("button",{name:"Änderung speichern",exact:true}).click();
    await intercepted;
    await expect(reason).toBeDisabled();
    await expect(page.locator(".school-shell")).toHaveAttribute("data-screen-mode","task");
    const old=page.url();
    const back=page.getByRole("link",{name:/^Zurück.*Mehr/});
    await expect(back).toBeVisible();
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    expect(await readDay()).toEqual([]);
    await back.click();
    await expect(page.getByRole("status").filter({hasText:"Warte, bis die Kalenderänderung gespeichert ist"})).toBeVisible();
    await expect(page).toHaveURL(old);
    await page.screenshot({path:`qa-artifacts/ui-after/calendar-day-held-${adapter==="web"?"desktop":adapter}.png`,animations:"disabled"});
    await expect(reason).toHaveValue(staged);
    // This task hides global exits, but deliberately retains the language-only
    // sheet. Exercise the real supported action while this same PUT stays held.
    await expect(page.locator(".school-nav, .account-profile-action, .account-role-action")).toHaveCount(0);
    await page.getByRole("button",{name:"App-Sprache",exact:true}).click();
    const language=page.locator(".app-settings-sheet");
    await expect(language).toBeVisible();
    await language.getByRole("button",{name:"العربية",exact:true}).click();
    await expect(page.locator("html")).toHaveAttribute("lang","ar");
    await expect(language.getByRole("button",{name:"العربية",exact:true})).toHaveAttribute("aria-pressed","true");
    await expect(page).toHaveURL(old);
    await page.screenshot({path:`qa-artifacts/ui-after/calendar-day-language-held-${adapter==="web"?"desktop":adapter}.png`,animations:"disabled"});
    await language.getByRole("button",{name:"إغلاق",exact:true}).click();
    const localizedReason=page.getByRole("textbox",{name:"السبب / ملاحظة"});
    await expect(localizedReason).toBeDisabled();
    await expect(localizedReason).toHaveValue(staged);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-screen-mode","task");
    expect(await readDay()).toEqual([]);
    expect(writes).toBe(1);
    const completed=page.waitForResponse(response=>new URL(response.url()).pathname===path&&response.request().method()==="PUT");
    release();
    expect((await completed).ok()).toBe(true);
    const saved=page.getByRole("status").filter({hasText:"تم حفظ التغيير."});
    await expect(saved).toBeVisible();
    await expect(page.getByRole("status").filter({hasText:"Änderung gespeichert."})).toHaveCount(0);
    expect(await readDay()).toMatchObject([{schoolDate:clock.holiday,classId:null,reason:staged,teaching:false}]);
    expect(writes).toBe(1);
    await saved.scrollIntoViewIfNeeded();
    await page.screenshot({path:`qa-artifacts/ui-after/calendar-day-language-saved-${adapter==="web"?"desktop":adapter}.png`,animations:"disabled"});
    const localizedBack=page.locator("a.more-back-link:visible");
    await expect(localizedBack).toHaveAttribute("href","/ar/school/more");
    await localizedBack.click();
    await expect(page).toHaveURL("/ar/school/more");
  }finally{release();await context.close();await school.close();}
});
