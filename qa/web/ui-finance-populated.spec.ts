import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { devices, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { schoolFixtures, type FixtureSchool } from "../fixtures/school";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolClock as clock } from "../fixtures/clock";
import { fixtureApi } from "../support/api";
import { localOrigin, performanceProduction } from "../support/target";
import {browserOptionsFor} from "../support/editor-platform";
import { invoiceDetail, invoicePreview, invoiceBatch } from "../../packages/contracts/src/finance/invoices";
import { receiptDetail, receiptMutation } from "../../packages/contracts/src/finance/receipts";

// Every shard seeds its own disposable QA school; no shared fixture state is required.
async function seedFinance(school: FixtureSchool, cashbookContextOnly=false) {
  await school.seed();
  const admin = await school.bearer("admin","admin");
  const { ids } = await setUpCalendar(school,admin);
  const finance = await school.bearer("finance","admin");
  const send = async (path:string,name:string,body:unknown,method:"POST"|"PUT"="POST") =>
    (await fixtureApi(school,path,{token:finance,persona:"admin",method,key:school.run+".visual-"+name,body,status:[200,201]})).payload.data;
  const pupilChoices = [
    [ids.ahmed,"Johanna Marie Sophie von Hohenlohe-Langenburg-Wiśniewska-Kowalczyk"],
    [ids.omar,"سلمى عبد الرحمن محمد"],
    [ids.other,"أمينة"],
  ] as const;
  for(const [id,name] of (cashbookContextOnly?pupilChoices.slice(0,1):pupilChoices)){
    const path="/finance/children/"+id+"/payer";
    const profile=(await fixtureApi(school,path,{token:finance,persona:"admin"})).payload.data;
    const guardian=profile.choices.find((one:{displayName:string})=>one.displayName===name);
    expect(guardian?.id).toBeTruthy();
    const active=[...profile.designations].filter((x:{effectiveFromMonth:string})=>x.effectiveFromMonth<=clock.month).sort((a:{effectiveFromMonth:string},b:{effectiveFromMonth:string})=>b.effectiveFromMonth.localeCompare(a.effectiveFromMonth))[0];
    if(active?.guardianId!==guardian.id)await send(path,"payer-"+id,{guardianId:guardian.id,effectiveFromMonth:clock.month,revision:profile.revision},"PUT");
  }
  const cases=[
    {pupil:ids.ahmed,amount:3200,paid:3200,label:"A",ar:"رحلة مدرسية",de:"Schulausflug"},
    {pupil:ids.omar,amount:3200,paid:1200,label:"B",ar:"كتب مدرسية",de:"Schulbücher"},
    {pupil:ids.ahmed,amount:5100,paid:0,label:"C",ar:"مواد تعليمية",de:"Lernmaterial"},
    {pupil:ids.other,amount:7000,paid:0,label:"D",ar:"نشاط مدرسي",de:"Schulaktivität"},
    {pupil:ids.ahmed,amount:1700,paid:0,label:"E",ar:"أدوات مدرسية",de:"Schulbedarf"},
  ];
  const records=[];
  for(const row of (cashbookContextOnly?cases.slice(0,1):cases)){
    const preview=invoicePreview.parse(await send("/finance/invoice-previews","preview-"+row.label,{kind:"manual",period:clock.month,studentIds:[row.pupil],chargeSourceId:randomUUID(),lineItems:[{titleAr:row.ar,titleDe:row.de,amountMinor:row.amount}]}));
    expect(preview.rows[0]?.outcome).toBe("ready");
    const batch=invoiceBatch.parse(await send("/finance/invoice-batches","issue-"+row.label,{previewId:preview.previewId,revision:preview.revision}));
    expect(batch.issuedIds).toHaveLength(1);
    const id=batch.issuedIds[0];
    let invoice=invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+id,{token:finance,persona:"admin"})).payload.data);
    let receiptId:string|undefined;
    if(row.paid){
      const receipt=receiptMutation.parse(await send("/finance/receipts","receipt-"+row.label,{externalReceiptRef:school.run+"-VISUAL-"+row.label,method:"cash",receivedDate:clock.day,currency:invoice.currency,amountMinor:row.paid,verified:true,allocations:[{invoiceId:id,invoiceRevision:invoice.revision,amountMinor:row.paid}]}));
      receiptId=receipt.id;
      invoice=invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+id,{token:finance,persona:"admin"})).payload.data);
    }
    expect(invoice.state).toBe(row.paid===row.amount?"paid":row.paid>0?"partial":"unpaid");
    expect(invoice.balanceMinor).toBe(row.amount-row.paid);
    expect(invoice.allocatedMinor).toBe(row.paid);
    records.push({invoice,receiptId,label:row.label});
  }
  await send("/finance/cashbook","donation",{kind:"donation",date:clock.day,amountMinor:5000,description:"QA Spende – تبرع تجريبي"});
  await send("/finance/cashbook","expense",{kind:"expense",date:clock.day,amountMinor:1000,description:"QA Material – أدوات مدرسية"});
  return records;
}
const output="qa-artifacts/ui-after/";
async function capture(page:Page,name:string){
  const main=page.locator(".school-content");
  await expect(main.locator("h1").first()).toBeVisible();
  // Closed disclosures intentionally defer their reads (including the
  // payer statement). Do not require hidden loaders to disappear before a
  // screenshot; explicitly exercise and verify the disclosed read below.
  const shown=":not(details:not([open]) *):visible";
  await expect(main.locator('[data-async-state="loading"]'+shown)).toHaveCount(0);
  await expect(main.locator(':is([data-async-state="error"],[data-async-state="forbidden"],[data-async-state="offline"])'+shown)).toHaveCount(0);
  expect(await main.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await main.evaluate(el=>el.scrollTop=0);
  await page.screenshot({path:output+name+"-top.png",animations:"disabled"});
  const scrollable=await main.evaluate(el=>el.scrollHeight>el.clientHeight+10);
  if(scrollable){
    await main.evaluate(el=>el.scrollTop=el.scrollHeight);
    await page.screenshot({path:output+name+"-bottom.png",animations:"disabled"});
  }
}

test("populated finance: actual synthetic invoices, receipts, balance, PDF links and review actions",async({browser})=>{
  test.setTimeout(720_000);
  const school=schoolFixtures();
  try{
    const records=await seedFinance(school);
    mkdirSync(output,{recursive:true});
    const scenarios=[
      {actor:"admin",persona:"admin",locale:"de",record:"A"},
      {actor:"admin",persona:"admin",locale:"ar",record:"B"},
      {actor:"guardian-de",persona:"guardian",locale:"de",record:"A"},
      {actor:"guardian-ar",persona:"guardian",locale:"ar",record:"B"},
    ] as const;
    const selectedScenario=process.env.QA_FINANCE_SCENARIO;
    const selectedWidth=process.env.QA_FINANCE_WIDTH;
    if(selectedScenario&&!scenarios.some(s=>s.actor+"-"+s.locale===selectedScenario))throw new Error("Unknown finance scenario: "+selectedScenario);
    if(selectedWidth&&!["320","390","430","1280"].includes(selectedWidth))throw new Error("Unknown finance width: "+selectedWidth);
    for(const s of scenarios.filter(s=>!selectedScenario||s.actor+"-"+s.locale===selectedScenario)){
      const token=await school.bearer(s.actor,s.persona);
      const context=await browser.newContext({...(browser.browserType().name()==="webkit"?devices["iPhone 13"]:{}),baseURL:localOrigin,locale:s.locale==="ar"?"ar-EG":"de-DE"});
      try{
        await context.addCookies([
          {name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax"},
          // Browser writes use the same CSRF contract as an ordinary signed-in web session.
          {name:"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,sameSite:"Lax"},
        ]);
        let page=await context.newPage();
        const record=records.find(x=>x.label===s.record)!;
        const actorOptions={token,persona:s.persona,locale:s.locale};
        const visibleInvoice=invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+record.invoice.id,actorOptions)).payload.data);
        expect(visibleInvoice.receiptIds).toHaveLength(1);
        const visibleReceiptId=visibleInvoice.receiptIds[0];
        const receiptResponse=await fixtureApi(school,"/finance/receipts/"+visibleReceiptId,actorOptions);
        const visibleReceipt=receiptDetail.parse(receiptResponse.payload.data);
        expect(visibleReceipt.id).toBe(visibleReceiptId);
        expect(visibleReceipt.scope).toBe(s.persona==="admin"?"staff":"payer");
        expect(visibleReceipt.amountMinor).toBe(s.record==="A"?3200:1200);
        expect(visibleReceipt.appliedMinor).toBe(visibleReceipt.amountMinor);
        expect(visibleReceipt.allocations.map(x=>x.invoiceId)).toEqual([record.invoice.id]);
        for(const path of ["/finance/invoices/"+record.invoice.id+"/pdf","/finance/receipts/"+visibleReceiptId+"/pdf"]){
          const doc=await fixtureApi(school,path+"?locale="+s.locale,actorOptions);
          expect(doc.response.headers.get("content-type")).toContain("application/pdf");
          expect(doc.response.headers.get("cache-control")).toContain("no-store");
          const bytes=Buffer.from(await doc.response.arrayBuffer());
          expect(bytes.subarray(0,8).toString()).toBe("%PDF-1.4");
          expect(bytes.subarray(-30).toString()).toContain("%%EOF");
        }
        if(s.persona==="guardian"){
          expect(receiptResponse.payload.data).not.toHaveProperty("externalReceiptRef");
          expect(receiptResponse.payload.data).not.toHaveProperty("history");
          expect(receiptResponse.payload.data).not.toHaveProperty("remainderMinor");
          const otherActor=s.actor==="guardian-de"?"guardian-ar":"guardian-de";
          const other=records.find(x=>x.label===(s.record==="A"?"B":"A"))!;
          const otherToken=await school.bearer(otherActor,"guardian");
          const otherInvoice=invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+other.invoice.id,{token:otherToken,persona:"guardian"})).payload.data);
          expect(otherInvoice.receiptIds).toHaveLength(1);
          const otherReceiptId=otherInvoice.receiptIds[0];
          for(const path of ["/finance/invoices/"+other.invoice.id,"/finance/invoices/"+other.invoice.id+"/pdf",
            "/finance/receipts/"+otherReceiptId,"/finance/receipts/"+otherReceiptId+"/pdf",
            "/finance/receipts/"+record.receiptId,"/finance/receipts/"+record.receiptId+"/pdf"]){
            await fixtureApi(school,path,{...actorOptions,status:404});
          }
        }
        const root="/"+s.locale+"/school/more/";
        for(const [width,theme] of ([[320,"dark"],[390,"light"],[430,"light"],[1280,"light"]] as const).filter(([w])=>!selectedWidth||String(w)===selectedWidth)){
          await page.setViewportSize({width,height:844});
          await page.emulateMedia({colorScheme:theme,reducedMotion:"reduce"});
          const prefix="finance-populated-"+s.actor+"-"+s.locale+"-"+width+"-"+theme+"-";
          async function go(route:string){
            // Full-document navigation is intentionally isolated from the previous dev page.
            // Actual in-app receipt link clicks below remain exercised.
            await page.close();
            page=await context.newPage();
            await page.setViewportSize({width,height:844});
            await page.emulateMedia({colorScheme:theme,reducedMotion:"reduce"});
            const response=await page.goto(root+route);
            expect(response?.status()).toBe(200);
            const requested=new URL(root+route,localOrigin);
            if(s.persona==="admin"&&route==="invoices"){
              // Staff FamilyFinance records the current school period in the URL.
              requested.searchParams.set("period",clock.month);
            }
            await expect(page).toHaveURL(requested.href);
          }
          await go("finance-reports");
          const primaryLabels=s.persona==="admin"?
            (s.locale==="ar"?["رصيد الخزنة الحالي","إجمالي المتبقي"]:["Aktueller Kassenbestand","Offen"]):
            [s.locale==="ar"?"المبلغ المتبقي":"Offener Betrag"];
          for(const label of primaryLabels){
            const metric=page.locator("main small").and(page.getByText(label,{exact:true})).locator("..").locator(":scope > strong");
            await expect(metric).toBeVisible();
            await expect(metric).toHaveCSS("font-size","36px");
            await expect(metric).toHaveCSS("font-variant-numeric","tabular-nums");
            const layout=await metric.evaluate(el=>{
              const range=document.createRange();range.selectNodeContents(el);
              const box=el.getBoundingClientRect();
              const rects=Array.from(range.getClientRects()).filter(rect=>rect.width>0);
              return {lineHeight:Number.parseFloat(getComputedStyle(el).lineHeight),painted:rects.length>0,
                fits:rects.every(rect=>rect.left>=box.left-1&&rect.right<=box.right+1),
                viewport:document.documentElement.scrollWidth-document.documentElement.clientWidth};
            });
            expect(layout.lineHeight).toBeCloseTo(44,1);
            expect(layout.painted&&layout.fits).toBe(true);
            expect(layout.viewport).toBeLessThanOrEqual(1);
          }
          await capture(page,prefix+"overview");
          if(s.persona==="admin"&&width===320){
            const advanced=page.getByText(s.locale==="ar"?"تفاصيل الحساب":"Weitere Kennzahlen",{exact:true}).first();
            await advanced.click();
            const rows=advanced.locator("..").locator("dl > div");
            expect(await rows.count()).toBeGreaterThan(3);
            for(const row of await rows.all()){
              const dt=row.locator("dt"),dd=row.locator("dd");
              const a=await dt.boundingBox(),b=await dd.boundingBox();
              expect(Math.abs(a!.y-b!.y)).toBeLessThan(Math.max(a!.height,b!.height));
              if(s.locale==="de")expect(b!.x).toBeGreaterThanOrEqual(a!.x+a!.width-1);
            }
            await capture(page,prefix+"overview-advanced");
          }
          if(s.persona==="guardian"&&(width===320||width===390)){
            const disclosure=page.locator("details[data-parent-finance-history]");
            const summary=disclosure.locator(":scope > summary");
            await expect(summary).toHaveText(s.locale==="ar"?"حركات كشف الحساب":"Buchungsvorgänge");
            await expect(disclosure).not.toHaveAttribute("open","");
            const [statement]=await Promise.all([
              page.waitForResponse(r=>r.request().method()==="GET"&&new URL(r.url()).pathname==="/api/v1/finance/reports/statement",{timeout:30_000}),
              summary.click(),
            ]);
            expect(statement.status()).toBe(200);
            await expect(disclosure).toHaveAttribute("open","");
            await expect(disclosure.locator("ul > li h3").first()).toBeVisible();
            await expect(disclosure.locator('a[href*="invoice='+record.invoice.id+'"]').first()).toBeVisible();
            await capture(page,prefix+"overview-expanded");
          }
          await go("invoices");
          if(s.persona==="admin"){
            // The approved root groups by family. Open its real flat-list
            // action before looking for invoice detail links.
            const all=page.getByRole("link",{name:s.locale==="ar"?"كل الفواتير":"Alle Rechnungen",exact:true});
            await expect(all).toBeVisible();
            await all.click();
            await expect(page).toHaveURL(url=>url.pathname===root+"invoices"&&url.searchParams.get("view")==="all"&&url.searchParams.get("period")===clock.month);
          }
          await expect(page.locator('a[href*="/invoices?invoice='+record.invoice.id+'"]')).toBeVisible();
          if(s.persona==="admin")for(const row of records)await expect(page.locator('a[href*="/invoices?invoice='+row.invoice.id+'"]')).toBeVisible();
          else {
            const foreign=records.find(x=>x.label===(s.record==="A"?"B":"A"))!;
            await expect(page.locator('a[href*="/invoices?invoice='+foreign.invoice.id+'"]')).toHaveCount(0);
            await expect(page.locator(".school-content input[type=search]")).toHaveCount(0);
          }
          if(width<=430){
            const row=page.locator('a[href*="/invoices?invoice='+record.invoice.id+'"]');
            const name=row.locator("strong").first();
            await expect(name).toHaveText(record.invoice.studentName);
            const rowBounds=await row.boundingBox(),nameBounds=await name.boundingBox();
            expect(nameBounds!.width).toBeGreaterThan(rowBounds!.width*0.75);
          }
          await capture(page,prefix+"invoices");
          await go("invoices?invoice="+record.invoice.id);
          const invoicePdfLink=page.locator('a[download][href*="/finance/invoices/"]');
          await expect(invoicePdfLink).toBeVisible();
          await expect(invoicePdfLink).toHaveAttribute("href","/api/v1/finance/invoices/"+record.invoice.id+"/pdf?locale="+s.locale);
          if(s.locale==="de"){
            const amount=(visibleInvoice.balanceMinor/100).toFixed(2).replace(".",",");
            await expect(page.getByText(new RegExp(amount+"\\s*€")).first()).toBeVisible();
          }
          if(s.persona==="admin"){
            const paymentLink=page.locator(`a[href*="record-payment?invoice=${record.invoice.id}"]`);
            await expect(paymentLink).toHaveCount(visibleInvoice.balanceMinor>0?1:0);
          }
          await capture(page,prefix+"invoice-detail");
          // Follow the invoice's persona-scoped receipt link, not the staff ledger ID.
          const receiptLink=page.locator('.school-content a[href*="/receipts?receipt="]');
          await expect(receiptLink).toHaveCount(1);
          const receiptHref=await receiptLink.getAttribute("href");
          expect(receiptHref).toBe(root+"receipts?receipt="+visibleReceiptId+"&invoice="+record.invoice.id);
          if(s.persona==="admin")expect(receiptHref).toContain("receipt="+record.receiptId);
          else expect(receiptHref).not.toContain("receipt="+record.receiptId);
          await receiptLink.click();
          const receiptPdfLink=page.locator('a[download][href*="/finance/receipts/"]');
          await expect(receiptPdfLink).toBeVisible();
          await expect(receiptPdfLink).toHaveAttribute("href","/api/v1/finance/receipts/"+visibleReceiptId+"/pdf?locale="+s.locale);
          await capture(page,prefix+"receipt-detail");
          if(s.persona==="admin"){
            if(width===390){
              const payerProfile=(await fixtureApi(school,"/finance/children/"+record.invoice.studentId+"/payer",actorOptions)).payload.data;
              const active=payerProfile.designations.filter((d:{effectiveFromMonth:string})=>d.effectiveFromMonth<=clock.month)
                .sort((a:{effectiveFromMonth:string},b:{effectiveFromMonth:string})=>b.effectiveFromMonth.localeCompare(a.effectiveFromMonth))[0];
              await go("fee-settings?student="+record.invoice.studentId);
              await expect(page.locator(".school-content select").filter({has:page.locator(`option[value="${active.guardianId}"]`)})).toHaveValue(active.guardianId);
            }
            await go("receipts");
            await expect(page.locator('a[href*="receipt='+record.receiptId+'"]')).toBeVisible();
            await capture(page,prefix+"receipts");
            await go("receipts?view=cashbook");
            await expect(page.getByText("QA Spende – تبرع تجريبي",{exact:true})).toBeVisible();
            await expect(page.getByText("QA Material – أدوات مدرسية",{exact:true})).toBeVisible();
            await capture(page,prefix+"cashbook");
            if(width===320||width===390){
              await page.getByText(s.locale==="ar"?"تفاصيل الشهر":"Monatsdetails",{exact:true}).click();
              await page.getByRole("button",{name:s.locale==="ar"?"إضافة حركة":"Neue Buchung",exact:true}).click();
              await expect(page.locator('.school-content textarea')).toBeVisible();
              await capture(page,prefix+"cashbook-expanded");
            }
            if(width===320||width===390){
              const unpaid=records.find(x=>x.label==="C")!.invoice;
              await go("record-payment?invoice="+unpaid.id);
              await expect(page.getByRole("button",{name:s.locale==="ar"?"تأكيد السداد":"Zahlung bestätigen",exact:true})).toBeEnabled();
              await expect(page.locator(".school-content input[type=checkbox]")).toHaveCount(0);
              await expect(page.locator(".school-content input[inputmode=decimal]")).toHaveCount(1);
              await capture(page,prefix+"simple-payment");
              await go("record-payment?advanced=1&invoice="+unpaid.id);
              // A manually entered cash amount must not be overwritten when an invoice is selected.
              const received=page.locator(".school-content input[inputmode=decimal]").first();
              await received.fill("100.00");
              await page.getByRole("button",{name:s.locale==="ar"?"+ اختيار فاتورة (اختياري)":"+ Rechnung auswählen (optional)",exact:true}).click();
              const partial=records.find(x=>x.label==="B")!.invoice;
              await expect(page.locator(".school-content li").filter({hasText:partial.invoiceNumber})).toHaveCount(0);
              const unrelated=records.find(x=>x.label==="D")!.invoice;
              await expect(page.locator(".school-content li").filter({hasText:unrelated.invoiceNumber})).toHaveCount(0);
              const extra=records.find(x=>x.label==="E")!.invoice;
              const option=page.locator(".school-content li").filter({hasText:extra.invoiceNumber});
              await option.getByRole("button",{name:s.locale==="ar"?"اختيار الفاتورة":"Rechnung auswählen",exact:true}).click();
              await expect(received).toHaveValue("100.00");
              const remove=page.getByRole("button",{name:s.locale==="ar"?"حذف":"Entfernen",exact:true});
              await remove.last().click();
              await expect(received).toHaveValue("100.00");
              // In suggestion mode, removal must reduce the total rather than create an unintended credit.
              await go("record-payment?advanced=1&invoice="+unpaid.id);
              // go() closes the old Page; recreate every page-bound locator after navigation.
              const suggested=page.locator(".school-content input[inputmode=decimal]").first();
              const initialAmount=(unpaid.balanceMinor/100).toFixed(2);
              await expect(suggested).toHaveValue(initialAmount);
              await page.getByRole("button",{name:s.locale==="ar"?"+ اختيار فاتورة (اختياري)":"+ Rechnung auswählen (optional)",exact:true}).click();
              await page.locator(".school-content li").filter({hasText:extra.invoiceNumber}).getByRole("button",{name:s.locale==="ar"?"اختيار الفاتورة":"Rechnung auswählen",exact:true}).click();
              await expect(suggested).toHaveValue(((unpaid.balanceMinor+extra.balanceMinor)/100).toFixed(2));
              await page.getByRole("button",{name:s.locale==="ar"?"حذف":"Entfernen",exact:true}).last().click();
              await expect(suggested).toHaveValue(initialAmount);
              const checkbox=page.locator(".school-content input[type=checkbox]").first();
              await checkbox.check();
              const review=page.getByRole("button",{name:s.locale==="ar"?"مراجعة":"Prüfen",exact:true});
              await expect(review).toBeEnabled();
              await capture(page,prefix+"payment-form");
              await review.click();
              await expect(page.getByRole("button",{name:s.locale==="ar"?"تأكيد":"Bestätigen",exact:true})).toBeVisible();
              await capture(page,prefix+"payment-review");
            }
            if(s.locale==="ar"&&width===1280){
              const item=records.find(x=>x.label==="C")!.invoice;
              await go("record-payment?invoice="+item.id);
              const amount=page.locator(".school-content input[inputmode=decimal]");
              const confirm=page.getByRole("button",{name:"تأكيد السداد",exact:true});
              await amount.fill("0");
              await confirm.click();
              await expect(page.getByText("اكتب مبلغًا أكبر من صفر ولا يتجاوز المتبقي.",{exact:true})).toBeVisible();
              await amount.fill((item.balanceMinor/100).toFixed(2));
              const posted=page.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname==="/api/v1/finance/receipts");
              await confirm.click();
              const response=await posted;
              expect(response.status(),"browser receipt write").toBe(201);
              await expect(page.getByRole("heading",{name:"تم تسجيل السداد",exact:true})).toBeVisible();
              const after=invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+item.id,actorOptions)).payload.data);
              expect(after.state).toBe("paid");
              expect(after.balanceMinor).toBe(0);
              expect(after.receiptIds).toHaveLength(1);
              // The browser issues an additional invoice directly and records a real partial refund.
              await go("issue-invoices?student="+item.studentId+"&period="+clock.month);
              await page.getByRole("combobox",{name:"نوع الفاتورة",exact:true}).selectOption("manual");
              await page.getByLabel("البند بالعربي",{exact:true}).fill("نشاط اختباري جديد");
              await page.getByLabel("البند بالألماني",{exact:true}).fill("QA Zusatzaktivität");
              await page.locator(".school-content input[inputmode=decimal]").fill("12.34");
              const due=page.getByLabel("تاريخ الاستحقاق",{exact:true});
              const dueDate=clock.month+"-25";
              const [previewResponse]=await Promise.all([
                page.waitForResponse(r=>{
                  if(r.request().method()!=="POST"||new URL(r.url()).pathname!=="/api/v1/finance/invoice-previews")return false;
                  const input=r.request().postDataJSON();
                  return input?.kind==="manual"&&input?.dueDate===dueDate&&input?.studentIds?.[0]===item.studentId;
                },{timeout:30_000}),
                due.fill(dueDate),
              ]);
              await expect(due).toHaveValue(dueDate);
              expect(previewResponse.status()).toBe(201);
              const manual=invoicePreview.parse((await previewResponse.json()).data);
              expect(manual.rows).toHaveLength(1);
              expect(manual.rows[0]).toMatchObject({studentId:item.studentId,outcome:"ready",totalMinor:1234});
              await expect(page.getByRole("heading",{name:"ملخص الإصدار",exact:true})).toBeVisible();
              const issue=page.getByRole("button",{name:"إنشاء فاتورة",exact:true});
              await expect(issue).toBeEnabled();
              const [issued]=await Promise.all([
                page.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname==="/api/v1/finance/invoice-batches",{timeout:30_000}),
                issue.click(),
              ]);
              expect(issued.status()).toBe(201);
              const batch=invoiceBatch.parse((await issued.json()).data);
              expect(batch.issuedIds).toHaveLength(1);
              await expect(page.getByRole("heading",{name:"تم إصدار الفواتير",exact:true})).toBeVisible();
              await go("receipts?receipt="+after.receiptIds[0]);
              await page.getByText("تسجيل مبلغ مرتجع",{exact:true}).click();
              await page.getByLabel("المبلغ المرتجع",{exact:true}).fill("1.00");
              await page.getByLabel("سبب الاسترداد",{exact:true}).fill("QA partial refund");
              const [refunding]=await Promise.all([
                page.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname===`/api/v1/finance/receipts/${after.receiptIds[0]}/refunds`,{timeout:30_000}),
                page.getByRole("button",{name:"تأكيد رد المبلغ",exact:true}).click(),
              ]);
              expect(refunding.status()).toBe(201);
              await expect(page.getByText("تم تسجيل رد المبلغ",{exact:true})).toBeVisible();
              const refunded=invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+item.id,actorOptions)).payload.data);
              expect(refunded.balanceMinor).toBe(100);

            }
          }
        }
      }finally{await context.close();}
    }
  }finally{await school.close();}
});

const paymentProfile=process.env.QA_V3_PAYMENT_PROFILE;
const paymentBrowserOptions=paymentProfile?{...browserOptionsFor(paymentProfile),isMobile:paymentProfile!=="web"}:{viewport:{width:390,height:844}};
test("UI-T04-05 pending payment rejects same-document Back without a duplicate receipt", async ({ page, context, browser, browserName }) => {
  test.skip(browserName !== "chromium", "Cancelable Navigation API traversal is verified in Chromium; fallback coverage remains separate.");
  test.setTimeout(120_000);
  if(!paymentProfile){await verifyPendingPaymentExit(page,context,"history");return;}
  const configured=await browser.newContext({...paymentBrowserOptions,baseURL:localOrigin,serviceWorkers:"block"});
  try{await verifyPendingPaymentExit(await configured.newPage(),configured,"history");}
  finally{await configured.close();}
});

test("UI-T04-05 pending payment guards the explicit Back fallback in WebKit", async ({ browser, browserName }) => {
  test.skip(browserName !== "webkit", "This covers the explicit Back fallback, not Navigation API support.");
  test.setTimeout(120_000);
  const context=await browser.newContext({...paymentBrowserOptions,baseURL:localOrigin,serviceWorkers:"block"});
  try { await verifyPendingPaymentExit(await context.newPage(),context,"explicit"); }
  finally { await context.close(); }
});

test("UI-T04-05 advanced receipt keeps review and one authoritative completion during Back",async ({browser,browserName})=>{
  test.skip(browserName!=="chromium"&&browserName!=="webkit","Qualify the two supported Back behaviors, separately.");
  test.setTimeout(120_000);
  const context=await browser.newContext({...paymentBrowserOptions,baseURL:localOrigin,serviceWorkers:"block"});
  try { await verifyPendingPaymentExit(await context.newPage(),context,browserName==="chromium"?"history":"explicit","advanced"); }
  finally { await context.close(); }
});

test("UI-T04-05 session expiry hides the pending receipt before its request is released",async ({browser,browserName})=>{
  test.skip(browserName!=="chromium"&&browserName!=="webkit","Use the two real browser engines with fresh isolated cookies.");
  test.setTimeout(120_000);
  const context=await browser.newContext({baseURL:localOrigin,viewport:{width:390,height:844},serviceWorkers:"block"});
  try { await verifyPendingPaymentExit(await context.newPage(),context,"explicit","simple","expiry"); }
  finally { await context.close(); }
});

async function verifyPendingPaymentExit(page:Page,context:BrowserContext,exit:"history"|"explicit",variant:"simple"|"advanced"="simple",outcome:"receipt"|"expiry"="receipt") {
  const school = schoolFixtures();
  let release = () => {};
  try {
    const records = await seedFinance(school);
    const invoice = records.find(row => row.label === "C")!.invoice;
    const token = await school.bearer("finance", "admin");
    await context.addCookies([
      { name:"madrasty-session",value:token,url:localOrigin,httpOnly:true,sameSite:"Lax" },
      { name:"madrasty-csrf",value:"a".repeat(64),url:localOrigin,sameSite:"Lax" },
      { name:"madrasty-ui-locale",value:"de",url:localOrigin },
    ]);
    const held=new Promise<void>(resolve=>{release=resolve;});
    let attempts=0;
    const router=exit==="explicit"?context:page;
    await router.route(localOrigin+"/api/v1/finance/receipts",async route=>{
      if(route.request().method()==="POST"){
        attempts++;
        await held;
        if(outcome==="expiry"){await route.abort().catch(()=>undefined);return;}
      }
      await route.continue();
    });
    const from = `/de/school/more/invoices?invoice=${invoice.id}`;
    await page.goto(from);
    await page.locator(`a[href*="record-payment?invoice=${invoice.id}"]`).click();
    await expect(page).toHaveURL(/\/record-payment\?/);
    if(variant==="advanced"){
      await page.getByText("Weitere Optionen",{exact:true}).click();
      await page.getByRole("link",{name:"Mehrere Rechnungen oder Überzahlung",exact:true}).click();
      await expect(page).toHaveURL(url=>url.searchParams.get("advanced")==="1"&&url.searchParams.get("invoice")===invoice.id);
      await page.getByRole("checkbox",{name:"Ich habe den externen Geldeingang bestätigt",exact:true}).check();
      await page.getByRole("button",{name:"Prüfen",exact:true}).click();
      expect(attempts).toBe(0);
    }
    if(paymentProfile)await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",paymentProfile);
    const paymentUrl=page.url();
    const payment=page.getByRole("button",{name:variant==="advanced"?"Bestätigen":"Zahlung bestätigen",exact:true});
    await payment.click();
    await expect.poll(()=>attempts).toBe(1);
    if(outcome==="expiry"){
      await expect(payment).toBeDisabled();
      // Leave the actual request held until the normal refocus handler sees a
      // genuine session rejection. Never let a held money write reach the provider.
      await school.expireSession(token);
      const rejected=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/auth/session"&&[401,403].includes(response.status()));
      await page.evaluate(()=>window.dispatchEvent(new Event("focus")));
      await rejected;
      await expect(page).toHaveURL(/\/account\/sign-in(?:\?.*)?$/);
      await expect(page.locator(".school-shell")).toHaveCount(0);
      await expect(payment).toHaveCount(0);
      const signInPassword=page.locator('input[name="password"]');
      await expect(signInPassword).toBeVisible();
      await expect(signInPassword).toHaveValue("");
      const engine=context.browser()?.browserType().name();
      expect(["chromium","webkit"]).toContain(engine);
      mkdirSync("qa-artifacts/ui-after",{recursive:true});
      await page.locator("form").filter({has:signInPassword}).screenshot({
        path:`qa-artifacts/ui-after/payment-expired-${engine}-signed-out.png`,
        animations:"disabled",
      });
      release();
      const observer=await school.bearer("finance","admin");
      const unchanged=(await fixtureApi(school,`/finance/invoices/${invoice.id}`,{token:observer,persona:"admin"})).payload.data;
      expect(unchanged.balanceMinor).toBe(invoice.balanceMinor);
      expect(unchanged.receiptIds).toEqual(invoice.receiptIds);
      expect(attempts).toBe(1);
      return;
    }
    const back=page.getByRole("link",{name:"Zurück",exact:true});
    if(exit==="history")await page.goBack({timeout:2500}).catch(()=>undefined);
    else{
      await expect(back).toHaveAttribute("aria-disabled","true");
      // A focused anchor can still receive Enter even while marked aria-disabled.
      await back.focus();
      await page.keyboard.press("Enter");
    }
    await expect(page).toHaveURL(paymentUrl);
    await expect(page.getByText("Warte auf den Abschluss der Zahlungserfassung, bevor du die Seite verlässt.")).toBeVisible();
    await expect(payment).toBeDisabled();
    const advanceCapture=exit==="history"?"chromium":"webkit";
    if(variant==="advanced"){
      await expect(page.getByRole("button",{name:"Bearbeiten",exact:true})).toBeDisabled();
      mkdirSync("qa-artifacts/ui-after",{recursive:true});
      await page.screenshot({path:`qa-artifacts/ui-after/payment-back-advanced-${advanceCapture}-pending.png`});
    }
    if(exit==="explicit"&&variant==="simple"){
      mkdirSync("qa-artifacts/ui-after",{recursive:true});
      await page.screenshot({path:"qa-artifacts/ui-after/payment-back-webkit-pending.png"});
    }
    if(paymentProfile){
      mkdirSync("qa-artifacts/ui-after",{recursive:true});
      await page.screenshot({path:`qa-artifacts/ui-after/payment-profile-${paymentProfile}-${variant}-held.png`});
    }
    const receipt=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/finance/receipts"&&response.request().method()==="POST");
    release();
    expect((await receipt).status()).toBe(201);
    const confirmed=(await fixtureApi(school,`/finance/invoices/${invoice.id}`,{token,persona:"admin"})).payload.data;
    expect(confirmed.balanceMinor).toBe(0);
    if(variant==="advanced"){
      await expect(page.getByRole("status").filter({hasText:"Beleg erfasst"})).toBeVisible();
      await expect(payment).toHaveCount(0);
      await page.screenshot({path:`qa-artifacts/ui-after/payment-back-advanced-${advanceCapture}-confirmed.png`});
    }
    if(exit==="explicit"){
      if(variant==="simple"){
        await expect(page.getByRole("heading",{name:"Zahlung erfasst",exact:true})).toBeVisible();
        await page.screenshot({path:"qa-artifacts/ui-after/payment-back-webkit-confirmed.png"});
      }
      await expect(back).toBeEnabled();
      const href=await back.getAttribute("href");
      expect(href).toMatch(/\/invoices/);
      await back.click();
      await expect(page).toHaveURL(new URL(href!,localOrigin).href);
    }
    expect(attempts).toBe(1);
  } finally { release();await school.close(); }
}

test("UI-T04-04 staged payment amount requires explicit discard before returning to invoice",async({browser})=>{
  test.setTimeout(100_000);
  const school=schoolFixtures();
  const context=await browser.newContext({...paymentBrowserOptions,baseURL:localOrigin,serviceWorkers:"block"});
  try {
    const records=await seedFinance(school);
    const invoice=records.find(row=>row.label==="C")!.invoice;
    const token=await school.bearer("finance","admin");
    await context.addCookies([
      {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
      {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:"a".repeat(64),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
      {name:"madrasty-ui-locale",value:"de",url:localOrigin},
    ]);
    const read=async()=>invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+invoice.id,{token,persona:"admin"})).payload.data);
    const before=await read();
    const paymentUrl="/de/school/more/record-payment?invoice="+invoice.id;
    let receipts=0;
    if(process.env.QA_V3_FINANCE_TASK_SHELL==="1"){
      const page=await context.newPage();
      page.on("request",request=>{
        if(request.method()==="POST"&&new URL(request.url()).pathname==="/api/v1/finance/receipts")receipts++;
      });
      const scope=invoice.period;
      const nav=page.getByRole("navigation",{name:"Buchhaltung",exact:true});
      const schoolNav=page.locator(".school-nav");
      const invoiceDetails=(url:URL)=>url.pathname.endsWith("/invoices")&&url.searchParams.get("invoice")===invoice.id&&url.searchParams.get("period")===scope;
      const payment=(url:URL)=>url.pathname.endsWith("/record-payment")&&url.searchParams.get("invoice")===invoice.id&&url.searchParams.get("period")===scope;
      const amount=page.getByRole("textbox",{name:/^Erhaltener Betrag/});
      const back=page.getByRole("link",{name:"Zurück",exact:true});
      const dialog=page.getByRole("dialog",{name:"Nicht gespeicherte Änderungen verwerfen?",exact:true});
      const enter=page.getByRole("link",{name:"Zahlung erfassen",exact:true});
      const reports=await page.goto("/de/school/more/finance-reports?period="+scope);
      expect(reports?.status()).toBe(200);
      await expect(page).toHaveURL(url=>url.pathname.endsWith("/finance-reports")&&url.searchParams.get("period")===scope);
      if(paymentProfile)await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",paymentProfile);
      await expect(schoolNav).toBeVisible();
      await expect(nav.getByRole("link",{name:"Übersicht",exact:true})).toHaveAttribute("aria-current","page");
      await expect(nav.getByRole("link",{name:"Kasse & Bank",exact:true})).toHaveAttribute("href",/view=cashbook.*month=/);
      await nav.getByRole("link",{name:"Rechnungen",exact:true}).click();
      await expect(page).toHaveURL(url=>url.pathname.endsWith("/invoices")&&url.searchParams.get("period")===scope);
      await expect(nav.getByRole("link",{name:"Rechnungen",exact:true})).toHaveAttribute("aria-current","page");
      await page.getByRole("link",{name:"Alle Rechnungen",exact:true}).click();
      await expect(page).toHaveURL(url=>url.searchParams.get("view")==="all"&&url.searchParams.get("period")===scope);
      if(process.env.QA_V3_FINANCE_QUICK_SHELL==="1"){
        const quick=page.locator(`a[href*="/record-payment?invoice=${invoice.id}&from=list"]`);
        await expect(quick).toHaveCount(1);
        await quick.click();
        await expect(page).toHaveURL(url=>payment(url)&&url.searchParams.get("from")==="list");
        await expect(amount).toBeVisible({timeout:25_000});
        await expect(nav).toHaveCount(0);
        await expect(schoolNav).toHaveCount(0);
        await expect(back).toHaveCount(1);
        await amount.fill("12,34");
        await back.click();
        await dialog.getByRole("button",{name:"Abbrechen",exact:true}).click();
        await expect(amount).toHaveValue("12,34");
        await expect(page).toHaveURL(url=>payment(url)&&url.searchParams.get("from")==="list");
        mkdirSync("qa-artifacts/ui-after",{recursive:true});
        await page.screenshot({path:`qa-artifacts/ui-after/finance-quick-${paymentProfile}-dirty.png`,animations:"disabled"});
        await back.click();
        await dialog.getByRole("button",{name:"Änderungen verwerfen",exact:true}).click();
        await expect(page).toHaveURL(url=>url.pathname.endsWith("/invoices")&&!url.searchParams.has("invoice")&&
          url.searchParams.get("view")==="all"&&url.searchParams.get("period")===scope);
        await expect(quick).toBeVisible();
        await expect(nav.getByRole("link",{name:"Rechnungen",exact:true})).toHaveAttribute("aria-current","page");
        await page.screenshot({path:`qa-artifacts/ui-after/finance-quick-${paymentProfile}-caller.png`,animations:"disabled"});
        expect(await read()).toEqual(before);
        expect(receipts).toBe(0);
        return;
      }
      await page.locator(`a[href*="/invoices?invoice=${invoice.id}"]`).click();
      await expect(page).toHaveURL(invoiceDetails);
      const assertBrowse=async()=>{
        await expect(nav).toHaveCount(1);
        await expect(schoolNav).toHaveCount(1);
        await expect(nav.getByRole("link",{name:"Rechnungen",exact:true})).toHaveAttribute("aria-current","page");
        await expect(page.getByText(invoice.invoiceNumber,{exact:true})).toBeVisible();
      };
      const enterTask=async()=>{
        await enter.click();
        await expect(page).toHaveURL(payment);
        await expect(amount).toBeVisible({timeout:25_000});
        await expect(page.locator(".school-shell")).toHaveAttribute("data-screen-mode","task");
        await expect(nav).toHaveCount(0);
        await expect(schoolNav).toHaveCount(0);
        await expect(back).toHaveCount(1);
      };
      await assertBrowse();
      await enterTask();
      await back.click();
      await expect(page).toHaveURL(invoiceDetails);
      await assertBrowse();
      await enterTask();
      await amount.fill("12,34");
      await back.click();
      await dialog.getByRole("button",{name:"Abbrechen",exact:true}).click();
      await expect(amount).toHaveValue("12,34");
      await expect(page).toHaveURL(payment);
      mkdirSync("qa-artifacts/ui-after",{recursive:true});
      await page.screenshot({path:`qa-artifacts/ui-after/finance-task-${paymentProfile}-dirty.png`,animations:"disabled"});
      await back.click();
      await dialog.getByRole("button",{name:"Änderungen verwerfen",exact:true}).click();
      await expect(page).toHaveURL(invoiceDetails);
      await assertBrowse();
      await page.screenshot({path:`qa-artifacts/ui-after/finance-task-${paymentProfile}-caller.png`,animations:"disabled"});
      expect(await read()).toEqual(before);
      expect(receipts).toBe(0);
      return;
    }
    async function openPayment(){
      const document=await context.newPage();
      document.on("request",request=>{
        if(request.method()==="POST"&&new URL(request.url()).pathname==="/api/v1/finance/receipts")receipts++;
      });
      await document.goto(paymentUrl);
      if(paymentProfile)await expect(document.locator(".school-shell")).toHaveAttribute("data-platform",paymentProfile);
      return document;
    }
    let page=await openPayment();
    const back=()=>page.getByRole("link",{name:"Zurück",exact:true});
    const dialog=()=>page.getByRole("dialog",{name:"Nicht gespeicherte Änderungen verwerfen?",exact:true});
    const amount=()=>page.getByRole("textbox",{name:/^Erhaltener Betrag/});
    const isInvoice=(url:URL)=>url.pathname.endsWith("/invoices")&&url.searchParams.get("invoice")===invoice.id;
    await expect(amount()).toBeVisible({timeout:25_000});
    const original=await amount().inputValue();
    await back().click();
    await expect(page).toHaveURL(isInvoice,{timeout:20_000});
    // Give each draft condition a fresh document. A cold WebKit development
    // invoice navigation can still commit after Next has published its URL.
    await page.close();
    page=await openPayment();
    await expect(amount()).toHaveValue(original,{timeout:25_000});
    const staged="12,34";
    await amount().fill(staged);
    await back().click();
    await expect(dialog()).toBeVisible();
    await expect(page).toHaveURL(url=>url.pathname.endsWith("/record-payment")&&url.searchParams.get("invoice")===invoice.id);
    await dialog().getByRole("button",{name:"Abbrechen",exact:true}).click();
    await expect(back()).toBeFocused();
    await expect(amount()).toHaveValue(staged);
    expect(await read()).toEqual(before);
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    await page.screenshot({path:`qa-artifacts/ui-after/payment-dirty-${paymentProfile||"default"}-kept.png`,animations:"disabled"});
    await back().click();
    await dialog().getByRole("button",{name:"Änderungen verwerfen",exact:true}).click();
    await expect(page).toHaveURL(isInvoice,{timeout:20_000});
    expect(await read()).toEqual(before);
    // Exercise the same protected Back for a genuinely reviewed but
    // unsubmitted advanced draft, without re-seeding or writing a receipt.
    // Give each draft condition a fresh document. A cold WebKit development
    // invoice navigation can still commit after Next has published its URL.
    await page.close();
    page=await openPayment();
    await page.getByText("Weitere Optionen",{exact:true}).click();
    await page.getByRole("link",{name:"Mehrere Rechnungen oder Überzahlung",exact:true}).click();
    await expect(page).toHaveURL(url=>url.searchParams.get("advanced")==="1"&&url.searchParams.get("invoice")===invoice.id,{timeout:20_000});
    await amount().fill("57,00");
    await page.getByRole("checkbox",{name:"Ich habe den externen Geldeingang bestätigt",exact:true}).check();
    await page.getByRole("button",{name:"Prüfen",exact:true}).click();
    const confirm=page.getByRole("button",{name:"Bestätigen",exact:true});
    await expect(confirm).toBeVisible();
    await back().click();
    await expect(dialog()).toBeVisible();
    await dialog().getByRole("button",{name:"Abbrechen",exact:true}).click();
    await expect(back()).toBeFocused();
    await expect(page.getByText(/57,00.*€/)).toBeVisible();
    await expect(confirm).toBeEnabled();
    await back().click();
    await dialog().getByRole("button",{name:"Änderungen verwerfen",exact:true}).click();
    await expect(page).toHaveURL(isInvoice,{timeout:20_000});
    expect(await read()).toEqual(before);
    expect(receipts).toBe(0);
  }finally{await context.close();await school.close();}
});

test("W29 cashbook month survives payment history and exact receipt Back without a write",async({browser,browserName})=>{
  const school=schoolFixtures();
  const context=await browser.newContext({...browserOptionsFor(browserName==="webkit"?"ios":"android"),baseURL:localOrigin,serviceWorkers:"block"});
  const writes:string[]=[];
  try{
    const records=await seedFinance(school,true);
    console.info("W29 exact synthetic receipt seeded");
    const exact=records.find(row=>row.label==="A")!;
    expect(exact.receiptId).toBeTruthy();
    const token=await school.bearer("finance","admin");
    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:"de",url:localOrigin}]);
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/finance/"),async route=>{
      if(!["GET","HEAD","OPTIONS"].includes(route.request().method())){writes.push(route.request().method());await route.abort();return;}
      await route.continue();
    });
    const page=await context.newPage();
    page.setDefaultTimeout(15_000);page.setDefaultNavigationTimeout(30_000);
    const cashbook="/de/school/more/receipts?view=cashbook&month="+clock.month;
    const period=page.getByLabel("Monat",{exact:true});
    expect((await page.goto(cashbook,{timeout:30_000}))?.status()).toBe(200);
    console.info("W29 cashbook route loaded");
    await expect(period).toHaveValue(clock.month);
    console.info("W29 period confirmed");
    const tabs=page.getByRole("navigation",{name:"Kasse & Bank",exact:true});
    const history=tabs.getByRole("link",{name:"Zahlungsverlauf",exact:true});
    await expect(history).toBeVisible();
    console.info("W29 payment history link ready",await history.getAttribute("href"));
    await history.click({timeout:15_000});
    console.info("W29 payment history click returned");
    await expect(page).toHaveURL(url=>!url.searchParams.has("view")&&url.searchParams.get("month")===clock.month);
    console.info("W29 payment history route confirmed");
    await tabs.getByRole("link",{name:"Kasse",exact:true}).click({timeout:15_000});
    await expect(page).toHaveURL(url=>url.searchParams.get("view")==="cashbook"&&url.searchParams.get("month")===clock.month);
    await expect(page.getByRole("heading",{name:"Kassenbuch",exact:true})).toBeVisible();
    await expect(period).toHaveValue(clock.month);
    await page.getByRole("link",{name:"Offene Zahlungszuordnungen",exact:true}).click({timeout:15_000});
    console.info("W29 matching click returned");
    await expect(page).toHaveURL(url=>url.searchParams.get("state")==="needs_matching"&&url.searchParams.get("month")===clock.month);
    await tabs.getByRole("link",{name:"Kasse",exact:true}).click({timeout:15_000});
    await expect(page).toHaveURL(url=>url.searchParams.get("view")==="cashbook"&&url.searchParams.get("month")===clock.month);
    await expect(page.getByRole("heading",{name:"Kassenbuch",exact:true})).toBeVisible();
    await expect(period).toHaveValue(clock.month);
    const account=page.getByRole("combobox",{name:"Konto",exact:true});
    await expect(account).toBeVisible();
    await account.selectOption("bank");
    await expect(page.getByText("Der Bankkontostand wird hier nicht geführt. Die Liste zeigt nur erfasste Bankbuchungen.",{exact:true})).toBeVisible();
    await account.selectOption("");
    const receiptUrl=`/de/school/more/receipts?receipt=${exact.receiptId}&returnCashbook=1&month=${clock.month}`;
    const source=page.locator(`a[href="${receiptUrl}"]`);
    await expect(source).toBeVisible();
    await expect(source).toHaveAttribute("href",receiptUrl);
    await source.click({timeout:15_000});
    await expect(page).toHaveURL(new URL(receiptUrl,localOrigin).href,{timeout:20_000});
    const back=page.getByRole("link",{name:"Zurück",exact:true});
    await expect(back).toHaveAttribute("href",cashbook);
    console.info("W29 exact receipt and Back confirmed");
    await back.click({timeout:15_000});
    await expect(period).toHaveValue(clock.month);
    expect(writes).toEqual([]);
    console.info("W29 all actual period/receipt/no-write assertions passed");
  }finally{
    await context.unrouteAll({behavior:"ignoreErrors"});
    await context.close();await school.close();
  }
});
