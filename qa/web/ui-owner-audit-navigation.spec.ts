import {mkdirSync} from "node:fs";
import {test,expect} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {localOrigin} from "../support/target";

// Synthetic fixture only; keep reference navigation and test the actual rendered
// shell across width/orientation, not a responsive mock or a screenshot claim.
for(const entry of [{actor:"admin",persona:"admin",locale:"ar"},{actor:"teacher",persona:"teacher",locale:"de"},{actor:"guardian-de",persona:"guardian",locale:"de"}] as const){
 test(`owner audit U08/U09/U33/U34/U37 ${entry.persona} navigation and reflow`,async({page,context})=>{
  test.setTimeout(180000);
  const school=schoolFixtures();
  try{
   await school.seed();
   const token=await school.bearer(entry.actor,entry.persona);
   await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"},{name:"madrasty-ui-locale",value:entry.locale,url:localOrigin}]);
   await page.goto(`/${entry.locale}/school/home`);
   const nav=page.locator(".school-nav");
   const primary=nav.locator('a[aria-current="page"]');
   await expect(primary).toBeVisible({timeout:30000});
   await expect(nav.getByRole("link").first()).toBeVisible();
   mkdirSync("qa-artifacts/ui-after",{recursive:true});
   for(const width of [320,360,390,768,1366]){
    await page.setViewportSize({width,height:width===768?1024:844});
    const result=await nav.evaluate(el=>({
     overflow:document.documentElement.scrollWidth-window.innerWidth,
     rects:Array.from(el.querySelectorAll<HTMLAnchorElement>(":scope > a")).map(a=>{const box=a.getBoundingClientRect();return {width:box.width,height:box.height};}),
     active:el.querySelectorAll('a[aria-current="page"]').length,
     direction:getComputedStyle(el).flexDirection,
    }));
    expect(result.overflow,`${width}px horizontal overflow`).toBeLessThanOrEqual(1);
    expect(result.active).toBe(1);
    expect(result.rects.length).toBeGreaterThanOrEqual(3);
    for(const box of result.rects){expect(box.width,`${width}px nav target width`).toBeGreaterThanOrEqual(44);expect(box.height,`${width}px nav target height`).toBeGreaterThanOrEqual(44);}
    if(width===1366)expect(result.direction).toBe("column");
    await page.screenshot({path:`qa-artifacts/ui-after/owner-nav-${entry.persona}-${entry.locale}-${width}.png`,animations:"disabled"});
   }
   await page.setViewportSize({width:1024,height:768});
   await expect(primary).toBeVisible();
   expect(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBeLessThanOrEqual(1);
   await page.emulateMedia({reducedMotion:"reduce"});
   await primary.focus();
   await page.keyboard.press("Tab");
   const focused=await page.evaluate(()=>{const e=document.activeElement;if(!(e instanceof HTMLElement))return false;return e!==document.body&&e.getBoundingClientRect().width>0;});
   expect(focused).toBe(true);
   const guide=page.locator("[data-home-guide]");
   const hide=entry.locale==="ar"?"إخفاء الدليل":"Anleitung ausblenden";
   const show=entry.locale==="ar"?"عرض دليل البداية":"Erste Schritte anzeigen";
   if(entry.persona==="guardian"){
    await expect(guide).toHaveCount(0);
    await page.reload();
    await expect(guide).toHaveCount(0);
   }else{
    await expect(guide.getByRole("heading")).toBeVisible();
    await expect(guide.locator("ol li")).toHaveCount(3);
    await guide.getByRole("button",{name:hide,exact:true}).click();
    await expect(guide.locator("ol li")).toHaveCount(0);
    await page.reload();
    await expect(guide.getByRole("button",{name:show,exact:true})).toBeVisible();
    await guide.getByRole("button",{name:show,exact:true}).click();
    await expect(guide.locator("ol li")).toHaveCount(3);
   }
  }finally{await school.close();}
 });
}
