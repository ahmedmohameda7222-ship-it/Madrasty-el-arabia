import {holdFinalResponse,repeatPhysicalFinalAction} from "../support/held-final-action";
import {expect,test} from "@playwright/test";
import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {invoiceBatch,invoiceDetail,invoicePreview,invoicePreviewInput} from "../../packages/contracts/src/finance/invoices";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {schoolClock} from "../fixtures/clock";
import {setUpCalendar} from "../fixtures/calendar";
import {browserOptionsFor} from "../support/editor-platform";
import {fixtureEmail,localOrigin,performanceProduction} from "../support/target";

const heldFinal=process.env.QA_V3_FINANCE_CONFIRMED_DELIVERY_HELD==="1";
const adapter=process.env.QA_V3_INVOICE_PREVIEW_EDIT_ADAPTER??"android";
const batchAPI="/api/v1/finance/invoice-batches";
const previewAPI="/api/v1/finance/invoice-previews";
const copy={
  de:{kind:"Rechnungsart",title:"Rechnung erstellen",month:"Monat",due:"Fälligkeitsdatum",lineAr:"Position auf Arabisch",
    lineDe:"Position auf Deutsch",heading:"Zusammenfassung",pending:"Rechnungen werden berechnet…",payer:"Zahler"},
  ar:{kind:"نوع الفاتورة",title:"إنشاء فاتورة",month:"الشهر",due:"تاريخ الاستحقاق",lineAr:"البند بالعربي",
    lineDe:"البند بالألماني",heading:"ملخص الإصدار",pending:"جاري حساب الفواتير…",payer:"مسؤول السداد"},
} as const;
const clean=(value:string)=>value.replace(/[\u061c\u200e\u200f\u2066-\u2069]/g,"").replace(/\s+/gu," ").trim();

test("UI-T06-06 signed Web custom invoice invalidates prior inline review and refreshes the exact edited draft",async({browser,browserName})=>{
  test.setTimeout(155_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  const observations:unknown[]=[],screenshots:{path:string;sha256:string}[]=[];
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    await setUpCalendar(school,token);
    await school.seedFinanceGuardians();
    const payer=await school.bearer("guardian-finance-payer","guardian");
    const auth={token,persona:"admin" as const};
    const read=async(path:string)=>(await fixtureApi(school,path,auth)).payload.data;
    const write=async(path:string,body:object,method:"POST"|"PUT"="POST")=>(await fixtureApi(school,path,
      {...auth,method,key:randomUUID(),body,status:[200,201]})).payload.data;
    const own=(await fixtureApi(school,"/account/profile",{token:payer})).payload.data;
    const matches=(await read("/school/guardians?query="+encodeURIComponent(own.displayName))).filter(
      (guardian:{contactEmail:string;linkedAccount:boolean})=>guardian.contactEmail===fixtureEmail(school.run,"guardian-finance-payer")&&guardian.linkedAccount);
    expect(matches).toHaveLength(1);
    const guardian=matches[0],familyName="QA Invoice Family",childName="QA Invoice Pupil";
    const family=await write("/school/families",{displayName:familyName,situation:"separated",
      guardians:[{existingId:guardian.id,displayName:guardian.displayName,contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
      children:[{displayName:childName,classId:null,guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true}]}]});
    const student=family.children[0].id,period=schoolClock.month,dueDate=period+"-25";
    const payerPath="/finance/children/"+student+"/payer";
    const beforePayer=await read(payerPath);
    await write(payerPath,{guardianId:guardian.id,effectiveFromMonth:period,revision:beforePayer.revision},"PUT");
    const designated=await read(payerPath);
    const bank=await read("/finance/bank");
    if(bank.active===null){
      const bban="0".repeat(18),check=String(98n-(BigInt(bban+"131400")%97n)).padStart(2,"0");
      const input={beneficiary:"Synthetic QA school",iban:"DE"+check+bban,revision:bank.revision??0};
      const proof=await write("/finance/bank/step-up",{...input,currentPassword:school.password});
      await write("/finance/bank",{...input,stepUpProof:proof.stepUpProof},"PUT");
    }
    const options=await read("/finance/billing-options?period="+period);
    expect(options).toMatchObject({currency:"EUR",bankReady:true,period});
    const familyPath="/finance/families/"+family.familyId+"?period="+period;
    const familyBefore=await read(familyPath);
    expect(familyBefore.children.find((pupil:{id:string})=>pupil.id===student)).toMatchObject({enrolled:false});
    const invoiceList="/finance/invoices?"+new URLSearchParams({period,studentId:student});
    expect(await read(invoiceList)).toEqual([]);
    const line={titleAr:"رسوم شهرية خاصة",titleDe:"Individuelle Monatsgebühr"};
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    for(const locale of ["de","ar"] as const){
      const labels=copy[locale];
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,
        ignoreHTTPSErrors:performanceProduction,serviceWorkers:"block",locale:locale==="de"?"de-DE":"ar-EG"});
      let release=()=>{};
      const gate=new Promise<void>(resolve=>{release=resolve;});
      const previewAmounts:number[]=[],otherWrites:string[]=[];
      let secondHeld=false;
      let approvedBatch:{previewId:string;revision:number}|undefined;
      let batchAttempts=0;
      const delivery=holdFinalResponse();
      let heldIssue:ReturnType<typeof invoiceBatch.parse>|undefined, issueKey="";
      try{
        const prefix=performanceProduction?"__Host-madrasty-":"madrasty-";
        await ctx.addCookies([{name:prefix+"session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
          {name:prefix+"csrf",value:"a".repeat(64),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
          {name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
        await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/finance/"),async route=>{
          const request=route.request(),url=new URL(request.url());
          if(["GET","HEAD","OPTIONS"].includes(request.method()))return route.continue();
          if(url.pathname===batchAPI&&request.method()==="POST"){
            batchAttempts++;
            const body=request.postDataJSON();
            if(locale!=="ar"||batchAttempts!==1||!approvedBatch||!request.headers()["idempotency-key"]||
              body?.previewId!==approvedBatch.previewId||body?.revision!==approvedBatch.revision||Object.keys(body).length!==2){
              otherWrites.push(request.method()+" "+url.pathname);return route.abort();
            }
            if(!heldFinal)return route.continue();
            issueKey=request.headers()["idempotency-key"]!;
            const upstream=await route.fetch({timeout:15_000,maxRetries:0});
            if(upstream.status()===201)heldIssue=invoiceBatch.parse((await upstream.json()).data);
            await delivery.wait;
            return route.fulfill({response:upstream});
          }
          if(url.pathname!==previewAPI||request.method()!=="POST"){
            otherWrites.push(request.method()+" "+url.pathname);return route.abort();
          }
          const parsed=invoicePreviewInput.safeParse(request.postDataJSON());
          if(!parsed.success||parsed.data.kind!=="monthly"||parsed.data.customLineItems?.length!==1){
            previewAmounts.push(-1);return route.abort();
          }
          const amount=parsed.data.customLineItems[0].amountMinor;
          previewAmounts.push(amount);
          if(amount===4623){secondHeld=true;await gate;}
          return route.continue();
        });
        const page=await ctx.newPage();
        const path="/"+locale+"/school/more/issue-invoices";
        await page.goto(path+"?"+new URLSearchParams({student,period,family:family.familyId,kind:"custom_monthly"}),{waitUntil:"domcontentloaded"});
        const assertRoute=()=>expect(page).toHaveURL(url=>url.pathname===path&&url.searchParams.get("student")===student&&
          url.searchParams.get("family")===family.familyId&&url.searchParams.get("period")===period&&url.searchParams.get("kind")==="custom_monthly");
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
        const form=page.locator("main form").filter({has:page.getByRole("combobox",{name:labels.kind,exact:true})});
        const kind=form.getByRole("combobox",{name:labels.kind,exact:true});
        await expect(kind).toHaveValue("custom_monthly");
        const due=form.getByLabel(labels.due,{exact:true}),month=form.getByLabel(labels.month,{exact:true});
        const amount=form.locator('input[inputmode="decimal"]'),submit=form.getByRole("button",{name:labels.title,exact:true});
        const review=form.getByRole("heading",{name:labels.heading,exact:true}).locator("..");
        const response=(minor:number)=>page.waitForResponse(r=>{
          const u=new URL(r.url());
          if(u.origin!==localOrigin||u.pathname!==previewAPI||r.request().method()!=="POST")return false;
          const input=invoicePreviewInput.safeParse(r.request().postDataJSON());
          return input.success&&input.data.kind==="monthly"&&input.data.customLineItems?.[0]?.amountMinor===minor;
        });
        const checkPreview=async(promise:ReturnType<typeof response>,minor:number)=>{
          const reply=await promise;
          expect(reply.status()).toBe(201);
          expect(invoicePreviewInput.parse(reply.request().postDataJSON())).toEqual({
            kind:"monthly",period,dueDate,studentIds:[student],customLineItems:[{...line,amountMinor:minor}],
          });
          const data=invoicePreview.parse((await reply.json()).data);
          expect(data).toMatchObject({period,kind:"monthly",rows:[{studentId:student,payerId:guardian.id,dueDate,
            currency:"EUR",outcome:"ready",pricingSource:"custom_monthly",totalMinor:minor,lines:[{...line,amountMinor:minor}]}]});
          const formatted=new Intl.NumberFormat(locale==="de"?"de-DE":"ar-EG",{style:"currency",currency:"EUR"}).format(minor/100);
          await expect.poll(async()=>clean(await review.locator("strong").innerText())).toBe(clean(formatted));
          await expect(review.getByText(labels.payer+" · "+data.rows[0].payerName,{exact:true})).toBeVisible();
          await expect(submit).toBeEnabled();
          return data;
        };
        const capture=async(tag:string,locator=review)=>{
          const png=await locator.screenshot({animations:"disabled",timeout:8_000});
          const path="qa-artifacts/ui-after/invoice-preview-edit-"+adapter+"-"+locale+"-"+tag+".png";
          await writeFile(path,png);
          screenshots.push({path,sha256:createHash("sha256").update(png).digest("hex")});
        };
        await due.fill(dueDate);
        await form.getByLabel(labels.lineAr,{exact:true}).fill(line.titleAr);
        await form.getByLabel(labels.lineDe,{exact:true}).fill(line.titleDe);
        const first=response(4500);
        await amount.fill("45.00");
        const original=await checkPreview(first,4500);
        await capture("original");
        const changed=response(4623);
        await amount.fill("46.23");
        await expect.poll(()=>secondHeld).toBe(true);
        await expect(review).toHaveCount(0);
        await expect(form.getByRole("status").filter({hasText:labels.pending})).toBeVisible();
        await expect(submit).toBeDisabled();
        await assertRoute();
        await expect(month).toHaveValue(period);
        await expect(due).toHaveValue(dueDate);
        await expect(kind).toHaveValue("custom_monthly");
        await expect(form.getByLabel(labels.lineAr,{exact:true})).toHaveValue(line.titleAr);
        await expect(form.getByLabel(labels.lineDe,{exact:true})).toHaveValue(line.titleDe);
        await expect(amount).toHaveValue("46.23");
        release();
        const updated=await checkPreview(changed,4623);
        expect(updated.previewId).not.toBe(original.previewId);
        await assertRoute();
        await capture("revised");
        expect(previewAmounts).toEqual([4500,4623]);
        expect(otherWrites).toEqual([]);
        expect(batchAttempts).toBe(0);
        expect(await read(invoiceList)).toEqual([]);
        expect(await read(familyPath)).toEqual(familyBefore);
        expect(await read(payerPath)).toEqual(designated);
        const preConfirm={locale,previewAmounts,heldPriorHidden:true,heldConfirmationDisabled:true,
          exactSameScope:true,exactSameUnit:true,periodRetained:true,uniquePreviews:true,preConfirmIssueWrites:0};
        if(locale==="de"){
          observations.push({...preConfirm,issueWrites:0});
        }else{
          approvedBatch={previewId:updated.previewId,revision:updated.revision};
          const issuedResponse=page.waitForResponse(r=>{
            const url=new URL(r.url());
            return url.origin===localOrigin&&url.pathname===batchAPI&&r.request().method()==="POST";
          });
          await submit.click();
          if(heldFinal){
            await expect.poll(()=>heldIssue?.issuedIds.length??0).toBe(1);
            await expect(submit).toBeDisabled();
            await assertRoute();
            await expect(amount).toHaveValue("46.23");
            const confirmed=page.getByRole("heading",{name:"تم إصدار الفواتير",exact:true});
            await expect(confirmed).toHaveCount(0);
            await repeatPhysicalFinalAction(page,submit,adapter);
            const providerId=heldIssue!.issuedIds[0];
            expect(await read(invoiceList)).toEqual([expect.objectContaining({id:providerId,totalMinor:4623,balanceMinor:4623})]);
            expect(batchAttempts).toBe(1);expect(otherWrites).toEqual([]);
            await expect(confirmed).toHaveCount(0);
            await capture("held-issue",form);
            delivery.release();
          }
          const response=await issuedResponse;
          expect(response.status()).toBe(201);
          expect(response.request().postDataJSON()).toEqual(approvedBatch);
          const batch=invoiceBatch.parse((await response.json()).data);
          if(heldFinal){
            expect(response.request().headers()["idempotency-key"]).toBe(issueKey);
            expect(batch).toEqual(heldIssue);
          }
          expect(batch.issuedIds).toHaveLength(1);
          expect(batch.existingIds).toEqual([]);
          expect(batch.skipped).toEqual([]);
          const issuedId=batch.issuedIds[0],invoicePath="/finance/invoices/"+issuedId;
          const issued=invoiceDetail.parse(await read(invoicePath));
          expect(issued).toMatchObject({id:issuedId,studentId:student,payerName:updated.rows[0].payerName,
            period,dueDate,kind:"monthly",pricingSource:"custom_monthly",currency:"EUR",totalMinor:4623,
            allocatedMinor:0,balanceMinor:4623,state:"unpaid",receiptIds:[],lines:[{...line,amountMinor:4623}]});
          const fromPayer=await fixtureApi(school,invoicePath,{token:payer,persona:"guardian"});
          expect(invoiceDetail.parse(fromPayer.payload.data)).toMatchObject({id:issuedId,studentId:student,
            period,dueDate,currency:"EUR",totalMinor:4623,balanceMinor:4623});
          expect(await read(invoiceList)).toEqual([expect.objectContaining({id:issuedId,totalMinor:4623,balanceMinor:4623})]);
          await assertRoute();
          const result=page.getByRole("heading",{name:"تم إصدار الفواتير",exact:true}).locator("..");
          await expect(result).toHaveAttribute("role","status");
          const invoiceHref="/ar/school/more/invoices?invoice="+issuedId+"&period="+period;
          const open=result.locator("a[href="+JSON.stringify(invoiceHref)+"]");
          await expect(open).toBeVisible();
          await capture("issued",result);
          await open.click();
          await expect(page).toHaveURL(url=>url.pathname==="/ar/school/more/invoices"&&
            url.searchParams.get("invoice")===issuedId&&url.searchParams.get("period")===period);
          expect(batchAttempts).toBe(1);
          expect(otherWrites).toEqual([]);
          observations.push({...preConfirm,issueWrites:1,batchStatus:201,issuedCount:1,
            exactRevisedPreview:true,signedAdminAndPayerInvoice:true,confirmedInvoiceRoute:true,
            ...(heldFinal?{heldFinal201:true,repeatedPhysicalHitOneAttempt:true,confirmedOnly:true}:{}),
            amountMinor:4623,balanceMinor:4623,currency:"EUR",paymentReceiptCount:0,otherWrites:0});
        }
      }finally{release();delivery.release();await ctx.close();}
    }
    const familyAfter=await read(familyPath);
    expect(familyAfter.children).toEqual(familyBefore.children);
    expect(await read(payerPath)).toEqual(designated);
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/invoice-preview-edit-"+adapter+".json",JSON.stringify({
      caseId:"UI-T06-06",owner:"WF-038",fixture:"signed-isolated-custom-monthly-exact-edit",adapter,observations,screenshots,
    }));
  }finally{await school.close();}
});
