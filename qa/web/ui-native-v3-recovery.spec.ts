import { randomBytes } from "node:crypto";
import { expect,test } from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {fixtureEmail,localOrigin,requireFixtureTarget} from "../support/target";

const localMailbox="http://127.0.0.1:55424";
type Message={ID:string;To:{Address:string}[]};

for(const scenario of [
  {locale:"de",principal:"guardian-de",send:"Link senden",sent:"Falls das Konto verfügbar ist, erhalten Sie einen Link per E-Mail.",
    next:"Weiter zur Anmeldung",confirm:"Bestätigen",signIn:"Anmelden",width:390,dir:"ltr",changed:"Das Passwort wurde erfolgreich geändert."},
  {locale:"ar",principal:"admin",send:"إرسال رابط",sent:"إذا كان الحساب متاحًا، فسيصلك رابط عبر البريد الإلكتروني.",
    next:"متابعة لتسجيل الدخول",confirm:"تأكيد",signIn:"تسجيل الدخول",width:320,dir:"rtl",changed:"تم تغيير كلمة السر بنجاح."},
] as const){
  test(`D17 actual recovery via isolated browser and mailbox (${scenario.locale})`,async({page})=>{
    test.setTimeout(120_000);
    const target=requireFixtureTarget(process.env);
    expect(target.origin).toBe(localOrigin);
    const school=schoolFixtures();
    const email=fixtureEmail(school.run,scenario.principal);
    const updated="Aa1!"+randomBytes(12).toString("hex");
    try{
      await school.seed();
      await page.route(url=>url.origin!==localOrigin,route=>route.abort());
      await page.setViewportSize({width:scenario.width,height:844});
      await page.context().addCookies([{name:"madrasty-ui-locale",value:scenario.locale,url:localOrigin}]);
      const recover=`/${scenario.locale}/account/security/recover`;
      await page.goto(recover);
      await expect(page.locator("html")).toHaveAttribute("dir",scenario.dir);
      await page.locator('input[name="email"]').fill(email);
      const [requested]=await Promise.all([
        page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/auth/recovery/request"&&r.request().method()==="POST"),
        page.getByRole("button",{name:scenario.send,exact:true}).click(),
      ]);
      expect(requested.status()).toBe(202);
      await expect(page.getByRole("status")).toHaveText(scenario.sent);
      let mailboxMessage:Message|undefined;
      await expect.poll(async()=>{
        const inbox=await fetch(localMailbox+"/api/v1/messages",{redirect:"error",signal:AbortSignal.timeout(4000)});
        if(!inbox.ok)return false;
        mailboxMessage=((await inbox.json()) as {messages:Message[]}).messages.find(msg=>msg.To.some(row=>row.Address===email));
        return !!mailboxMessage;
      },{timeout:20_000}).toBe(true);
      const message=await fetch(localMailbox+"/api/v1/message/"+encodeURIComponent(mailboxMessage!.ID),{redirect:"error",signal:AbortSignal.timeout(4000)});
      expect(message.ok).toBe(true);
      const html=((await message.json()) as {HTML:string}).HTML;
      const href=html.match(/href="([^"]+)"/)?.[1];
      if(!href)throw new Error("Missing local account-recovery link");
      const link=new URL(href);
      expect(link.origin).toBe(localOrigin);
      expect(link.pathname).toBe(recover);
      expect(Boolean(link.searchParams.get("token_hash"))).toBe(true);
      await page.goto(link.href);
      await page.locator('input[name="password"]').fill(updated);
      await page.locator('input[name="confirmPassword"]').fill(updated);
      const [completed]=await Promise.all([
        page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/auth/recovery/complete"&&r.request().method()==="POST"),
        page.getByRole("button",{name:scenario.confirm,exact:true}).click(),
      ]);
      expect(completed.status()).toBe(204);
      await expect(page.getByRole("status")).toHaveText(scenario.changed);
      await expect(page).toHaveURL(url=>url.pathname===recover&&!url.searchParams.has("token_hash"));
      await page.getByRole("link",{name:scenario.next,exact:true}).click();
      await expect(page).toHaveURL(url=>url.pathname===`/${scenario.locale}/account/sign-in`);
      await page.locator('input[name="email"]').fill(email);
      await page.locator('input[name="password"]').fill(updated);
      const [login,preferences]=await Promise.all([
        page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/auth/sign-in"&&r.request().method()==="POST",{timeout:20_000}),
        page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/account/preferences"&&r.request().method()==="GET",{timeout:20_000}),
        page.getByRole("button",{name:scenario.signIn,exact:true}).click(),
      ]);
      expect(login.status(),"actual password sign-in").toBe(200);
      expect(preferences.status(),"authorized sign-in locale preference").toBe(200);
      // Chromium can discard the navigation-triggering response body after
      // window.location.replace. Read the stored locale on the new document
      // using the same actual signed-in cookie context instead.
      await expect(page).toHaveURL(url=>/^\/(ar|de)\/school\/home$/.test(url.pathname),{timeout:30_000});
      const saved=await page.request.get(localOrigin+"/api/v1/account/preferences?locale="+scenario.locale,{maxRedirects:0});
      expect(saved.status(),"persisted authorized locale preference").toBe(200);
      const preferred=(await saved.json()).data.uiLocale;
      expect(["ar","de"]).toContain(preferred);
      await expect(page).toHaveURL(url=>url.pathname===`/${preferred}/school/home`,{timeout:30_000});
      await expect(page.locator(".school-shell")).toHaveAttribute("data-persona",scenario.principal==="admin"?"admin":"guardian");
    }finally{await school.close();}
  });
}
