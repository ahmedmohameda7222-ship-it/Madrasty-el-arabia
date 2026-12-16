import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Request} from "@playwright/test";
import {schoolClock} from "../fixtures/clock";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_FINANCE_RETRY_ADAPTER??"android";
const endpoint="/api/v1/finance/reports/summary";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

function barrier(){
  let release!:()=>void;
  const wait=new Promise<void>(resolve=>{release=resolve;});
  return {wait,release};
}

test("UI-T09-09 actual Finance summary retains confirmed scope after refresh failure and retries once from cold and stale states",async({page,context,browserName})=>{
  test.setTimeout(180_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures(),cold=barrier(),warm=barrier();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),finance=await school.bearer("finance","admin");
    const {ids}=await setUpCalendar(school,admin);
    const command=async(path:string,body:unknown,method:"POST"|"PUT"="POST")=>
      (await fixtureApi(school,path,{token:finance,persona:"admin",method,key:randomUUID(),body,status:[200,201]})).payload.data;
    const payerPath="/finance/children/"+ids.ahmed+"/payer";
    const payer=(await fixtureApi(school,payerPath,{token:finance,persona:"admin"})).payload.data;
    const active=payer.designations.some((row:{effectiveFromMonth:string})=>row.effectiveFromMonth<=schoolClock.month);
    if(!active){
      const choice=payer.choices[0];
      expect(choice).toBeTruthy();
      await command(payerPath,{guardianId:choice.id,effectiveFromMonth:schoolClock.month,revision:payer.revision},"PUT");
    }
    const preview=await command("/finance/invoice-previews",{kind:"manual",period:schoolClock.month,studentIds:[ids.ahmed],
      chargeSourceId:randomUUID(),lineItems:[{titleAr:"رسوم تجريبية",titleDe:"Synthetische Gebühr",amountMinor:4321}]});
    expect(preview.rows[0]?.outcome).toBe("ready");
    const batch=await command("/finance/invoice-batches",{previewId:preview.previewId,revision:preview.revision});
    expect(batch.issuedIds).toHaveLength(1);
    const invoicePath="/finance/invoices/"+batch.issuedIds[0];
    const confirmedInvoice=async()=>(
      await fixtureApi(school,invoicePath,{token:finance,persona:"admin"})
    ).payload.data;
    const before=await confirmedInvoice();
    expect(before.balanceMinor).toBe(4321);

    await context.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:admin,url:localOrigin,
      httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
    const summaries:string[]=[];
    const financeWrites:string[]=[];
    const sameOrigin=(url:URL)=>url.origin===localOrigin;
    const isSummary=(req:Request)=>{
      const url=new URL(req.url());
      return sameOrigin(url)&&url.pathname===endpoint&&req.method()==="GET";
    };
    page.on("request",req=>{
      const url=new URL(req.url());
      if(sameOrigin(url)&&url.pathname.startsWith("/api/v1/finance/")&&req.method()!=="GET")financeWrites.push(req.method());
    });
    let allowedStage=1;
    await page.route(url=>sameOrigin(url)&&url.pathname===endpoint,async route=>{
      const req=route.request(),url=new URL(req.url());
      if(!isSummary(req))return route.abort("failed");
      // The authorized request URL and actual provider response are never
      // synthesized. Only the two designated transport failures are injected.
      url.searchParams.sort();
      summaries.push(url.searchParams.toString());
      const n=summaries.length;
      if(n!==allowedStage)return route.abort("failed");
      if(n===1){await cold.wait;return route.abort("failed");}
      if(n===3){await warm.wait;return route.abort("failed");}
      return route.continue();
    });

    await page.goto("/de/school/more/finance-reports?period="+schoolClock.month,{waitUntil:"domcontentloaded"});
    const shell=page.locator(".school-shell");
    await expect(shell).toHaveAttribute("data-platform",adapter);
    await expect(shell).toHaveAttribute("data-persona","admin");
    const surface=page.getByRole("heading",{name:"Finanzübersicht",exact:true}).locator("..");
    const outstanding=surface.locator("small").filter({hasText:/^Offen$/}).locator("..");
    const confirmedAmount=outstanding.locator("strong bdi");
    // FinanceOverview renders independent cash/chart loaders inside its
    // own wrapper. Count only the directly rendered Finance summary region.
    const directNotice=surface.locator(":scope > .notice");
    const retryButton=page.getByRole("button",{name:"Erneut versuchen",exact:true});
    const retry=directNotice.getByRole("button",{name:"Erneut versuchen",exact:true});
    // Stale data uses AsyncSurface's generic status copy, not the
    // transport-specific message shown only on the cold error branch.
    const warning=directNotice.getByRole("status").filter({hasText:/^Daten konnten nicht geladen werden$/});
    const coldError=surface.locator(':scope > [data-async-state="error"]').filter({has:retryButton});
    const state=surface.locator(':scope > [data-async-state="loading"]');
    const activate=async(control:ReturnType<typeof page.getByRole>)=>{
      if(adapter==="web")await control.click();else await control.tap();
    };
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    const capture=(locator:typeof surface,stage:string)=>locator.screenshot({
      path:`qa-artifacts/ui-after/finance-summary-retry-${adapter}-${stage}.png`,animations:"disabled",timeout:8000,
    });
    const successfulRead=async()=>{
      const response=await page.waitForResponse(item=>isSummary(item.request())&&item.ok());
      const summary=(await response.json()).data;
      expect(summary.scope).toBe("staff");
      expect(summary.totals).toHaveLength(1);
      expect(summary.totals[0].outstandingMinor).toBe(4321);
    };

    await expect.poll(()=>summaries.length).toBe(1);
    await expect(surface.locator(":scope > .skeleton-finance")).toBeVisible();
    await expect(confirmedAmount).toHaveCount(0);
    const initialError=page.waitForEvent("requestfailed",{predicate:isSummary});
    cold.release();
    await initialError;
    await expect(coldError.getByRole("alert")).toBeVisible();
    await expect(retry).toHaveCount(1);
    await expect(confirmedAmount).toHaveCount(0);
    await capture(coldError,"cold");
    expect(summaries).toHaveLength(1);

    allowedStage=2;
    const recovered=successfulRead();
    await activate(retry);
    await recovered;
    await expect(confirmedAmount).toBeVisible();
    const stableText=await confirmedAmount.innerText();
    expect(stableText).toContain("43,21");
    await expect(retry).toHaveCount(0);
    await expect(state).toHaveCount(0);
    expect(summaries).toHaveLength(2);

    await activate(surface.getByRole("button",{name:"Bericht filtern",exact:true}));
    const filter=surface.getByRole("dialog",{name:"Bericht filtern",exact:true});
    await expect(filter).toBeVisible();
    allowedStage=3;
    await activate(filter.getByRole("button",{name:"Bericht anzeigen",exact:true}));
    await expect(filter).toBeHidden();
    await expect.poll(()=>summaries.length).toBe(3);
    await expect(confirmedAmount).toHaveText(stableText);
    await expect(confirmedAmount).toBeVisible();
    await expect(retry).toHaveCount(0);
    const refreshError=page.waitForEvent("requestfailed",{predicate:isSummary});
    warm.release();
    await refreshError;
    await expect(warning).toBeVisible();
    await expect(retry).toHaveCount(1);
    await expect(coldError).toHaveCount(0);
    await expect(confirmedAmount).toHaveText(stableText);
    await expect(confirmedAmount).toBeVisible();
    // Bound a real rendered warning with its existing Retry control.
    await capture(retry.locator(".."),"stale");
    expect(summaries).toHaveLength(3);

    allowedStage=4;
    const retryResult=successfulRead();
    await activate(retry);
    await retryResult;
    await expect(retry).toHaveCount(0);
    await expect(warning).toHaveCount(0);
    await expect(state).toHaveCount(0);
    await expect(confirmedAmount).toHaveText(stableText);
    await capture(outstanding,"recovered");
    expect(summaries).toHaveLength(4);
    expect(new Set(summaries)).toEqual(new Set(["period="+schoolClock.month]));
    expect(financeWrites).toEqual([]);
    const after=await confirmedInvoice();
    expect(after.id).toBe(before.id);
    expect(after.revision).toBe(before.revision);
    expect(after.balanceMinor).toBe(before.balanceMinor);
    expect(after.receiptIds).toEqual(before.receiptIds);
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/finance-summary-retry-"+adapter+".json",JSON.stringify({
      caseId:"UI-T09-09",fixture:"isolated-finance-summary-staff",profile:adapter,
      requestCount:summaries.length,sameQuery:new Set(summaries).size===1,writeCount:financeWrites.length,
      invoiceUnchanged:after.id===before.id&&after.revision===before.revision&&after.balanceMinor===before.balanceMinor,
      coldThenStale:true,
    }));
  }finally{
    cold.release();
    warm.release();
    await school.close();
  }
});
