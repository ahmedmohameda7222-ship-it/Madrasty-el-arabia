import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";

for(const scenario of [
  {actor:"admin",persona:"admin",locale:"ar",width:390},
  {actor:"guardian-de",persona:"guardian",locale:"de",width:320},
] as const){
  test(scenario.locale+" mobile inbox keeps search, filters and empty state within reach",async({page,context})=>{
    const school=schoolFixtures();
    try{
      await school.seed();
      const token=await school.bearer(scenario.actor,scenario.persona);
      await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
      await page.setViewportSize({width:scenario.width,height:844});
      await page.goto("/"+scenario.locale+"/school/messages");
      const form=page.locator(".school-content form").filter({has:page.locator('input[type="search"]')}).first();
      const input=form.locator('input[type="search"]');
      const submit=form.locator('button[type="submit"]');
      await expect(input).toBeVisible();
      await expect(input).toBeEnabled();
      await expect(page.locator(".school-content [data-async-state=empty], .school-content .group-list").last()).toBeVisible({timeout:25000});
      await expect(submit).toHaveCount(0);
      const query="QA-search-inbox";
      const searched=page.waitForResponse(r=>r.url().includes("/api/v1/threads?")&&new URL(r.url()).searchParams.get("q")===query&&r.request().method()==="GET");
      await input.fill(query);
      expect((await searched).ok()).toBe(true);
      await expect.poll(()=>new URL(page.url()).searchParams.get("q")).toBe(query);
      const cleared=page.waitForResponse(r=>r.url().includes("/api/v1/threads?")&&!new URL(r.url()).searchParams.has("q")&&r.request().method()==="GET");
      await input.fill("");
      expect((await cleared).ok()).toBe(true);
      await expect.poll(()=>new URL(page.url()).searchParams.has("q")).toBe(false);
      const filterLabel=scenario.locale==="ar"?"تصفية المحادثات":"Unterhaltungen filtern";
      const filterMenu=page.getByRole("button",{name:filterLabel,exact:true});
      const menu=page.getByRole("group",{name:filterLabel,exact:true});
      await expect(filterMenu).toBeVisible();
      await filterMenu.click();
      const refresh=page.waitForResponse(r=>r.url().includes("/api/v1/threads?")&&r.request().method()==="GET");
      await menu.getByRole("button",{name:scenario.locale==="ar"?"تحديث":"Aktualisieren",exact:true}).click();
      expect((await refresh).ok()).toBe(true);
      await expect(menu).toHaveCount(0);
      await filterMenu.click();
      const menuFilters=menu.locator("button[aria-pressed]");
      await expect(menuFilters).toHaveCount(scenario.persona==="admin"?3:2);
      await expect(menu.locator('button[aria-pressed]:visible')).toHaveCount(scenario.persona==="admin"?3:2);
      const visuals=await menu.evaluate(el=>{
        const active=el.querySelector('button[aria-pressed="true"]');
        const inactive=el.querySelector('button[aria-pressed="false"]');
        if(!active||!inactive)throw new Error("missing real filter choices");
        const style=(node:Element)=>{const cs=getComputedStyle(node);return [cs.backgroundColor,cs.color,cs.fontWeight,cs.boxShadow,cs.outlineWidth];};
        return {active:style(active),inactive:style(inactive)};
      });
      expect(visuals.active,"selected filter requires a visible distinction").not.toEqual(visuals.inactive);
      const filterBounds=await menu.evaluate(el=>Array.from(el.querySelectorAll("button[aria-pressed]")).map(button=>{
        const outer=el.getBoundingClientRect(),bounds=button.getBoundingClientRect();
        return {inside:bounds.left>=outer.left-1&&bounds.right<=outer.right+1,height:bounds.height};
      }));
      for(const bounds of filterBounds){expect(bounds.inside).toBe(true);expect(bounds.height).toBeGreaterThanOrEqual(44);}
      const unread=page.waitForResponse(r=>r.url().includes("/api/v1/threads?")&&new URL(r.url()).searchParams.get("unread")==="true"&&r.request().method()==="GET");
      await menu.getByRole("button",{name:scenario.locale==="ar"?"غير مقروءة":"Ungelesen",exact:true}).click();
      expect((await unread).ok()).toBe(true);
      await expect(menu).toHaveCount(0);
      const status=page.locator(".inbox-panel [data-async-state='empty'], .inbox-panel [data-async-state='filtered-empty'], .inbox-panel ul.group-list").last();
      await expect(status).toBeVisible({timeout:25000});
      const placement=await status.boundingBox();
      expect(placement!.y,"first result/empty state must appear high on mobile").toBeLessThanOrEqual(450);
      const bodyOverflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
      expect(bodyOverflow).toBeLessThanOrEqual(1);
      await filterMenu.click();
      const archive=menu.getByRole("button",{name:scenario.locale==="ar"?/^الأرشيف/:/^Archiviert/});
      if(scenario.persona==="guardian"){
        await expect(archive).toHaveCount(0);await page.keyboard.press("Escape");
      }else{
        await expect(archive).toBeVisible();await archive.click();await expect(page.locator(".inbox-panel")).toBeVisible();
      }
      await expect(page.getByRole("link",{name:scenario.locale==="ar"?"رسالة جديدة":"Neue Nachricht",exact:true})).toBeVisible();
      await expect(page.locator(".inbox-mobile-shortcuts")).toHaveCount(0);
      await expect(status).toBeVisible({timeout:25000});
      mkdirSync("qa-artifacts/ui-after",{recursive:true});
      await page.screenshot({path:"qa-artifacts/ui-after/UIX10-"+scenario.persona+"-"+scenario.locale+"-messages-"+scenario.width+"-inbox.png",animations:"disabled"});
    }finally{await school.close()}
  });
}

test("communication entry links remain inside their touch targets at 320px",async({page,context})=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.setViewportSize({width:320,height:844});
    await page.goto("/de/school/messages");
    async function checkTarget(link:ReturnType<typeof page.getByRole>,name:string){
      await expect(link).toBeVisible();
      const bounds=await link.evaluate(el=>{
        const box=el.getBoundingClientRect();
        const range=document.createRange();
        range.selectNodeContents(el);
        const content=range.getBoundingClientRect();
        return {textLeft:content.left,textRight:content.right,left:box.left,right:box.right,width:box.width,height:box.height};
      });
      expect(bounds.textLeft,name+" starts inside target").toBeGreaterThanOrEqual(bounds.left-1);
      expect(bounds.textRight,name+" ends inside target").toBeLessThanOrEqual(bounds.right+1);
      expect(bounds.width).toBeGreaterThanOrEqual(44);
      expect(bounds.height).toBeGreaterThanOrEqual(44);
    }
    await checkTarget(page.getByRole("link",{name:/^(Neue Nachricht|Unterhaltung beginnen)$/}),"Neue Nachricht");
    const nav=page.locator("nav.school-nav");
    await checkTarget(nav.getByRole("link",{name:"Kalender",exact:true}),"Kalender");
    await nav.getByRole("link",{name:"Start",exact:true}).click();
    const updates=page.locator(".home-updates").getByRole("link",{name:"Alle ansehen"});
    await checkTarget(updates,"Aktuelles");
    await updates.click();
    await expect(page).toHaveURL(/\/de\/school\/more\/updates/);
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
    expect(overflow,"expanded links do not create page overflow").toBeLessThanOrEqual(1);
  }finally{await school.close();}
});

// The approved compact inbox has one persistent, accessible new-message icon.
// Filtered emptiness offers clear filters, not a second start-conversation CTA.
test("confirmed empty inbox has a working start-conversation action",async({page,context})=>{
  const school=schoolFixtures();
  let isolated=false;
  try{
    await school.seed();
    expect(await school.references(school.collisionRun)).toEqual({});
    await school.seed(school.collisionRun);
    isolated=true;
    const token=await school.bearer("guardian-de","guardian",school.collisionRun);
    await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
    await page.setViewportSize({width:320,height:844});
    await page.goto("/de/school/messages");
    const action=page.getByRole("link",{name:"Neue Nachricht",exact:true});
    await expect(page.locator(".inbox-panel [data-async-state='empty']")).toBeVisible({timeout:30000});
    await expect(action).toHaveCount(1);
    await expect(action).toBeVisible();
    await expect(action).toHaveClass(/comms-compose-action/);
    await expect(page.locator("[data-inbox-start-conversation]")).toHaveCount(0);
    await expect(action).toHaveAttribute("href","/de/directory");
    expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const search=page.locator('.inbox-search input[type="search"]');
    await search.fill("QA unmatched contact");
    await expect(page.locator(".inbox-panel [data-async-state='filtered-empty']")).toBeVisible({timeout:30000});
    await expect(action).toBeVisible();
    await expect(page.locator("[data-inbox-start-conversation]")).toHaveCount(0);
    await search.fill("");
    await expect(page.locator(".inbox-panel [data-async-state='empty']")).toBeVisible({timeout:30000});
    await expect(action).toHaveCount(1);
    await expect(action).toBeVisible({timeout:30000});
    await action.click();
    await expect(page).toHaveURL(/\/de\/directory(?:\?.*)?$/);
    // The isolated parent has no class assignment; the canonical school office
    // is still an authorized recipient. Navigation alone must not create a thread.
    const office=page.locator(".comms-office-group").getByRole("button",{name:"Schulverwaltung",exact:true});
    await expect(office).toBeVisible({timeout:30000});
    await expect(office).toBeEnabled();
  }finally{
    try{await page.close();if(isolated)expect(await school.purgeUnused(school.collisionRun)).toBe(12);}
    finally{await school.close();}
  }
});
