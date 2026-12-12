import { mkdir,writeFile } from "node:fs/promises";
import { expect,test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { ensureReferenceSchool } from "../fixtures/native-reference";
import { localOrigin,performanceProduction } from "../support/target";
import { browserOptionsFor } from "../support/editor-platform";

const adapter=process.env.QA_V3_RESELECT_ADAPTER??"web";
const base=browserOptionsFor(adapter);
test.use({...base,viewport:adapter==="web"?{width:1280,height:720}:base.viewport,serviceWorkers:"block"});

test("UI-T04-04 reselecting the real clean Kinder root scrolls to top without replacing its caller",async({page,context})=>{
  test.setTimeout(75_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    await ensureReferenceSchool(school);
    const token=await school.bearer("guardian-de","guardian");
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    await page.goto("/de/school/children",{timeout:25_000});
    const shell=page.locator(".school-shell"),main=page.locator("#school-content");
    const active=shell.locator("nav.school-nav").getByRole("link",{name:"Kinder",exact:true});
    const finance=main.getByRole("link",{name:"Finanzen",exact:true});
    await expect(shell).toHaveAttribute("data-platform",adapter);
    await expect(active).toHaveAttribute("aria-current","page");
    await expect(finance).toHaveAttribute("href",/returnChild=[^&]+$/);
    const owner=await finance.getAttribute("href");
    const rect=await main.boundingBox();
    expect(rect).not.toBeNull();
    await page.mouse.move(rect!.x+rect!.width/2,rect!.y+rect!.height/2);
    await page.mouse.wheel(0,320);
    await expect.poll(()=>main.evaluate(el=>el.scrollTop),{timeout:10_000}).toBeGreaterThan(35);
    const topBefore=await main.evaluate(el=>el.scrollTop);
    const url=page.url();
    const beforeHistory=await page.evaluate(()=>{
      Reflect.set(window,"__qaRootReselectSameDocument",true);
      return history.length;
    });
    let documents=0;
    page.on("request",r=>{if(r.resourceType()==="document")documents++;});
    await active.click();
    await expect.poll(()=>main.evaluate(el=>el.scrollTop)).toBeLessThanOrEqual(1);
    await expect(page).toHaveURL(url);
    await expect(active).toHaveAttribute("aria-current","page");
    await expect(finance).toHaveAttribute("href",owner!);
    expect(await page.evaluate(()=>[history.length,Reflect.get(window,"__qaRootReselectSameDocument")])).toEqual([beforeHistory,true]);
    expect(documents).toBe(0);
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/clean-reselect-"+adapter+".png",animations:"disabled"});
    await writeFile("qa-artifacts/ui-manifests/clean-reselect-"+adapter+".json",JSON.stringify({topBefore,topAfter:await main.evaluate(el=>el.scrollTop),documents}));
  }finally{await school.close();}
});
