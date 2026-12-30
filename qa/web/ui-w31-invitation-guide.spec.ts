import {test,expect} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {localOrigin} from "../support/target";

test("W31 valid and expired invitation links claim only verified school identity and retain first-use guidance",async({page,context,browserName})=>{
 test.setTimeout(150000);
 const school=schoolFixtures();
 try{
  await school.seed();
  await context.addCookies([{name:"madrasty-ui-locale",value:"de",url:localOrigin}]);
  const expired=await school.seedInvitationClaim(browserName,true);
  const valid=await school.seedInvitationClaim(browserName,false);
  const before=await expired.read(),validBefore=await valid.read();
  expect(before).toMatchObject({id:expired.id,validity:"pending",expired:true,revision:1,accountId:null,consumed:false,teacherGranted:false});
  expect(validBefore).toMatchObject({id:valid.id,validity:"pending",expired:false,revision:1,accountId:null,consumed:false,teacherGranted:false});
  await page.goto("/de/school/home");
  await expect(page).toHaveURL(/\/de\/account\/sign-in/);
  await expect(page.locator(".school-shell")).toHaveCount(0);
  const enter=async(invitation:typeof valid)=>{
   await page.goto("/de/invite#"+new URLSearchParams({token:invitation.token}));
   await page.getByRole("button",{name:"Einladung öffnen",exact:true}).click();
   await expect(page).toHaveURL(localOrigin+"/de/invite");
   await expect(page.locator(".school-shell")).toHaveCount(0);
   await page.getByLabel("E-Mail-Adresse",{exact:true}).fill(invitation.email);
   await page.getByLabel("Passwort",{exact:true}).fill(school.password);
   const completed=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/invitations/existing"&&r.request().method()==="POST");
   await page.getByRole("button",{name:"Einladung bestätigen",exact:true}).click();
   return completed;
  };
  expect((await enter(expired)).status()).toBe(404);
  await expect(page.locator("#invite-error").and(page.getByRole("alert"))).toHaveText("Die Einladung ist nicht verfügbar. Bitten Sie die Schule um einen neuen Link.");
  expect(await expired.read()).toEqual(before);
  await expect(page.locator(".school-shell")).toHaveCount(0);
  const response=await enter(valid);
  expect(response.status()).toBe(200);
  const accepted=(await response.json()).data;
  expect(accepted.persona).toBe("teacher");
  expect(await valid.read()).toMatchObject({id:valid.id,validity:"activated",revision:2,accountId:accepted.accountId,consumed:true,teacherGranted:true});
  await expect(page.getByRole("status")).toHaveText("Die Einladung wurde aktiviert. Melden Sie sich an.");
  await expect(page.locator(".school-shell")).toHaveCount(0);
  await page.getByRole("link",{name:"Weiter zur Anmeldung",exact:true}).click();
  await page.getByLabel("E-Mail-Adresse",{exact:true}).fill(valid.email);
  await page.getByLabel("Passwort",{exact:true}).fill(school.password);
  await page.getByRole("button",{name:"Anmelden",exact:true}).click();
  await expect(page).toHaveURL(/\/de\/school\/home$/,{timeout:30000});
  await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","teacher");
  const guide=page.locator("[data-home-guide]");
  await expect(guide.locator("ol li")).toHaveCount(3);
  await expect(guide).toContainText("Prüfen Sie auf der Startseite Ihre Klassen");
  await guide.getByRole("button",{name:"Anleitung ausblenden",exact:true}).click();
  await page.reload();
  await expect(guide.getByRole("button",{name:"Erste Schritte anzeigen",exact:true})).toBeVisible();
  expect(await expired.read()).toEqual(before);
 }finally{await school.close();}
});
