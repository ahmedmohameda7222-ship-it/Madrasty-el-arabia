import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin, performanceProduction } from "../support/target";

test.use({
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  reducedMotion: "reduce",
  colorScheme: "light",
});

test("Parent home keeps the whole identity and the child hub presents all scoped actions once", async ({ page, context, browserName }) => {
  const school = schoolFixtures();
  const started=performance.now();
  const trace:string[]=[];
  const stamp=(event:string)=>{if(trace.length<200)trace.push(`${Math.round(performance.now()-started)}ms ${event}`);};
  const relevant=(value:string)=>{const url=new URL(value);return url.origin===localOrigin&&/\/(?:school\/(?:children|home|more\/(?:reports|news))|api\/v1\/me\/children)(?:\/|$)/.test(url.pathname);};
  page.on("request",request=>{if(relevant(request.url()))stamp(`request ${request.resourceType()} ${new URL(request.url()).pathname}`);});
  page.on("response",response=>{if(relevant(response.url()))stamp(`response ${response.status()} ${new URL(response.url()).pathname}`);});
  page.on("requestfailed",request=>{if(relevant(request.url()))stamp(`failed ${new URL(request.url()).pathname} ${request.failure()?.errorText}`);});
  page.on("framenavigated",frame=>{if(frame===page.mainFrame())stamp(`frame ${new URL(frame.url()).pathname}`);});
  page.on("console",message=>{if(/Fast Refresh.*full reload/i.test(message.text()))stamp("dev Fast Refresh full reload");});
  try {
    await school.seed();
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([{ name: performanceProduction?"__Host-madrasty-session":"madrasty-session", value: token, url: localOrigin, httpOnly: true, secure:performanceProduction, sameSite: "Lax" }]);
    const stage = process.env.POLISH_CAPTURE_STAGE;
    const directory = `qa-artifacts/parent-teacher-polish/guardian/ios-${browserName}/de/light`;
    if (stage === "before" || stage === "after") mkdirSync(directory, { recursive: true });

    await page.goto("/de/school/home");
    const main = page.locator("#school-content");
    const openChild = main.getByRole("link", { name: "Kind öffnen", exact: true });
    await expect(openChild).toBeVisible({ timeout: 15_000 });
    const id = new URL(await openChild.getAttribute("href") ?? "", localOrigin).searchParams.get("child");
    expect(id).toBeTruthy();
    const greeting = await main.locator("h1").innerText();
    if (stage === "before" || stage === "after") {
      await page.screenshot({ path: `${directory}/home-long-name-${stage}.png`, animations: "disabled" });
    }

    await openChild.click();
    await expect.poll(() => {
      const current = new URL(page.url());
      return current.pathname === "/de/school/children" && current.searchParams.get("child") === id;
    }, { timeout: 20_000 }).toBe(true);
    const actions = main.locator(".guardian-child-panel a");
    await expect(actions).toHaveCount(14, { timeout: 15_000 });
    if (stage === "before" || stage === "after") {
      await page.screenshot({ path: `${directory}/children-selected-${stage}.png`, animations: "disabled" });
      await actions.last().scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${directory}/children-final-row-${stage}.png`, animations: "disabled" });
    }
    expect(greeting).toBe("Hallo");
    const links = await actions.evaluateAll(nodes => nodes.map(node => (node as HTMLAnchorElement).href));
    const expected = [
      ...["timetable", "reports", "exams", "evaluations", "homework", "academics", "curriculum"].map(
        name => `more/${name}?returnChild=${id}&child=${id}`,
      ),
      `children/${id}/attendance?returnChild=${id}`, `children/${id}/excuse?returnChild=${id}`,
      ...["invoices", "finance-reports", "enrollment-stops"].map(name => `more/${name}?returnChild=${id}&student=${id}`),
      `more/news?returnChild=${id}`, "calendar",
    ];
    expect(links).toEqual(expected.map(path => `${localOrigin}/de/school/${path}`));
    for (const group of ["Lernen", "Anwesenheit", "Zahlungen und Teilnahme", "Schule"]) {
      await expect(main.getByRole("heading", { name: group, exact: true })).toBeVisible();
    }
    stamp("click Lernbericht");
    await actions.getByText("Lernbericht", { exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/more/reports\\?returnChild=${id}&child=${id}import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin, performanceProduction } from "../support/target";

test.use({
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  reducedMotion: "reduce",
  colorScheme: "light",
});

test("Parent home keeps the whole identity and the child hub presents all scoped actions once", async ({ page, context, browserName }) => {
  const school = schoolFixtures();
  const started=performance.now();
  const trace:string[]=[];
  const stamp=(event:string)=>{if(trace.length<200)trace.push(`${Math.round(performance.now()-started)}ms ${event}`);};
  const relevant=(value:string)=>{const url=new URL(value);return url.origin===localOrigin&&/\/(?:school\/(?:children|home|more\/(?:reports|news))|api\/v1\/me\/children)(?:\/|$)/.test(url.pathname);};
  page.on("request",request=>{if(relevant(request.url()))stamp(`request ${request.resourceType()} ${new URL(request.url()).pathname}`);});
  page.on("response",response=>{if(relevant(response.url()))stamp(`response ${response.status()} ${new URL(response.url()).pathname}`);});
  page.on("requestfailed",request=>{if(relevant(request.url()))stamp(`failed ${new URL(request.url()).pathname} ${request.failure()?.errorText}`);});
  page.on("framenavigated",frame=>{if(frame===page.mainFrame())stamp(`frame ${new URL(frame.url()).pathname}`);});
  page.on("console",message=>{if(/Fast Refresh.*full reload/i.test(message.text()))stamp("dev Fast Refresh full reload");});
  try {
    await school.seed();
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([{ name: performanceProduction?"__Host-madrasty-session":"madrasty-session", value: token, url: localOrigin, httpOnly: true, secure:performanceProduction, sameSite: "Lax" }]);
    const stage = process.env.POLISH_CAPTURE_STAGE;
    const directory = `qa-artifacts/parent-teacher-polish/guardian/ios-${browserName}/de/light`;
    if (stage === "before" || stage === "after") mkdirSync(directory, { recursive: true });

    await page.goto("/de/school/home");
    const main = page.locator("#school-content");
    const openChild = main.getByRole("link", { name: "Kind öffnen", exact: true });
    await expect(openChild).toBeVisible({ timeout: 15_000 });
    const id = new URL(await openChild.getAttribute("href") ?? "", localOrigin).searchParams.get("child");
    expect(id).toBeTruthy();
    const greeting = await main.locator("h1").innerText();
    if (stage === "before" || stage === "after") {
      await page.screenshot({ path: `${directory}/home-long-name-${stage}.png`, animations: "disabled" });
    }

    await openChild.click();
    await expect.poll(() => {
      const current = new URL(page.url());
      return current.pathname === "/de/school/children" && current.searchParams.get("child") === id;
    }, { timeout: 20_000 }).toBe(true);
    const actions = main.locator(".guardian-child-panel a");
    await expect(actions).toHaveCount(14, { timeout: 15_000 });
    if (stage === "before" || stage === "after") {
      await page.screenshot({ path: `${directory}/children-selected-${stage}.png`, animations: "disabled" });
      await actions.last().scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${directory}/children-final-row-${stage}.png`, animations: "disabled" });
    }
    expect(greeting).toBe("Hallo");
    const links = await actions.evaluateAll(nodes => nodes.map(node => (node as HTMLAnchorElement).href));
    const expected = [
      ...["timetable", "reports", "exams", "evaluations", "homework", "academics", "curriculum"].map(
        name => `more/${name}?returnChild=${id}&child=${id}`,
      ),
      `children/${id}/attendance?returnChild=${id}`, `children/${id}/excuse?returnChild=${id}`,
      ...["invoices", "finance-reports", "enrollment-stops"].map(name => `more/${name}?returnChild=${id}&student=${id}`),
      `more/news?returnChild=${id}`, "calendar",
    ];
    expect(links).toEqual(expected.map(path => `${localOrigin}/de/school/${path}`));
    for (const group of ["Lernen", "Anwesenheit", "Zahlungen und Teilnahme", "Schule"]) {
      await expect(main.getByRole("heading", { name: group, exact: true })).toBeVisible();
    }
    stamp("click Lernbericht");
    await actions.getByText("Lernbericht", { exact: true }).click();
),{timeout:performanceProduction?5_000:20_000});
    await expect(main.getByRole("heading",{name:"Lernbericht",exact:true})).toBeVisible();
    await expect(main.locator(".assessment-child-scope select")).toHaveValue(id!);
    const back = page.locator(".school-header-context").getByRole("link", { name: "Zurück zum Kinderprofil", exact: true });
    await expect(back).toBeVisible();
    await expect(main.getByRole("link", { name: "Zurück zum Kinderprofil", exact: true })).toBeHidden();
    await back.click();
    await expect(page).toHaveURL(new RegExp(`/school/children\\?child=${id}$`));
    await actions.getByText("Schulnachrichten", {exact:true}).click();
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/more/news"&&url.searchParams.get("returnChild")===id,{timeout:performanceProduction?5_000:20_000});
    await expect(back).toBeVisible();
    await back.click();
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/children"&&url.searchParams.get("child")===id);
    await expect(actions).toHaveCount(14,{timeout:20_000});
    // Each direct entry is its own document, independent of the preceding
    // router.replace transition. Verify that the destination actually renders.
    for(const detail of ["attendance","excuse"]){
      const direct=await context.newPage();
      try{
        await direct.goto(`/de/school/children/${id}/${detail}`);
        const directBack=direct.locator(".school-header-context").getByRole("link",{name:"Zurück zum Kinderprofil",exact:true});
        await expect(directBack).toBeVisible();
        await directBack.click();
        await expect(direct).toHaveURL(url=>url.pathname==="/de/school/children"&&url.searchParams.get("child")===id,{timeout:20_000});
        await expect(direct.locator(".guardian-child-panel a")).toHaveCount(14,{timeout:20_000});
      }finally{await direct.close();}
    }
    const profilePage=await context.newPage();
    try{
      await profilePage.goto("/de/account/profile");
      const profileBack=profilePage.locator(".school-header-context .more-back-link");
      await expect(profileBack).toBeVisible();
      await expect(profileBack).toHaveAttribute("href","/de/school/more");
      await profileBack.click();
      await expect(profilePage).toHaveURL(/\/de\/school\/more$/);
      await expect(profilePage.getByRole("heading",{name:"Mehr",exact:true})).toBeVisible();
    }finally{await profilePage.close();}
  } finally {
    console.log("Guardian navigation diagnostics",trace);
    await school.close();
  }
});

 test("Multi-child parent Home exposes every authorized profile without opening a chooser",async({page,context})=>{
  const school=schoolFixtures();
  try {
    await school.seed();
    const token=await school.bearer("guardian-ar","guardian");
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.goto("/ar/school/home");
    const cards=page.locator('.role-hero[data-persona="guardian"]');
    await expect(cards).toHaveCount(2,{timeout:15000});
    const links=cards.locator("a.hero-action");
    const hrefs=await links.evaluateAll(nodes=>nodes.map(node=>(node as HTMLAnchorElement).href));
    const ids=hrefs.map(href=>new URL(href).searchParams.get("child"));
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(2);
    await cards.filter({hasText:"نور"}).locator("a.hero-action").click();
    await expect(page.locator(".guardian-child-identity h2")).toHaveText("نور",{timeout:15000});
    const id=new URL(page.url()).searchParams.get("child");
    expect(ids).toContain(id);
    await expect(page.getByRole("link",{name:"الواجبات",exact:true})).toHaveAttribute("href",new RegExp("returnChild="+id+"&child="+id+"$"));
  }finally{await school.close();}
});
