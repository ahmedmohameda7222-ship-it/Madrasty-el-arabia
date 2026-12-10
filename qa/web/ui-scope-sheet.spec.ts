import {mkdirSync} from "node:fs";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {localOrigin} from "../support/target";

for(const scenario of [
  {actor:"guardian-ar",locale:"ar",route:"home",width:390},
  {actor:"guardian-de",locale:"de",route:"children",width:320},
] as const){
  test(scenario.locale+" native settings sheet preserves modal, focus, repeat-open and reduced motion",async({page,context})=>{
    const school=schoolFixtures();
    try{
      await school.seed();
      const token=await school.bearer(scenario.actor,"guardian");
      await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
      await page.setViewportSize({width:scenario.width,height:844});
      await page.goto("/"+scenario.locale+"/school/"+scenario.route);
      await expect(page.locator(".school-header .account-profile-action")).toBeVisible();
      const gear=page.locator(".school-header .account-settings-action");
      await expect(gear).toBeVisible();
      const bounds=await gear.boundingBox();
      expect(bounds?.width).toBeGreaterThanOrEqual(44);
      expect(bounds?.height).toBeGreaterThanOrEqual(44);
      await gear.click();
      await expect(page).toHaveURL(/\/account\/preferences\?returnTo=/);
      await expect(page.getByRole("heading",{name:scenario.locale==="ar"?"لغة التطبيق":"App-Sprache",exact:true})).toBeVisible();
      await page.locator(".school-header .more-back-link:visible, .school-content .more-back-link:visible").first().click();
      await expect(page).toHaveURL(new RegExp("/school/"+scenario.route+"$"));
      await page.goto("/"+scenario.locale+"/school/more");
      await expect(page.getByRole("heading",{name:scenario.locale==="ar"?"الإعدادات":"Einstellungen",exact:true})).toBeVisible();
      await expect(page.getByRole("heading",{name:scenario.locale==="ar"?"لغة التطبيق":"App-Sprache",exact:true})).toBeVisible();
      // Preserve the actual modal accessibility contract on the public sign-in surface,
      // where the language selector remains available before authentication.
      await context.clearCookies();
      await page.goto("/"+scenario.locale+"/account/sign-in");
      const trigger=page.getByRole("button",{name:scenario.locale==="ar"?"إعدادات التطبيق":"App-Einstellungen",exact:true});
      await expect(trigger).toBeVisible({timeout:30_000});
      const dialog=page.locator("dialog.scope-sheet.app-settings-sheet");
      await expect(dialog).toHaveCount(1);
      await expect(page.locator(".school-content dialog.scope-sheet")).toHaveCount(0);
      await expect(dialog).toBeAttached();
      await expect(dialog).not.toBeVisible();
      for(let attempt=0;attempt<2;attempt++){
        await trigger.click();
        await expect(dialog).toBeVisible();
        expect(await dialog.evaluate((element)=>element.matches(":modal"))).toBe(true);
        const geometry=await dialog.evaluate(element=>{
          const rect=element.getBoundingClientRect();
          const backdrop=getComputedStyle(element,"::backdrop");
          const alpha=Number(backdrop.backgroundColor.match(/[\d.]+\)\s*$/)?.[0]?.replace(")","")??"0");
          return {bottom:rect.bottom,right:rect.right,left:rect.left,alpha,overflow:element.scrollWidth-element.clientWidth};
        });
        expect(Math.abs(geometry.bottom-844),"sheet must be anchored at viewport bottom").toBeLessThanOrEqual(8);
        expect(geometry.right).toBeLessThanOrEqual(scenario.width+1);
        expect(geometry.left).toBeGreaterThanOrEqual(-1);
        expect(geometry.overflow).toBeLessThanOrEqual(1);
        await page.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
        await expect(trigger).toBeFocused();
      }
      await page.emulateMedia({reducedMotion:"reduce"});
      await trigger.click();
      await expect(dialog).toBeVisible();
      const motion=await dialog.evaluate(el=>({animation:getComputedStyle(el).animationName,transition:getComputedStyle(el).transitionDuration}));
      expect(motion.animation,"reduced motion does not force entrance animation").toBe("none");
      const active=dialog.getByRole("button",{name:scenario.locale==="ar"?"العربية":"Deutsch",exact:true});
      await expect(active).toHaveAttribute("aria-pressed","true");
      await page.evaluate(()=>document.documentElement.style.fontSize="200%");
      try{
        await expect.poll(()=>dialog.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        await expect.poll(()=>dialog.locator("h2,h3").evaluateAll(nodes=>Math.max(0,...nodes.map(el=>el.scrollWidth-el.clientWidth)))).toBeLessThanOrEqual(1);
      }finally{
        await page.evaluate(()=>document.documentElement.style.removeProperty("font-size"));
      }
      await active.click();
      await expect(dialog).toBeVisible();
      const close=dialog.getByRole("button",{name:scenario.locale==="ar"?"إغلاق":"Schließen",exact:true});
      await close.click();
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
      mkdirSync("qa-artifacts/ui-after",{recursive:true});
      await trigger.click();
      await page.screenshot({path:"qa-artifacts/ui-after/UIX13-guardian-"+scenario.locale+"-"+scenario.route+"-"+scenario.width+"-sheet-open-reduced.png",animations:"disabled"});
      await expect(dialog).toBeVisible();
      await close.click();
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
      await expect(page.locator("html")).toHaveAttribute("dir",scenario.locale==="ar"?"rtl":"ltr");
      await expect(page).toHaveURL(`/${scenario.locale}/account/sign-in`);
    }finally{await school.close();}
  });
}
