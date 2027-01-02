import {devices,expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {localOrigin,performanceProduction} from "../support/target";
import {ensureReferenceSchool} from "../fixtures/native-reference";
import {fixtureApi} from "../support/api";
import {schoolClock as clock} from "../fixtures/clock";
import {invoiceDetail,invoiceSummary} from "../../packages/contracts/src/finance/invoices";

test("guardian Kinder opens the single two-tab finance workspace",async({browser})=>{
  test.setTimeout(180_000);
  const school=schoolFixtures();
  try{
    const ids=await school.seed();
    await ensureReferenceSchool(school);
    const token=await school.bearer("guardian-de","guardian");
    const context=await browser.newContext({...devices["iPhone 13"],baseURL:localOrigin,locale:"de-DE"});
    try{
      await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
      // Match the independently passing canonical navigation case: compile
      // development destinations before the source document, retaining cold production.
      if(!performanceProduction){
        for(const path of ["/de/school/children","/de/school/more/finance-reports","/de/school/more/invoices"]){
          const warm=await context.newPage();
          try{await warm.goto(path,{waitUntil:"domcontentloaded"});await expect(warm.locator(".school-shell")).toHaveAttribute("data-platform",/^(web|ios|android)$/,{timeout:20000});}
          finally{await warm.close();}
        }
      }
      const page=await context.newPage();
      await page.goto("/de/school/more");
      // The old Guardian More shortcut now redirects to standalone App
      // Settings. Preserve the no-Finance-entry assertion there and then use
      // the actual visible Back and Kinder paths rather than inventing a tab.
      await expect(page).toHaveURL("/de/account/preferences");
      await expect(page.getByRole("heading",{name:"App-Einstellungen",exact:true})).toBeVisible();
      await expect(page.locator(".school-nav")).toHaveCount(0);
      await expect(page.getByRole("link",{name:"Finanzen",exact:true})).toHaveCount(0);
      const settingsBack=page.locator("a.more-back-link:visible");
      await expect(settingsBack).toHaveCount(1);
      await expect(settingsBack).toHaveAttribute("href","/de/school/home");
      await settingsBack.click();
      await expect(page).toHaveURL("/de/school/home",{timeout:performanceProduction?5000:20000});
      await expect(page.getByRole("link",{name:"Finanzen",exact:true})).toHaveCount(0);
      await page.locator(".school-nav").getByRole("link",{name:"Kinder",exact:true}).click();
      await expect(page).toHaveURL(/\/de\/school\/children(?:\?|$)/);
      const entry=page.getByRole("link",{name:"Finanzen",exact:true});
      await expect(entry).toHaveCount(1);
      await entry.click();
      await expect(page.getByRole("heading",{name:"Finanzen",exact:true})).toBeVisible();
      await expect(page.locator("[data-parent-open-invoices]")).toBeVisible({timeout:30_000});
      const tabs=page.getByRole("group",{name:"Rechnungen",exact:true});
      await expect(tabs.getByRole("button",{name:"Offen",exact:true})).toHaveAttribute("aria-pressed","true");
      await expect(page.getByRole("navigation",{name:"Finanzen",exact:true})).toHaveCount(0);
      await expect(page.locator("main input[type=month]")).toHaveCount(0);
      await expect.poll(()=>new URL(page.url()).searchParams.get("student")).toBe(ids.ahmed);
      await page.getByText("Filter (optional)",{exact:true}).click();
      await expect(page.getByRole("button",{name:/^Geltungsbereich/})).toHaveCount(0);
      await page.getByRole("button",{name:/Monat.*Alle Monate/}).click();
      const monthSheet=page.getByRole("dialog",{name:"Monat",exact:true});
      await expect(monthSheet.getByRole("button",{name:"Alle Monate",exact:true})).toHaveAttribute("aria-pressed","true");
      await monthSheet.getByRole("button",{name:"Alle Monate",exact:true}).click();
      await expect(monthSheet).toBeHidden();
      await tabs.getByRole("button",{name:"Verlauf",exact:true}).click();
      await expect(page.locator("[data-parent-finance-history]")).toBeVisible();
      await expect(page).toHaveURL(url=>url.pathname.endsWith("/finance-reports")&&url.searchParams.get("student")===ids.ahmed&&url.searchParams.get("view")==="finance-history");
      await tabs.getByRole("button",{name:"Offen",exact:true}).click();
      await expect(page.locator("[data-parent-open-invoices]")).toBeVisible();
      await expect(page.locator(".school-nav [aria-current=page]")).toHaveText("Kinder");
    }finally{await context.close();}
  }finally{await school.close();}
});

test("payer overview previews actual scoped open invoices and preserves return context",async({browser},info)=>{
  test.setTimeout(180_000);
  const school=schoolFixtures();
  try{
    // This case follows the focused ledger scenario which supplies partial/paid/cancelled invoices.
    const token=await school.bearer("guardian-ar","guardian");
    const rows=invoiceSummary.array().parse((await fixtureApi(school,`/finance/invoices?limit=25&state=open&period=${clock.month}`,{token})).payload.data);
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
      const actual=invoiceDetail.parse((await fixtureApi(school,`/finance/invoices/${rows[0].id}`,{token,persona:"guardian"})).payload.data);
      const sections=["balance","positions",...(actual.paymentInstructions&&actual.balanceMinor>0&&actual.state!=="cancelled"?["transfer"]:[]),"information"];
      expect(await page.locator("[data-invoice-section]").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("data-invoice-section")))).toEqual(sections);
      await expect(page.locator('[data-invoice-section="balance"]').getByRole("link",{name:"تحميل الفاتورة PDF",exact:true})).toHaveAttribute("href",`/api/v1/finance/invoices/${rows[0].id}/pdf?locale=ar`);
      const positions=page.locator('[data-invoice-section="positions"] dl>div');
      await expect(positions).toHaveCount(actual.lines.length+2);
      const money=new Intl.NumberFormat("ar-EG",{style:"currency",currency:actual.currency});
      const scale=10**(money.resolvedOptions().maximumFractionDigits??2);
      await expect(page.locator('[data-invoice-section="balance"] strong')).toHaveText(money.format(actual.balanceMinor/scale));
      await expect(positions.nth(actual.lines.length).locator("dd")).toHaveText(money.format(actual.totalMinor/scale));
      await expect(positions.nth(actual.lines.length+1).locator("dd")).toHaveText(money.format(actual.allocatedMinor/scale));
      expect(await page.locator(".school-content").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({path:info.outputPath("invoice-detail-ar-dark-320.png"),animations:"disabled"});
      console.log("POPULATED_REFERENCE invoice-detail-ar-dark-320 "+(await page.screenshot({type:"jpeg",quality:42,animations:"disabled"})).toString("base64"));
      const german=await browser.newContext({...devices["iPhone 13"],viewport:{width:393,height:852},deviceScaleFactor:1,baseURL:localOrigin,locale:"de-DE",colorScheme:"dark"});
      try{
        await german.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
        const detail=await german.newPage();
        await detail.goto(`/de/school/more/invoices?invoice=${actual.id}`);
        await expect(detail.getByText(actual.invoiceNumber,{exact:true})).toBeVisible({timeout:30000});
        await expect(detail.locator('[data-invoice-section="balance"]').getByRole("link",{name:"Rechnung als PDF",exact:true})).toBeVisible();
        expect(await detail.locator(".school-content").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        await detail.screenshot({path:info.outputPath("invoice-detail-de-dark-393.png"),animations:"disabled"});
        await detail.locator('[data-invoice-section="information"]').scrollIntoViewIfNeeded();
        await detail.screenshot({path:info.outputPath("invoice-detail-information-de-dark-393.png"),animations:"disabled"});
      }finally{await german.close();}
      const ret=page.locator(".school-header-context").getByRole("link",{name:"الرسوم والمدفوعات",exact:true});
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
      await expect(link).toHaveAttribute("href",`/ar/school/more/finance-reports?returnChild=${child}&student=${child}`);
      // The old authorized, child-specific deep link remains supported even though Kinder now has one finance entry.
      await page.goto(`/ar/school/more/invoices?returnChild=${child}&student=${child}`);
      await expect(page).toHaveURL(url=>url.pathname.endsWith("/finance-reports")&&url.searchParams.get("student")===child);
      const childRows=invoiceSummary.array().parse((await fixtureApi(school,`/finance/invoices?limit=25&studentId=${child}`,{token})).payload.data);
      const openChild=childRows.filter(row=>["unpaid","partial"].includes(row.state)&&row.balanceMinor>0);
      const historicalChild=childRows.filter(row=>["paid","cancelled"].includes(row.state));
      await expect(page.locator("[data-invoice-id]")).toHaveCount(openChild.length);
      expect(await page.locator("[data-invoice-id]").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("data-invoice-id")))).toEqual(openChild.map(row=>row.id));
      await page.getByRole("group",{name:"الفواتير",exact:true}).getByRole("button",{name:"السجل",exact:true}).click();
      await expect(page.locator("[data-invoice-id]")).toHaveCount(historicalChild.length);
      expect(await page.locator("[data-invoice-id]").evaluateAll(nodes=>nodes.map(node=>node.getAttribute("data-invoice-id")))).toEqual(historicalChild.map(row=>row.id));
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
        await expect(page.locator('[data-invoice-section="transfer"]')).toHaveCount(0);
        const detailUrl=new URL(page.url());expect(detailUrl.searchParams.get("view")).toBe("finance-history");expect(detailUrl.searchParams.get("student")).toBe(child);
        const receipt=page.locator('a[href*="/receipts?receipt="]').first();
        if(await receipt.count()){await receipt.click();await expect(page).toHaveURL(url=>url.pathname.endsWith("/receipts")&&url.searchParams.get("view")==="finance-history"&&url.searchParams.get("student")===child);await page.locator(".school-content a.plain-button").filter({hasText:/رجوع|عودة/}).first().click();await expect(page).toHaveURL(url=>url.pathname.endsWith("/invoices")&&url.searchParams.get("invoice")===paid.id&&url.searchParams.get("view")==="finance-history");}
        await page.locator(".school-header-context").getByRole("link",{name:"الرسوم والمدفوعات",exact:true}).click();
        await expect(page).toHaveURL(url=>url.pathname.endsWith("/finance-reports")&&url.searchParams.get("student")===child&&url.searchParams.get("view")==="finance-history");
      }
    }finally{await context.close();}
  }finally{await school.close();}
});
