import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {fixtureEmail,localOrigin,performanceProduction} from "../support/target";

for(const scenario of [{principal:"guardian-de",persona:"guardian"},{principal:"teacher",persona:"teacher"}] as const){
  test("production HTTPS sign-in creates secure browser session for "+scenario.persona,async({page,context})=>{
    test.setTimeout(90_000);
    // This spec must never be treated as evidence from the HTTP dev stack.
    expect(performanceProduction).toBe(true);
    expect(localOrigin).toBe("https://127.0.0.1:4301");
    const school=schoolFixtures();
    try{
      await school.seed();
      await page.goto("/de/account/sign-in");
      expect(await page.evaluate(()=>window.isSecureContext&&location.protocol==="https:")).toBe(true);
      await page.locator('input[name="email"]').fill(fixtureEmail(school.run,scenario.principal));
      await page.locator('input[name="password"]').fill(school.password);
      const signedIn=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/auth/sign-in"&&response.request().method()==="POST");
      await page.locator("form button[type=submit],form button:not([type])").first().click();
      expect((await signedIn).status()).toBe(200);
      await expect(page).toHaveURL(/\/de\/school\/home$/,{timeout:30_000});
      await expect(page.locator(".school-nav")).toBeVisible();
      const cookies=(await context.cookies(localOrigin)).map(({name,secure,httpOnly,path})=>({name,secure,httpOnly,path}));
      for(const name of ["session","refresh","csrf","logout"]){
        expect(cookies.find(cookie=>cookie.name==="__Host-madrasty-"+name)).toEqual({name:"__Host-madrasty-"+name,secure:true,httpOnly:name!=="csrf",path:"/"});
      }
      expect(cookies.some(cookie=>cookie.name==="madrasty-session")).toBe(false);
      const session=await page.evaluate(async()=>{
        const response=await fetch("/api/v1/auth/session",{cache:"no-store"});
        const body=await response.json();
        return {status:response.status,persona:body.data?.activePersona};
      });
      expect(session).toEqual({status:200,persona:scenario.persona});
      await page.reload();
      await expect(page.locator(".school-nav")).toBeVisible();
      await expect(page).toHaveURL(/\/de\/school\/home$/);
    }finally{await school.close();}
  });
}
