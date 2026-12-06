import {mkdirSync} from "node:fs";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {localOrigin} from "../support/target";

for(const scenario of [
  {actor:"admin",persona:"admin",locale:"ar",width:390},
  {actor:"guardian-de",persona:"guardian",locale:"de",width:320},
  {actor:"admin",persona:"admin",locale:"de",width:1280},
] as const){
  test(scenario.locale+" More links are visible without disclosure at "+scenario.width,async({page,context})=>{
    const school=schoolFixtures();
    try {
      await school.seed();
      const token=await school.bearer(scenario.actor,scenario.persona);
      await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
      await page.setViewportSize({width:scenario.width,height:844});
      await page.goto("/"+scenario.locale+"/school/more");
      const groups=page.locator("section.more-group");
      await expect(groups.first()).toBeVisible({timeout:30_000});
      await expect(page.locator(".more-index summary")).toHaveCount(0);
      for(const group of await groups.all()){
        await expect(group.getByRole("heading",{level:2})).toBeVisible();
        for(const link of await group.locator("a.more-row").all())await expect(link).toBeVisible();
      }
      const rows=groups.first().locator(".more-rows");
      await page.emulateMedia({reducedMotion:"reduce"});
      expect(await rows.evaluate(el=>getComputedStyle(el).animationName)).toBe("none");
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(1);
      mkdirSync("qa-artifacts/ui-after",{recursive:true});
      await page.screenshot({path:"qa-artifacts/ui-after/UIX14-"+scenario.persona+"-"+scenario.locale+"-more-"+scenario.width+"-disclosure-reduced.png",animations:"disabled"});
    if (scenario.persona === "guardian") {
      const stage = process.env.POLISH_CAPTURE_STAGE;
      if (stage === "before" || stage === "after") {
        const directory = "qa-artifacts/parent-teacher-polish/guardian/webkit/de/light";
        mkdirSync(directory, { recursive: true });
        await page.screenshot({ path: `${directory}/more-learning-expanded-${stage}.png`, animations: "disabled" });
      }
      const firstAction = rows.getByRole("link").first();
      expect((await firstAction.boundingBox())!.height).toBeGreaterThanOrEqual(52);
    }
    } finally {await school.close();}
  });
}
