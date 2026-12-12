import {randomUUID} from "node:crypto";
import {mkdirSync} from "node:fs";
import {expect,test} from "@playwright/test";
import {invoiceBatch,invoiceDetail,invoicePreview,payerProfile} from "../../packages/contracts/src/finance/invoices";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_INVOICE_CORRECTION_DIRTY_ADAPTER??"android";
test.use({...browserOptionsFor(adapter),serviceWorkers:"block"});

test("UI-T04-04 invoice correction reason guards contextual Back to the filtered invoice list",async({page,context,browserName})=>{
  test.setTimeout(100_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const token=await school.bearer("admin","admin");
    const {ids}=await setUpCalendar(school,token);
    const auth={token,persona:"admin" as const};
    const period=schoolClock.month;
    const send=async(path:string,tag:string,body:unknown,method:"POST"|"PUT"="POST")=>
      (await fixtureApi(school,path,{...auth,method,key:school.run+".correction-dirty-"+tag,body,status:[200,201]})).payload.data;
    const payerPath="/finance/children/"+ids.ahmed+"/payer";
    const payer=payerProfile.parse((await fixtureApi(school,payerPath,auth)).payload.data);
    const guardian=payer.choices[0];
    expect(guardian,"synthetic pupil must have a permitted payer").toBeTruthy();
    const active=[...payer.designations].filter(item=>item.effectiveFromMonth<=period)
      .sort((a,b)=>b.effectiveFromMonth.localeCompare(a.effectiveFromMonth)||b.revision-a.revision)[0];
    if(!active||!payer.choices.some(item=>item.id===active.guardianId)){
      await send(payerPath,"payer",{guardianId:guardian.id,effectiveFromMonth:period,revision:payer.revision},"PUT");
    }
    const preview=invoicePreview.parse(await send("/finance/invoice-previews","preview",{
      kind:"manual",period,studentIds:[ids.ahmed],chargeSourceId:randomUUID(),
      lineItems:[{titleAr:"رسوم تجريبية",titleDe:"Synthetischer QA-Beitrag",amountMinor:5100}],
    }));
    expect(preview.rows).toHaveLength(1);
    expect(preview.rows[0]?.outcome).toBe("ready");
    const issued=invoiceBatch.parse(await send("/finance/invoice-batches","issue",{previewId:preview.previewId,revision:preview.revision}));
    expect(issued.issuedIds).toHaveLength(1);
    const id=issued.issuedIds[0],root="/de/school/more/invoices";
    const read=async()=>invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+id,auth)).payload.data);
    const before=await read();
    expect(before.state).toBe("unpaid");
    expect(before.receiptIds).toEqual([]);
    expect(before.correction?.canCancel).toBe(true);

    await context.addCookies([{
      name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,
      url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax",
    }]);
    const mutations:string[]=[];
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/finance/"),async route=>{
      const request=route.request(),method=request.method();
      if(method!=="GET"&&method!=="HEAD"){
        mutations.push(method+" "+new URL(request.url()).pathname);
        await route.abort();
      }else await route.continue();
    });

    const listHref=root+"?view=all&period="+period+"&state=open";
    const response=await page.goto(listHref);
    expect(response?.status()).toBe(200);
    const shell=page.locator(".school-shell");
    await expect(shell).toHaveAttribute("data-platform",adapter);
    const row=page.locator('a[href^="'+root+'?invoice='+id+'"]');
    const back=page.getByRole("link",{name:"Zurück",exact:true}).and(page.locator('a[href="'+listHref+'"]'));
    const reason=page.getByRole("textbox",{name:"Stornogrund",exact:true});
    const correction=page.locator("form").filter({has:reason});
    const disclosure=page.locator("summary").filter({hasText:/^Rechnung korrigieren$/});
    const dialog=page.getByRole("dialog",{name:"Nicht gespeicherte Änderungen verwerfen?",exact:true});
    const fullList=new URL(listHref,localOrigin).href;
    async function assertList(){
      await expect(page).toHaveURL(fullList);
      await expect(page.getByRole("button",{name:"Offen",exact:true})).toHaveAttribute("aria-pressed","true");
      await expect(row).toBeVisible();
    }
    async function enter(){
      await row.click();
      await expect(page).toHaveURL(url=>url.pathname===root&&url.searchParams.get("invoice")===id&&url.searchParams.get("view")==="all"&&url.searchParams.get("state")==="open"&&url.searchParams.get("period")===period);
      await expect(page.getByText(before.invoiceNumber,{exact:true})).toBeVisible();
      await disclosure.click();
      await expect(reason).toHaveValue("");
      await expect(shell).toHaveAttribute("data-screen-mode","task");
    }

    await assertList();
    await enter();
    await back.click();
    await assertList();
    await expect(dialog).toHaveCount(0);
    await enter();
    const detailsUrl=page.url();
    const draft="Synthetischer QA-Stornogrund, nicht speichern";
    await reason.fill(draft);
    await expect(reason).toBeFocused();
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    const capture=(state:string)=>correction.screenshot({
      path:"qa-artifacts/ui-after/invoice-correction-dirty-"+adapter+"-"+state+".png",
      animations:"disabled",
    });
    await capture("staged");
    try{
      await back.focus();
      await back.press("Enter");
      await expect(dialog).toBeVisible();
      await expect(page).toHaveURL(detailsUrl);
      await dialog.getByRole("button",{name:"Abbrechen",exact:true}).click();
      await expect(back).toBeFocused();
      await expect(reason).toHaveValue(draft);
      await expect(page).toHaveURL(detailsUrl);
      await capture("kept");
      await back.press("Enter");
      await dialog.getByRole("button",{name:"Änderungen verwerfen",exact:true}).click();
      await assertList();
      await enter();
      await expect(reason).toHaveValue("");
    }finally{
      expect(mutations).toEqual([]);
      expect(await read()).toEqual(before);
    }
  }finally{await school.close();}
});
