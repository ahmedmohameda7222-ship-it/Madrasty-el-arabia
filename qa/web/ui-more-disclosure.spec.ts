import {mkdirSync} from "node:fs";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {localOrigin} from "../support/target";

for(const scenario of [
  {actor:"admin",persona:"admin",locale:"ar",width:390},
  {actor:"guardian-de",persona:"guardian",locale:"de",width:320},
  {actor:"teacher",persona:"teacher",locale:"de",width:390},
  {actor:"teacher",persona:"teacher",locale:"ar",width:390},
  {actor:"admin",persona:"admin",locale:"de",width:1280},
] as const){
  test(scenario.persona+" "+scenario.locale+" More links are visible without disclosure at "+scenario.width,async({page,context})=>{
    const school=schoolFixtures();
    try {
      await school.seed();
      const token=await school.bearer(scenario.actor,scenario.persona);
      await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
      await page.setViewportSize({width:scenario.width,height:844});
      await page.goto("/"+scenario.locale+"/school/more");
      if(scenario.persona==="guardian"){
        // Isolated development server may still compile the redirected route after the first document.
        await expect(page.getByRole("heading",{name:"Profil & Einstellungen",exact:true})).toBeVisible({timeout:30_000});
        await expect(page).toHaveURL(url=>url.pathname==="/de/account/profile");
        await expect(page.locator("section.more-group")).toHaveCount(0);
        await expect(page.getByRole("combobox",{name:"App-Sprache",exact:true})).toBeVisible();
        await expect(page.getByLabel("Sprache für Schulmitteilungen",{exact:true})).toHaveCount(0);
        await expect(page.getByLabel("Darstellung",{exact:true})).toBeVisible();
        await expect(page.getByRole("heading",{name:"Gerätebenachrichtigungen",exact:true})).toBeVisible();
        expect(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBeLessThanOrEqual(1);
        mkdirSync("qa-artifacts/ui-after",{recursive:true});
        await page.screenshot({path:"qa-artifacts/ui-after/UIX14-guardian-de-settings-320.png",animations:"disabled"});
        return;
      }
      const groups=page.locator("section.more-group");
      await expect(groups.first()).toBeVisible({timeout:30_000});
      await expect(page.locator(".more-index summary")).toHaveCount(0);
      if(scenario.persona==="teacher"){
        const teaching=groups.filter({has:page.getByRole("heading",{name:scenario.locale==="ar"?"التدريس":"Unterricht",exact:true})});
        await expect(teaching.locator("a.more-row")).toHaveCount(4);
        for(const target of ["unterricht","homework","exams","evaluations"])await expect(teaching.locator(`a[href="/${scenario.locale}/school/more/${target}"]`)).toHaveCount(1);
        for(const retired of ["reports","grading","academics","curriculum"])await expect(page.locator(`a[href="/${scenario.locale}/school/more/${retired}"]`)).toHaveCount(0);
      }
      if(scenario.persona==="admin"){
        const targets=await groups.locator("a.more-row").evaluateAll(links=>links.map(link=>new URL((link as HTMLAnchorElement).href).pathname.split("/").at(-1)));
        expect(targets).toEqual(["classes","assignments","timetable","calendar","finance-reports"]);
        await expect(groups.getByRole("heading",{level:2})).toHaveCount(0);
      }
      for(const group of await groups.all()){
        if(scenario.persona==="teacher")await expect(group.getByRole("heading",{level:2})).toBeVisible();
        for(const link of await group.locator("a.more-row").all())await expect(link).toBeVisible();
      }
      const rows=groups.first().locator(".more-rows");
      await page.emulateMedia({reducedMotion:"reduce"});
      expect(await rows.evaluate(el=>getComputedStyle(el).animationName)).toBe("none");
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
      expect(overflow).toBeLessThanOrEqual(1);
      mkdirSync("qa-artifacts/ui-after",{recursive:true});
      await page.screenshot({path:"qa-artifacts/ui-after/UIX14-"+scenario.persona+"-"+scenario.locale+"-more-"+scenario.width+"-disclosure-reduced.png",animations:"disabled"});
    } finally {await school.close();}
  });
}
