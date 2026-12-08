import {devices,expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {localOrigin,performanceProduction} from "../support/target";

test("guardian overlays retain caller tab and restore the exact protected route",async({browser})=>{
  test.setTimeout(180_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("guardian-de","guardian");
    const context=await browser.newContext({...devices["iPhone 13"],viewport:{width:393,height:852},baseURL:localOrigin});
    try{
      await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      for(const [route,owner] of [["children","Kinder"],["calendar","Kalender"],["more","Einstellungen"]]){
        const page=await context.newPage();
        try{
          const caller="/de/school/"+route;
          console.log("Overlay caller",caller);
          await page.goto(caller,{timeout:30000});
          const nav=page.locator(".school-nav [aria-current=page]");
          await expect(nav).toHaveCount(1);
          await expect(nav).toHaveAccessibleName(owner);
          for(const [selector,path] of [[".account-profile-action","/de/account/profile"],[".notice-link","/de/school/more/notifications"]]){
            const link=page.locator(".school-header "+selector);
            const href=await link.getAttribute("href");
            expect(new URL(href!,localOrigin).searchParams.get("returnTo")).toBe(caller);
            console.log("Overlay open",caller,path);
            await link.click({timeout:15000});
            await expect(page).toHaveURL(url=>url.pathname===path,{timeout:performanceProduction?5000:20000});
            await expect(nav).toHaveCount(1);
            // Settings mobile label is abbreviated; accessible name is authoritative.
            await expect(nav).toHaveAccessibleName(owner);
            console.log("Overlay reload",path);
            await page.reload({timeout:30000});
            await expect(page.locator(".school-shell")).toHaveAttribute("data-platform","ios");
            await expect(nav).toHaveAccessibleName(owner);
            const back=page.locator(".school-header-context .more-back-link:visible, .school-content > .more-back-link:visible, .shell-context-back .more-back-link:visible");
            await expect(back).toHaveCount(1);
            await expect(back).toHaveAttribute("href",caller);
            await back.click({timeout:15000});
            await expect(page).toHaveURL(url=>url.pathname===caller,{timeout:performanceProduction?5000:20000});
            await expect(nav).toHaveAccessibleName(owner);
          }
        }finally{await page.close();}
      }
    }finally{await context.close();}
  }finally{await school.close();}
});
