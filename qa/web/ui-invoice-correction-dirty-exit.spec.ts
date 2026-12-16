import {createHash,randomUUID} from "node:crypto";
import {mkdirSync,writeFileSync} from "node:fs";
import {expect,test,type Locator} from "@playwright/test";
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
  test.setTimeout(180_000);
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
    const disclosure=page.getByRole("button",{name:"Rechnung korrigieren",exact:true});
    const dialog=page.getByRole("dialog",{name:"Nicht gespeicherte Änderungen verwerfen?",exact:true});
    const fullList=new URL(listHref,localOrigin).href;
    async function assertList(){
      await expect(page).toHaveURL(fullList);
      await expect(page.getByRole("button",{name:"Offen",exact:true})).toHaveAttribute("aria-pressed","true");
      await expect(row).toBeVisible();
    }
    const adaptiveSamples:Record<string,unknown>[]=[], adaptiveScreenshots:{path:string;sha256:string}[]=[];
    // T03-07: this existing owner switches between list, document and correction, not a split pane.
    // Exercise the same signed invoice and draft; never manufacture a second pane or a new fixture.
    async function measureAdaptive(locale:"de"|"ar",mode:"document"|"correction",summary:Locator,field:Locator,draft?:string){
      const original=page.viewportSize()!,url=page.url(),timeOrigin=await page.evaluate(()=>performance.timeOrigin);
      const pane=page.locator("#school-content section.auth-form").filter({has:summary});
      const record=pane.getByText(before.invoiceNumber,{exact:true});
      const pdf=pane.locator(`a[href="/api/v1/finance/invoices/${id}/pdf?locale=${locale}"]`);
      const target=mode==="correction"?field:record;
      try{
        for(const [stage,width] of [["600",600],["840",840],["1200",1200],["collapse",600]] as const){
          await page.setViewportSize({width,height:844});
          await expect(pane).toHaveCount(1);
          await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
          await expect(shell).toHaveAttribute("data-platform",adapter);
          await expect(record).toBeVisible();
          if(mode==="correction")await expect(pdf).toHaveCount(0);
          else await expect(pdf).toBeVisible();
          await expect(page.locator(`a[href^="/${locale}/school/more/invoices?invoice=${id}"]`)).toHaveCount(0);
          await expect(page.locator(".comms-split-sidebar")).toHaveCount(0);
          if(mode==="correction"){
            await expect(field).toBeVisible();await expect(field).toHaveValue(draft!);
            await expect(shell).toHaveAttribute("data-screen-mode","task");
          }else await expect(field).toBeHidden();
          const geometry=await pane.evaluate(el=>{
            const main=el.closest("#school-content")!,root=el.getBoundingClientRect(),chrome=main.getBoundingClientRect();
            return {viewport:innerWidth,available:main.clientWidth,root:[root.left,root.right],chrome:[chrome.left,chrome.right],
              paneOverflow:el.scrollWidth-el.clientWidth,mainOverflow:main.scrollWidth-main.clientWidth,
              documentOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};
          });
          const bounds=(await target.boundingBox())!;
          // T12-12 / VR14: measured actual content, never infer a cap from outer viewport.
          const budgetWidth=mode==="correction"?(await field.locator("xpath=ancestor::form[1]").boundingBox())!.width:geometry.root[1]-geometry.root[0];
          const label=JSON.stringify({locale,mode,stage,geometry,bounds,budgetWidth});
          expect.soft(budgetWidth,`D15 ${mode} width budget: ${label}`).toBeLessThanOrEqual(mode==="correction"?640:760);
          // The retained document above an open correction remains a reading region.
          expect.soft(geometry.root[1]-geometry.root[0],`D15 retained document cap: ${label}`).toBeLessThanOrEqual(760);
          expect(geometry.viewport,label).toBe(width);
          expect(geometry.documentOverflow,label).toBeLessThanOrEqual(1);
          expect(geometry.mainOverflow,label).toBeLessThanOrEqual(1);
          expect(geometry.paneOverflow,label).toBeLessThanOrEqual(1);
          expect(geometry.root[0],label).toBeGreaterThanOrEqual(Math.max(0,geometry.chrome[0])-1);
          expect(geometry.root[1],label).toBeLessThanOrEqual(Math.min(width,geometry.chrome[1])+1);
          expect(bounds.x,label).toBeGreaterThanOrEqual(geometry.root[0]-1);
          expect(bounds.x+bounds.width,label).toBeLessThanOrEqual(geometry.root[1]+1);
          await expect(page).toHaveURL(url);
          expect(await page.evaluate(()=>performance.timeOrigin)).toBe(timeOrigin);
          adaptiveSamples.push({locale,mode,stage,...geometry,budgetWidth,target:[bounds.x,bounds.x+bounds.width]});
          // Compact and wide captures supplement the measured intermediate/collapse samples.
          if(stage==="600"||stage==="1200"){
            await target.scrollIntoViewIfNeeded();
            const path=`qa-artifacts/ui-after/invoice-correction-dirty-${adapter}-adaptive-${locale}-${mode}-${stage}.png`;
            const bytes=await page.screenshot({path,animations:"disabled"});
            adaptiveScreenshots.push({path,sha256:createHash("sha256").update(bytes).digest("hex")});
          }
        }
        expect(await read()).toEqual(before);
      }finally{await page.setViewportSize(original);}
    }
    async function enter(measureDocument=false){
      await row.click();
      await expect(page).toHaveURL(url=>url.pathname===root&&url.searchParams.get("invoice")===id&&url.searchParams.get("view")==="all"&&url.searchParams.get("state")==="open"&&url.searchParams.get("period")===period);
      await expect(page.getByText(before.invoiceNumber,{exact:true})).toBeVisible();
      if(measureDocument)await measureAdaptive("de","document",disclosure,reason);
      await expect(disclosure).toBeEnabled();
      await disclosure.click();
      await expect(disclosure).toHaveAttribute("aria-expanded","true");
      await expect(reason).toHaveValue("");
      await expect(shell).toHaveAttribute("data-screen-mode","task");
    }

    await assertList();
    await enter();
    await back.click();
    await assertList();
    await expect(dialog).toHaveCount(0);
    mkdirSync("qa-artifacts/ui-after",{recursive:true});
    await enter(true);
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
      await measureAdaptive("de","correction",disclosure,reason,draft);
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

      const arRoot=root.replace("/de/","/ar/");
      await page.goto(listHref.replace("/de/","/ar/"));
      const arRow=page.locator(`a[href^="${arRoot}?invoice=${id}"]`);
      await expect(arRow).toBeVisible();await arRow.click();
      await expect(page).toHaveURL(url=>url.pathname===arRoot&&url.searchParams.get("invoice")===id&&url.searchParams.get("state")==="open"&&url.searchParams.get("period")===period);
      const arDisclosure=page.getByRole("button",{name:"تصحيح الفاتورة",exact:true});
      const arReason=page.getByRole("textbox",{name:"سبب الإلغاء",exact:true});
      await measureAdaptive("ar","document",arDisclosure,arReason);
      await arDisclosure.click();
      const arDraft="سبب تجريبي للإلغاء دون حفظ";
      await arReason.fill(arDraft);
      await measureAdaptive("ar","correction",arDisclosure,arReason,arDraft);
      await arReason.fill("");
      mkdirSync("qa-artifacts/ui-manifests",{recursive:true});
      writeFileSync(`qa-artifacts/ui-manifests/adaptive-staff-invoice-${adapter}.json`,JSON.stringify({candidate:process.env.GITHUB_SHA??null,caseId:"UI-T03-07",owner:"WF-037",profile:adapter,fixture:"signed-issued-admin-invoice-correction",samples:adaptiveSamples,screenshots:adaptiveScreenshots,authorityUnchanged:true,mutations:mutations.length}));
    }finally{
      expect(mutations).toEqual([]);
      expect(await read()).toEqual(before);
    }
  }finally{await school.close();}
});
