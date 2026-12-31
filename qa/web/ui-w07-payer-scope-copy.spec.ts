import {devices,expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {seedW07PayerScope} from "../fixtures/w07-payer-scope";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";
import {invoiceDetail} from "../../packages/contracts/src/finance/invoices";

test("linked siblings with different fees: payer scope, real clipboard and exact caller Back remain independent",async({browser},info)=>{
  test.setTimeout(180_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {ids}=await setUpCalendar(school,admin);
    const fixture=await seedW07PayerScope(school,admin,ids);
    const {own,sibling,ownReceipt,children,period}=fixture;
    const payer=await school.bearer("guardian-ar","guardian"),otherPayer=await school.bearer("guardian-de","guardian");
    const auth={token:payer,persona:"guardian" as const},otherAuth={token:otherPayer,persona:"guardian" as const};
    const context=await browser.newContext({...devices["iPhone 13"],baseURL:localOrigin,locale:"de-DE"});
    try{
      // Chromium grants sanitized clipboard writes separately from read.
      // WebKit exposes only clipboard-read to Playwright; the actual trusted
      // click authorizes writing on that engine. No clipboard API is mocked.
      const chromium=browser.browserType().name()==="chromium";
      await context.grantPermissions(chromium?["clipboard-read","clipboard-write"]:["clipboard-read"],{origin:new URL(localOrigin).origin});
      await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:payer,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      const page=await context.newPage();
      const writes:string[]=[];
      page.on("request",request=>{if(/^(POST|PATCH|PUT|DELETE)$/.test(request.method())&&new URL(request.url()).pathname.startsWith("/api/v1/finance/"))writes.push(request.method());});
      const name=children.find(row=>row.id===ids.omar)!.displayName,otherName=children.find(row=>row.id===ids.ahmed)!.displayName;
      const root="/de/school/more";
      const childPath="/de/school/children?child="+ids.omar;
      await page.goto(childPath);
      await expect(page.locator(".guardian-child-panel[data-children-state=ready]")).toHaveAttribute("data-children-scope",ids.omar,{timeout:30_000});
      const childLink=page.locator("#child-action-finance-reports");
      await expect(childLink).toHaveAttribute("href",root+"/finance-reports?returnChild="+ids.omar+"&student="+ids.omar);
      await childLink.click();
      await expect(page).toHaveURL(url=>url.searchParams.get("student")===ids.omar&&url.searchParams.get("returnChild")===ids.omar);
      const scope=page.getByRole("button",{name:/^Geltungsbereich/});
      const preview=page.locator("[data-parent-open-invoices]");
      const ownRow=preview.locator('[data-invoice-id="'+own.id+'"]');
      await expect(ownRow).toBeVisible({timeout:30_000});
      await expect(preview.locator("[data-invoice-id]")).toHaveCount(1);
      await expect(preview).not.toContainText(sibling.invoiceNumber);
      await expect(scope).toContainText(name);
      await scope.click();
      const sheet=page.getByRole("dialog",{name:"Geltungsbereich",exact:true});
      await expect(sheet.getByRole("button",{name,exact:true})).toHaveAttribute("aria-pressed","true");
      await expect(sheet.getByRole("button",{name:otherName,exact:true})).toHaveCount(0);
      await sheet.getByRole("button",{name:"Alle meine Kinder",exact:true}).click();
      await expect(page).toHaveURL(url=>!url.searchParams.has("student")&&url.searchParams.get("returnChild")===ids.omar);
      await expect(scope).toContainText("Alle meine Kinder");
      await expect(preview.locator("[data-invoice-id]")).toHaveCount(1);
      await expect(ownRow).toBeVisible();
      await ownRow.click();
      await expect(page.getByRole("heading",{name:"Rechnungsdetails",exact:true})).toBeVisible();
      await expect(page.getByText(own.invoiceNumber,{exact:true})).toBeVisible({timeout:30_000});
      const transfer=page.locator('[data-invoice-section="transfer"]'),reference=own.paymentInstructions!.reference;
      await expect(transfer).toContainText(reference);
      const balance=page.locator('[data-invoice-section="balance"]');
      await expect(balance.locator("strong")).toHaveText(new Intl.NumberFormat("de-DE",{style:"currency",currency:own.currency}).format(20));
      const referenceRow=transfer.locator(".copy-value").filter({hasText:"Verwendungszweck"});
      expect(await page.evaluate(()=>window.isSecureContext&&typeof navigator.clipboard?.writeText==="function"&&typeof navigator.clipboard?.readText==="function")).toBe(true);
      if(chromium){
        expect(await page.evaluate(async()=>[
          (await navigator.permissions.query({name:"clipboard-read" as PermissionName})).state,
          (await navigator.permissions.query({name:"clipboard-write" as PermissionName})).state,
        ])).toEqual(["granted","granted"]);
        // Verify a fresh clipboard before the real UI action; this is actual
        // engine clipboard state, not a stub or a substitute success path.
        await page.evaluate(()=>navigator.clipboard.writeText(""));
        expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe("");
      }
      await referenceRow.getByRole("button",{name:"Kopieren Verwendungszweck",exact:true}).click();
      await expect(referenceRow.getByRole("status")).toHaveText("Kopiert · Verwendungszweck");
      expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(reference);
      await page.screenshot({path:info.outputPath("w07-copied-actual-reference.png"),animations:"disabled"});
      expect(invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+own.id,auth)).payload.data)).toEqual(own);
      expect(invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+sibling.id,otherAuth)).payload.data)).toEqual(sibling);
      expect(writes).toEqual([]);
      const receiptLink=page.getByRole("link",{name:/Beleg öffnen/});
      await expect(receiptLink).toHaveCount(1);
      await receiptLink.click();
      await expect(page.getByText(ownReceipt.receiptNumber,{exact:true})).toBeVisible({timeout:30_000});
      // One visible Back owner, with the exact invoice caller and retained
      // overview/profile context. No generic competing Kinderprofil jump.
      const receiptBack=page.getByRole("link",{name:"Zurück",exact:true});
      await expect(receiptBack).toHaveCount(1);
      await expect(receiptBack).toBeVisible();
      await expect(page.locator("a.more-back-link:visible")).toHaveCount(0);
      const backHref=new URL((await receiptBack.getAttribute("href"))!,localOrigin);
      expect(backHref.pathname).toBe(root+"/invoices");
      expect(backHref.searchParams.get("invoice")).toBe(own.id);
      expect(backHref.searchParams.get("returnChild")).toBe(ids.omar);
      expect(backHref.searchParams.get("returnFinanceOverview")).toBe("1");
      expect(backHref.searchParams.has("student")).toBe(false);
      await receiptBack.click();
      await expect(page).toHaveURL(backHref.href);
      await expect(page.getByText(own.invoiceNumber,{exact:true})).toBeVisible();
      await page.locator(".school-header-context").getByRole("link",{name:"Übersicht",exact:true}).click();
      await expect(page).toHaveURL(url=>url.pathname.endsWith("/finance-reports")&&url.searchParams.get("returnChild")===ids.omar&&!url.searchParams.has("student"));
      const profileBack=page.locator("a.more-back-link:visible").filter({hasText:/Zurück|Kinder/});
      await expect(profileBack).toHaveCount(1);
      await expect(profileBack).toHaveAttribute("href",childPath);
      await profileBack.click();
      await expect(page.locator(".guardian-child-panel[data-children-state=ready]")).toHaveAttribute("data-children-scope",ids.omar);
      // The unscoped family destination is independently authorized, with no
      // returnChild from a profile. Its visible scope follows the existing design.
      await page.goto(root+"/finance-reports?period="+period);
      await expect(scope).toContainText("Alle meine Kinder");
      await expect(preview.locator("[data-invoice-id]")).toHaveCount(1);
      await expect(ownRow).toBeVisible();
      await expect(preview).not.toContainText(sibling.invoiceNumber);
      await fixtureApi(school,"/finance/invoices/"+sibling.id,{...auth,status:404});
      await fixtureApi(school,"/finance/invoices/"+own.id,{...otherAuth,status:404});
      expect((await fixtureApi(school,"/finance/receipts/"+own.receiptIds[0],auth)).payload.data).toEqual(ownReceipt);
      expect(writes).toEqual([]);
    }finally{await context.close();}
  }finally{await school.close();}
});
