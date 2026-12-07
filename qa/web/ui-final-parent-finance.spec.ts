import {devices,expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {localOrigin} from "../support/target";

test("guardian settings opens the single two-tab finance workspace",async({browser})=>{
  test.setTimeout(180_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("guardian-de","guardian");
    const context=await browser.newContext({...devices["iPhone 13"],baseURL:localOrigin,locale:"de-DE"});
    try{
      await context.addCookies([{name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"}]);
      const page=await context.newPage();
      await page.goto("/de/school/more");
      const entry=page.getByRole("link",{name:"Finanzen",exact:true});
      await expect(entry).toHaveCount(1);
      await entry.click();
      await expect(page.getByRole("heading",{name:"Finanzen",exact:true})).toBeVisible();
      const tabs=page.getByRole("navigation",{name:"Finanzen",exact:true});
      await expect(tabs.getByRole("link")).toHaveCount(2);
      await tabs.getByRole("link",{name:"Rechnungen",exact:true}).click();
      await expect(page).toHaveURL(/\/more\/invoices(?:\?|$)/);
      await expect(tabs.getByRole("link",{name:"Rechnungen",exact:true})).toHaveAttribute("aria-current","page");
      await tabs.getByRole("link",{name:"Übersicht",exact:true}).click();
      await expect(page).toHaveURL(/\/more\/finance-reports(?:\?|$)/);
    }finally{await context.close();}
  }finally{await school.dispose();}
});
