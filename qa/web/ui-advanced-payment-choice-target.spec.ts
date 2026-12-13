import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {invoiceBatch,invoiceDetail,invoicePreview,invoiceSummary,payerProfile} from "../../packages/contracts/src/finance/invoices";
import {receiptMutation,receiptOptions} from "../../packages/contracts/src/finance/receipts";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_ADVANCED_PAYMENT_CHOICE_ADAPTER??"android";
const browserOptions=browserOptionsFor(adapter);
test.use({...browserOptions,viewport:adapter==="web"?browserOptions.viewport:{width:320,height:844},serviceWorkers:"block"});
const copy={
  de:{title:"Zahlung erfassen",payer:"Weitere Rechnungen desselben Zahlers",select:"Rechnung auswählen",
    amount:"Erhaltener Betrag",allocated:"Zuordnungsbetrag",choice:"Ich habe den externen Geldeingang bestätigt",
    review:"Prüfen",confirm:"Bestätigen",edit:"Bearbeiten",number:"de-DE"},
  ar:{title:"تسجيل سداد",payer:"فواتير نفس مسؤول السداد",select:"اختيار الفاتورة",
    amount:"المبلغ المستلم",allocated:"مبلغ التخصيص",choice:"أكدت استلام المبلغ خارج التطبيق",
    review:"مراجعة",confirm:"تأكيد",edit:"تعديل",number:"ar-EG"},
} as const;

test("UI-T02-05 signed advanced Payment verification toggles once from label and glyph without saving a receipt",async({page,context,browserName})=>{
  test.setTimeout(150_000);
  expect(["ios","android","web"]).toContain(adapter);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),token=await school.bearer("finance","admin");
    const auth={token,persona:"admin" as const};
    const {ids}=await setUpCalendar(school,admin);
    const command=async(path:string,tag:string,body:unknown,method:"POST"|"PUT"="POST")=>
      (await fixtureApi(school,path,{...auth,method,key:school.run+".advanced-choice-"+tag,body,status:[200,201]})).payload.data;
    const payerPath="/finance/children/"+ids.ahmed+"/payer",period=schoolClock.month;
    const payer=payerProfile.parse((await fixtureApi(school,payerPath,auth)).payload.data);
    expect(payer.choices.length).toBeGreaterThan(0);
    const active=[...payer.designations].filter(item=>item.effectiveFromMonth<=period)
      .sort((a,b)=>b.effectiveFromMonth.localeCompare(a.effectiveFromMonth)||b.revision-a.revision)[0];
    if(!active||!payer.choices.some(item=>item.id===active.guardianId)){
      await command(payerPath,"payer",{guardianId:payer.choices[0].id,effectiveFromMonth:period,revision:payer.revision},"PUT");
    }
    const invoicePath=(id:string)=>"/finance/invoices/"+id;
    const read=async(id:string)=>invoiceDetail.parse((await fixtureApi(school,invoicePath(id),auth)).payload.data);
    const issue=async(key:string,total:number)=>{
      const preview=invoicePreview.parse(await command("/finance/invoice-previews","preview-"+key,{
        kind:"manual",period,studentIds:[ids.ahmed],chargeSourceId:randomUUID(),
        lineItems:[{titleAr:"رسوم تجريبية",titleDe:"Synthetischer QA-Beitrag",amountMinor:total}],
      }));
      expect(preview.rows.map(row=>row.outcome)).toEqual(["ready"]);
      const batch=invoiceBatch.parse(await command("/finance/invoice-batches","issue-"+key,{previewId:preview.previewId,revision:preview.revision}));
      expect(batch.issuedIds).toHaveLength(1);
      const result=await read(batch.issuedIds[0]);
      expect(result).toMatchObject({state:"unpaid",balanceMinor:total,allocatedMinor:0,receiptIds:[]});
      return result;
    };
    const first=await issue("anchor",5100),second=await issue("companion",2500),beforePaid=await issue("historical",1200);
    const options=receiptOptions.parse((await fixtureApi(school,"/finance/receipt-options",auth)).payload.data);
    expect(options).toMatchObject({cashEnabled:true,currency:"EUR"});
    // Fixture setup only: the existing synthetic paid invoice ensures the
    // real same-payer open picker can exclude a legitimate closed record.
    // None of the browser actions below may issue a receipt or save anything.
    const historical=receiptMutation.parse(await command("/finance/receipts","preexisting-historical",{
      externalReceiptRef:school.run+".existing-synth",method:"cash",receivedDate:options.schoolDate,currency:options.currency,
      amountMinor:1200,verified:true,allocations:[{invoiceId:beforePaid.id,invoiceRevision:beforePaid.revision,amountMinor:1200}],
    }));
    expect(historical.state).toBe("allocated");
    const paid=await read(beforePaid.id);
    expect(paid).toMatchObject({state:"paid",balanceMinor:0,allocatedMinor:1200});
    expect(paid.receiptIds).toContain(historical.id);
    const original=[first,second,paid];
    const query=new URLSearchParams({limit:"20",q:"",state:"open",payerInvoice:first.id});
    const open=invoiceSummary.array().parse((await fixtureApi(school,"/finance/invoices?"+query,auth)).payload.data);
    expect(open.map(row=>row.id).sort()).toEqual([first.id,second.id].sort());

    const prefix=performanceProduction?"__Host-":"";
    await context.addCookies([{name:prefix+"madrasty-session",value:token,url:localOrigin,httpOnly:true,
      sameSite:"Lax",secure:performanceProduction}]);
    let browserWrites=0,receiptAttempts=0;
    await context.route(url=>url.origin===localOrigin&&url.pathname.startsWith("/api/v1/"),async route=>{
      if(!["GET","HEAD","OPTIONS"].includes(route.request().method())){
        browserWrites++;
        if(new URL(route.request().url()).pathname==="/api/v1/finance/receipts")receiptAttempts++;
        await route.abort("failed");return;
      }
      await route.continue();
    });

    const witnesses=[],png="qa-artifacts/ui-after",manifests="qa-artifacts/ui-manifests";
    await mkdir(png,{recursive:true});await mkdir(manifests,{recursive:true});
    for(const locale of ["de","ar"] as const){
      const label=copy[locale];
      await context.addCookies([{name:"madrasty-ui-locale",value:locale,url:localOrigin,
        sameSite:"Lax",secure:performanceProduction}]);
      const path="/"+locale+"/school/more/record-payment?advanced=1&invoice="+first.id;
      expect((await page.goto(path))?.status()).toBe(200);
      const shell=page.locator(".school-shell");
      await expect(shell).toHaveAttribute("data-platform",adapter);
      await expect(shell).toHaveAttribute("data-persona","admin");
      await expect(page.locator("html")).toHaveAttribute("dir",locale==="de"?"ltr":"rtl");
      await expect(page.getByRole("heading",{name:label.title,exact:true})).toBeVisible();
      const amount=page.getByRole("textbox",{name:new RegExp("^"+label.amount)});
      await expect(amount).toHaveValue("51.00");
      const form=page.locator("form").filter({has:amount});
      await expect(form.getByText(first.invoiceNumber,{exact:true})).toBeVisible();
      const picker=form.getByRole("button",{name:label.payer,exact:true});
      const activate=(control:typeof picker)=>adapter==="web"?control.click():control.tap();
      const fetchList=page.waitForResponse(response=>{
        const url=new URL(response.url());return url.origin===localOrigin&&url.pathname==="/api/v1/finance/invoices"&&
          url.searchParams.get("state")==="open"&&url.searchParams.get("payerInvoice")===first.id&&response.request().method()==="GET";
      });
      await activate(picker);
      const result=await fetchList;
      expect(result.status()).toBe(200);
      expect(invoiceSummary.array().parse((await result.json()).data).map(row=>row.id).sort()).toEqual([first.id,second.id].sort());
      const choice=page.locator(".school-content li").filter({has:page.getByText(second.invoiceNumber,{exact:true})});
      await expect(choice).toHaveCount(1);
      await expect(page.locator(".school-content li").filter({has:page.getByText(paid.invoiceNumber,{exact:true})})).toHaveCount(0);
      await activate(choice.getByRole("button",{name:label.select,exact:true}));
      await expect(amount).toHaveValue("76.00");
      const assertAllocations=async()=>{
        for(const [invoice,value] of [[first,"51.00"],[second,"25.00"]] as const){
          const row=form.locator(".timetable-day").filter({has:page.getByText(invoice.invoiceNumber,{exact:true})});
          await expect(row.getByRole("textbox",{name:label.allocated,exact:true})).toHaveValue(value);
        }
        await expect(form.getByText(paid.invoiceNumber,{exact:true})).toHaveCount(0);
      };
      await assertAllocations();

      const checkbox=form.getByRole("checkbox",{name:label.choice,exact:true}),row=checkbox.locator("..");
      const preview=form.getByRole("button",{name:label.review,exact:true});
      await expect(checkbox).toBeEnabled();await expect(checkbox).not.toBeChecked();await expect(preview).toBeDisabled();
      // The form is really remounted when switching between edit and local
      // review; count genuine changes on their stable school-content ancestor.
      const content=shell.locator(".school-content");
      await content.evaluate((owner,copy)=>{
        const stats={changes:0,trustedChanges:0};
        owner.addEventListener("change",event=>{
          const input=event.target;
          if(input instanceof HTMLInputElement&&input.type==="checkbox"&&
            input.labels?.[0]?.textContent?.trim()===copy){
            stats.changes++;if(event.isTrusted)stats.trustedChanges++;
          }
        });Reflect.set(owner,"__qaVerifiedPaymentChanges",stats);
      },label.choice);
      const stats=()=>content.evaluate(owner=>Reflect.get(owner,"__qaVerifiedPaymentChanges"));
      const target=async(part:"label"|"glyph")=>{
        await row.scrollIntoViewIfNeeded();
        return await checkbox.evaluate((el,part)=>{
          if(!(el instanceof HTMLInputElement))throw Error("Expected actual advanced Payment checkbox");
          const owner=el.labels?.[0];
          if(!owner)throw Error("Expected wrapping payment confirmation label");
          const text=owner.querySelector("span")??[...owner.childNodes].find(n=>n.nodeType===Node.TEXT_NODE&&n.textContent?.trim());
          if(!text)throw Error("Expected actual confirmation label text");
          const range=document.createRange();range.selectNodeContents(text);
          const glyph=el.getBoundingClientRect(),ink=range.getBoundingClientRect(),hit=part==="glyph"?glyph:ink;
          const x=hit.left+hit.width/2,y=hit.top+hit.height/2,node=document.elementFromPoint(x,y);
          const outside=x<glyph.left||x>glyph.right||y<glyph.top||y>glyph.bottom;
          return {x,y,height:owner.getBoundingClientRect().height,
            exact:part==="glyph"?node===el:!!node&&owner.contains(node)&&outside};
        },part);
      };
      const physical=(p:{x:number;y:number})=>adapter==="web"?page.mouse.click(p.x,p.y):page.touchscreen.tap(p.x,p.y);
      const captures=[];
      async function capture(stage:string,owner:typeof row){
        const path=png+"/advanced-payment-choice-"+adapter+"-"+locale+"-"+stage+".png";
        const image=await owner.screenshot({path,animations:"disabled"});
        captures.push({path,sha256:createHash("sha256").update(image).digest("hex")});
      }
      const labelTap=await target("label");
      expect(labelTap.height).toBeGreaterThanOrEqual(48);expect(labelTap.exact).toBe(true);
      await physical(labelTap);
      await expect(checkbox).toBeChecked();await expect(preview).toBeEnabled();
      expect(await stats()).toEqual({changes:1,trustedChanges:1});
      await capture("label-checked",row);
      await activate(preview);
      const confirm=page.getByRole("button",{name:label.confirm,exact:true}),stage=confirm.locator("xpath=../..");
      await expect(confirm).toBeVisible();
      const amountFor=(minor:number)=>new Intl.NumberFormat(label.number,{style:"currency",currency:options.currency}).format(minor/100);
      await expect(stage.getByText(amountFor(7600),{exact:true})).toBeVisible();
      for(const inv of [first,second]){
        const line=stage.locator("p").filter({has:page.getByText(inv.invoiceNumber,{exact:true})});
        await expect(line.getByText(amountFor(inv.balanceMinor),{exact:true})).toBeVisible();
      }
      await expect(stage.getByText(paid.invoiceNumber,{exact:true})).toHaveCount(0);
      await capture("local-review",stage);
      // Make no Confirm click, and require Edit to restore the same authorized
      // local draft and checkbox state without creating a receipt.
      await activate(stage.getByRole("button",{name:label.edit,exact:true}));
      await expect(checkbox).toBeChecked();await expect(amount).toHaveValue("76.00");await assertAllocations();
      const glyphTap=await target("glyph");
      expect(glyphTap.height).toBeGreaterThanOrEqual(48);expect(glyphTap.exact).toBe(true);
      await physical(glyphTap);
      await expect(checkbox).not.toBeChecked();await expect(preview).toBeDisabled();
      expect(await stats()).toEqual({changes:2,trustedChanges:2});
      await capture("glyph-unchecked",row);
      expect(new Set(captures.map(({sha256})=>sha256)).size).toBe(3);
      expect(browserWrites).toBe(0);
      expect(receiptAttempts).toBe(0);
      expect(await Promise.all(original.map(invoice=>read(invoice.id)))).toEqual(original);
      witnesses.push({locale,labelHeight:labelTap.height,glyphRowHeight:glyphTap.height,authorizedOpenInvoices:2,
        historicalPaidExcluded:true,approvedReviewOnly:true,retainedAllocations:true,browserWrites,receiptAttempts,captures});
      await page.close();
      // Each locale starts a fresh page rather than navigating an intentionally
      // still-dirty allocation draft through a simulated browser beforeunload.
      if(locale==="de")page=await context.newPage();
    }
    await writeFile(manifests+"/advanced-payment-choice-"+adapter+".json",JSON.stringify({
      candidate:process.env.GITHUB_SHA,fixture:school.run,caseId:"UI-T02-05",owner:"advanced-payment-verification",adapter,witnesses,
    }));
  }finally{await school.close();}
});
