import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {invoiceDetail,invoicePreview,invoiceBatch} from "../../packages/contracts/src/finance/invoices";
import {receiptDetail,receiptMutation,receiptRefundInput,receiptRefundResult} from "../../packages/contracts/src/finance/receipts";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_RECEIPT_PARTIAL_REFUND_ADAPTER??"android";
if(!["ios","android","web"].includes(adapter))throw Error("Unknown synthetic Receipt browser adapter");
const artifactProfile=adapter==="ios"?"wi":adapter==="android"?"wa":"wd";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block",trace:"off"});
function barrier(){let proceed!:()=>void; const wait=new Promise<void>(resolve=>{proceed=resolve;});return {proceed,wait};}
test(adapter==="android"?"UI-T06-10 signed Android Web cash refund can close unsubmitted and confirms one exact partial refund":`UI-T06-10 signed ${artifactProfile} cash refund can close unsubmitted and confirms one exact partial refund`,async({page,context,browserName})=>{
  test.setTimeout(110_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const activate=(control:Locator)=>adapter==="web"?control.click():control.tap();
  const school=schoolFixtures();
  const upstream=barrier(),delivery=barrier();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),auth={token:admin,persona:"admin" as const};
    const {ids}=await setUpCalendar(school,admin);
    const send=async(path:string,body:unknown,method:"POST"|"PUT"="POST",status=201)=>
      (await fixtureApi(school,path,{...auth,method,key:randomUUID(),status,body})).payload.data;
    const payer="/finance/children/"+ids.ahmed+"/payer";
    const profile=(await fixtureApi(school,payer,auth)).payload.data;
    const designated=profile.choices.find((entry:{displayName:string})=>entry.displayName==="سلمى عبد الرحمن محمد");
    expect(Boolean(designated)).toBe(true);
    const active=[...profile.designations].filter(entry=>entry.effectiveFromMonth<=schoolClock.month)
      .sort((a,b)=>b.effectiveFromMonth.localeCompare(a.effectiveFromMonth))[0];
    if(active?.guardianId!==designated.id)await send(payer,{guardianId:designated.id,effectiveFromMonth:schoolClock.month,revision:profile.revision},"PUT",200);
    const preview=invoicePreview.parse(await send("/finance/invoice-previews",{kind:"manual",period:schoolClock.month,
      studentIds:[ids.ahmed],chargeSourceId:randomUUID(),lineItems:[{titleAr:"رسوم اختبار",titleDe:"QA isolierte Rechnung",amountMinor:4500}]}));
    expect(preview.rows).toHaveLength(1);
    expect(preview.rows[0]).toMatchObject({studentId:ids.ahmed,outcome:"ready",totalMinor:4500});
    const batch=invoiceBatch.parse(await send("/finance/invoice-batches",{previewId:preview.previewId,revision:preview.revision}));
    expect(batch.issuedIds).toHaveLength(1);
    const invoiceId=batch.issuedIds[0]!,iPath="/finance/invoices/"+invoiceId;
    const readInvoice=async()=>invoiceDetail.parse((await fixtureApi(school,iPath,auth)).payload.data);
    const invoice=await readInvoice();
    const receipt=receiptMutation.parse(await send("/finance/receipts",{externalReceiptRef:school.run+"-QA-REFUND",
      method:"cash",receivedDate:schoolClock.day,currency:"EUR",amountMinor:4500,verified:true,
      allocations:[{invoiceId,invoiceRevision:invoice.revision,amountMinor:4500}]}));
    const rPath="/finance/receipts/"+receipt.id;
    const readReceipt=async()=>receiptDetail.parse((await fixtureApi(school,rPath,auth)).payload.data);
    const before=await readReceipt(),paid=await readInvoice();
    if(before.scope!=="staff")throw Error("Expected authorized isolated receipts staff view");
    expect(before).toMatchObject({canPost:true,method:"cash",activeMinor:4500,appliedMinor:4500,remainderMinor:0});
    expect(before.refunds??[]).toEqual([]);
    expect(before.allocations).toHaveLength(1);
    const allocation=before.allocations[0]!;
    expect(allocation.invoiceId).toBe(invoiceId);
    expect(paid).toMatchObject({balanceMinor:0,allocatedMinor:4500,state:"paid",receiptIds:[receipt.id]});
    const prefix=performanceProduction?"__Host-":"";
    const origin={url:localOrigin,secure:performanceProduction,sameSite:"Lax" as const};
    await context.addCookies([
      {...origin,name:prefix+"madrasty-session",value:admin,httpOnly:true},
      {...origin,name:prefix+"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-","")},
      {...origin,name:"madrasty-ui-locale",value:"de"},
    ]);
    const intent=barrier(),committed=barrier();
    let status=0,requestMatches=false,outcome:ReturnType<typeof receiptRefundResult.parse>|undefined;
    const writes:string[]=[];
    const exact="/api/v1"+rPath+"/refunds";
    const reason="Synthetische Rückzahlung im isolierten Test";
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/finance/"),async route=>{
      const req=route.request(),method=req.method(),path=new URL(req.url()).pathname;
      if(["GET","HEAD","OPTIONS"].includes(method))return await route.continue();
      writes.push(method+" "+path);
      if(method!=="POST"||path!==exact||writes.length!==1)return await route.abort();
      const p=receiptRefundInput.safeParse(req.postDataJSON());
      requestMatches=p.success&&p.data.revision===before.revision&&p.data.allocationId===allocation.id&&p.data.amountMinor===100&&
        p.data.refundedDate===schoolClock.day&&p.data.reason===reason&&p.data.verified&&/^CASH-REFUND-[a-f0-9-]{36}$/i.test(p.data.externalRefundRef)&&
        Boolean(req.headers()["idempotency-key"]);
      intent.proceed();
      if(!requestMatches)return await route.abort();
      await upstream.wait;
      const response=await route.fetch({timeout:15_000,maxRetries:0});
      status=response.status();
      if(status===201){
        const body=receiptRefundResult.safeParse((await response.json()).data);
        if(body.success)outcome=body.data;
      }
      committed.proceed();
      await delivery.wait;
      await route.fulfill({response});
    });
    const path="/de/school/more/receipts?receipt="+receipt.id;
    expect((await page.goto(path))?.status()).toBe(200);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    await expect(page.getByRole("heading",{name:before.receiptNumber,level:2,exact:true})).toBeVisible();
    const opener=page.locator("#receipt-refund-open");
    const form=page.locator("form").filter({has:page.getByLabel("Erstattungsbetrag",{exact:true})});
    const amount=form.getByLabel("Erstattungsbetrag",{exact:true});
    const button=form.getByRole("button",{name:"Erstattung bestätigen",exact:true});
    const success=page.getByRole("status").filter({hasText:/^Erstattung erfasst$/});
    async function stage(){
      await activate(opener);
      await expect(form.getByRole("combobox",{name:"Rechnung",exact:true})).toHaveValue(allocation.id);
      await expect(form.getByLabel("Erstattungsdatum",{exact:true})).toHaveValue(schoolClock.day);
      await amount.fill("1.00");
      await form.getByLabel("Erstattungsgrund",{exact:true}).fill(reason);
      await expect(button).toBeEnabled();
    }
    const files:{path:string;sha256:string}[]=[];
    const capture=async(tag:string)=>{
      const filename=`qa-artifacts/ui-after/receipt-partial-refund-${artifactProfile}-${tag}.png`;
      await mkdir("qa-artifacts/ui-after",{recursive:true});
      const b=await page.screenshot({path:filename,animations:"disabled"});
      files.push({path:filename,sha256:createHash("sha256").update(b).digest("hex")});
    };
    await stage();
    await activate(page.getByRole("button",{name:"Zurück",exact:true}));
    const discard=page.getByRole("alertdialog",{name:"Ungespeicherte Änderungen verwerfen?",exact:true});
    await expect(discard).toBeVisible();
    await expect(discard.getByRole("button",{name:"Weiter bearbeiten",exact:true})).toBeFocused();
    expect(writes).toEqual([]);
    await activate(discard.getByRole("button",{name:"Änderungen verwerfen",exact:true}));
    await expect(form).toHaveCount(0);
    await expect(opener).toBeFocused();
    expect(writes).toEqual([]);
    expect(await readReceipt()).toEqual(before);
    expect(await readInvoice()).toEqual(paid);
    await capture("closed");
    await stage();
    await activate(button);
    await expect.poll(()=>writes.length,{timeout:10_000}).toBe(1);
    await intent.wait;
    expect(requestMatches).toBe(true);
    await expect(button).toBeDisabled();
    await expect(success).toHaveCount(0);
    const b=(await button.boundingBox())!;
    const p={x:b.x+b.width/2,y:b.y+b.height/2};
    expect(await button.evaluate((el,p)=>el.contains(document.elementFromPoint(p.x,p.y)),p)).toBe(true);
    if(adapter==="web")await page.mouse.click(p.x,p.y);else await page.touchscreen.tap(p.x,p.y);
    expect(writes).toEqual(["POST "+exact]);
    expect(await readReceipt()).toEqual(before);
    expect(await readInvoice()).toEqual(paid);
    await capture("held");
    upstream.proceed();
    await expect.poll(()=>status,{timeout:20_000}).toBe(201);
    await committed.wait;
    await expect(button).toBeDisabled();
    await expect(success).toHaveCount(0);
    // One refund command atomically un-applies the full original allocation,
    // re-allocates its unrefunded balance, and records the single refund.
    const expectedRevision=before.revision+3;
    expect(outcome?.revision).toBe(expectedRevision);
    const after=await readReceipt(),reopened=await readInvoice();
    if(after.scope!=="staff")throw Error("Expected unchanged authorized staff receipt scope");
    expect(after).toMatchObject({revision:expectedRevision,activeMinor:4400,appliedMinor:4400,remainderMinor:0});
    expect(after.history.filter(entry=>entry.revision<=before.revision)).toEqual(before.history);
    expect(after.history.filter(entry=>entry.revision>before.revision).sort((a,b)=>a.revision-b.revision)
      .map(({revision,kind})=>({revision,kind}))).toEqual([
        {revision:before.revision+1,kind:"unapply"},{revision:before.revision+2,kind:"allocate"},{revision:expectedRevision,kind:"refund"},
      ]);
    expect(after.allocations).toHaveLength(2);
    const originalAllocation=after.allocations.find(entry=>entry.id===allocation.id);
    expect(originalAllocation).toMatchObject({invoiceId,amountMinor:4500,reversedAt:expect.any(String)});
    const activeAllocations=after.allocations.filter(entry=>entry.reversedAt===null);
    expect(activeAllocations).toHaveLength(1);
    expect(activeAllocations[0]).toMatchObject({invoiceId,amountMinor:4400});
    expect(after.refunds).toHaveLength(1);
    expect(after.refunds?.[0]).toMatchObject({id:outcome?.id,amountMinor:100,refundedDate:schoolClock.day});
    expect(reopened).toMatchObject({studentId:paid.studentId,period:paid.period,balanceMinor:100,allocatedMinor:4400,state:"partial",receiptIds:[receipt.id]});
    delivery.proceed();
    await expect(success).toBeVisible();
    await expect(page.getByRole("heading",{name:"Erstattungen",exact:true})).toBeVisible();
    await expect(page).toHaveURL(new URL(path,localOrigin).href);
    expect(writes).toEqual(["POST "+exact]);
    await capture("confirmed");
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile(`qa-artifacts/ui-manifests/receipt-partial-refund-${artifactProfile}.json`,JSON.stringify({
      candidate:process.env.GITHUB_SHA??null,caseId:"UI-T06-10",owner:"WF-040",adapter,fixture:school.run,
      closeWrites:0,mutations:1,exactPayload:true,upstreamStatus:201,amountMinor:100,invoiceBalanceMinor:100,
      noSuccessBeforeDelivery:true,originalReceiptRetained:true,revisionIncrement:3,
      atomicPostings:["unapply","allocate","refund"],screenshots:files,
    }));
  }finally{upstream.proceed();delivery.proceed();await school.close();}
});
