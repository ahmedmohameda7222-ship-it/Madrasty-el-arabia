import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type Locator} from "@playwright/test";
import {cashbookMonth,financeLedgerEntry} from "../../packages/contracts/src/finance/cashbook";
import {invoiceBatch,invoiceDetail,invoicePreview} from "../../packages/contracts/src/finance/invoices";
import {receiptMutation} from "../../packages/contracts/src/finance/receipts";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {localOrigin,performanceProduction} from "../support/target";

const img="qa-artifacts/ui-after", manifest="qa-artifacts/ui-manifests", endpoint="/api/v1/finance/cashbook";
const expense="QA Material – أدوات مدرسية", donation="QA Spende – تبرع تجريبي";
const clean=(value:string)=>value.replace(/[\u061c\u200e\u200f\u2066-\u2069]/g,"").replace(/\s+/gu," ").trim();
const ordered=(n:number[])=>[...n].sort((a,b)=>a-b);

test("UI-T12-13 signed Android Web Cashbook renders a negative expense and verified positive balance",async({browser,browserName})=>{
 test.setTimeout(180_000);
 expect(browserName).toBe("chromium");
 const school=schoolFixtures(),screenshots:{path:string;sha256:string}[]=[],observations:unknown[]=[];
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),finance=await school.bearer("finance","admin");
  const {ids}=await setUpCalendar(school,admin);
  const auth={token:admin,persona:"admin" as const};
  const bankPath="/finance/bank";
  const existingBank=(await fixtureApi(school,bankPath,auth)).payload.data;
  if(existingBank.active===null){
    const proposal={beneficiary:"QA Statement Fixture",iban:"DE89370400440532013000",revision:existingBank.revision};
    const proof=(await fixtureApi(school,bankPath+"/step-up",{...auth,method:"POST",status:201,body:{...proposal,currentPassword:school.password}})).payload.data;
    await fixtureApi(school,bankPath,{...auth,method:"PUT",key:randomUUID(),body:{...proposal,stepUpProof:proof.stepUpProof}});
  }
  const book=async()=>cashbookMonth.parse((await fixtureApi(school,"/finance/cashbook",auth)).payload.data);
  const before=await book();
  expect(before).toMatchObject({currency:"EUR",openingMinor:0,balanceMinor:0,entryCount:0,canPost:true});
  const send=async(path:string,tag:string,body:unknown,method:"POST"|"PUT"="POST")=>
    (await fixtureApi(school,path,{token:finance,persona:"admin",method,key:school.run+".wa-cashbook-"+tag,body,status:[200,201]})).payload.data;
  const cases=[
   {studentId:ids.ahmed,guardian:"Johanna Marie Sophie von Hohenlohe-Langenburg-Wiśniewska-Kowalczyk",receivedMinor:3200},
   {studentId:ids.omar,guardian:"سلمى عبد الرحمن محمد",receivedMinor:1200},
  ];
  for(const [index,row] of cases.entries()){
   const payerPath="/finance/children/"+row.studentId+"/payer";
   const payer=(await fixtureApi(school,payerPath,auth)).payload.data;
   const choice=payer.choices.find((person:{displayName:string;id:string})=>person.displayName===row.guardian);
   expect(choice?.id).toBeTruthy();
   const active=payer.designations.filter((d:{effectiveFromMonth:string})=>d.effectiveFromMonth<=before.month)
     .sort((a:{effectiveFromMonth:string},b:{effectiveFromMonth:string})=>b.effectiveFromMonth.localeCompare(a.effectiveFromMonth))[0];
   if(active?.guardianId!==choice.id)await send(payerPath,"payer-"+index,{guardianId:choice.id,effectiveFromMonth:before.month,revision:payer.revision},"PUT");
   const preview=invoicePreview.parse(await send("/finance/invoice-previews","preview-"+index,{kind:"manual",period:before.month,
    studentIds:[row.studentId],chargeSourceId:randomUUID(),lineItems:[{titleDe:"QA Kassenbuch",titleAr:"اختبار الخزنة",amountMinor:3200}]}));
   expect(preview.rows[0]?.outcome).toBe("ready");
   const batch=invoiceBatch.parse(await send("/finance/invoice-batches","issue-"+index,{previewId:preview.previewId,revision:preview.revision}));
   expect(batch.issuedIds).toHaveLength(1);
   const id=batch.issuedIds[0]!,iPath="/finance/invoices/"+id;
   const invoice=invoiceDetail.parse((await fixtureApi(school,iPath,auth)).payload.data);
   expect(invoice.balanceMinor).toBe(3200);
   receiptMutation.parse(await send("/finance/receipts","receipt-"+index,{
    externalReceiptRef:school.run+"-WA-CASHBOOK-"+index,method:"cash",receivedDate:before.schoolDate,currency:"EUR",
    amountMinor:row.receivedMinor,verified:true,allocations:[{invoiceId:id,invoiceRevision:invoice.revision,amountMinor:row.receivedMinor}],
   }));
   const afterCash=invoiceDetail.parse((await fixtureApi(school,iPath,auth)).payload.data);
   expect(afterCash.balanceMinor).toBe(3200-row.receivedMinor);
   if(index===1){
    receiptMutation.parse(await send("/finance/receipts","bank-settle-"+index,{
      externalReceiptRef:school.run+"-WA-BANK-"+index,method:"bank",receivedDate:before.schoolDate,currency:"EUR",
      amountMinor:2000,verified:true,allocations:[{invoiceId:id,invoiceRevision:afterCash.revision,amountMinor:2000}],
    }));
    expect(invoiceDetail.parse((await fixtureApi(school,iPath,auth)).payload.data).balanceMinor).toBe(0);
   }
  }
  await send("/finance/cashbook","donation",{kind:"donation",date:before.schoolDate,amountMinor:5000,description:donation});
  await send("/finance/cashbook","expense",{kind:"expense",date:before.schoolDate,amountMinor:1000,description:expense});
  const expected=await book();
  expect(expected).toMatchObject({currency:"EUR",openingMinor:0,balanceMinor:8400,entryCount:4,canPost:true,recordedBank:{inflowMinor:2000,outflowMinor:0,netMinor:2000}});
  expect(ordered(expected.entries.map(row=>row.signedMinor))).toEqual([-1000,1200,3200,5000]);
  const exactExpense=expected.entries.find(row=>row.description===expense);
  expect(exactExpense).toMatchObject({kind:"expense",signedMinor:-1000});
  const independentLedger=async()=>financeLedgerEntry.array().parse((await fixtureApi(school,
    "/finance/ledger?limit=25&month="+before.month,auth)).payload.data);
  const ledger=await independentLedger();
  expect(ordered(ledger.map(row=>row.signedMinor))).toEqual([-1000,1200,2000,3200,5000]);
  expect(ledger.find(row=>row.id===exactExpense?.id)).toMatchObject({kind:"expense",channel:"cash",currency:"EUR",signedMinor:-1000});
  await mkdir(img,{recursive:true});
  for(const locale of ["de","ar"] as const){
   const ctx=await browser.newContext({...browserOptionsFor("android"),viewport:{width:320,height:852},baseURL:localOrigin,
     locale:locale==="de"?"de-DE":"ar-EG",serviceWorkers:"block",ignoreHTTPSErrors:performanceProduction,reducedMotion:"no-preference"});
   const writes:string[]=[];
   try{
    await ctx.addCookies([{name:(performanceProduction?"__Host-":"")+"madrasty-session",value:admin,url:localOrigin,
      httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
    await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/"),async route=>{
     if(!["GET","HEAD","OPTIONS"].includes(route.request().method())){
      writes.push(route.request().method());await route.abort();return;
     }
     await route.continue();
    });
    const page=await ctx.newPage();
    const response=page.waitForResponse(r=>new URL(r.url()).pathname===endpoint&&r.request().method()==="GET");
    expect((await page.goto("/"+locale+"/school/more/receipts?view=cashbook"))?.status()).toBe(200);
    expect((await response).status()).toBe(200);
    await expect(page.locator(".school-shell")).toHaveAttribute("data-platform","android");
    await expect(page.locator("html")).toHaveAttribute("dir",locale==="de"?"ltr":"rtl");
    const shell=page.locator("#school-content"),ar=locale==="ar";
    await expect(shell.getByRole("heading",{name:ar?"الخزنة والبنك":"Kasse & Bank",exact:true})).toBeVisible();
    const format=(minor:number)=>clean(new Intl.NumberFormat(ar?"ar-EG":"de-DE",{style:"currency",currency:"EUR"}).format(minor/100));
    await shell.getByRole("tab",{name:ar?"البنك":"Bank",exact:true}).click();
    const bank=shell.getByRole("region",{name:ar?"الحركات البنكية المسجلة":"Erfasste Bankbewegungen",exact:true});
    await expect(bank).toBeVisible();
    await expect(bank).toContainText(ar?"لا تمثل رصيد البنك أو كشف الحساب البنكي":"kein Bankkontostand und kein Bankauszug");
    await expect.poll(async()=>clean(await bank.getByText(ar?"صافي الحركات المسجلة":"Netto erfasst",{exact:true}).locator("..").locator("strong bdi").innerText())).toBe(format(2000));
    await shell.getByRole("tab",{name:ar?"الخزنة":"Kasse",exact:true}).click();
    const label=shell.getByText(ar?"رصيد الخزنة المسجل للفترة":"Erfasster Kassenbestand zum Periodenende",{exact:true});
    const balance=label.locator(".."),expenseRow=shell.getByRole("listitem").filter({has:page.getByText(expense,{exact:true})});
    const total=balance.locator("strong bdi"),negative=expenseRow.locator(":scope > strong bdi");
    await expect(negative).toBeVisible();
    const measure=async(node:Locator,expectedText:string)=>{
      await node.scrollIntoViewIfNeeded();
      expect(clean(await node.innerText())).toBe(expectedText);
      const measured=await node.evaluate(el=>{
        const text=document.createRange();text.selectNodeContents(el);
        const value=el.parentElement!,surface=value.parentElement!;
        const outer=value.getBoundingClientRect(),card=surface.getBoundingClientRect(),fragments=[...text.getClientRects()];
        // Chromium emits a zero-width Range fragment for Intl's Arabic RLM.
        // It has no painted ink and is not a clipped glyph. Keep the exact
        // literal assertion above and test every positive-width fragment.
        const ink=fragments.filter(rect=>rect.width>0);
        const zeroAdvanceFragments=fragments.length-ink.length;
        const eps=1;
        // Arabic font metrics can extend vertically past an unclipped line
        // box. Keep the assigned inline column, the actual card/row, the
        // viewport, and all real overflow clips as independent constraints.
        const area={left:Math.max(0,outer.left,card.left),right:Math.min(window.innerWidth,outer.right,card.right),
          top:Math.max(0,card.top),bottom:Math.min(window.innerHeight,card.bottom)};
        const clipped=(overflow:string)=>["hidden","clip","scroll","auto"].includes(overflow);
        let clips=0;
        for(let ancestor:HTMLElement|null=value;ancestor;ancestor=ancestor.parentElement){
          const css=getComputedStyle(ancestor);
          if(!clipped(css.overflowX)&&!clipped(css.overflowY))continue;
          const rect=ancestor.getBoundingClientRect(),left=rect.left+ancestor.clientLeft,top=rect.top+ancestor.clientTop;
          if(clipped(css.overflowX)){area.left=Math.max(area.left,left);area.right=Math.min(area.right,left+ancestor.clientWidth);}
          if(clipped(css.overflowY)){area.top=Math.max(area.top,top);area.bottom=Math.min(area.bottom,top+ancestor.clientHeight);}
          clips++;
        }
        const fits=ink.length>0&&ink.every(r=>r.height>0&&r.left>=area.left-eps&&r.right<=area.right+eps
          &&r.top>=area.top-eps&&r.bottom<=area.bottom+eps);
        const font=parseFloat(getComputedStyle(el).fontSize);
        const animations=el.getAnimations({subtree:true}).filter(a=>a.playState==="running").length;
        const sameLine=ink.length>0&&ink.every(r=>Math.min(r.bottom,ink[0]!.bottom)-Math.max(r.top,ink[0]!.top)>Math.min(r.height,ink[0]!.height)*.5);
        return {fits,sameLine,font,animations,inkFragments:ink.length,zeroAdvanceFragments,clips,area,
          ink:ink.map(r=>[r.left,r.top,r.right,r.bottom])};
      });
      expect(measured.fits,JSON.stringify(measured)).toBe(true);
      expect(measured.animations).toBe(0);
      return measured;
    };
    const capture=async(tag:string,target:Locator)=>{
      const filename=img+"/cashbook-numeric-wa-"+locale+"-"+tag+".png";
      // At 200% a complete card may exceed the available scrollport. Capture
      // the actual amount or action in its own settled viewport; never demand
      // simultaneous visibility of the entire tall card. Its layout/overflow
      // and the amount glyphs are independently measured above/below.
      await target.evaluate(el=>el.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"}));
      const geometry=()=>target.evaluate(async el=>{
        await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
        const r=el.getBoundingClientRect(),area={left:0,top:0,right:innerWidth,bottom:innerHeight};
        const clipped=(overflow:string)=>["hidden","clip","scroll","auto"].includes(overflow);
        for(let ancestor=el.parentElement;ancestor;ancestor=ancestor.parentElement){
          const css=getComputedStyle(ancestor),box=ancestor.getBoundingClientRect();
          const left=box.left+ancestor.clientLeft,top=box.top+ancestor.clientTop;
          if(clipped(css.overflowX)){area.left=Math.max(area.left,left);area.right=Math.min(area.right,left+ancestor.clientWidth);}
          if(clipped(css.overflowY)){area.top=Math.max(area.top,top);area.bottom=Math.min(area.bottom,top+ancestor.clientHeight);}
        }
        const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        const fullyVisible=r.width>0&&r.height>0&&r.left>=area.left-1&&r.top>=area.top-1&&r.right<=area.right+1&&r.bottom<=area.bottom+1
          &&!!hit&&(hit===el||el.contains(hit));
        return {fullyVisible,target:[r.left,r.top,r.right,r.bottom],area};
      });
      await expect.poll(async()=> (await geometry()).fullyVisible,{message:"Exact cashbook amount or correction action must be visible and unobscured before screenshot"}).toBe(true);
      const framed=await geometry();
      expect(framed.fullyVisible,JSON.stringify(framed)).toBe(true);
      // The exact same viewport is captured without locator auto-reposition.
      const bytes=await page.screenshot({path:filename,fullPage:false,animations:"disabled"});
      expect(await geometry()).toEqual(framed);
      screenshots.push({path:filename,sha256:createHash("sha256").update(bytes).digest("hex")});
      return framed;
    };
    const baselineFont=await page.locator("html").evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
    for(const scale of [100,200] as const){
      if(scale===200)await page.addStyleTag({content:"html {font-size: "+(baselineFont*2)+"px !important;}"});
      expect(await page.locator("html").evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBe(baselineFont*scale/100);
      const actualBalance=await measure(total,format(8400));
      const balanceFrame=await capture(scale+"-positive",total);
      const actualExpense=await measure(negative,"−"+format(1000));
      expect(actualExpense.sameLine,JSON.stringify(actualExpense)).toBe(true);
      const correction=expenseRow.getByRole("button",{name:ar?"تصحيح الحركة":"Buchung korrigieren",exact:true});
      await expect(correction).toBeVisible();
      const rowFit=await expenseRow.evaluate(row=>{
        const amount=row.querySelector(":scope > strong")!.getBoundingClientRect(),details=row.querySelector(":scope > div")!.getBoundingClientRect();
        const button=row.querySelector("button")!,b=button.getBoundingClientRect(),box=row.getBoundingClientRect();
        return amount.bottom<=details.top+1&&b.left>=box.left-1&&b.right<=box.right+1&&button.scrollWidth<=button.clientWidth+1&&document.documentElement.scrollWidth<=window.innerWidth+1;
      });
      expect(rowFit).toBe(true);
      const expenseFrame=await capture(scale+"-negative",negative);
      const correctionFrame=await capture(scale+"-correction",correction);
      observations.push({locale,scale,balanceMinor:8400,signedExpenseMinor:-1000,currency:"EUR",actualBalance,actualExpense,balanceFrame,expenseFrame,correctionFrame});
    }
    expect(writes).toEqual([]);
   }finally{await ctx.close();}
  }
  expect(await book()).toEqual(expected);
  expect(await independentLedger()).toEqual(ledger);
  // Separate authorized mutation witness: all preceding presentation contexts
  // remained read-only; only these two exact statement declarations may write.
  const statementEvidence:{locale:string;path:string;sha256:string;varianceMinor:number}[]=[];
  const scope=expected.bankReconciliation?.current;
  expect(scope).toBeTruthy();expect(scope?.recordedNetMinor).toBe(2000);expect(scope?.canDeclare).toBe(true);
  expect(expected.bankReconciliation?.latest).toBeNull();
  const prefix=performanceProduction?"__Host-":"";
  for(const [index,locale] of (["de","ar"] as const).entries()){
    const ar=locale==="ar";
    const ctx=await browser.newContext({...browserOptionsFor("android"),viewport:{width:390,height:852},baseURL:localOrigin,
      locale:ar?"ar-EG":"de-DE",serviceWorkers:"block",ignoreHTTPSErrors:performanceProduction});
    try{
      await ctx.addCookies([{name:prefix+"madrasty-session",value:finance,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
        {name:prefix+"madrasty-csrf",value:randomUUID().replaceAll("-","").repeat(2),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
        {name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
      const writes:string[]=[];
      await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/finance/"),async route=>{
        const method=route.request().method(),path=new URL(route.request().url()).pathname;
        if(!["GET","HEAD","OPTIONS"].includes(method)){
          writes.push(method+" "+path);
          if(method!=="POST"||path!==endpoint+"/bank-reconciliation"){await route.abort();return;}
        }
        await route.continue();
      });
      const page=await ctx.newPage();
      expect((await page.goto("/"+locale+"/school/more/receipts?view=cashbook"))?.status()).toBe(200);
      await page.getByRole("tab",{name:ar?"البنك":"Bank",exact:true}).click();
      const statement=page.getByRole("region",{name:ar?"مطابقة كشف البنك":"Bankauszug abstimmen",exact:true});
      await statement.getByRole("button",{name:ar?"إقرار مطابقة جديد":"Neue Erklärung",exact:true}).click();
      await statement.getByLabel(ar?"رصيد البداية من الكشف":"Anfangsbestand laut Auszug",{exact:true}).fill("100.00");
      await statement.getByLabel(ar?"رصيد النهاية حتى التاريخ أعلاه":"Endbestand bis zum Datum oben",{exact:true}).fill(index===0?"120.00":"121.00");
      const reference="QA Web statement "+locale;
      await statement.getByLabel(ar?"مرجع كشف الحساب":"Auszugsreferenz",{exact:true}).fill(reference);
      const submit=statement.getByRole("button",{name:ar?"حفظ الإقرار":"Erklärung speichern",exact:true});
      await expect(submit).toBeDisabled();
      await statement.getByRole("checkbox").check();await expect(submit).toBeEnabled();
      const saved=page.waitForResponse(r=>new URL(r.url()).pathname===endpoint+"/bank-reconciliation"&&r.request().method()==="POST");
      await submit.click();expect((await saved).status()).toBe(201);
      await expect(statement.getByText(index===0?(ar?"مطابق حسب الإقرار":"Laut Erklärung abgestimmt"):(ar?"يوجد فرق حسب الإقرار":"Abweichung laut Erklärung"),{exact:true})).toBeVisible();
      const confirmed=await book();
      expect(confirmed.bankReconciliation?.latest).toMatchObject({bankVersionId:scope?.bankVersionId,openingMinor:10000,closingMinor:index===0?12000:12100,
        varianceMinor:index===0?0:100,recordedNetMinor:2000,statementReference:reference,revision:scope!.revision+index+1});
      expect(confirmed.balanceMinor).toBe(expected.balanceMinor);
      expect(confirmed.entries).toEqual(expected.entries);
      expect(confirmed.recordedBank).toEqual(expected.recordedBank);
      expect(await independentLedger()).toEqual(ledger);
      expect(writes).toEqual(["POST "+endpoint+"/bank-reconciliation"]);
      const path=img+"/bank-statement-wa-"+locale+".png",bytes=await statement.screenshot({path,animations:"disabled"});
      statementEvidence.push({locale,path,sha256:createHash("sha256").update(bytes).digest("hex"),varianceMinor:index===0?0:100});
    }finally{await ctx.close();}
  }
  await mkdir(manifest,{recursive:true});
  await writeFile(manifest+"/bank-statement-wa.json",JSON.stringify({caseId:"W29",scope:"signed statement declaration; no money movement",candidate:process.env.GITHUB_SHA??null,statementEvidence}));
  await writeFile(manifest+"/cashbook-numeric-wa.json",JSON.stringify({
    caseId:"UI-T12-13",owner:"cashbook-web",candidate:process.env.GITHUB_SHA??null,adapter:"android",
    fixture:"isolated-admin-cashbook-32-12-50-minus10",zeroWrites:true,scope:"signed-rendered-compact-cashbook",
    observations,screenshots,
  }));
 }finally{await school.close();}
});
