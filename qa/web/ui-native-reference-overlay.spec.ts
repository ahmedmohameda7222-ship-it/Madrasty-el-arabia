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
      for(const [route,owner] of [["children","Kinder"],["calendar","Kalender"],["home","Start"]]){
        const page=await context.newPage();
        try{
          const callerPath="/de/school/"+route;
          console.log("Overlay caller",callerPath);
          await page.goto(callerPath,{timeout:30000});
          if(route==="children"){
            await expect(page.locator('.guardian-child-panel[data-children-state="ready"]')).toBeVisible();
            await expect(page).toHaveURL(url=>url.pathname===callerPath&&!!url.searchParams.get("child"));
          }
          const callerUrl=new URL(page.url());
          const caller=callerUrl.pathname+callerUrl.search;
          const nav=page.locator(".school-nav [aria-current=page]");
          await expect(nav).toHaveCount(1);
          await expect(nav).toHaveAccessibleName(owner);
          for(const [selector,path] of [['dialog.account-actions[open] a[href*="/account/profile"]',"/de/account/profile"],[".notice-link","/de/school/more/notifications"]]){
            const header=page.locator(".school-shell > .school-header");
            if(path==="/de/account/profile"){
              const profile=header.getByRole("button",{name:"Profil",exact:true});
              await expect(profile).toBeEnabled();
              await profile.click();
            }
            const link=header.locator(selector);
            const href=await link.getAttribute("href");
            expect(new URL(href!,localOrigin).searchParams.get("returnTo")).toBe(caller);
            console.log("Overlay open",caller,path);
            await link.click({timeout:15000});
            await expect(page).toHaveURL(url=>url.pathname===path,{timeout:performanceProduction?5000:20000});
            async function assertCallerChrome(){
              // Profile is standalone; notifications launched from a tab
              // retain the tab and its active selection (frozen WR-041).
              const fromTab=path==="/de/school/more/notifications";
              await expect(page.locator(".school-shell")).toHaveAttribute("data-tabs-visible",String(fromTab));
              if(fromTab)await expect(nav).toHaveAccessibleName(owner);
              else await expect(nav).toHaveCount(0);
            }
            await assertCallerChrome();
            console.log("Overlay reload",path);
            await page.reload({timeout:30000});
            await expect(page.locator(".school-shell")).toHaveAttribute("data-platform","ios");
            await assertCallerChrome();
            const back=page.locator(".school-header-context .more-back-link:visible, .school-content > .more-back-link:visible, .shell-context-back .more-back-link:visible");
            await expect(back).toHaveCount(1);
            await expect(back).toHaveAttribute("href",caller);
            await back.click({timeout:15000});
            await expect(page).toHaveURL(url=>url.pathname+url.search===caller,{timeout:performanceProduction?5000:20000});
            await expect(nav).toHaveAccessibleName(owner);
          }
        }finally{await page.close();}
      }
    }finally{await context.close();}
  }finally{await school.close();}
});
