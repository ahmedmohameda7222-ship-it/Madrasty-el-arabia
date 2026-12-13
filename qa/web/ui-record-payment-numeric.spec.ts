import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {invoiceBatch,invoiceDetail,invoicePreview,payerProfile} from "../../packages/contracts/src/finance/invoices";
import {receiptOptions} from "../../packages/contracts/src/finance/receipts";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_PAYMENT_NUMERIC_ADAPTER??"android";

const copy={
  de:{entry:"Zahlung erfassen",amount:"Erhaltener Betrag",preview:"Danach offen",balance:"Offener Betrag"},
  ar:{entry:"تسجيل سداد",amount:"المبلغ المستلم",preview:"المتبقي بعد السداد",balance:"المبلغ المتبقي"},
} as const;

test("UI-T12-13 signed Record Payment keeps confirmed balance and direct exact local arithmetic without saving",async({browser,browserName})=>{
  test.setTimeout(150_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const token=await school.bearer("finance","admin");
    const auth={token,persona:"admin" as const};
    const {ids}=await setUpCalendar(school,admin);
    const period=schoolClock.month;
    const send=async(path:string,tag:string,body:unknown,method:"POST"|"PUT"="POST")=>
      (await fixtureApi(school,path,{...auth,method,key:school.run+".payment-numeric-"+tag,body,status:[200,201]})).payload.data;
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
    const observations=[];
    const png="qa-artifacts/ui-after";
    await mkdir(png,{recursive:true});
    for(const locale of ["de","ar"] as const){
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,viewport:{width:320,height:844},serviceWorkers:"block"});
      let release!:()=>void;
      const gate=new Promise<void>(resolve=>{release=resolve;});
      try{
        await ctx.addCookies([
          {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
          {name:"madrasty-ui-locale",value:locale,url:localOrigin},
        ]);
        let stage:"entry"|"pending"|"released"="entry",held=0,writes=0,invalid=false;
        await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/finance/"),async route=>{
          const request=route.request();
          if(!["GET","HEAD","OPTIONS"].includes(request.method())){writes++;await route.abort();return;}
          if(stage!=="pending"||new URL(request.url()).pathname!=="/api/v1"+invoicePath)return route.continue();
          try{
            const r=await route.fetch();
            const data=await r.json();
            invalid ||= r.status()!==200||request.headers()["x-school-persona"]!=="admin"||
              !invoiceDetail.safeParse(data.data).success||data.data.id!==invoiceId||data.data.balanceMinor!==5100;
            held++;
            await gate;
            await route.fulfill({response:r});
          }catch{invalid=true;await route.abort().catch(()=>{});}
        });
        const page=await ctx.newPage(),t=copy[locale];
        await page.goto("/"+locale+"/school/more/invoices?invoice="+invoiceId);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","admin");
        await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
        const entry=page.getByRole("link",{name:t.entry,exact:true}).and(page.locator("a.primary-button"));
        await expect(entry).toHaveAttribute("href",new RegExp("record-payment\\?.*invoice="+invoiceId));
        stage="pending";
        if(adapter==="web")await entry.click();else await entry.tap();
        await expect(page).toHaveURL(url=>url.pathname==="/"+locale+"/school/more/record-payment"&&url.searchParams.get("invoice")===invoiceId);
        await expect.poll(()=>held>0||invalid,{timeout:15_000}).toBe(true);
        expect(invalid).toBe(false);
        const main=page.locator("#school-content");
        // The inner has selector is resolved relative to each form; do not
        // put the ancestor #school-content in its own descendant search.
        const amountName=new RegExp("^"+t.amount);
        const form=main.locator("form").filter({has:page.getByRole("textbox",{name:amountName})});
        const amount=form.getByRole("textbox",{name:amountName});
        await expect(form).toHaveCount(0);
        await expect(main.getByText(t.balance,{exact:true})).toHaveCount(0);
        await expect(main.getByText(t.preview,{exact:false})).toHaveCount(0);
        stage="released";
        release();
        await expect(amount).toBeVisible();
        const balance=form.getByText(t.balance,{exact:true}).locator("..").locator("strong bdi");
        const preview=form.locator("p").filter({hasText:t.preview}).locator("bdi");
        const currency=async(minor:number)=>page.evaluate(({locale,minor})=>
          new Intl.NumberFormat(locale==="ar"?"ar-EG":"de-DE",{style:"currency",currency:"EUR"}).format(minor/100),{locale,minor});
        await expect(balance).toHaveText(await currency(5100));
        await expect(amount).toHaveValue("51.00");
        await expect(preview).toHaveText(await currency(0));
        const values=[];
        for(const [entry,minor] of [["12,34",3866],["51",0],["",null]] as const){
          const expected=minor===null?null:await currency(minor);
          // First painted frame after the real input event must already be
          // literal, never a tween. Observer is read-only and follows exact preview.
          await amount.evaluate((input,heading)=>{
            const scoped=input.closest("form");
            if(!scoped)throw Error("actual amount form required");
            const state={values:[] as {text:string|null;motions:number}[],done:false};
            Object.assign(window,{__v3RecordPaymentNumeric:state});
            input.addEventListener("input",()=>{
              const end=performance.now()+550;
              function frame(){
                const row=Array.from(scoped!.querySelectorAll(":scope > p")).find(p=>p.textContent?.startsWith(heading));
                const value=row?.querySelector("bdi");
                state.values.push({text:value?.textContent??null,motions:value?.getAnimations({subtree:true})
                  .filter(animation=>animation.playState==="running").length??0});
                if(performance.now()<end)requestAnimationFrame(frame);else state.done=true;
              }
              requestAnimationFrame(frame);
            },{once:true});
          },t.preview);
          await amount.fill(entry);
          await expect(amount).toHaveValue(entry);
          if(expected===null)await expect(preview).toHaveCount(0);else await expect(preview).toHaveText(expected);
          await expect.poll(()=>page.evaluate(()=>(window as unknown as {__v3RecordPaymentNumeric:{done:boolean}}).__v3RecordPaymentNumeric.done)).toBe(true);
          const frames=await page.evaluate(()=>(window as unknown as {__v3RecordPaymentNumeric:{values:{text:string|null;motions:number}[]}}).__v3RecordPaymentNumeric.values);
          expect(frames.length).toBeGreaterThanOrEqual(4);
          expect(frames.every(frame=>frame.text===expected&&frame.motions===0)).toBe(true);
          await amount.blur();
          await expect(amount).not.toBeFocused();
          await expect(amount).toHaveValue(entry);
          if(expected===null)await expect(preview).toHaveCount(0);
          else await expect(preview).toHaveText(expected);
          await expect(balance).toHaveText(await currency(5100));
          if(minor===3866){
            const measured=await preview.evaluate(el=>{
              const r=el.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(el);
              const ink=range.getBoundingClientRect(),p=el.parentElement!.getBoundingClientRect();
              return ink.width>0&&ink.left>=p.left-1&&ink.right<=p.right+1&&r.left>=0&&r.right<=window.innerWidth;
            });
            expect(measured).toBe(true);
            await preview.locator("..").screenshot({path:png+"/record-payment-numeric-"+adapter+"-"+locale+"-partial.png",animations:"disabled"});
          }
          values.push({minor,observedFrames:frames.length,motions:0});
        }
        expect(held).toBeGreaterThanOrEqual(1);
        expect(invalid).toBe(false);
        expect(writes).toBe(0);
        expect(await readInvoice()).toEqual(before);
        observations.push({locale,outstandingMinor:5100,currency:"EUR",held,writeAttempts:writes,values});
      }finally{release();await ctx.close();}
    }
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/record-payment-numeric-"+adapter+".json",JSON.stringify({
      caseId:"UI-T12-13",owner:"WF-042",profile:adapter,width:320,fixture:"signed-synthetic-finance-51-eur-invoice",observations,
    }));
  }finally{await school.close();}
});
