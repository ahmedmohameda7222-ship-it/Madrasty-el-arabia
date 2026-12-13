import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {invoiceDetail,invoicePreview,invoiceBatch} from "../../packages/contracts/src/finance/invoices";
import {receiptDetail,receiptMutation,receiptReversalInput} from "../../packages/contracts/src/finance/receipts";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_RECEIPT_VOID_ADAPTER??"web";
if(!["ios","android","web"].includes(adapter))throw Error("Unknown synthetic Receipt browser adapter");
const artifactProfile=adapter==="ios"?"wi":adapter==="android"?"wa":"wd";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block",trace:"off"});
function barrier(){let proceed!:()=>void; const wait=new Promise<void>(resolve=>{proceed=resolve;});return {proceed,wait};}
test("UI-T06-10 signed receipt void returns from review then reverses one exact cash posting without a refund",async({page,context,browserName})=>{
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
    const receipt=receiptMutation.parse(await send("/finance/receipts",{externalReceiptRef:school.run+"-QA-VOID",
      method:"cash",receivedDate:schoolClock.day,currency:"EUR",amountMinor:4500,verified:true,
      allocations:[{invoiceId,invoiceRevision:invoice.revision,amountMinor:4500}]}));
    const rPath="/finance/receipts/"+receipt.id;
    const readReceipt=async()=>receiptDetail.parse((await fixtureApi(school,rPath,auth)).payload.data);
    const before=await readReceipt(),paid=await readInvoice();
    const readCash=async()=>(await fixtureApi(school,"/finance/cashbook",auth)).payload.data.balanceMinor as number;
    const priorCash=await readCash();
    expect(Number.isInteger(priorCash)).toBe(true);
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
    let status=0,requestMatches=false,outcome:ReturnType<typeof receiptMutation.parse>|undefined;
    const writes:string[]=[];
    const exact="/api/v1"+rPath+"/reversals";
    const reason="Synthetische Buchungskorrektur im isolierten Test";
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/finance/"),async route=>{
      const req=route.request(),method=req.method(),path=new URL(req.url()).pathname;
      if(["GET","HEAD","OPTIONS"].includes(method))return await route.continue();
      writes.push(method+" "+path);
      if(method!=="POST"||path!==exact||writes.length!==1)return await route.abort();
      const p=receiptReversalInput.safeParse(req.postDataJSON());
      requestMatches=p.success&&p.data.kind==="void_receipt"&&p.data.revision===before.revision&&
        p.data.reason===reason&&Object.keys(p.data).length===3&&
        Boolean(req.headers()["idempotency-key"]);
      intent.proceed();
      if(!requestMatches)return await route.abort();
      await upstream.wait;
      const response=await route.fetch({timeout:15_000,maxRetries:0});
      status=response.status();
      if(status===201){
        const body=receiptMutation.safeParse((await response.json()).data);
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
    const disclosure=page.locator("details").filter({has:page.locator("summary").filter({hasText:/^Zahlungsbuchung korrigieren$/})});
    const opener=disclosure.locator(":scope > summary");
    const start=disclosure.getByRole("button",{name:"Beleg stornieren",exact:true});
    const form=disclosure.locator("form");
    const explanation=form.getByRole("textbox",{name:"Begründung",exact:true});
    const review=disclosure.locator(".notice").filter({has:page.getByRole("heading",{name:"Prüfen · Beleg stornieren",level:3,exact:true})});
    const button=review.getByRole("button",{name:"Bestätigen",exact:true});
    const success=page.getByRole("status").filter({hasText:/^Beleg korrigiert$/});
    async function checkReview(){
      await expect(review).toBeVisible();
      const effect=review.locator("p").filter({hasText:paid.invoiceNumber});
      await expect(effect).toHaveText(/Offen vorher 0,00.*Offen nachher 45,00/);
      await expect(review.getByText("Die Buchungskorrektur löst keine Rückzahlung aus.",{exact:true})).toBeVisible();
      await expect(review.getByText(reason,{exact:true})).toBeVisible();
      await expect(button).toBeEnabled();
    }
    await activate(opener);
    await activate(start);
    await expect(form.getByRole("checkbox")).toHaveCount(0);
    const previewButton=form.getByRole("button",{name:"Prüfen",exact:true});
    await expect(previewButton).toBeDisabled();
    await explanation.fill(reason);
    await activate(previewButton);
    await checkReview();
    const files:{path:string;sha256:string}[]=[];
    const capture=async(tag:string)=>{
      const filename=`qa-artifacts/ui-after/receipt-void-${artifactProfile}-${tag}.png`;
      await mkdir("qa-artifacts/ui-after",{recursive:true});
      const b=await page.screenshot({path:filename,animations:"disabled"});
      files.push({path:filename,sha256:createHash("sha256").update(b).digest("hex")});
    };
    await activate(review.getByRole("button",{name:"Bearbeiten",exact:true}));
    await expect(review).toHaveCount(0);
    await expect(form.getByRole("checkbox")).toHaveCount(0);
    await expect(explanation).toHaveValue(reason);
    expect(writes).toEqual([]);
    expect(await readReceipt()).toEqual(before);
    expect(await readInvoice()).toEqual(paid);
    expect(await readCash()).toBe(priorCash);
    await capture("returned");
    await activate(previewButton);
    await checkReview();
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
    expect(await readCash()).toBe(priorCash);
    await capture("held");
    upstream.proceed();
    await expect.poll(()=>status,{timeout:20_000}).toBe(201);
    await committed.wait;
    await expect(button).toBeDisabled();
    await expect(success).toHaveCount(0);
    const expectedRevision=before.revision+1;
    expect(outcome).toMatchObject({id:receipt.id,revision:expectedRevision,state:"voided",remainderMinor:0,
      items:[{allocationId:allocation.id,invoiceId,invoiceRevision:paid.revision+1,balanceMinor:4500}]});
    expect(outcome?.items).toHaveLength(1);
    const after=await readReceipt(),reopened=await readInvoice();
    if(after.scope!=="staff")throw Error("Expected unchanged authorized staff receipt scope");
    expect(after).toMatchObject({id:receipt.id,revision:expectedRevision,amountMinor:4500,activeMinor:0,appliedMinor:0,remainderMinor:0,state:"voided"});
    expect(after.history.filter(entry=>entry.revision<=before.revision)).toEqual(before.history);
    expect(after.history.filter(entry=>entry.revision>before.revision)).toEqual([
      expect.objectContaining({kind:"void_receipt",revision:expectedRevision,reason}),
    ]);
    expect(after.allocations).toHaveLength(1);
    expect(after.allocations[0]).toMatchObject({id:allocation.id,invoiceId,amountMinor:4500,reversedAt:expect.any(String)});
    expect(after.refunds??[]).toEqual([]);
    expect(reopened).toMatchObject({studentId:paid.studentId,period:paid.period,balanceMinor:4500,allocatedMinor:0,
      revision:paid.revision+1,state:"unpaid"});
    expect(await readCash()).toBe(priorCash-4500);
    delivery.proceed();
    await expect(success).toBeVisible();
    await expect(review).toHaveCount(0);
    await expect(page.getByRole("heading",{name:"Erstattungen",exact:true})).toHaveCount(0);
    await expect(page).toHaveURL(new URL(path,localOrigin).href);
    expect(writes).toEqual(["POST "+exact]);
    await capture("confirmed");
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile(`qa-artifacts/ui-manifests/receipt-void-${artifactProfile}.json`,JSON.stringify({
      candidate:process.env.GITHUB_SHA??null,caseId:"UI-T06-10",owner:"WF-040",adapter,fixture:school.run,
      returnFromReviewWrites:0,mutations:1,exactPayload:true,upstreamStatus:201,invoiceBalanceMinor:4500,
      noSuccessBeforeDelivery:true,originalReceiptRetained:true,revisionIncrement:1,
      command:"void_receipt",originalActiveMinor:4500,terminalActiveMinor:0,terminalRemainderMinor:0,cashDeltaMinor:-4500,refunds:0,screenshots:files,
    }));
  }finally{upstream.proceed();delivery.proceed();await school.close();}
});
