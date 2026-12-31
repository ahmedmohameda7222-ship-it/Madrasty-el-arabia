import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";

for(const width of [768,1024,1280,1366]){
  test("admin student and family directory is balanced at "+width+"px rather than occupying half a desktop grid",async({page,context})=>{
    const school=schoolFixtures();
    try {
      await school.seed();
      const token=await school.bearer("admin","admin");
      await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
      await page.setViewportSize({width,height:900});
      await page.goto("/ar/school/students");
      const panel=page.locator(".school-content > .family-workspace");
      await expect(panel).toHaveCount(1);
      await expect(panel).toBeVisible({timeout:30000});
      await expect(panel.getByRole("searchbox")).toBeVisible();
      const rail=page.locator(".school-nav");
      await expect(rail.locator('a[aria-current="page"]')).toBeVisible();
      const flow=await rail.evaluate(el=>({display:getComputedStyle(el).display,direction:getComputedStyle(el).flexDirection}));
      if(width>=960){expect(flow.display).toBe("flex");expect(flow.direction).toBe("column");}
      else expect(flow.display).toBe("grid");
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBeLessThanOrEqual(1);
      await expect(panel.locator(".family-directory-list .family-list, .family-directory-list [data-async-state='empty']").first()).toBeVisible({timeout:30000});
      const measured=await panel.evaluate(el=>{
        const card=el.getBoundingClientRect();
        const content=document.querySelector(".school-content")!.getBoundingClientRect();
        return {width:card.width,leftGap:card.left-content.left,rightGap:content.right-card.right};
      });
      expect(measured.width,"single-list card must not be half-width").toBeGreaterThanOrEqual(Math.min(600,width-110));
      expect(measured.width,"directory must remain within its 52rem reading rail").toBeLessThanOrEqual(832);
      expect(Math.abs(measured.leftGap-measured.rightGap),"one card must be centered").toBeLessThanOrEqual(36);
      mkdirSync("qa-artifacts/ui-after",{recursive:true});
      await page.screenshot({path:"qa-artifacts/ui-after/UIX11-admin-ar-students-"+width+"-ready.png",animations:"disabled"});
    }finally{await school.close();}
  });
}

test("German class-year selector stays a readable centered form on 1280px desktop",async({page,context})=>{
  const school=schoolFixtures();
  try {
    await school.seed();
    const token=await school.bearer("admin","admin");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.setViewportSize({width:1280,height:900});
    await page.goto("/de/school/more/classes");
    const panel=page.locator(".school-content > section.auth-card").first();
    await expect(panel.locator("select")).toBeVisible({timeout:30000});
    const box=await panel.evaluate(el=>{
      const r=el.getBoundingClientRect(),m=document.querySelector(".school-content")!.getBoundingClientRect();
      return {width:r.width,left:r.left-m.left,right:m.right-r.right,scroll:el.scrollWidth-el.clientWidth};
    });
    expect(box.width,"short year selector must not span the entire content rail").toBeLessThanOrEqual(800);
    expect(Math.abs(box.left-box.right)).toBeLessThanOrEqual(36);
    expect(box.scroll).toBeLessThanOrEqual(1);
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/UIX11-admin-de-classes-1280-year-form.png",animations:"disabled"});
  }finally{await school.close();}
});

test("German guardian child details retain a readable desktop measure with the long QA name",async({page,context})=>{
  const school=schoolFixtures();
  try {
    await school.seed();
    const token=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.setViewportSize({width:1280,height:900});
    await page.goto("/de/school/children");
    const panel=page.locator(".school-content > section.auth-card").first();
    await expect(panel.locator("h2 bdi")).toBeVisible({timeout:30000});
    const box=await panel.evaluate(el=>{
      const r=el.getBoundingClientRect(),m=document.querySelector(".school-content")!.getBoundingClientRect();
      return {width:r.width,left:r.left-m.left,right:m.right-r.right,scroll:el.scrollWidth-el.clientWidth};
    });
    expect(box.width,"child detail reading measure").toBeLessThanOrEqual(900);
    expect(Math.abs(box.left-box.right)).toBeLessThanOrEqual(36);
    expect(box.scroll).toBeLessThanOrEqual(1);
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/UIX11-guardian-de-children-1280-ready.png",animations:"disabled"});
  }finally{await school.close();}
});

test("selected-child guardian home retains the full desktop rail and permits switching children",async({page,context})=>{
  const school=schoolFixtures();
  try {
    await school.seed();
    const token=await school.bearer("guardian-ar","guardian");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.setViewportSize({width:1280,height:900});
    await page.goto("/ar/school/home");
    const cards=page.locator('.role-hero[data-persona="guardian"]');
    await expect(cards).toHaveCount(1,{timeout:30000});
    for(const card of await cards.all()){
      await expect(card.locator(":scope > div > h2")).toBeVisible();
      const box=await card.evaluate(el=>{const r=el.getBoundingClientRect();return {width:r.width,scroll:el.scrollWidth-el.clientWidth};});
      expect(box.width,"selected child card retains the desktop reading rail").toBeGreaterThanOrEqual(700);
      expect(box.scroll).toBeLessThanOrEqual(1);
    }
    const childTrigger=cards.locator(".guardian-child-trigger");
    const before=await childTrigger.locator("bdi").innerText();
    await childTrigger.click();
    await cards.locator(".guardian-child-choice").filter({hasNotText:before}).first().click();
    await expect(childTrigger.locator("bdi")).not.toHaveText(before);
    await expect(cards).toHaveCount(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBeLessThanOrEqual(1);
    await expect(page.locator(".school-content dialog.scope-sheet")).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("dir","rtl");
  }finally{await school.close();}
});
