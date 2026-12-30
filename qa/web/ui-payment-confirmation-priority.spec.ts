import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {invoiceBatch,invoiceDetail,invoicePreview,payerProfile} from "../../packages/contracts/src/finance/invoices";
import {receiptOptions} from "../../packages/contracts/src/finance/receipts";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_PAYMENT_CONFIRMATION_ADAPTER??"android";
const labels={
  de:{entry:"Zahlung erfassen",back:"Zurück",amount:"Erhaltener Betrag",prompt:"Nicht gespeicherte Änderungen verwerfen?",
    cancel:"Weiter bearbeiten",discard:"Änderungen verwerfen"},
  ar:{entry:"تسجيل سداد",back:"عودة",amount:"المبلغ المستلم",prompt:"تجاهل التغييرات غير المحفوظة؟",
    cancel:"متابعة التعديل",discard:"تجاهل التغييرات"},
} as const;

test("UI-T07-07 signed Record Payment dirty confirmation defaults safely and exposes an explicit discard without recording",async({browser,browserName})=>{
  test.setTimeout(150_000);
  expect(["ios","android","web"]).toContain(adapter);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  const observations:unknown[]=[],screenshots:{path:string;sha256:string}[]=[];
  const verifiedGeometry:{locale:string;gap:number;minHeight:number;radii:number[];flushBottom:boolean;distinct:boolean}[]=[];
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const token=await school.bearer("finance","admin");
    const auth={token,persona:"admin" as const};
    const {ids}=await setUpCalendar(school,admin);
    const period=schoolClock.month;
    const send=async(path:string,tag:string,body:unknown,method:"POST"|"PUT"="POST")=>
      (await fixtureApi(school,path,{...auth,method,key:school.run+".payment-priority-"+tag,body,status:[200,201]})).payload.data;
    const payerPath="/finance/children/"+ids.ahmed+"/payer";
    const payer=payerProfile.parse((await fixtureApi(school,payerPath,auth)).payload.data);
    expect(payer.choices.length,"isolated pupil requires a permitted payer").toBeGreaterThan(0);
    const active=[...payer.designations].filter(item=>item.effectiveFromMonth<=period)
      .sort((a,b)=>b.effectiveFromMonth.localeCompare(a.effectiveFromMonth)||b.revision-a.revision)[0];
    if(!active||!payer.choices.some(item=>item.id===active.guardianId)){
      await send(payerPath,"payer",{guardianId:payer.choices[0].id,effectiveFromMonth:period,revision:payer.revision},"PUT");
    }
    const preview=invoicePreview.parse(await send("/finance/invoice-previews","preview",{
      kind:"manual",period,studentIds:[ids.ahmed],chargeSourceId:randomUUID(),
      lineItems:[{titleAr:"رسوم تجريبية",titleDe:"Synthetischer QA-Beitrag",amountMinor:5100}],
    }));
    expect(preview.rows.map(row=>row.outcome)).toEqual(["ready"]);
    const issued=invoiceBatch.parse(await send("/finance/invoice-batches","issue",{previewId:preview.previewId,revision:preview.revision}));
    expect(issued.issuedIds).toHaveLength(1);
    const invoiceId=issued.issuedIds[0],invoicePath="/finance/invoices/"+invoiceId;
    const readInvoice=async()=>invoiceDetail.parse((await fixtureApi(school,invoicePath,auth)).payload.data);
    const before=await readInvoice();
    expect(before).toMatchObject({id:invoiceId,state:"unpaid",balanceMinor:5100,allocatedMinor:0,receiptIds:[]});
    const options=receiptOptions.parse((await fixtureApi(school,"/finance/receipt-options",auth)).payload.data);
    expect(options.currency).toBe("EUR");
    expect(before.currency).toBe("EUR");
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    for(const locale of ["de","ar"] as const){
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,serviceWorkers:"block",
        ignoreHTTPSErrors:performanceProduction,locale:locale==="de"?"de-DE":"ar-EG"});
      try{
        const t=labels[locale],prefix=performanceProduction?"__Host-madrasty-":"madrasty-";
        await ctx.addCookies([{name:prefix+"session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
          {name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
        let writes=0;
        await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/finance/"),async route=>{
          if(["GET","HEAD","OPTIONS"].includes(route.request().method()))return route.continue();
          writes++;await route.abort("failed");
        });
        const page=await ctx.newPage();
        const activate=async(control:Locator)=>adapter==="web"?await control.click():await control.tap();
        await page.goto("/"+locale+"/school/more/invoices?invoice="+invoiceId+"&period="+period);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
        await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
        const entry=page.getByRole("link",{name:t.entry,exact:true}).and(page.locator("a.primary-button"));
        await expect(entry).toHaveAttribute("href",new RegExp("record-payment\\?.*invoice="+invoiceId));
        await activate(entry);
        await expect(page).toHaveURL(url=>url.pathname==="/"+locale+"/school/more/record-payment"&&url.searchParams.get("invoice")===invoiceId);
        const caller=page.url();
        const main=page.locator("#school-content");
        const amount=main.getByRole("textbox",{name:new RegExp("^"+t.amount)});
        const back=main.getByRole("link",{name:t.back,exact:true});
        await expect(amount).toHaveValue("51.00");
        await amount.fill("12,34");
        const dialog=main.getByRole("dialog",{name:t.prompt,exact:true});
        const cancel=dialog.getByRole("button",{name:t.cancel,exact:true}),discard=dialog.getByRole("button",{name:t.discard,exact:true});
        let safeFocusBoth=true;
        const open=async()=>{
          await activate(back);
          await expect(dialog).toBeVisible();
          await expect(page).toHaveURL(caller);
          await expect(cancel).toBeEnabled();
          await expect(discard).toBeEnabled();
          await expect(dialog.getByRole("button")).toHaveCount(2);
          const safe=await cancel.evaluate(el=>document.activeElement===el);
          safeFocusBoth&&=safe;
          expect.soft(safe,locale+" initial Cancel focus on actual open").toBe(true);
        };
        await open();
        const a=await cancel.boundingBox(),b=await discard.boundingBox();
        if(!a||!b)throw Error("Expected actual discard action geometry");
        const gap=Math.max(b.x-a.x-a.width,a.x-b.x-b.width,b.y-a.y-a.height,a.y-b.y-b.height);
        const minHeight=Math.min(a.height,b.height);
        const {radii,flushBottom}=await dialog.evaluate(el=>{
          const css=getComputedStyle(el),b=el.getBoundingClientRect();
          return {radii:[css.borderTopLeftRadius,css.borderTopRightRadius,css.borderBottomLeftRadius,css.borderBottomRightRadius].map(Number.parseFloat),
            flushBottom:Math.abs(innerHeight-b.bottom)<1};
        });
        const distinct=await discard.evaluate(el=>{
          const safe=el.parentElement?.querySelector("button");
          if(!safe||safe===el)return false;
          const a=getComputedStyle(el),b=getComputedStyle(safe);
          return a.backgroundColor!==b.backgroundColor&&a.color!==b.color;
        });
        const file="qa-artifacts/ui-after/payment-confirmation-priority-"+adapter+"-"+locale+"-dialog.png";
        const bytes=await dialog.screenshot({path:file,animations:"disabled",timeout:8000});
        screenshots.push({path:file,sha256:createHash("sha256").update(bytes).digest("hex")});
        await activate(cancel);
        await expect(dialog).toHaveCount(0);
        await expect(back).toBeFocused();
        await expect(amount).toHaveValue("12,34");
        await expect(page).toHaveURL(caller);
        expect(await readInvoice()).toEqual(before);
        expect(writes).toBe(0);
        await open();
        await activate(discard);
        await expect(dialog).toHaveCount(0);
        await expect(page).toHaveURL(url=>url.pathname==="/"+locale+"/school/more/invoices"&&url.searchParams.get("invoice")===invoiceId);
        await expect(entry).toBeVisible();
        expect(await readInvoice()).toEqual(before);
        expect(writes).toBe(0);
        verifiedGeometry.push({locale,gap,minHeight,radii,flushBottom,distinct});
        observations.push({locale,gap,minHeight,radii,flushBottom,distinct,safeFocusBoth,explicitLocalizedDiscard:true,
          keptDraftAndRestoredFocus:true,exactInvoiceCallerAfterDiscard:true,unchangedSignedInvoice:true,financeWrites:0});
      }finally{await ctx.close();}
    }
    await writeFile("qa-artifacts/ui-manifests/payment-confirmation-priority-"+adapter+".json",JSON.stringify({
      caseId:"UI-T07-07",owner:"WF-042",profile:adapter,fixture:"signed-isolated-unpaid-invoice-51-eur",observations,screenshots,
    }));
    for(const row of verifiedGeometry){
      expect.soft(row.gap,row.locale+" independent action gap").toBeGreaterThanOrEqual(12);
      expect.soft(row.minHeight,row.locale+" rendered action minimum").toBeGreaterThanOrEqual(adapter==="android"?48:44);
      expect.soft(row.radii.every(r=>r===24||r===28),row.locale+" all confirmation corners (not sheet-top-only)").toBe(true);
      expect.soft(row.flushBottom,row.locale+" confirmation is not bottom-attached").toBe(false);
      expect.soft(row.distinct,row.locale+" explicit destructive styling").toBe(true);
    }
  }finally{await school.close();}
});
