import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {invoiceBatch,invoiceDetail,invoicePreview,payerProfile} from "../../packages/contracts/src/finance/invoices";
import {receiptDetail,receiptMutation,receiptOptions,recordReceiptInput} from "../../packages/contracts/src/finance/receipts";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_PAYMENT_RETRY_ADAPTER??"android";
const advanced=process.env.QA_V3_PAYMENT_RETRY_ADVANCED==="1";
const geometryScale=process.env.QA_V3_PAYMENT_BUSY_GEOMETRY_SCALE;
if(geometryScale!==undefined&&(advanced||!["100","200"].includes(geometryScale)))throw Error("Expected existing simple Payment only and exact 100/200% text scale");
test.use({...browserOptionsFor(adapter),serviceWorkers:"block",
  ...(geometryScale?{viewport:{width:320,height:844}}:{})});
const endpoint="/api/v1/finance/receipts";
const amountMinor=1234;
function barrier(){
  let release!:()=>void;
  const wait=new Promise<void>(resolve=>{release=resolve;});
  return {wait,release};
}

test(advanced
  ?"UI-T05-02 actual advanced payment retains both allocations when rejected and retries its review once"
  :"UI-T05-02 actual payment rejects held receipt then retries the same command once",async({page,context,browserName})=>{
  test.setTimeout(150_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  const rejectFirst=barrier(),deliverRetry=barrier();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const token=await school.bearer("finance","admin");
    const auth={token,persona:"admin" as const};
    const {ids}=await setUpCalendar(school,admin);
    const period=schoolClock.month;
    const send=async(path:string,tag:string,body:unknown,method:"POST"|"PUT"="POST")=>
      (await fixtureApi(school,path,{...auth,method,key:school.run+".payment-retry-"+tag,body,status:[200,201]})).payload.data;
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
    const readSecond=async(id:string)=>invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+id,auth)).payload.data);
    const second=await (async()=>{
      if(!advanced)return undefined;
      const preview=invoicePreview.parse(await send("/finance/invoice-previews","preview-companion",{
        kind:"manual",period,studentIds:[ids.ahmed],chargeSourceId:randomUUID(),
        lineItems:[{titleAr:"رسوم تجريبية إضافية",titleDe:"Zusätzlicher synthetischer QA-Beitrag",amountMinor:2500}],
      }));
      expect(preview.rows.map(row=>row.outcome)).toEqual(["ready"]);
      const issued=invoiceBatch.parse(await send("/finance/invoice-batches","issue-companion",{
        previewId:preview.previewId,revision:preview.revision,
      }));
      expect(issued.issuedIds).toHaveLength(1);
      const invoice=await readSecond(issued.issuedIds[0]);
      expect(invoice).toMatchObject({state:"unpaid",balanceMinor:2500,allocatedMinor:0,receiptIds:[]});
      return invoice;
    })();
    const planned=second?[{invoice:before,amount:736,input:"7,36"},{invoice:second,amount:498,input:"4,98"}]:
      [{invoice:before,amount:amountMinor,input:"12,34"}];
    let unchangedBeforeRetryChecks=0,heldNoSuccessChecks=0,rejectedDraftAvailable=false;
    const verifyNeverCommitted=async()=>{
      expect(await readInvoice()).toEqual(before);
      if(second)expect(await readSecond(second.id)).toEqual(second);
      unchangedBeforeRetryChecks++;
    };
    const options=receiptOptions.parse((await fixtureApi(school,"/finance/receipt-options",auth)).payload.data);
    expect(options.cashEnabled).toBe(true);
    expect(options.currency).toBe(before.currency);

    await context.addCookies([
      {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
      {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
      {name:"madrasty-ui-locale",value:"de",url:localOrigin},
    ]);
    const attempts:{body:string|null;key:string|undefined}[]=[];
    let forwarded=0;
    const upstream:{status?:number;receiptId?:string}={};
    await context.route(url=>url.origin===localOrigin&&url.pathname===endpoint,async route=>{
      if(route.request().method()!=="POST")return route.continue();
      attempts.push({body:route.request().postData(),key:route.request().headers()["idempotency-key"]});
      if(attempts.length===1){
        // Keep the real browser request pending, then reject at the isolated
        // network boundary without giving the payment provider a first write.
        await rejectFirst.wait;
        return route.abort("failed");
      }
      if(attempts.length!==2)return route.abort("failed");
      forwarded++;
      const actual=await route.fetch({maxRedirects:0});
      const parsed=actual.status()===201
        ?receiptMutation.safeParse((await actual.json()).data)
        :undefined;
      upstream.status=actual.status();
      upstream.receiptId=parsed?.success?parsed.data.id:undefined;
      await deliverRetry.wait;
      return route.fulfill({response:actual});
    });

    const invoiceHref="/de/school/more/invoices?invoice="+invoiceId;
    expect((await page.goto(invoiceHref))?.status()).toBe(200);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
    const entry=page.getByRole("link",{name:"Zahlung erfassen",exact:true});
    await expect(entry).toHaveAttribute("href",new RegExp("record-payment\\?[^\"]*invoice="+invoiceId));
    await entry.click();
    await expect(page).toHaveURL(url=>url.pathname==="/de/school/more/record-payment"&&url.searchParams.get("invoice")===invoiceId);
    if(advanced){
      await page.getByText("Weitere Optionen",{exact:true}).click();
      await page.getByRole("link",{name:"Mehrere Rechnungen oder Überzahlung",exact:true}).click();
      await expect(page).toHaveURL(url=>url.searchParams.get("advanced")==="1"&&url.searchParams.get("invoice")===invoiceId);
    }
    const paymentUrl=page.url();
    const amount=page.getByRole("textbox",{name:/^Erhaltener Betrag/});
    const form=page.locator("form").filter({has:amount});
    const initialSubmit=advanced?"Bestätigen":"Zahlung bestätigen";
    const retrySubmit="Dieselbe Buchung erneut versuchen";
    const paymentActions=advanced?page:form;
    const publish=paymentActions.getByRole("button",{name:initialSubmit,exact:true}).or(
      paymentActions.getByRole("button",{name:retrySubmit,exact:true}));
    const edit=page.getByRole("button",{name:"Bearbeiten",exact:true});
    const success=advanced?page.getByRole("status").filter({hasText:"Beleg erfasst"}):
      page.getByRole("heading",{name:"Zahlung erfasst",exact:true});
    if(geometryScale==="200")await page.addStyleTag({content:"html{font-size:200%!important}"});
    if(geometryScale)await expect.poll(async()=>page.locator("html").evaluate(el=>parseFloat(getComputedStyle(el).fontSize)))
      .toBe(geometryScale==="200"?32:16);
    const geometry:unknown[]=[];
    const statusTrace=async()=>publish.evaluate(el=>(el as unknown as {__busyTrace:string[]}).__busyTrace);
    const geometrySample=()=>publish.evaluate(element=>{
      if(!(element instanceof HTMLButtonElement))throw Error("Expected actual Payment button");
      const parent=element.closest(".native-action-group"),status=element.nextElementSibling;
      const slot=element.querySelector(":scope > .native-button-indicator"),label=element.querySelector(":scope > span:last-child");
      if(!parent||!slot||!label||!(status instanceof HTMLElement)||status.getAttribute("role")!=="status")throw Error("Native Payment owner changed");
      const box=element.getBoundingClientRect(),group=parent.getBoundingClientRect(),indicator=slot.getBoundingClientRect();
      const bounds=label.getBoundingClientRect(),range=document.createRange(),clip=element.closest("#school-content")!.getBoundingClientRect();
      range.selectNodeContents(label);
      const b=(r:DOMRect,x:number,y:number)=>[r.left-x,r.top-y,r.width,r.height];
      const fragments=Array.from(range.getClientRects(),r=>b(r,box.left,box.top));
      const hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
      return {box:b(box,group.left,group.top),slot:b(indicator,box.left,box.top),fragments,
        slotGap:Math.max(bounds.left-indicator.right,indicator.left-bounds.right),
        status:status.textContent?.trim(),statusOwners:parent.querySelectorAll(".native-button-status[role=status]").length,
        label:label.textContent,spinner:slot.hasAttribute("data-pending"),busy:element.disabled,
        hitOwner:hit===element||element.contains(hit),contained:box.left>=clip.left-1&&box.right<=clip.right+1&&
          fragments.every(([x,y,w,h])=>x>=-1&&y>=-1&&x+w<=box.width+1&&y+h<=box.height+1)};
    });
    type Sample=Awaited<ReturnType<typeof geometrySample>>;
    function checkGeometry(idle:Sample,other:Sample,pending:boolean,action=initialSubmit){
      const floor=adapter==="android"?48:44;
      for(const row of [idle,other]){
        expect(row.box[2]).toBeGreaterThanOrEqual(floor);expect(row.box[3]).toBeGreaterThanOrEqual(floor);
        expect(row.contained&&row.hitOwner).toBe(true);
        expect(row.statusOwners).toBe(1);expect(row.label).toBe(action);
        expect(row.slot[2]).toBe(20);expect(row.slot[3]).toBe(20);expect(row.slotGap).toBe(8);
      }
      const close=(a:number[],b:number[])=>{
        expect(b).toHaveLength(a.length);
        for(let i=0;i<a.length;i++)expect(Math.abs(a[i]-b[i])).toBeLessThanOrEqual(1);
      };
      close(idle.box,other.box);close(idle.slot,other.slot);
      expect(idle.fragments.length).toBeGreaterThan(0);
      expect(other.fragments).toHaveLength(idle.fragments.length);
      idle.fragments.forEach((rect,index)=>close(rect,other.fragments[index]));
      expect(other.spinner).toBe(pending);expect(other.busy).toBe(pending);
      expect(other.status).toBe(pending?"Wird gespeichert…":"");
    }
    const retryNotice=advanced?"Die Antwort fehlt. Wiederhole dieselbe Buchung ohne Änderungen.":
      "Die Antwort fehlt. Beim erneuten Versuch werden exakt dieselben Zahlungsdaten verwendet.";
    const error=paymentActions.getByRole("alert").filter({hasText:retryNotice});
    const activate=async()=>{
      if(adapter==="web")await publish.click();
      else await publish.tap();
    };
    const exactReview=async()=>{
      const scope=publish.locator("xpath=../..");
      const pretty=(value:number)=>new Intl.NumberFormat("de-DE",{style:"currency",currency:before.currency}).format(value/100);
      await expect(scope.getByText(pretty(amountMinor),{exact:true})).toBeVisible();
      for(const row of planned){
        const line=scope.locator("p").filter({hasText:row.invoice.invoiceNumber});
        await expect(line.getByText(pretty(row.amount),{exact:true})).toBeVisible();
      }
    };
    const pending=async()=>{
      await expect(page).toHaveURL(paymentUrl);
      if(advanced){
        await exactReview();
        await expect(edit).toBeDisabled();
      }else{
        await expect(amount).toHaveValue("12,34");
        await expect(amount).toBeDisabled();
      }
      await expect(publish).toBeDisabled();
      await expect(success).toHaveCount(0);
      heldNoSuccessChecks++;
    };
    const tryPendingDuplicate=async()=>{
      await publish.scrollIntoViewIfNeeded();
      const box=await publish.boundingBox();
      expect(box).toBeTruthy();
      const {x,y,width,height}=box!;
      expect(await publish.evaluate(button=>{
        const {x,y,width,height}=button.getBoundingClientRect();
        return button.contains(document.elementFromPoint(x+width/2,y+height/2));
      })).toBe(true);
      if(adapter==="web")await page.mouse.click(x+width/2,y+height/2);
      else await page.touchscreen.tap(x+width/2,y+height/2);
    };
    const capture=(phase:string)=>page.screenshot({
      path:`qa-artifacts/ui-after/payment-${advanced?"advanced-":""}held-retry-${adapter}-${phase}.png`,animations:"disabled",timeout:8000,
    });
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    await expect(form.getByText(before.invoiceNumber,{exact:true})).toBeVisible();
    await amount.fill("12,34");
    await expect(amount).toHaveValue("12,34");
    if(second){
      await page.getByRole("button",{name:"Weitere Rechnungen desselben Zahlers",exact:true}).click();
      await page.locator(".school-content li").filter({hasText:second.invoiceNumber})
        .getByRole("button",{name:"Rechnung auswählen",exact:true}).click();
      await expect(amount).toHaveValue("12,34");
      for(const row of planned){
        const allocation=form.locator(".timetable-day").filter({hasText:row.invoice.invoiceNumber})
          .getByRole("textbox",{name:"Zuordnungsbetrag",exact:true});
        await allocation.fill(row.input);
        await expect(allocation).toHaveValue(row.input);
      }
      await form.getByRole("checkbox",{name:"Ich habe den externen Geldeingang bestätigt",exact:true}).check();
      await form.getByRole("button",{name:"Prüfen",exact:true}).click();
      expect(attempts).toEqual([]);
      await exactReview();
    }
    let baselineGeometry:Sample|undefined;
    if(geometryScale){
      await publish.scrollIntoViewIfNeeded();
      await publish.evaluate(el=>{
        const node=el.nextElementSibling;
        if(!node||node.getAttribute("role")!=="status")throw Error("Expected actual Payment live region");
        const values=[node.textContent?.trim()??""];
        Object.assign(el,{__busyTrace:values});
        const observer=new MutationObserver(()=>{
          const text=node.textContent?.trim()??"";
          if(text!==values.at(-1))values.push(text);
        });
        observer.observe(node,{subtree:true,childList:true,characterData:true});
      });
      baselineGeometry=await geometrySample();
      checkGeometry(baselineGeometry,baselineGeometry,false);
    }
    await activate();
    await expect.poll(()=>attempts.length).toBe(1);
    expect(attempts[0].key).toMatch(/^[A-Za-z0-9._~-]{1,128}$/);
    const input=recordReceiptInput.parse(JSON.parse(attempts[0].body??"null"));
    expect(input).toMatchObject({method:"cash",amountMinor,receivedDate:options.schoolDate,currency:before.currency,verified:true});
    expect(input.allocations).toEqual(planned.map(row=>({invoiceId:row.invoice.id,invoiceRevision:row.invoice.revision,amountMinor:row.amount})));
    await pending();
    await tryPendingDuplicate();
    if(baselineGeometry){
      const held=await geometrySample();
      checkGeometry(baselineGeometry,held,true);
      expect(await statusTrace()).toEqual(["","Wird gespeichert…"]);
      geometry.push({idle:baselineGeometry,held});
    }
    await verifyNeverCommitted();
    expect(attempts).toHaveLength(1);
    expect(forwarded).toBe(0);
    await capture("held");

    rejectFirst.release();
    await expect(error).toBeVisible();
    await expect(page).toHaveURL(paymentUrl);
    // The local abort never reached the provider, but the client cannot
    // know that. Only the exact immutable intent may be retried.
    if(advanced){
      await exactReview();
      await expect(edit).toBeDisabled();
    }else{
      await expect(amount).toHaveValue("12,34");
      await expect(amount).toBeDisabled();
    }
    await expect(publish).toHaveAccessibleName(retrySubmit);
    await expect(publish).toBeEnabled();
    await expect(success).toHaveCount(0);
    await verifyNeverCommitted();
    expect(forwarded).toBe(0);
    let retryGeometry:Sample|undefined;
    if(baselineGeometry){
      await publish.scrollIntoViewIfNeeded();
      retryGeometry=await geometrySample();
      checkGeometry(retryGeometry,retryGeometry,false,retrySubmit);
      expect(await statusTrace()).toEqual(["","Wird gespeichert…",""]);
      geometry.push({afterRejection:retryGeometry});
    }
    await capture("rejected");
    rejectedDraftAvailable=true;

    const receiptResponse=page.waitForResponse(response=>new URL(response.url()).pathname===endpoint&&response.request().method()==="POST");
    await activate();
    await expect.poll(()=>upstream.status).toBe(201);
    const receiptId=upstream.receiptId;
    expect(receiptId).toBeTruthy();
    expect(attempts).toEqual([attempts[0],attempts[0]]);
    await pending();
    await tryPendingDuplicate();
    if(retryGeometry){
      const retry=await geometrySample();
      checkGeometry(retryGeometry,retry,true,retrySubmit);
      expect(await statusTrace()).toEqual(["","Wird gespeichert…","","Wird gespeichert…"]);
      geometry.push({heldRetry:retry});
    }
    const committed=await Promise.all(planned.map(async row=>{
      const after=row.invoice.id===invoiceId?await readInvoice():await readSecond(row.invoice.id);
      expect(after).toMatchObject({id:row.invoice.id,state:"partial",balanceMinor:row.invoice.balanceMinor-row.amount,
        allocatedMinor:row.amount,receiptIds:[receiptId]});
      return after;
    }));
    expect(attempts).toHaveLength(2);
    expect(forwarded).toBe(1);
    const authoritativeBeforeDelivery=committed.length===planned.length&&
      committed.every(row=>row.receiptIds.length===1&&row.receiptIds[0]===receiptId);
    deliverRetry.release();
    const deliveredStatus=(await receiptResponse).status();
    expect(deliveredStatus).toBe(201);
    await expect(success).toBeVisible();
    if(advanced)await expect(publish).toHaveCount(0);
    else await expect(amount).toHaveCount(0);
    await expect(page.getByRole("link",{name:advanced?"Beleg öffnen":"Zahlungsbeleg ansehen",exact:true}))
      .toHaveAttribute("href",new RegExp("receipt="+receiptId));
    const receipt=receiptDetail.parse((await fixtureApi(school,"/finance/receipts/"+receiptId,auth)).payload.data);
    expect(receipt).toMatchObject({
      id:receiptId,scope:"staff",amountMinor,appliedMinor:amountMinor,
      currency:before.currency,receivedDate:options.schoolDate,state:"allocated",
    });
    expect(receipt.allocations).toHaveLength(planned.length);
    for(const [index,row] of planned.entries()){
      expect(receipt.allocations.find(item=>item.invoiceId===row.invoice.id)).toMatchObject({
        invoiceId:row.invoice.id,amountMinor:row.amount,invoiceBalanceMinor:row.invoice.balanceMinor-row.amount,reversedAt:null,
      });
      expect(await readSecond(row.invoice.id)).toEqual(committed[index]);
    }
    if(advanced)expect(receipt).toMatchObject({remainderMinor:0});
    expect(attempts).toHaveLength(2);
    expect(forwarded).toBe(1);
    await capture("confirmed");
    // Assertion trace for Final: only bounded outcomes, never request bodies,
    // command/idempotency keys, receipt/child IDs, credentials or URLs.
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    if(geometryScale)await writeFile(`qa-artifacts/ui-manifests/payment-busy-geometry-${adapter}-${geometryScale}.json`,JSON.stringify({
      caseId:"UI-T05-01",owner:"WF-042-simple",locale:"de",profile:adapter,width:320,
      textScale:Number(geometryScale),textScalingMethod:"document-root-font-size-no-pinch-or-hardware-claim",
      statusSemanticsOnly:true,spokenProgressNotMeasured:true,actualProviderMutationCount:forwarded,geometry,
    }));
    await writeFile(`qa-artifacts/ui-manifests/payment-${advanced?"advanced-":""}held-retry-${adapter}.json`,JSON.stringify({
      caseId:"UI-T05-02",fixture:"isolated-finance-receipt",profile:adapter,variant:advanced?"advanced":"simple",
      attempts:attempts.length,sameCommand:attempts[0].key===attempts[1].key&&attempts[0].body===attempts[1].body,
      forwarded,upstreamStatus:upstream.status,deliveredStatus,heldNoSuccessChecks,unchangedBeforeRetryChecks,
      rejectedDraftAvailable,authoritativeBeforeDelivery,visibleAfterDelivery:await success.isVisible(),
      receiptCount:new Set(committed.flatMap(row=>row.receiptIds)).size,
      totalMinor:receipt.amountMinor,allocationMinor:receipt.allocations.map(item=>item.amountMinor).sort((a,b)=>a-b),
    }));
  }finally{
    rejectFirst.release();
    deliverRetry.release();
    await school.close();
  }
});
