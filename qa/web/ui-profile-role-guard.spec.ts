import { mkdir } from "node:fs/promises";
import { expect,test } from "@playwright/test";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";
import { browserOptionsFor } from "../support/editor-platform";
import { localOrigin, performanceProduction } from "../support/target";

const adapter=process.env.QA_V3_PROFILE_ROLE_ADAPTER??"web";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T04-04 actual dual-role Profile hides a dirty cross-role exit and restores it after discard",async({page,context})=>{
  test.setTimeout(75_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("dual-role","guardian");
    const readSession=async()=> (await fixtureApi(school,"/auth/session",{token})).payload.data;
    const claims=await readSession();
    if(claims.activePersona!=="guardian")await fixtureApi(school,"/auth/persona",{
      token,persona:claims.activePersona,method:"POST",body:{persona:"guardian"}
    });
    const initial=await readSession();
    expect(initial.activePersona).toBe("guardian");
    expect([...initial.personas].sort()).toEqual(["guardian","teacher"]);
    const readProfile=async()=> (await fixtureApi(school,"/account/profile",{token,persona:"guardian"})).payload.data;
    const before=await readProfile();
    await context.addCookies([
      {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
      {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:"a".repeat(64),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
    ]);
    const shell=page.locator(".school-shell"),header=shell.locator(".school-header"),main=shell.locator("#school-content");
    const account=header.getByRole("button",{name:"Profil",exact:true});
    const menu=header.getByRole("dialog",{name:"Profil",exact:true});
    const role=menu.locator(".account-role-action");
    const route="/de/account/profile?returnTo=%2Fde%2Fschool%2Fhome";
    await page.goto(route,{timeout:25_000});
    await expect(shell).toHaveAttribute("data-platform",adapter);
    await account.click();
    await expect(role).toBeVisible();
    await expect(role).toBeEnabled();
    await menu.getByRole("button",{name:"Schließen",exact:true}).click();
    let roleWrites=0,profileWrites=0;
    page.on("request",r=>{
      const path=new URL(r.url()).pathname;
      if(r.method()==="POST"&&path==="/api/v1/auth/persona")roleWrites++;
      if(r.method()==="PATCH"&&path==="/api/v1/account/profile")profileWrites++;
    });
    const resume=async()=>{
      await expect(shell).toHaveAttribute("data-screen-mode","task");
      await expect(account).toHaveCount(0);
      await expect(header.locator(".account-role-action")).toHaveCount(0);
      await expect(header.locator("a.brand")).toHaveCount(0);
      await expect(shell.locator("nav.school-nav")).toHaveCount(0);
      const session=await readSession();
      expect([session.accountId,session.sessionId,session.activePersona]).toEqual([initial.accountId,initial.sessionId,"guardian"]);
      expect(roleWrites).toBe(0);
      expect(profileWrites).toBe(0);
    };
    await main.getByRole("button",{name:"Bearbeiten",exact:true}).first().click();
    const phone=main.locator('input[name="phone"]');
    await phone.fill("+491700000073");
    const exactProfile=page.url();
    await resume();
    const back=page.getByRole("link",{name:"Zurück",exact:true});
    const discard=main.getByRole("dialog",{name:"Nicht gespeicherte Änderungen verwerfen?",exact:true});
    await back.click();
    await discard.getByRole("button",{name:"Weiter bearbeiten",exact:true}).click();
    await expect(back).toBeFocused();
    await expect(phone).toHaveValue("+491700000073");
    await expect(page).toHaveURL(exactProfile);
    await resume();
    expect(await readProfile()).toEqual(before);
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:"qa-artifacts/ui-after/profile-dual-role-"+adapter+"-kept.png",animations:"disabled"});
    await back.click();
    await discard.getByRole("button",{name:"Änderungen verwerfen",exact:true}).click();
    await expect(page).toHaveURL(/\/de\/school\/home$/);
    expect(await readProfile()).toEqual(before);
    await account.click();
    await expect(role).toBeVisible();
    const changed=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/auth/persona"&&r.request().method()==="POST");
    await role.click();
    expect((await changed).ok()).toBe(true);
    await expect(shell).toHaveAttribute("data-persona","teacher");
    const final=await readSession();
    expect([final.accountId,final.sessionId,final.activePersona]).toEqual([initial.accountId,initial.sessionId,"teacher"]);
    expect(roleWrites).toBe(1);
    expect(profileWrites).toBe(0);
    // The verified role owns a distinct first-use preference. Returning to the
    // prior role must not revive its dismissed guide or display teacher guidance.
    const guide=page.locator("[data-home-guide]");
    await expect(shell.locator('[data-active-role="teacher"]')).toBeVisible();
    await expect(guide).toContainText("Prüfen Sie auf der Startseite Ihre Klassen");
    await guide.getByRole("button",{name:"Anleitung ausblenden",exact:true}).click();
    await fixtureApi(school,"/me/teaching",{token,persona:"teacher"});
    await fixtureApi(school,"/me/children?limit=100",{token,persona:"teacher",status:403});
    await account.click();
    await expect(role).toBeEnabled();
    const returned=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/auth/persona"&&r.request().method()==="POST");
    await role.click();
    expect((await returned).ok()).toBe(true);
    await expect(shell).toHaveAttribute("data-persona","guardian");
    await expect(shell.locator('[data-active-role="guardian"]')).toBeVisible();
    await expect(guide).toContainText("Wählen Sie das Kind aus");
    await expect(guide).not.toContainText("Prüfen Sie auf der Startseite Ihre Klassen");
    await guide.getByRole("button",{name:"Anleitung ausblenden",exact:true}).click();
    await account.click();
    const again=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/auth/persona"&&r.request().method()==="POST");
    await role.click();
    expect((await again).ok()).toBe(true);
    await expect(shell).toHaveAttribute("data-persona","teacher");
    await expect(guide.getByRole("button",{name:"Erste Schritte anzeigen",exact:true})).toBeVisible();
    await expect(guide.locator("ol li")).toHaveCount(0);
    expect(roleWrites).toBe(3);
    expect(profileWrites).toBe(0);
  }finally{await school.close();}
});
