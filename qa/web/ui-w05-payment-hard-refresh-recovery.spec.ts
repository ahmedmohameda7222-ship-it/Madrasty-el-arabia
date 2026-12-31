import {createHash,randomUUID} from "node:crypto";
import {expect,test} from "@playwright/test";
import {invoiceBatch,invoiceDetail,invoicePreview,payerProfile} from "../../packages/contracts/src/finance/invoices";
import {receiptDetail,receiptMutation,recordReceiptInput} from "../../packages/contracts/src/finance/receipts";
import {sessionSchema} from "../../packages/contracts/src/identity";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";

const endpoint="/api/v1/finance/receipts",lookup="/finance/receipts/recovery";
test.use({serviceWorkers:"block"});
test("W05 committed payment response lost, accepted hard reload, signed read-only recovery, no alternate-route duplicate",async({page,context})=>{
 test.setTimeout(180_000);
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),token=await school.bearer("finance","admin"),other=await school.bearer("admin-two","admin"),guardian=await school.bearer("guardian-ar","guardian");
  const auth={token,persona:"admin" as const};
  const session=sessionSchema.parse((await fixtureApi(school,"/auth/session",{token})).payload.data);
  const binding=createHash("sha256").update(session.accountId+":"+session.sessionId+":admin").digest("hex");
  const otherSession=await school.bearer("finance","admin");
  const another=sessionSchema.parse((await fixtureApi(school,"/auth/session",{token:otherSession})).payload.data);
  expect(another.accountId).toBe(session.accountId);expect(another.sessionId).not.toBe(session.sessionId);
  const {ids}=await setUpCalendar(school,admin),period=schoolClock.month;
  const send=async(path:string,tag:string,body:unknown,method:"POST"|"PUT"="POST")=>
    (await fixtureApi(school,path,{...auth,method,key:school.run+".w05-refresh-"+tag,body,status:[200,201]})).payload.data;
  const payerPath="/finance/children/"+ids.ahmed+"/payer";
  const payer=payerProfile.parse((await fixtureApi(school,payerPath,auth)).payload.data);
  expect(payer.choices.length).toBeGreaterThan(0);
  const active=[...payer.designations].filter(item=>item.effectiveFromMonth<=period).sort((a,b)=>b.effectiveFromMonth.localeCompare(a.effectiveFromMonth)||b.revision-a.revision)[0];
  if(!active||!payer.choices.some(item=>item.id===active.guardianId))await send(payerPath,"payer",{guardianId:payer.choices[0].id,effectiveFromMonth:period,revision:payer.revision},"PUT");
  const preview=invoicePreview.parse(await send("/finance/invoice-previews","preview",{kind:"manual",period,studentIds:[ids.ahmed],chargeSourceId:randomUUID(),
    lineItems:[{titleAr:"رسوم تجريبية",titleDe:"Synthetischer W05 Neustart",amountMinor:10000}]}));
  expect(preview.rows.map(row=>row.outcome)).toEqual(["ready"]);
  const batch=invoiceBatch.parse(await send("/finance/invoice-batches","issue",{previewId:preview.previewId,revision:preview.revision}));
  expect(batch.issuedIds).toHaveLength(1);
  const id=batch.issuedIds[0],invoicePath="/finance/invoices/"+id;
  const readInvoice=async()=>invoiceDetail.parse((await fixtureApi(school,invoicePath,auth)).payload.data);
  const initial=await readInvoice();expect(initial).toMatchObject({currency:"EUR",balanceMinor:10000,receiptIds:[]});
  await context.addCookies([
    {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
    {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
    {name:"madrasty-ui-locale",value:"de",url:localOrigin},
  ]);
  let key="",intent:ReturnType<typeof recordReceiptInput.parse>|undefined,posted:ReturnType<typeof receiptMutation.parse>|undefined;
  let writes=0,lookups=0,proofs=0,failedLookup=false;
  await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/finance/"),async route=>{
   const url=new URL(route.request().url()),method=route.request().method();
   if(method==="POST"&&url.pathname===endpoint){
    writes++;expect(writes).toBe(1);key=route.request().headers()["idempotency-key"];
    intent=recordReceiptInput.parse(JSON.parse(route.request().postData()??"null"));
    const response=await route.fetch({maxRedirects:0,maxRetries:0});expect(response.status()).toBe(201);
    posted=receiptMutation.parse((await response.json()).data);
    return route.abort("failed"); // real provider committed, browser never received result
   }
   if(method==="GET"&&url.pathname===endpoint+"/recovery"){
    lookups++;expect(route.request().headers()["idempotency-key"]).toBe(key);
    expect(url.search).toBe("");
    if(!failedLookup){failedLookup=true;return route.fulfill({status:503,headers:{"Cache-Control":"no-store"},contentType:"application/json",body:JSON.stringify({error:{code:"unavailable",messageKey:"error.unavailable"}})});}
   }
   if(method==="GET"&&posted&&url.pathname===endpoint+"/"+posted.id)proofs++;
   if(!["GET","HEAD","OPTIONS"].includes(method))throw Error("unexpected browser finance mutation");
   return route.continue();
  });
  const path="/de/school/more/record-payment?invoice="+id;
  await page.goto(path);
  const amount=page.getByRole("textbox",{name:/^Erhaltener Betrag/}),submit=page.getByRole("button",{name:"Zahlung bestätigen",exact:true});
  await expect(amount).toHaveValue("100.00");
  // A second tab already rendered its clean form before the first reservation.
  // Its stale apparent readiness must not bypass the exclusive durable marker.
  const second=await context.newPage();await second.goto(path);
  const secondAmount=second.getByRole("textbox",{name:/^Erhaltener Betrag/}),secondSubmit=second.getByRole("button",{name:"Zahlung bestätigen",exact:true});
  await expect(secondAmount).toHaveValue("100.00");await secondAmount.fill("40,00");
  await amount.fill("40,00");await submit.click();
  await expect.poll(()=>posted?.id,{timeout:25000}).toBeTruthy();
  await expect(page.getByRole("button",{name:"Dieselbe Buchung erneut versuchen",exact:true})).toBeEnabled();
  expect(key).toMatch(new RegExp("^w05\\."+binding+"\\.[0-9a-f-]{36}$"));
  expect(intent).toMatchObject({amountMinor:4000,allocations:[{invoiceId:id,invoiceRevision:initial.revision,amountMinor:4000}]});
  const first=posted!;
  expect(await readInvoice()).toMatchObject({balanceMinor:6000,allocatedMinor:4000,receiptIds:[first.id]});
  await secondSubmit.click();
  await expect(second.getByRole("heading",{name:"Vorherige Zahlung prüfen",exact:true})).toBeVisible();
  expect(writes).toBe(1);await second.close();
  const markers=()=>page.evaluate(()=>Object.entries(localStorage).filter(([name])=>name.startsWith("madrasty:payment-recovery:v1:")));
  const saved=await markers();expect(saved).toHaveLength(1);expect(saved[0][1]).toBe(key);
  expect(JSON.stringify(saved)).not.toContain(id);expect(JSON.stringify(saved)).not.toContain(initial.studentName);
  expect(JSON.stringify(saved)).not.toContain(intent!.externalReceiptRef);
  // Same real account different signed session and another Admin cannot reuse
  // a session-bound key. Role denial also applies, independent of secrecy.
  await fixtureApi(school,lookup,{token:otherSession,persona:"admin",key,status:404});
  await fixtureApi(school,lookup,{token:other,persona:"admin",key,status:404});
  await fixtureApi(school,lookup,{token:guardian,persona:"guardian",key,status:403});
  await fixtureApi(school,lookup,{...auth,key:"w05."+binding+"."+randomUUID(),status:404});
  await fixtureApi(school,"/finance/receipts",{token:otherSession,persona:"admin",key,method:"POST",body:intent,status:403});
  const outcome=await fixtureApi(school,lookup,{...auth,key});
  expect(outcome.response.headers.get("cache-control")).toContain("no-store");
  expect(receiptMutation.parse(outcome.payload.data)).toEqual(first);
  expect(await readInvoice()).toMatchObject({balanceMinor:6000,receiptIds:[first.id]});
  // Accept beforeunload. The mounted exact body is lost; only opaque pointer remains.
  const prompt=page.waitForEvent("dialog",{timeout:12000});
  const reload=page.reload({waitUntil:"domcontentloaded",timeout:25000});
  const decision=await prompt;expect(decision.type()).toBe("beforeunload");await decision.accept();await reload;
  const recovery=page.getByRole("heading",{name:"Vorherige Zahlung prüfen",exact:true});
  await expect(recovery).toBeVisible({timeout:25000});await expect(amount).toHaveCount(0);await expect(submit).toHaveCount(0);
  expect(await markers()).toEqual(saved);expect(writes).toBe(1);expect(lookups).toBe(0);
  // Alternate advanced entry uses the same session lock, preventing another
  // payment from bypassing the unresolved simple receipt.
  await page.goto("/de/school/more/record-payment?advanced=1");await expect(recovery).toBeVisible();await expect(submit).toHaveCount(0);
  await page.goto(path);await expect(recovery).toBeVisible();
  const verify=page.getByRole("button",{name:"Beleg prüfen",exact:true});
  await verify.click();await expect(page.getByRole("alert").filter({hasText:"Die vorherige Zahlung konnte nicht eindeutig bestätigt werden."})).toBeVisible();
  expect(await markers()).toEqual(saved);expect(writes).toBe(1);expect(lookups).toBe(1);expect(proofs).toBe(0);
  await verify.click();
  await expect(page.getByRole("heading",{name:"Vorherige Zahlung bestätigt",exact:true})).toBeVisible({timeout:25000});
  await expect(page.getByText("Offener Betrag")).toContainText("60,00");
  expect(lookups).toBe(2);expect(proofs).toBe(1);expect(writes).toBe(1);
  expect(await markers()).toHaveLength(0);
  const document=receiptDetail.parse((await fixtureApi(school,"/finance/receipts/"+first.id,auth)).payload.data);
  expect(document).toMatchObject({scope:"staff",id:first.id,amountMinor:4000,appliedMinor:4000,allocations:[{invoiceId:id,amountMinor:4000,reversedAt:null}]});
  expect(await readInvoice()).toMatchObject({state:"partial",balanceMinor:6000,receiptIds:[first.id]});
  await page.reload();await expect(amount).toHaveValue("60.00");expect(writes).toBe(1);
 }finally{await school.close();}
});
