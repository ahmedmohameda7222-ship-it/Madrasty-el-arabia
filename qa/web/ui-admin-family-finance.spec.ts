import {expect,test} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {schoolClock} from "../fixtures/clock";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureEmail,localOrigin,performanceProduction} from "../support/target";

for(const locale of ["de","ar"] as const){
 test("family invoice default, payer warning and return context "+locale,async({page,context},info)=>{
  test.setTimeout(120000);
  const school=schoolFixtures();
  try{
   await school.seed();
   const token=await school.bearer("admin","admin");
   // The default family view uses the configured school-local billing month.
   // This suite must also work as the first suite on a fresh isolated database.
   await setUpCalendar(school,token);
   const name="QA Finance "+randomUUID().slice(0,8);
   const childName="QA Child "+randomUUID().slice(0,8);
   const {payload}=await fixtureApi(school,"/school/families",{token,persona:"admin",method:"POST",status:201,key:randomUUID(),body:{
    displayName:name,situation:"separated",guardians:[{displayName:"QA Parent",contactEmail:null,contactPhone:null,correspondenceLocale:locale}],
    children:[{displayName:childName,guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true}]}]
   }});
   const prefix=performanceProduction?"__Host-madrasty-":"madrasty-";
   await context.addCookies([{name:prefix+"session",value:token,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
   await page.setViewportSize({width:locale==="de"?320:430,height:844});
   await page.emulateMedia({colorScheme:locale==="de"?"light":"dark"});
   await page.goto("/"+locale+"/school/more/invoices");
   await expect(page.getByRole("heading",{name:locale==="ar"?"فواتير العائلات":"Familienrechnungen",exact:true})).toBeVisible();
   const search=page.getByRole("searchbox");
   await expect(search).toBeVisible();
   await search.fill(name);
   const searched=page.waitForResponse(r=>{const u=new URL(r.url());return u.pathname==="/api/v1/finance/families"&&u.searchParams.get("q")===name&&r.request().method()==="GET";});
   await page.getByRole("button",{name:locale==="ar"?"بحث":"Suchen",exact:true}).click();
   const result=await searched;
   expect(result.status()).toBe(200);
   expect((await result.json()).data.some((row:{id:string})=>row.id===payload.data.familyId)).toBe(true);
   const family=page.getByRole("link",{name,exact:true});
   await expect(family).toBeVisible({timeout:30000});
   await page.screenshot({path:info.outputPath("family-finance-list.png"),fullPage:true});
   await family.click();
   await expect.poll(()=>new URL(page.url()).searchParams.get("family")).toBe(payload.data.familyId);
   await expect(page.getByText(childName,{exact:true})).toBeVisible({timeout:30000});
   await expect(page.getByText(locale==="ar"?/مسؤول الدفع: غير محدد أو غير متاح/:/Zahlungspflichtig: Nicht festgelegt oder nicht verfügbar/)).toBeVisible();
   await expect(page.getByRole("link",{name:locale==="ar"?"إنشاء فاتورة":"Rechnung erstellen",exact:true})).toHaveAttribute("href",new RegExp("kind=custom_monthly"));
   await page.screenshot({path:info.outputPath("family-finance-detail.png"),fullPage:true});
   await page.getByRole("link",{name:locale==="ar"?"العودة إلى العائلات":"Zurück zu Familien",exact:true}).click();
   await expect(search).toHaveValue(name);
   await expect(family).toBeVisible({timeout:30000});
   expect(new URL(page.url()).searchParams.get("period")).toBe(schoolClock.month);
  }finally{await school.close();}
 });
}

for(const locale of ["de","ar"] as const){
 test("custom monthly issuance and automatic schedule through actual controls "+locale,async({page,context},info)=>{
  test.setTimeout(180000);
  const school=schoolFixtures(),ar=locale==="ar";
  try{
   await school.seed();
   const token=await school.bearer("admin","admin");
   await setUpCalendar(school,token);
   await school.seedFinanceGuardians();
   const payer=await school.bearer("guardian-finance-payer","guardian"),nonpayer=await school.bearer("guardian-finance-nonpayer","guardian");
   const opts={token,persona:"admin" as const};
   const read=async(path:string)=>(await fixtureApi(school,path,opts)).payload.data;
   const write=async(path:string,body:object,method:"POST"|"PUT"="POST")=>(await fixtureApi(school,path,{...opts,method,key:randomUUID(),body,status:[200,201]})).payload.data;
   const lookup=async(principal:"guardian-finance-payer"|"guardian-finance-nonpayer",session:string)=>{
    const own=(await fixtureApi(school,"/account/profile",{token:session})).payload.data;
    const matches=(await read("/school/guardians?query="+encodeURIComponent(own.displayName))).filter((g:{contactEmail:string;linkedAccount:boolean})=>g.contactEmail===fixtureEmail(school.run,principal)&&g.linkedAccount);
    expect(matches).toHaveLength(1);
    return matches[0];
   };
   const first=await lookup("guardian-finance-payer",payer),second=await lookup("guardian-finance-nonpayer",nonpayer);
   const familyName="QA Custom "+locale+" "+randomUUID().slice(0,8),childName=familyName+" Child";
   const group=await write("/school/families",{displayName:familyName,situation:"separated",
    guardians:[first,second].map(g=>({existingId:g.id,displayName:g.displayName,contactEmail:null,contactPhone:null,correspondenceLocale:locale})),
    children:[{displayName:childName,classId:null,guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true},{guardianIndex:1,relationship:"father",approved:true}]},
     {displayName:familyName+" Sibling",classId:null,guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true}]}]});
   const child=group.children[0].id;
   const payerPath="/finance/children/"+child+"/payer";
   const designation=await read(payerPath);
   await write(payerPath,{guardianId:first.id,effectiveFromMonth:schoolClock.month,revision:designation.revision},"PUT");
   const detail=await read("/finance/families/"+group.familyId+"?period="+schoolClock.month);
   expect(detail.children.find((c:{id:string})=>c.id===child)?.enrolled).toBe(false);
   const bank=await read("/finance/bank");
   // The existing finance fixture normally provisions a collection account.
   // If absent, use the actual step-up flow, never a privileged DB write.
   let browserToken=token;
   if(bank.active===null){
    // Reserved synthetic zero BBAN; checksum-valid for application testing,
    // never a routable collection account. Fixtures enforce loopback QA.
    const bban="0".repeat(18);
    const check=String(98n-(BigInt(bban+"131400")%97n)).padStart(2,"0");
    const input={beneficiary:"Synthetic QA school",iban:"DE"+check+bban,revision:bank.revision??0};
    const factor=await school.localMfa("admin");
    const challenge=await write("/finance/bank/step-up",{...input,factorId:factor.factorId});
    const proof=(await fixtureApi(school,"/finance/bank/step-up",{...opts,method:"PATCH",body:{challengeId:challenge.challengeId,code:factor.code()}})).payload.data;
    browserToken=proof.providerSession.access_token;
    await fixtureApi(school,"/finance/bank",{token:browserToken,persona:"admin",method:"PUT",key:randomUUID(),body:{...input,stepUpProof:proof.stepUpProof}});
   }
   const prefix=performanceProduction?"__Host-madrasty-":"madrasty-";
   await context.addCookies([
    {name:prefix+"session",value:browserToken,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
    {name:prefix+"csrf",value:"a".repeat(64),url:localOrigin,secure:performanceProduction,sameSite:"Lax"}
   ]);
   await page.setViewportSize({width:393,height:844});
   const capture=async(stage:string)=>{
    for(const theme of ["light","dark"] as const)for(const width of [320,393,430]){
     await page.setViewportSize({width,height:844});
     await page.emulateMedia({colorScheme:theme});
     await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
     await page.screenshot({path:info.outputPath(stage+"-"+theme+"-"+width+".png"),fullPage:true,animations:"disabled"});
    }
    await page.setViewportSize({width:393,height:844});
   };
   const root="/"+locale+"/school/more";
   if(!performanceProduction){
    // Exercise the real authenticated route and options before opening a
    // browser document. Cold dev compilation is not the issuance workflow.
    for(const path of [root+"/issue-invoices?student="+child+"&period="+schoolClock.month+"&family="+group.familyId+"&kind=custom_monthly",
      "/api/v1/finance/billing-options?period="+schoolClock.month,root+"/fee-settings"]){
     const warm=await context.request.get(localOrigin+path,{maxRedirects:0});
     expect(warm.status()).toBe(200);
     await warm.dispose();
    }
   }
   await page.goto(root+"/invoices");
   const search=page.getByRole("searchbox");
   await search.fill(familyName);
   await page.getByRole("button",{name:ar?"بحث":"Suchen",exact:true}).click();
   const family=page.getByRole("link",{name:familyName,exact:true});
   await expect(family).toBeVisible({timeout:30000});
   await capture("family-list");
   await family.click();
   await expect(page.getByText(childName,{exact:true})).toBeVisible({timeout:30000});
   await capture("family-detail");
   const issueLink=page.locator('a[href*="issue-invoices"][href*="'+child+'"]');
   await expect(issueLink).toHaveAttribute("href",/kind=custom_monthly/);
   await issueLink.click();
   await expect(page.getByRole("combobox",{name:ar?"نوع الفاتورة":"Rechnungsart",exact:true})).toHaveValue("custom_monthly");
   await page.locator('input[type=date]').fill(schoolClock.month+"-25");
   await page.getByLabel(ar?"البند بالعربي":"Position auf Arabisch",{exact:true}).fill("رسوم شهرية خاصة");
   await page.getByLabel(ar?"البند بالألماني":"Position auf Deutsch",{exact:true}).fill("Individuelle Monatsgebühr");
   await page.locator(".school-content input[inputmode=decimal]").fill("45.00");
   await expect(page.getByRole("heading",{name:ar?"ملخص الإصدار":"Zusammenfassung",exact:true})).toBeVisible({timeout:30000});
   const confirm=page.getByRole("button",{name:ar?"إنشاء فاتورة":"Rechnung erstellen",exact:true});
   await expect(confirm).toBeEnabled({timeout:30000});
   await capture("custom-review");
   const committed=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/finance/invoice-batches"&&r.request().method()==="POST");
   await confirm.click();
   const response=await committed;
   expect(response.status()).toBe(201);
   const issued=(await response.json()).data.issuedIds;
   expect(issued).toHaveLength(1);
   await expect(page.getByRole("heading",{name:ar?"تم إصدار الفواتير":"Rechnungen erstellt",exact:true})).toBeVisible();
   await capture("custom-success");
   const invoice=(await fixtureApi(school,"/finance/invoices/"+issued[0],{token:browserToken,persona:"admin"})).payload.data;
   expect(invoice.totalMinor).toBe(4500);
   expect(invoice.pricingSource).toBe("custom_monthly");
   await fixtureApi(school,"/finance/invoices/"+issued[0],{token:payer,persona:"guardian"});
   await fixtureApi(school,"/finance/invoices/"+issued[0],{token:nonpayer,persona:"guardian",status:404});
   // The future start prevents the test enabling any current-month issuance.
   const getSchedule=async()=>(await fixtureApi(school,"/finance/automatic-billing",{token:browserToken,persona:"admin"})).payload.data;
   const previous=await getSchedule();
   try{
    await page.goto(root+"/fee-settings#automatic-invoices");
    const form=page.locator("#automatic-invoices form");
    await expect(form.getByLabel(ar?"يوم إصدار الفاتورة":"Ausstellungstag")).toBeVisible({timeout:30000});
    await form.getByLabel(ar?"شهر البداية":"Startmonat").fill(schoolClock.nextMonth);
    await form.getByLabel(ar?"يوم إصدار الفاتورة":"Ausstellungstag").fill("20");
    await form.getByLabel(ar?"وقت الإصدار":"Uhrzeit").fill("09:00");
    await form.getByRole("switch").check();
    const saved=page.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/finance/automatic-billing"&&r.request().method()==="PUT");
    await form.getByRole("button",{name:ar?"حفظ":"Speichern",exact:true}).click();
    expect((await saved).status()).toBe(200);
    await expect(form.getByText(ar?/موعد الإصدار التالي المخطط/:/Nächste geplante Ausstellung/)).toBeVisible({timeout:30000});
    const after=await getSchedule();
    expect(after.enabled).toBe(true);
    expect(after.issueDay).toBe(20);
    expect(after.issueTime).toBe("09:00");
    expect(after.startMonth).toBe(schoolClock.nextMonth);
    expect(after.nextIssueAt).toBeTruthy();
    await capture("automatic-schedule");
   }finally{
    const actual=await getSchedule();
    if(actual.revision!==previous.revision)await fixtureApi(school,"/finance/automatic-billing",{token:browserToken,persona:"admin",method:"PUT",key:randomUUID(),body:{enabled:previous.enabled,startMonth:previous.startMonth,issueDay:previous.issueDay,issueTime:previous.issueTime,revision:actual.revision}});
   }
  }finally{await school.close();}
 });
}
