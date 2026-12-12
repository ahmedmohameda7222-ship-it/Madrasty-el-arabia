import {mkdir} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_ACCOUNT_SECURITY_MODE_ADAPTER??"android";
const browser=browserOptionsFor(adapter);
test.use({...browser,viewport:adapter==="web"?{width:1280,height:720}:{width:320,height:480},serviceWorkers:"block"});

test("UI-T03-10 actual Admin password Security has one standalone Back and returns to the localized authorized caller",async({page,context,browserName})=>{
  test.setTimeout(90_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures(),changes:string[]=[];
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,
      url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    page.on("request",request=>{
      const url=new URL(request.url());
      if(url.origin===localOrigin&&/^\/api\/v1\/(auth|account)(?:\/|$)/.test(url.pathname)&&
        !["GET","HEAD","OPTIONS"].includes(request.method()))changes.push(request.method()+" "+url.pathname);
    });
    const activate=async(control:ReturnType<typeof page.getByRole>)=>{
      if(adapter==="web")await control.click();else await control.tap();
    };
    const shell=page.locator(".school-shell"),schoolNav=page.locator("nav.school-nav");
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    for(const trial of [
      {locale:"de",dir:"ltr",profile:"Profil",password:"Passwort ändern",back:"Zurück"},
      {locale:"ar",dir:"rtl",profile:"الملف الشخصي",password:"تغيير كلمة السر",back:"عودة"},
    ] as const){
      const home=`/${trial.locale}/school/home`,profile=`/${trial.locale}/account/profile`,
        security=`/${trial.locale}/account/security`;
      await page.goto(home);
      await expect(page.locator("html")).toHaveAttribute("lang",trial.locale);
      await expect(page.locator("html")).toHaveAttribute("dir",trial.dir);
      await expect(shell).toHaveAttribute("data-platform",adapter);
      await expect(shell).toHaveAttribute("data-persona","admin");
      await expect(schoolNav).toBeVisible();
      const opener=page.locator(".school-header").getByRole("button",{name:trial.profile,exact:true});
      await expect(opener).toBeEnabled();
      await activate(opener);
      const account=page.getByRole("dialog",{name:trial.profile,exact:true});
      const own=account.getByRole("link",{name:trial.profile,exact:true});
      await expect(account).toBeVisible();
      await activate(own);
      await expect(page).toHaveURL(url=>url.pathname===profile&&url.searchParams.get("returnTo")===home);
      await expect(shell).toHaveAttribute("data-screen-mode","account");
      await expect(schoolNav).toHaveCount(0);
      await expect(page.getByRole("heading",{level:1,name:trial.profile,exact:true})).toBeVisible();

      await activate(page.getByRole("link",{name:trial.password,exact:true}));
      await expect(page).toHaveURL(url=>url.pathname===security&&url.searchParams.get("action")==="password"&&
        url.searchParams.get("returnTo")===home);
      await expect(schoolNav).toHaveCount(0);
      await expect(page.getByRole("heading",{level:1})).toHaveCount(1);
      await expect(page.getByRole("heading",{level:1,name:trial.password,exact:true})).toBeVisible();
      const frame=page.locator("main.public-page"),heading=frame.locator(".security-task-header");
      const back=heading.getByRole("link",{name:trial.back,exact:true});
      await expect(back).toHaveCount(1);
      await expect(back).toBeVisible();
      await expect(frame.locator('input[type="password"]')).toHaveCount(3);
      await expect(frame.locator("input[name=email], input[autocomplete=one-time-code]")).toHaveCount(0);
      await expect(frame.getByRole("button",{name:trial.password,exact:true})).toHaveCount(1);
      for(const field of ["currentPassword","newPassword","confirmPassword"]){
        const password=frame.locator(`input[name="${field}"]`);
        await expect(password).toHaveValue("");
        await password.scrollIntoViewIfNeeded();
        await activate(password);
        await expect(password).toBeFocused();
        await expect(password).toBeInViewport();
      }
      expect(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth)).toBeLessThanOrEqual(1);
      // Crop only the standalone title/back, keeping account identity and inputs out of evidence.
      await heading.screenshot({path:`qa-artifacts/ui-after/account-security-mode-${adapter}-${trial.locale}.png`,animations:"disabled",timeout:8000});
      await activate(back);
      await expect(page).toHaveURL(url=>url.pathname===profile&&url.searchParams.get("returnTo")===home);
      await expect(schoolNav).toHaveCount(0);
      const profileBack=page.locator(".school-header a.more-back-link:visible, #school-content a.more-back-link:visible");
      await expect(profileBack).toHaveCount(1);
      await activate(profileBack);
      await expect(page).toHaveURL(new URL(home,localOrigin).href);
      await expect(shell).toHaveAttribute("data-persona","admin");
      await expect(schoolNav).toBeVisible();
    }
  }finally{
    try{expect(changes,"no account or credential mutation on this read-only route").toEqual([]);}
    finally{await school.close();}
  }
});
