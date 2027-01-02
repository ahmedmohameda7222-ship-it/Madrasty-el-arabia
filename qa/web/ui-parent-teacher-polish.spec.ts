import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolFixtures } from "../fixtures/school";
import {localOrigin, performanceProduction} from "../support/target";

test.use({
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  reducedMotion: "reduce",
  colorScheme: "light",
});

test("Parent iPhone nav floats clear of the last action and keeps all tabs operable", async ({ page, context, browserName }) => {
  const school = schoolFixtures();
  try {
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await school.seed();
    await setUpCalendar(school, await school.bearer("admin", "admin"));
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([{ name:performanceProduction?"__Host-madrasty-session":"madrasty-session", value: token, url: localOrigin, httpOnly:true,secure:performanceProduction,sameSite: "Lax" }]);
    await page.goto("/de/school/children");
    const shell = page.locator(".school-shell");
    const navigation = page.locator(".school-nav");
    await expect.poll(async () => ({
      platform: await shell.getAttribute("data-platform"),
      errors,
    }), { timeout: 15_000 }).toEqual({ platform: "ios", errors: [] });
    await expect(page.getByRole("link", { name: "Kinder", exact: true })).toHaveAttribute("aria-current", "page");
    const actions = page.locator(".guardian-child-panel a");
    await actions.last().evaluate(action => action.scrollIntoView({ block: "end" }));

    const capture = process.env.POLISH_CAPTURE_STAGE;
    if (capture === "before" || capture === "after") {
      const directory = `qa-artifacts/parent-teacher-polish/guardian/ios-${browserName}/de/light`;
      mkdirSync(directory, { recursive: true });
      await page.screenshot({ path: `${directory}/children-final-action-${capture}.png`, animations: "disabled" });
      await page.getByRole("main").evaluate(main => {
        main.scrollTop = (main.scrollHeight - main.clientHeight) / 2;
      });
      await page.screenshot({ path: `${directory}/children-scroll-under-nav-${capture}.png`, animations: "disabled" });
      await actions.last().evaluate(action => action.scrollIntoView({ block: "end" }));
    }

    const scrollport = (await page.getByRole("main").boundingBox())!;
    const floatingBar = (await navigation.boundingBox())!;
    expect(scrollport.y + scrollport.height - (floatingBar.y + floatingBar.height)).toBeGreaterThanOrEqual(8);
    const nav = (await navigation.boundingBox())!;
    const lastAction = (await actions.last().boundingBox())!;
    expect(nav.x).toBeGreaterThanOrEqual(11);
    expect(390 - (nav.x + nav.width)).toBeGreaterThanOrEqual(11);
    expect(lastAction.y + lastAction.height).toBeLessThanOrEqual(nav.y);
    for (const tab of await navigation.getByRole("link").all()) {
      const bounds = (await tab.boundingBox())!;
      expect(bounds.width).toBeGreaterThanOrEqual(44);
      expect(bounds.height).toBeGreaterThanOrEqual(44);
    }

    await expect(navigation.getByRole("link", { name: "Einstellungen", exact: true })).toHaveCount(0);
    const header=page.locator(".school-header");
    await header.getByRole("button", { name: "Profil", exact: true }).click();
    await header.getByRole("link", { name: "Profil & Einstellungen", exact: true }).click();
    await expect(page).toHaveURL(/\/de\/account\/profile(?:\?|$)/);
    await expect(page.getByRole("heading", { name: "Einstellungen", exact: true })).toBeVisible();
    await expect(navigation).toHaveCount(0);
    await header.locator(".more-back-link").click();
    await expect(page).toHaveURL(/\/de\/school\/children(?:\?|$)/, { timeout: 20_000 });
    await expect(actions.last()).toBeInViewport({ timeout: 15_000 });
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    expect(await navigation.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.getByRole("main").evaluate(main => { main.scrollTop = 0; });
    await actions.last().focus();
    await expect(actions.last()).toBeFocused();
    await expect.poll(async () => {
      const [action, bar] = await Promise.all([actions.last().boundingBox(), navigation.boundingBox()]);
      return !!action && !!bar && action.y + action.height <= bar.y;
    }).toBe(true);
    await page.evaluate(() => { document.documentElement.style.removeProperty("font-size"); });
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/de\/school\/more\/finance-reports(?:\?|$)/, { timeout: 20_000 });
    await expect(page.locator(".school-header-context .more-back-link")).toBeVisible();
    await page.locator(".school-header-context .more-back-link").click();
    await expect(page).toHaveURL(/\/de\/school\/children(?:\?|$)/, { timeout: 20_000 });
    await navigation.getByRole("link", { name: "Kalender", exact:true }).click();
    await expect(page).toHaveURL(/\/de\/school\/calendar(?:\?|$)/, { timeout: 20_000 });
    // Approved Parent calendar is one school event calendar, no class picker.
    await expect(page.getByRole("combobox", {name:"Klasse",exact:true})).toHaveCount(0);
    const grid=page.getByRole("group",{name:"Veranstaltungskalender",exact:true});
    await expect(grid).toHaveAttribute("data-calendar-ready","true",{timeout:15_000});
    const previous=page.getByRole("button",{name:"Vorheriger Monat",exact:true});
    const next=page.getByRole("button",{name:"Nächster Monat",exact:true});
    for(const action of [previous,next]){
      await expect(action).toBeVisible();
      const bounds=(await action.boundingBox())!;
      expect(bounds.height).toBeGreaterThanOrEqual(44);
      expect(bounds.width).toBeGreaterThanOrEqual(44);
    }
    const month=(await grid.getAttribute("data-month"))!;
    await next.click();
    await expect(grid).not.toHaveAttribute("data-month",month);
    await expect(grid).toHaveAttribute("data-calendar-ready","true");
    await previous.click();
    await expect(grid).toHaveAttribute("data-month",month);
    await expect(grid).toHaveAttribute("data-calendar-ready","true");
    expect(await page.getByRole("main").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  } finally {
    await school.close();
  }
});


test("Parent iPhone integrates child scope and uses a contextual back control", async ({ context, browserName }) => {
  const school = schoolFixtures();
  try {
    await school.seed();
    const token = await school.bearer("guardian-de", "guardian");
    await context.addCookies([{ name:performanceProduction?"__Host-madrasty-session":"madrasty-session", value: token, url: localOrigin, httpOnly:true,secure:performanceProduction,sameSite: "Lax" }]);
    // Home and direct homework entry are separate documents. Dev compilation
    // must not reload the outgoing Home while the direct entry is navigating.
    if(!performanceProduction)for(const path of ["/de/school/home","/de/school/more/homework"]){
      const warm=await context.request.get(localOrigin+path,{maxRedirects:0});
      expect(warm.status()).toBe(200);
      await warm.dispose();
    }
    for (const width of [320, 390, 430]) {
      {
      const page=await context.newPage();
      try{
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/de/school/home");
      const hero = page.locator('.role-hero[data-persona="guardian"]');
      await expect(hero.locator(":scope > div > h2")).toBeVisible();
      const colors=await page.locator(".school-shell").evaluate(shell=>{
        const styles=getComputedStyle(shell);
        const value=(key:string)=>styles.getPropertyValue(key).trim().toLowerCase();
        const luminance=(hex:string)=>{
          const rgb=hex.replace("#","").match(/../g)!.map(c=>parseInt(c,16)/255)
            .map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4);
          return rgb[0]*0.2126+rgb[1]*0.7152+rgb[2]*0.0722;
        };
        const backgrounds=[value("--canvas"),"#ffffff",value("--inset")];
        const contrasts=["--ink","--muted","--primary"].flatMap(key=>backgrounds.map(bg=>
          (luminance(bg)+0.05)/(luminance(value(key))+0.05)));
        return {canvas:value("--canvas"),inset:value("--inset"),rule:value("--rule"),minContrast:Math.min(...contrasts)};
      });
      expect(colors).toMatchObject({canvas:"#f2f2f7",inset:"#e9e9ee",rule:"#d8d8df"});
      expect(colors.minContrast).toBeGreaterThanOrEqual(4.5);
      const nav = page.locator(".school-nav");
      for (const tab of await nav.getByRole("link").all()) {
        const layout = await tab.evaluate(el => {
          const label = Array.from(el.querySelectorAll("span")).find(node => node.textContent?.trim() && getComputedStyle(node).display !== "none" && !node.classList.contains("chat-nav-icon") && !node.classList.contains("chat-nav-count"));
          if (!label) return { lines: 0, fits: false };
          const range = document.createRange(); range.selectNodeContents(label);
          const rects = Array.from(range.getClientRects()).filter(rect => rect.width > 0 && rect.height > 0);
          const bounds = el.getBoundingClientRect();
          return { lines: new Set(rects.map(rect => Math.round(rect.top))).size, fits: rects.every(rect => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1) };
        });
        expect(layout, `single-line visible tab at ${width}px: ${await tab.getAttribute("href")}`).toEqual({ lines: 1, fits: true });
        const bounds = (await tab.boundingBox())!;
        expect(bounds.width).toBeGreaterThanOrEqual(44);
        expect(bounds.height).toBeGreaterThanOrEqual(44);
      }
      await expect(hero.locator(".guardian-home-scope > button")).toHaveCount(0);
      await expect(hero.locator(".hero-action")).toHaveCount(0);
      await expect(page.locator('.school-nav a[href*="/school/children"]')).toHaveAttribute("href", /children\?child=/);
      await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
      await expect.poll(() => hero.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
      await page.evaluate(() => { document.documentElement.style.fontSize = ""; });
      }finally{await page.close();}
      }
      {
      const page=await context.newPage();
      try{
      await page.setViewportSize({width,height:844});
      await page.goto("/de/school/more/homework");
      await expect(page.locator(".guardian-inline-scope bdi").first()).toBeVisible({ timeout: 25_000 });
      await expect(page.locator(".guardian-academic-list :is(.group-list, [data-async-state=empty])")).toBeVisible({ timeout: 25_000 });
      const back = page.locator(".school-header-context .more-back-link");
      await expect(back).toBeVisible();
      await expect(back).toHaveAttribute("href", "/de/school/children");
      await expect(page.locator(".school-content > .shell-context-back")).toBeHidden();
      const bounds = (await back.boundingBox())!;
      expect(bounds.height).toBeGreaterThanOrEqual(44);
      expect(bounds.width).toBeGreaterThanOrEqual(44);
      if (process.env.POLISH_CAPTURE_STAGE === "after") {
        const directory = `qa-artifacts/parent-teacher-polish/guardian/ios-${browserName}/de/light`;
        mkdirSync(directory, { recursive: true });
        await page.screenshot({ path: `${directory}/homework-context-${width}-after.png`, animations: "disabled" });
      }
      await back.click();
      await expect(page).toHaveURL(/\/de\/school\/children(?:\?|$)/);
      }finally{await page.close();}
      }
    }
  } finally { await school.close(); }
});
