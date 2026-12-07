import {devices,expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {localOrigin,performanceProduction} from "../support/target";
import {ensureReferenceSchool} from "../fixtures/native-reference";
import {fixtureApi} from "../support/api";
import {schoolClock as clock} from "../fixtures/clock";
import {invoiceSummary} from "../../packages/contracts/src/finance/invoices";

test("guardian Kinder opens the single two-tab finance workspace",async({browser})=>{
  test.setTimeout(180_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    await ensureReferenceSchool(school);
    const token=await school.bearer("guardian-de","guardian");
    const context=await browser.newContext({...devices["iPhone 13"],baseURL:localOrigin,locale:"de-DE"});
    try{
      await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      const page=await context.newPage();
      await page.goto("/de/school/more");
      await expect(page.locator(".school-nav [aria-current=page]")).toHaveAttribute("aria-label","Einstellungen");
      await expect(page.locator(".school-nav [aria-current=page]")).toHaveAttribute("href","/de/school/more");
      await expect(page.getByRole("link",{name:"Finanzen",exact:true})).toHaveCount(0);
      await page.locator(".school-nav").getByRole("link",{name:"Kinder",exact:true}).click();
      await expect(page).toHaveURL(/\/de\/school\/children(?:\?|$)/);
      const entry=page.getByRole("link",{name:"Finanzen",exact:true});
      await expect(entry).toHaveCount(1);
      await entry.click();
      await expect(page.getByRole("heading",{name:"Finanzen",exact:true})).toBeVisible();
      await expect(page.locator("[data-parent-open-invoices]")).toBeVisible({timeout:30_000});
      const tabs=page.getByRole("navigation",{name:"Finanzen",exact:true});
      await expect(page.locator("main input[type=month]")).toHaveCount(0);
      await page.getByRole("button",{name:/Monat.*Alle Monate/}).click();
      const monthSheet=page.getByRole("dialog",{name:"Monat",exact:true});
      await expect(monthSheet).toBeVisible();
      await expect(monthSheet.getByRole("button",{name:"Alle Monate",exact:true})).toHaveAttribute("aria-pressed","true");
      await monthSheet.getByRole("button",{name:"Alle Monate",exact:true}).click();
      await expect(monthSheet).toBeHidden();
      await page.getByRole("button",{name:/Geltungsbereich.*Alle meine Kinder/}).click();
      const scope=page.getByRole("dialog",{name:"Geltungsbereich",exact:true});
      await expect(scope).toBeVisible();
      await scope.getByRole("button",{name:"Alle meine Kinder",exact:true}).click();
      await expect(scope).toBeHidden();
      await expect(page.locator(".school-nav [aria-current=page]")).toHaveText("Kinder");
      await expect(tabs.getByRole("link")).toHaveCount(2);
      await tabs.getByRole("link",{name:"Rechnungen",exact:true}).click();
      await expect(page).toHaveURL(/\/more\/invoices(?:\?|$)/);
      await expect(tabs.getByRole("link",{name:"Rechnungen",exact:true})).toHaveAttribute("aria-current","page");
      await tabs.getByRole("link",{name:"Übersicht",exact:true}).click();
      await expect(page).toHaveURL(/\/more\/finance-reports(?:\?|$)/);
    }finally{await context.close();}
  }finally{await school.close();}
});

test("payer overview previews actual scoped open invoices and preserves return context",async({browser},info)=>{
  test.setTimeout(180_000);
  const school=schoolFixtures();
  try{
    // This case follows the focused ledger scenario which supplies partial/paid/cancelled invoices.
    const token=await school.bearer("guardian-ar","guardian");
    const rows=invoiceSummary.array().parse((await fixtureApi(school,`/finance/invoices?limit=3&state=open&period=${clock.month}`,{token})).payload.data);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every(row=>row.state==="partial"||row.state==="unpaid")).toBe(true);
    const context=await browser.newContext({...devices["iPhone 13"],viewport:{width:320,height:780},baseURL:localOrigin,locale:"ar-EG",colorScheme:"dark"});
    try{
      await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      let page=await context.newPage();
      await page.goto(`/ar/school/more/finance-reports?period=${clock.month}`);
      const preview=page.locator("[data-parent-open-invoices]");
      await expect(preview.locator("[data-invoice-id]")).toHaveCount(rows.length,{timeout:30000});
      expect(await preview.locator("[data-invoice-id]").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("data-invoice-id")))).toEqual(rows.map(row=>row.id));
      expect(await page.locator(".school-content").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({path:info.outputPath("finance-populated-ar-dark-320.png"),animations:"disabled"});
      console.log("POPULATED_REFERENCE finance-ar-dark-320 "+(await page.screenshot({type:"jpeg",quality:42,animations:"disabled"})).toString("base64"));
      await preview.locator("[data-invoice-id]").first().click();
      await expect(page.getByRole("heading",{name:"تفاصيل الفاتورة",exact:true})).toBeVisible();
      await expect(page.getByText(rows[0].invoiceNumber,{exact:true})).toBeVisible({timeout:30000});
      await expect(page.getByRole("link",{name:"تحميل الفاتورة PDF",exact:true})).toHaveAttribute("href",`/api/v1/finance/invoices/${rows[0].id}/pdf?locale=ar`);
      expect(await page.locator(".school-content").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({path:info.outputPath("invoice-detail-ar-dark-320.png"),animations:"disabled"});
      console.log("POPULATED_REFERENCE invoice-detail-ar-dark-320 "+(await page.screenshot({type:"jpeg",quality:42,animations:"disabled"})).toString("base64"));
      const ret=page.locator(".school-header-context").getByRole("link",{name:"نظرة عامة",exact:true});
      await expect(ret).toBeVisible();
      await ret.click();
      await expect(page).toHaveURL(url=>url.pathname.endsWith("/finance-reports")&&url.searchParams.get("period")===clock.month);
      await expect(preview.locator("[data-invoice-id]")).toHaveCount(rows.length);
      // Use a fresh document for the independently entered child route; avoid dev router.replace/HMR races.
      const child=rows[0].studentId;
      await fixtureApi(school,"/me/children/"+child,{token,persona:"guardian"});
      await page.close();
      page=await context.newPage();
      await page.goto(`/ar/school/children?child=${child}`);
      // Wait for the real authorized detail, rather than a cold development
      // server's default short link locator deadline.
      await expect(page.locator(".guardian-child-panel .guardian-child-identity")).toBeVisible({timeout:30000});
      const link=page.locator("#child-action-finance-reports");
      await expect(link).toBeVisible();
      await expect(link).toHaveText("الرسوم والمدفوعات");
      await expect(link).toHaveAttribute("href",`/ar/school/more/finance-reports?returnChild=${child}`);
      // The old authorized, child-specific deep link remains supported even though Kinder now has one finance entry.
      await page.goto(`/ar/school/more/invoices?returnChild=${child}&student=${child}`);
      await expect(page).toHaveURL(url=>url.pathname.endsWith("/invoices")&&url.searchParams.get("student")===child);
      const childRows=invoiceSummary.array().parse((await fixtureApi(school,`/finance/invoices?limit=25&studentId=${child}`,{token})).payload.data);
      await expect(page.locator("[data-invoice-id]")).toHaveCount(childRows.length);
      expect(await page.locator("[data-invoice-id]").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("data-invoice-id")))).toEqual(childRows.map(row=>row.id));
      await page.screenshot({path:info.outputPath("invoice-list-ar-dark-320.png"),animations:"disabled"});
      console.log("POPULATED_REFERENCE invoice-list-ar-dark-320 "+(await page.screenshot({type:"jpeg",quality:42,animations:"disabled"})).toString("base64"));
      // Paid document remains an authorized PDF; no historical bank instruction appears in the parent detail.
      const paid=childRows.find(row=>row.state==="paid");
      if(paid){
        const doc=await fixtureApi(school,`/finance/invoices/${paid.id}/pdf?locale=ar`,{token});
        expect(doc.response.headers.get("content-type")).toContain("application/pdf");
        await page.locator(`[data-invoice-id="${paid.id}"]`).click();
        await expect(page.getByRole("heading",{name:"تفاصيل الفاتورة",exact:true})).toBeVisible();
        await expect(page.getByText(paid.invoiceNumber,{exact:true})).toBeVisible({timeout:30000});
        await expect(page.getByText("بيانات التحويل وقت الإصدار",{exact:true})).toHaveCount(0);
      }
    }finally{await context.close();}
  }finally{await school.close();}
});
