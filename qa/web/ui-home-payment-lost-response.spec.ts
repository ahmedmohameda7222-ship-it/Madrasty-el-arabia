import {randomUUID} from "node:crypto";
import {expect,test,type Locator} from "@playwright/test";
import {invoiceBatch,invoiceDetail,invoicePreview,payerProfile} from "../../packages/contracts/src/finance/invoices";
import {receiptDetail,receiptMutation,receiptOptions,recordReceiptInput} from "../../packages/contracts/src/finance/receipts";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const endpoint="/api/v1/finance/receipts";
const adapter=process.env.QA_W05_PAYMENT_ADAPTER;
if(adapter)test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});else test.use({serviceWorkers:"block"});
function barrier(){let release!:()=>void;const wait=new Promise<void>(resolve=>{release=resolve;});return {wait,release};}

test("W05 real Admin Home payment search, committed €40 with lost response, exact recovery, €60 settlement and caller restoration",async({page,context,browserName})=>{
 test.setTimeout(180_000);
 if(adapter)expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
 const school=schoolFixtures(),dropFirst=barrier(),deliverSecondPayment=barrier();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),token=await school.bearer("finance","admin");
  const auth={token,persona:"admin" as const};
  const {ids}=await setUpCalendar(school,admin);
  const period=schoolClock.month;
  const send=async(path:string,tag:string,body:unknown,method:"POST"|"PUT"="POST")=>
    (await fixtureApi(school,path,{...auth,method,key:school.run+".w05-"+tag,body,status:[200,201]})).payload.data;
  const payerPath="/finance/children/"+ids.ahmed+"/payer";
  const payer=payerProfile.parse((await fixtureApi(school,payerPath,auth)).payload.data);
  expect(payer.choices.length).toBeGreaterThan(0);
  const active=[...payer.designations].filter(item=>item.effectiveFromMonth<=period)
    .sort((a,b)=>b.effectiveFromMonth.localeCompare(a.effectiveFromMonth)||b.revision-a.revision)[0];
  if(!active||!payer.choices.some(item=>item.id===active.guardianId))await send(payerPath,"payer",{guardianId:payer.choices[0].id,effectiveFromMonth:period,revision:payer.revision},"PUT");
  const preview=invoicePreview.parse(await send("/finance/invoice-previews","preview",{kind:"manual",period,studentIds:[ids.ahmed],
    chargeSourceId:randomUUID(),lineItems:[{titleAr:"رسوم تجريبية",titleDe:"Synthetischer W05-Zahlungsbeitrag",amountMinor:10000}]}));
  expect(preview.rows.map(row=>row.outcome)).toEqual(["ready"]);
  const issued=invoiceBatch.parse(await send("/finance/invoice-batches","issue",{previewId:preview.previewId,revision:preview.revision}));
  expect(issued.issuedIds).toHaveLength(1);
  const id=issued.issuedIds[0],invoicePath="/finance/invoices/"+id;
  const readInvoice=async()=>invoiceDetail.parse((await fixtureApi(school,invoicePath,auth)).payload.data);
  const readReceipt=async(rid:string)=>receiptDetail.parse((await fixtureApi(school,"/finance/receipts/"+rid,auth)).payload.data);
  const before=await readInvoice(),options=receiptOptions.parse((await fixtureApi(school,"/finance/receipt-options",auth)).payload.data);
  expect(before).toMatchObject({state:"unpaid",currency:"EUR",balanceMinor:10000,allocatedMinor:0,receiptIds:[]});
  expect(options).toMatchObject({cashEnabled:true,currency:"EUR"});
  await context.addCookies([
    {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
    {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
    {name:"madrasty-ui-locale",value:"de",url:localOrigin},
  ]);
  type Mutation=ReturnType<typeof receiptMutation.parse>;
  const attempts:{body:string|null;key:string|undefined}[]=[],actual:Mutation[]=[];
  let proofReads=0,failedProofs=0,restoreProof=false,illegalWrites=0;
  await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/finance/"),async route=>{
   const url=new URL(route.request().url()),method=route.request().method();
   if(method==="POST"&&url.pathname===endpoint){
    attempts.push({body:route.request().postData(),key:route.request().headers()["idempotency-key"]});
    const number=attempts.length;
    if(number>3)return route.abort("failed");
    // All three requests MUST reach the isolated real provider. First commit's
    // response alone is deliberately lost. Retry is an authoritative replay.
    const response=await route.fetch({maxRedirects:0,maxRetries:0});
    expect(response.status()).toBe(201);
    actual.push(receiptMutation.parse((await response.json()).data));
    if(number===1){await dropFirst.wait;return route.abort("failed");}
    if(number===3)await deliverSecondPayment.wait;
    return route.fulfill({response});
   }
   if(method==="GET"&&actual[0]&&url.pathname===endpoint+"/"+actual[0].id){
    proofReads++;
    if(!restoreProof){failedProofs++;return route.fulfill({status:503,headers:{"Cache-Control":"no-store"},contentType:"application/json",body:JSON.stringify({error:{code:"unavailable",messageKey:"error.unavailable"}})});}
   }
   if(!["GET","HEAD","OPTIONS"].includes(method)){illegalWrites++;return route.abort("failed");}
   return route.continue();
  });
  const click=async(control:Locator)=>adapter&&adapter!=="web"?control.tap():control.click();
  const duplicate=async(action:Locator)=>{
   await action.scrollIntoViewIfNeeded();
   const box=await action.boundingBox();expect(box).not.toBeNull();
   expect(await action.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));})).toBe(true);
   if(adapter&&adapter!=="web")await page.touchscreen.tap(box!.x+box!.width/2,box!.y+box!.height/2);
   else await page.mouse.click(box!.x+box!.width/2,box!.y+box!.height/2);
  };
  const home=await page.goto("/de/school/home");
  expect(home?.status()).toBe(200);
  const homeEntry=page.getByRole("link",{name:"Zahlung erfassen",exact:true});
  await expect(homeEntry).toHaveAttribute("href","/de/school/more/invoices?view=all&state=open",{timeout:25_000});
  await click(homeEntry);
  const invoiceList=(url:URL)=>url.pathname==="/de/school/more/invoices"&&url.searchParams.get("view")==="all"&&url.searchParams.get("state")==="open";
  await expect(page).toHaveURL(invoiceList);
  const search=page.getByRole("searchbox",{name:"Schüler, Familie oder Rechnungsnummer suchen",exact:true}).or(page.getByRole("textbox",{name:"Schüler, Familie oder Rechnungsnummer suchen",exact:true}));
  const row=page.locator(`[data-invoice-id="${id}"]`),quick=row.locator("..").getByRole("link",{name:"Zahlung erfassen",exact:true});
  async function searchExact(value:string){
   // Observe a real authorized invoice-list response, not a local-only filter.
   const response=page.waitForResponse(r=>{const u=new URL(r.url());return u.origin===localOrigin&&u.pathname==="/api/v1/finance/invoices"&&u.searchParams.get("q")===value&&u.searchParams.get("state")==="open"&&r.status()===200;});
   await search.fill(value);
   await page.getByRole("button",{name:"Suchen",exact:true}).click();
   await response;
   await expect(page).toHaveURL(u=>invoiceList(u)&&u.searchParams.get("q")===value);
   await expect(row).toBeVisible();
  }
  await searchExact(before.payerName);
  await searchExact(before.studentNumber);
  const caller=()=>invoiceList(new URL(page.url()))&&new URL(page.url()).searchParams.get("q")===before.studentNumber;
  const paymentUrl=(url:URL)=>url.pathname==="/de/school/more/record-payment"&&url.searchParams.get("invoice")===id&&url.searchParams.get("from")==="list"&&url.searchParams.get("q")===before.studentNumber;
  await click(quick);
  await expect(page).toHaveURL(paymentUrl);
  const amount=page.getByRole("textbox",{name:/^Erhaltener Betrag/});
  const initialSubmit=page.getByRole("button",{name:"Zahlung bestätigen",exact:true});
  const replay=page.getByRole("button",{name:"Dieselbe Buchung erneut versuchen",exact:true});
  const success=page.getByRole("heading",{name:"Zahlung erfasst",exact:true});
  await expect(amount).toHaveValue("100.00");
  await amount.fill("40,00");
  await click(initialSubmit);
  await expect.poll(()=>actual.length,{timeout:25_000}).toBe(1);
  expect(attempts).toHaveLength(1);
  expect(attempts[0].key).toMatch(/^[A-Za-z0-9._~-]{1,128}$/);
  const firstIntent=recordReceiptInput.parse(JSON.parse(attempts[0].body??"null"));
  expect(firstIntent).toMatchObject({method:"cash",currency:"EUR",amountMinor:4000,receivedDate:options.schoolDate,verified:true,
    allocations:[{invoiceId:id,invoiceRevision:before.revision,amountMinor:4000}]});
  const first=actual[0];
  expect(first).toMatchObject({state:"allocated",remainderMinor:0,items:[{invoiceId:id,balanceMinor:6000}]});
  expect(await readInvoice()).toMatchObject({state:"partial",balanceMinor:6000,allocatedMinor:4000,receiptIds:[first.id]});
  const firstProof=await readReceipt(first.id);
  expect(firstProof).toMatchObject({scope:"staff",id:first.id,externalReceiptRef:firstIntent.externalReceiptRef,amountMinor:4000,appliedMinor:4000,state:"allocated",
    allocations:[{invoiceId:id,amountMinor:4000,reversedAt:null}]});
  // Real commit is externally visible while browser response and success are absent.
  await expect(initialSubmit).toBeDisabled();await expect(amount).toBeDisabled();await expect(success).toHaveCount(0);
  await duplicate(initialSubmit);expect(attempts).toHaveLength(1);
  dropFirst.release();
  await expect(page.getByRole("alert").filter({hasText:"Die Antwort fehlt. Beim erneuten Versuch werden exakt dieselben Zahlungsdaten verwendet."})).toBeVisible();
  await expect(amount).toHaveValue("40,00");await expect(amount).toBeDisabled();
  await expect(replay).toBeEnabled();await expect(success).toHaveCount(0);
  // Real browser unload warning guards the unresolved command. Dismissing it
  // keeps the exact current draft and idempotency key (not a hard-crash claim).
  const reloadDialog=page.waitForEvent("dialog",{timeout:12_000});
  const reloadAttempt=page.reload({waitUntil:"domcontentloaded",timeout:12_000}).catch(()=>null);
  const dialog=await reloadDialog;expect(dialog.type()).toBe("beforeunload");await dialog.dismiss();await reloadAttempt;
  await expect(page).toHaveURL(paymentUrl);await expect(replay).toBeEnabled();await expect(amount).toHaveValue("40,00");
  expect(attempts).toHaveLength(1);
  await click(replay);
  await expect.poll(()=>actual.length,{timeout:25_000}).toBe(2);
  expect(attempts).toEqual([attempts[0],attempts[0]]);
  expect(actual[1]).toEqual(first);
  // Exact replay returned the real receipt but its first proof GET is unavailable.
  const verify=page.getByRole("button",{name:"Beleg prüfen",exact:true});
  await expect(verify).toBeVisible();
  await expect.poll(()=>failedProofs).toBeGreaterThan(0);
  await expect(verify).toBeEnabled();
  await expect(page.getByRole("alert").filter({hasText:"Der Beleg konnte noch nicht geprüft werden."})).toBeVisible();
  await expect(success).toHaveCount(0);
  expect(await readInvoice()).toMatchObject({state:"partial",balanceMinor:6000,allocatedMinor:4000,receiptIds:[first.id]});
  const beforeProof=proofReads;restoreProof=true;
  const verified=page.waitForResponse(r=>new URL(r.url()).pathname===endpoint+"/"+first.id&&r.request().method()==="GET"&&r.status()===200);
  await click(verify);await verified;
  expect(proofReads).toBeGreaterThan(beforeProof);
  expect(attempts).toHaveLength(2);
  await expect(success).toBeVisible();await expect(page.getByText("Teilweise bezahlt",{exact:true})).toBeVisible();
  await expect(success.locator("..").getByText(/60,00/)).toBeVisible();
  await click(page.getByRole("link",{name:"Zurück",exact:true}).and(page.locator("a[href*='view=all']")));
  await expect.poll(caller).toBe(true);await expect(search).toHaveValue(before.studentNumber);
  await expect(row.locator('[data-state="partial"]')).toBeVisible();await expect(row).toContainText(/60,00/);
  // Clean hard refresh after confirmed receipt must not replay any POST.
  await page.reload();await expect.poll(caller).toBe(true);
  await expect(row.locator('[data-state="partial"]')).toBeVisible();expect(attempts).toHaveLength(2);
  await click(quick);await expect(page).toHaveURL(paymentUrl);
  await expect(amount).toHaveValue("60.00");await click(initialSubmit);
  await expect.poll(()=>actual.length,{timeout:25_000}).toBe(3);
  const thirdIntent=recordReceiptInput.parse(JSON.parse(attempts[2].body??"null"));
  expect(thirdIntent).toMatchObject({method:"cash",amountMinor:6000,currency:"EUR",allocations:[{invoiceId:id,invoiceRevision:first.items[0].invoiceRevision,amountMinor:6000}]});
  expect(attempts[2].key).not.toBe(attempts[0].key);
  expect(thirdIntent.externalReceiptRef).not.toBe(firstIntent.externalReceiptRef);
  expect(actual[2].id).not.toBe(first.id);
  expect(actual[2]).toMatchObject({state:"allocated",remainderMinor:0,items:[{invoiceId:id,balanceMinor:0}]});
  await expect(initialSubmit).toBeDisabled();await duplicate(initialSubmit);expect(attempts).toHaveLength(3);
  const settled=await readInvoice();
  expect(settled).toMatchObject({state:"paid",balanceMinor:0,allocatedMinor:10000});
  expect([...settled.receiptIds].sort()).toEqual([first.id,actual[2].id].sort());
  expect(await readReceipt(actual[2].id)).toMatchObject({scope:"staff",amountMinor:6000,externalReceiptRef:thirdIntent.externalReceiptRef,appliedMinor:6000,allocations:[{invoiceId:id,amountMinor:6000,reversedAt:null}]});
  deliverSecondPayment.release();await expect(success).toBeVisible();await expect(page.getByText("Bezahlt",{exact:true})).toBeVisible();
  await click(page.getByRole("link",{name:"Fertig · Zu Rechnungen",exact:true}));
  await expect.poll(caller).toBe(true);
  await expect(search).toHaveValue(before.studentNumber);await expect(row).toHaveCount(0);
  await page.reload();await expect.poll(caller).toBe(true);await expect(row).toHaveCount(0);
  expect(attempts).toHaveLength(3);expect(illegalWrites).toBe(0);
  expect(await readInvoice()).toEqual(settled);
 }finally{dropFirst.release();deliverSecondPayment.release();await school.close();}
});
