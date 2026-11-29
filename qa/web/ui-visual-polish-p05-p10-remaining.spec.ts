import { expect,test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { schoolFixtures } from "../fixtures/school";
import { localOrigin } from "../support/target";
import { stopReviewSummary } from "../../packages/contracts/src/finance/stops";

for(const locale of ["de","ar"] as const){
  test("P05 legacy invitation handoff preserves valid scope and renders family workspace "+locale,async({page,context,browser})=>{
    const school=schoolFixtures(),folder="qa-artifacts/visual-polish/P05/invitation-handoff/"+browser.browserType().name()+"/"+locale;
    mkdirSync(folder,{recursive:true});
    try{
      await school.seed();
      const token=await school.bearer("admin","admin");
      await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
      const base="/"+locale;
      const batchId=randomUUID(),invite=randomUUID();
      // These deliberately synthetic UUIDs test route parsing, not an actual invite record.
      for(const row of [
        {query:"?batchId="+batchId+"&invite="+invite,expected:{batchId,invite}},
        {query:"?batchId=invalid&invite="+invite+"&unrelated=ignored",expected:{invite}},
        {query:"?batchId=invalid&invite=invalid",expected:{}},
      ]){
        const redirect=await context.request.get(localOrigin+base+"/staff/invitations"+row.query,{maxRedirects:0});
        expect(redirect.status()).toBe(307);
        const destination=new URL(redirect.headers().location!,localOrigin);
        expect(destination.pathname).toBe(base+"/school/students");
        expect(Object.fromEntries(destination.searchParams)).toEqual(row.expected);
      }
      await page.setViewportSize({width:320,height:844});
      await page.emulateMedia({colorScheme:locale==="ar"?"dark":"light",reducedMotion:"reduce"});
      expect((await page.goto(base+"/staff/invitations"))?.status()).toBe(200);
      await expect(page).toHaveURL(localOrigin+base+"/school/students");
      await expect(page.getByRole("heading",{level:1,name:locale==="ar"?"الطلاب والأسر":"Schüler und Familien",exact:true})).toBeVisible();
      await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
      for(const font of ["100%","200%"]){
        await page.evaluate(value=>{document.documentElement.style.fontSize=value;},font);
        expect(await page.locator(".school-content").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        await page.screenshot({path:folder+"/family-workspace-"+font.replace("%","")+".png"});
      }
    }finally{await school.close();}
  });

  test("P10 stop review status filter and protected list presentation "+locale,async({page,context,browser})=>{
    const school=schoolFixtures(),folder="qa-artifacts/visual-polish/P10/stop-reviews/"+browser.browserType().name()+"/"+locale;
    mkdirSync(folder,{recursive:true});
    try{
      await school.seed();
      const token=await school.bearer("finance","admin");
      await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
      await page.setViewportSize({width:320,height:844});
      await page.emulateMedia({colorScheme:locale==="ar"?"dark":"light",reducedMotion:"reduce"});
      const route="/"+locale+"/school/more/stop-reviews",api="/api/v1/finance/stop-reviews";
      const waitFor=(state:string)=>page.waitForResponse(response=>{
        const url=new URL(response.url());return url.pathname===api&&(url.searchParams.get("status")??"")===state&&response.request().method()==="GET";
      });
      const first=waitFor("open");
      expect((await page.goto(route))?.status()).toBe(200);
      const heading=locale==="ar"?"تسويات وقف القيد":"Gebühren bei Teilnahmepausen";
      await expect(page.getByRole("heading",{level:1,name:heading,exact:true})).toBeVisible();
      const workspace=page.locator("main section.auth-form").filter({has:page.getByRole("heading",{level:1,name:heading,exact:true})});
      const filter=workspace.locator("select");
      await expect(filter).toHaveValue("open");
      expect(await filter.locator("option").evaluateAll(nodes=>nodes.map(node=>(node as HTMLOptionElement).value))).toEqual(["","open","waived","retained"]);
      async function verify(response:Awaited<ReturnType<typeof first>>,state:string){
        expect(response.status()).toBe(200);
        const items=stopReviewSummary.array().parse((await response.json()).data);
        const rows=workspace.locator("a.group-row");
        await expect(rows).toHaveCount(items.length);
        if(items.length===0)await expect(workspace.locator('[data-async-state="empty"]')).toBeVisible();
        else for(const [index,item] of items.entries()){
          await expect(rows.nth(index)).toHaveAttribute("href",route+"?review="+item.id);
          await expect(rows.nth(index).locator("bdi").first()).toHaveText(item.studentName);
          await expect(rows.nth(index).locator("bdi").last()).toHaveText(item.invoiceNumber);
        }
        console.log("P10 stop review observed state",JSON.stringify({locale,state,count:items.length}));
      }
      await verify(await first,"open");
      for(const font of ["100%","200%"]){
        await page.evaluate(value=>{document.documentElement.style.fontSize=value;},font);
        const box=await filter.boundingBox();
        expect.soft(box!.height).toBeGreaterThanOrEqual(44);
        expect.soft(await page.locator(".school-content").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        await page.screenshot({path:folder+"/open-"+font.replace("%","")+".png"});
      }
      for(const state of ["waived","retained",""]){
        const pending=waitFor(state);
        await filter.selectOption(state);
        await verify(await pending,state);
      }
      const guardian=await school.bearer("guardian-de","guardian");
      const denied=await browser.newContext({viewport:{width:320,height:844},colorScheme:locale==="ar"?"dark":"light"});
      try{
        await denied.addCookies([{name:"madrasty-session",value:guardian,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
        const reply=await denied.request.get(localOrigin+api,{headers:{"X-School-Persona":"guardian"}});
        expect(reply.status()).toBe(403);
        const screen=await denied.newPage();
        expect([200,404]).toContain((await screen.goto(localOrigin+route))?.status());
        await expect(screen.locator("[data-generic-not-found]")).toBeVisible();
        await expect(screen.getByRole("heading",{level:1,name:heading,exact:true})).toHaveCount(0);
        await expect(screen.locator('meta[name="robots"][content~="noindex"]')).not.toHaveCount(0);
        await screen.screenshot({path:folder+"/restricted.png"});
      }finally{await denied.close();}
    }finally{await school.close();}
  });
}
