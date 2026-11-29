import { expect, test, devices } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";

const stage = process.env.VISUAL_POLISH_BASELINE === "1" ? "before" : process.env.VISUAL_POLISH_RED === "1" ? "red" : "after";
const scenes = [
  { id: "admin-de-ios-light", actor: "admin", persona: "admin", locale: "de", theme: "light", ios: true, width: 390 },
  { id: "teacher-de-desktop-light", actor: "teacher", persona: "teacher", locale: "de", theme: "light", ios: false, width: 1280 },
  { id: "guardian-ar-ios-dark", actor: "guardian-ar", persona: "guardian", locale: "ar", theme: "dark", ios: true, width: 320 },
] as const;

for (const scene of scenes) {
  test(scene.id, async ({ browser }, testInfo) => {
    const school = schoolFixtures();
    const { defaultBrowserType: _, ...iphone } = devices["iPhone 13"];
    const engine = browser.browserType().name();
    const folder = `qa-artifacts/visual-polish/P02/${scene.id}/${stage}${engine === "chromium" ? "" : "-" + engine}`;
    mkdirSync(folder, { recursive: true });
    const context = await browser.newContext({
      ...(scene.ios ? iphone : {}),
      viewport: { width: scene.width, height: 844 },
      colorScheme: scene.theme,
      reducedMotion: "reduce",
      recordVideo: { dir: folder, size: { width: scene.width, height: 844 } },
    });
    await context.tracing.start({ screenshots: true, snapshots: true });
    const page = await context.newPage();
    try {
      await school.seed();
      const token = await school.bearer(scene.actor, scene.persona);
      await context.addCookies([{ name: "madrasty-session", value: token, url: localOrigin, httpOnly: true, sameSite: "Lax" }]);
      const route = `/${scene.locale}/school/home`;
      const response = await page.goto(route);
      expect(response?.status()).toBe(200);
      await expect(page).toHaveURL(localOrigin + route);
      const hero = page.locator(".role-hero");
      const nav = page.locator(".school-nav");
      if (scene.persona === "teacher") await expect(page.getByRole("heading", { name: "Unterricht heute" })).toBeVisible();
      else await expect(hero).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("dir", scene.locale === "ar" ? "rtl" : "ltr");
      await expect(nav.locator("> a")).toHaveCount(5);
      await expect(page.locator(".school-shell")).toHaveAttribute("data-platform", scene.ios ? "ios" : "web");
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      const computed = await page.evaluate(() => {
        const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
        const hero = document.querySelector(".role-hero");
        const navStyle = style(".school-nav");
        return {
          canvas: style("body").backgroundColor,
          heroRadius: hero ? parseFloat(getComputedStyle(hero).borderRadius) : null,
          navRadius: parseFloat(navStyle.borderRadius),
          supportsBlur: CSS.supports("backdrop-filter", "blur(10px)") || CSS.supports("-webkit-backdrop-filter", "blur(10px)"),
          reducedTransparency: matchMedia("(prefers-reduced-transparency: reduce)").matches,
          contrastMore: matchMedia("(prefers-contrast: more)").matches,
          navFilter: navStyle.backdropFilter || navStyle.getPropertyValue("-webkit-backdrop-filter"),
          activeTransition: style(".school-nav a[aria-current]").transitionDuration,
          overflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      });
      expect(computed.overflow).toBeLessThanOrEqual(1);
      expect(computed.activeTransition).toBe("0s");
      await page.screenshot({ path: `${folder}/home.png`, animations: "disabled" });

      const settings = page.locator(".app-settings-trigger");
      await settings.click();
      const dialog = page.locator(".app-settings-sheet[open]");
      await expect(dialog).toBeVisible();
      await expect(dialog.locator(".app-language-options button")).toHaveCount(2);
      await page.screenshot({ path: `${folder}/settings.png`, animations: "disabled" });
      await dialog.locator(".sheet-header button").click();
      await expect(dialog).toHaveCount(0);
      await expect(settings).toBeFocused();
      const more = nav.locator('> a[href$="/school/more"]');
      await more.click();
      await expect(page).toHaveURL(new RegExp("/school/more$"));
      const group = page.locator(".more-group").first();
      await expect(group).toBeVisible();
      await group.locator("summary").click();
      await expect(group).toHaveAttribute("open", "");
      await page.screenshot({ path: `${folder}/more.png`, animations: "disabled" });
      await group.locator("summary").click();
      await expect(group).not.toHaveAttribute("open", "");
      if (scene.ios && stage !== "before") {
        const content = page.locator(".school-content");
        const lastGroup = page.locator(".more-group").last();
        await lastGroup.locator("summary").click();
        const lastLink = lastGroup.locator("a.more-row").last();
        await expect(lastLink).toBeVisible();
        const href = await lastLink.getAttribute("href");
        for (const font of ["100%", "200%"]) {
          await page.evaluate(value => { document.documentElement.style.fontSize = value; }, font);
          await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
          await content.evaluate(el => { el.scrollTop = el.scrollHeight; });
          await lastLink.focus();
          const bar = (await nav.boundingBox())!;
          const scrollport = (await content.boundingBox())!;
          const target = (await lastLink.boundingBox())!;
          const dimensions = { font, bar, scrollport, target };
          console.log("P02 iOS overlay and end clearance", JSON.stringify(dimensions));
          expect.soft(scrollport.y + scrollport.height - bar.y, "content must extend beneath floating bar").toBeGreaterThanOrEqual(24);
          expect.soft(target.y + target.height, "last focused action must clear the bar").toBeLessThanOrEqual(bar.y - 4);
          await expect(lastLink).toBeFocused();
          await expect(lastLink).toHaveAttribute("href", href!);
          const hit = await lastLink.evaluate(el => {
            const box = el.getBoundingClientRect();
            const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
            return top === el || el.contains(top);
          });
          expect.soft(hit, "last action must be hittable").toBe(true);
          for (const link of await nav.locator("> a").all()) {
            const box = (await link.boundingBox())!;
            expect.soft(box.width).toBeGreaterThanOrEqual(44);
            expect.soft(box.height).toBeGreaterThanOrEqual(44);
          }
          await page.screenshot({path: folder + "/floating-bar-end-" + font.replace("%","") + ".png"});
        }
        await page.evaluate(() => { document.documentElement.style.fontSize = "100%"; });
        await lastGroup.locator("summary").click();
      }
      await page.goBack();
      await expect(page).toHaveURL(localOrigin + route);
      const sourceSha = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
      writeFileSync(`${folder}/evidence.json`, JSON.stringify({
        ...scene, sourceSha, worktreeModified: Boolean(execFileSync("git", ["status", "--porcelain", "--untracked-files=no", "--", "apps"], { encoding: "utf8" }).trim()),
        route, finalRoute: new URL(page.url()).pathname, httpStatus: response?.status(), computed,
        engine, browser: browser.version(), project: testInfo.project.name, terminalState: scene.persona === "teacher" ? "today section visible" : "home hero visible",
      }, null, 2));
      if (stage !== "before") {
        if (scene.persona !== "teacher") expect(computed.heroRadius).toBeGreaterThanOrEqual(28);
        if (scene.ios) {
          expect(computed.navRadius).toBeGreaterThanOrEqual(20);
          const shouldBlur = computed.supportsBlur && !computed.reducedTransparency && !computed.contrastMore;
          if (shouldBlur) expect(computed.navFilter, JSON.stringify(computed)).toContain("blur");
          else expect(computed.navFilter).toBe("none");
          if (engine === "chromium" && computed.supportsBlur) {
            const cdp = await context.newCDPSession(page);
            const emulate = (transparency: "reduce" | "no-preference", contrast: "more" | "no-preference") =>
              cdp.send("Emulation.setEmulatedMedia", { features: [
                { name: "prefers-reduced-transparency", value: transparency },
                { name: "prefers-contrast", value: contrast },
                { name: "prefers-reduced-motion", value: "reduce" },
                { name: "prefers-color-scheme", value: scene.theme },
              ] });
            await emulate("no-preference", "no-preference");
            await expect(nav).toHaveCSS("backdrop-filter", "blur(10px)");
            await page.screenshot({ path: `${folder}/home-translucent.png`, animations: "disabled" });
            await emulate("reduce", "no-preference");
            await expect(nav).toHaveCSS("backdrop-filter", "none");
            await emulate("no-preference", "more");
            await expect(nav).toHaveCSS("backdrop-filter", "none");
            await cdp.detach();
          } else {
            await page.emulateMedia({ contrast: "more" });
            await expect(nav).toHaveCSS("backdrop-filter", "none");
          }
        } else {
          expect(computed.navFilter).toBe("none");
        }
      }
    } finally {
      await context.tracing.stop({ path: `${folder}/trace.zip` });
      await context.close();
      const video = page.video();
      if (video) {
        await video.saveAs(`${folder}/video.webm`);
        await video.delete();
      }
      await school.close();
    }
  });
}

test("P02 iPad adaptive navigation retains all destinations through rotation and large text",async({browser})=>{
  test.skip(stage==="before","Candidate-specific adaptive presentation gate");
  const school=schoolFixtures(),{defaultBrowserType:_,...ipad}=devices["iPad (gen 7)"];
  const context=await browser.newContext({...ipad,colorScheme:"dark",reducedMotion:"reduce"});
  const folder="qa-artifacts/visual-polish/P02/ipad/"+browser.browserType().name();
  mkdirSync(folder,{recursive:true});
  try{
    await school.seed();
    const token=await school.bearer("guardian-ar","guardian");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    const page=await context.newPage();
    await page.setViewportSize({width:768,height:1024});
    expect((await page.goto("/ar/school/more"))?.status()).toBe(200);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform","ios");
    const nav=page.locator(".school-nav"),links=nav.locator("> a"),content=page.locator(".school-content");
    await expect(links).toHaveCount(5);
    const original=await links.evaluateAll(nodes=>nodes.map(el=>el.getAttribute("href")));
    const group=page.locator(".more-group").last();
    await group.locator("summary").click();
    const target=group.locator("a.more-row").last();
    await expect(target).toBeVisible();
    await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
    for(const viewport of [{width:768,height:1024},{width:1024,height:768},{width:844,height:390}]){
      await page.setViewportSize(viewport);
      for(const font of ["100%","200%"]){
        await page.evaluate(value=>{document.documentElement.style.fontSize=value;},font);
        await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
        await content.evaluate(el=>{el.scrollTop=el.scrollHeight;});
        await target.focus();
        const bar=(await nav.boundingBox())!,area=(await content.boundingBox())!,action=(await target.boundingBox())!;
        expect.soft(await links.evaluateAll(nodes=>nodes.map(el=>el.getAttribute("href")))).toEqual(original);
        expect.soft(await nav.locator('[aria-current="page"]').count()).toBe(1);
        for(const link of await links.all()){
          const box=(await link.boundingBox())!;
          expect.soft(Math.min(box.width,box.height)).toBeGreaterThanOrEqual(44);
        }
        expect.soft(await content.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        await expect(target).toBeFocused();
        const hit=await target.evaluate(el=>{
          const box=el.getBoundingClientRect(),top=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
          return top===el||el.contains(top);
        });
        expect.soft(hit).toBe(true);
        if(viewport.width<960){
          expect.soft(area.y+area.height-bar.y).toBeGreaterThanOrEqual(24);
          expect.soft(action.y+action.height).toBeLessThanOrEqual(bar.y-4);
        }else{
          expect.soft(Math.min(bar.x+bar.width,area.x+area.width)-Math.max(bar.x,area.x)).toBeLessThanOrEqual(1);
        }
        console.log("P02 iPad adaptive geometry",JSON.stringify({viewport,font,bar,area,action,hit}));
        await page.screenshot({path:folder+"/"+viewport.width+"x"+viewport.height+"-"+font.replace("%","")+".png"});
      }
    }
  }finally{await context.close();await school.close();}
});
