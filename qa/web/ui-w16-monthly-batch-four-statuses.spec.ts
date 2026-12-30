import {devices,expect,test} from "@playwright/test";
import {randomUUID} from "node:crypto";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {fixtureEmail,localOrigin,performanceProduction} from "../support/target";
import {invoiceBatch,invoiceDetail,invoicePreview,invoiceSummary} from "../../packages/contracts/src/finance/invoices";
import {guardianSchema} from "../../packages/contracts/src/school/families";
import {accountProfileSchema} from "../../packages/contracts/src/account-profile";
import {enrollmentStop} from "../../packages/contracts/src/finance/stops";

test("monthly batch in one period: four authoritative outcomes, in-context repair, exact totals and no duplicate",async({browser},info)=>{
  test.setTimeout(240_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),finance=await school.bearer("finance","admin");
    const {apple,berry,ids}=await setUpCalendar(school,admin);
    const auth={token:finance,persona:"admin" as const},adminAuth={token:admin,persona:"admin" as const};
    const payer=await school.bearer("guardian-ar","guardian"),stopGuardian=await school.bearer("guardian-other","guardian");
    const period=clock.nextMonth;
    const bank=(await fixtureApi(school,"/finance/bank",adminAuth)).payload.data;
    if(bank.active===null){
      const proposal={beneficiary:"Musterschule QA",iban:"DE89370400440532013000",revision:0};
      const proof=(await fixtureApi(school,"/finance/bank/step-up",{...adminAuth,method:"POST",status:201,body:{...proposal,currentPassword:school.password}})).payload.data;
      await fixtureApi(school,"/finance/bank",{...adminAuth,method:"PUT",key:randomUUID(),body:{...proposal,stepUpProof:proof.stepUpProof}});
    }
    const send=async(path:string,name:string,body:unknown,method:"POST"|"PUT"="POST")=>
      (await fixtureApi(school,path,{...auth,method,key:school.run+".w16."+name,body,status:[200,201]})).payload.data;
    await send("/finance/tariffs","tariff",{effectiveFromMonth:clock.month,dueDay:25,
      lines:[{titleAr:"رسوم اختبار",titleDe:"QA Monatsbeitrag",amountMinor:3400}]});
    // Create the fourth genuinely enrolled pupil using the existing family registration contract.
    const profile=accountProfileSchema.parse((await fixtureApi(school,"/account/profile",{token:payer,persona:"guardian"})).payload.data);
    const candidates=guardianSchema.array().parse((await fixtureApi(school,"/school/guardians?query="+encodeURIComponent(profile.displayName!),adminAuth)).payload.data);
    const linked=candidates.filter(row=>row.contactEmail===fixtureEmail(school.run,"guardian-ar")&&row.linkedAccount);
    expect(linked).toHaveLength(1);
    const guardian=linked[0];
    const created=(await fixtureApi(school,"/school/families",{...adminAuth,method:"POST",status:201,key:school.run+".w16.family",
      body:{displayName:"QA W16 existing pupil",situation:"unknown",guardians:[{existingId:guardian.id,displayName:guardian.displayName,
        contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
        children:[{displayName:"QA W16 prior invoice",classId:apple.id,guardianLinks:[{guardianIndex:0,relationship:"legal",approved:true}]}]}
    })).payload.data;
    const existingStudent=created.children[0].id as string;
    expect(created.registrationResults?.[0]?.placement?.classId).toBe(apple.id);
    for(const studentId of [ids.ahmed,existingStudent]){
      const path="/finance/children/"+studentId+"/payer";
      const choice=(await fixtureApi(school,path,auth)).payload.data;
      expect(choice.choices.some((row:{id:string;activeAccount:boolean})=>row.id===guardian.id&&row.activeAccount)).toBe(true);
      await send(path,"payer-"+studentId,{guardianId:guardian.id,effectiveFromMonth:clock.month,revision:choice.revision},"PUT");
    }
    const missingPath="/finance/children/"+ids.omar+"/payer";
    const missingBefore=(await fixtureApi(school,missingPath,auth)).payload.data;
    expect(missingBefore.designations).toHaveLength(0);
    expect(missingBefore.choices.some((row:{id:string;activeAccount:boolean})=>row.id===guardian.id&&row.activeAccount)).toBe(true);
    const stop=enrollmentStop.parse((await fixtureApi(school,"/enrollment-stops",{token:stopGuardian,persona:"guardian",method:"POST",status:[200,201],
      key:school.run+".w16.pause-other",body:{studentId:ids.other,lastAttendanceMonth:clock.month,duration:"one_month",reason:"Synthetic W16 pause"}})).payload.data);
    expect(stop.state).toBe("approved");expect(stop.startMonth).toBe(period);
    const prepared=invoicePreview.parse(await send("/finance/invoice-previews","existing-preview",{kind:"monthly",period,studentIds:[existingStudent]}));
    expect(prepared.rows[0]).toMatchObject({studentId:existingStudent,outcome:"ready",totalMinor:3400});
    const prior=invoiceBatch.parse(await send("/finance/invoice-batches","existing-issue",{previewId:prepared.previewId,revision:prepared.revision}));
    expect(prior.issuedIds).toHaveLength(1);
    const priorId=prior.issuedIds[0],priorDetail=invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+priorId,auth)).payload.data);
    const initial=invoicePreview.parse(await send("/finance/invoice-previews","initial-school",{kind:"monthly",period}));
    expect(Object.fromEntries(initial.rows.map(row=>[row.studentId,row.outcome]))).toEqual({
      [ids.ahmed]:"ready",[ids.omar]:"payer_missing",[ids.other]:"stopped",[existingStudent]:"existing",
    });
    // The omission was specific to broad cohorts after the pause changed
    // enrollment. Neither an explicit pupil workaround nor unrelated class
    // membership can satisfy the review contract.
    const classA=invoicePreview.parse(await send("/finance/invoice-previews","class-a",{kind:"monthly",period,classId:apple.id}));
    expect(Object.fromEntries(classA.rows.map(row=>[row.studentId,row.outcome]))).toEqual({
      [ids.ahmed]:"ready",[ids.omar]:"payer_missing",[existingStudent]:"existing",
    });
    const classB=invoicePreview.parse(await send("/finance/invoice-previews","class-b",{kind:"monthly",period,classId:berry.id}));
    expect(classB.rows.map(row=>({studentId:row.studentId,outcome:row.outcome}))).toEqual([{studentId:ids.other,outcome:"stopped"}]);
    const currentB=invoicePreview.parse(await send("/finance/invoice-previews","class-b-current",{kind:"monthly",period:clock.month,classId:berry.id}));
    expect(currentB.rows.map(row=>({studentId:row.studentId,outcome:row.outcome}))).toEqual([{studentId:ids.other,outcome:"payer_missing"}]);
    await fixtureApi(school,"/finance/invoice-previews",{token:stopGuardian,persona:"guardian",method:"POST",status:403,body:{kind:"monthly",period,classId:berry.id}});
    const list=async()=>invoiceSummary.array().parse((await fixtureApi(school,"/finance/invoices?limit=100&period="+period,auth)).payload.data);
    expect((await list()).map(row=>row.id)).toEqual([priorId]);
    const context=await browser.newContext({...devices["iPhone 13"],baseURL:localOrigin,locale:"de-DE"});
    try{
      await context.addCookies([
       {name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:finance,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},
       {name:performanceProduction?"__Host-madrasty-csrf":"madrasty-csrf",value:randomUUID().replaceAll("-","")+randomUUID().replaceAll("-",""),url:localOrigin,secure:performanceProduction,sameSite:"Lax"},
      ]);
      const page=await context.newPage();
      const confirmationRequests:string[]=[];
      page.on("request",request=>{if(request.method()==="POST"&&new URL(request.url()).pathname==="/api/v1/finance/invoice-batches")confirmationRequests.push(request.postData()??"");});
      const route="/de/school/more/issue-invoices?period="+period;
      const previewResponse=()=>page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/finance/invoice-previews"&&response.request().method()==="POST"&&response.ok(),{timeout:30_000});
      const summary=page.locator("[data-issue-status-summary]");
      const row=(id:string)=>page.locator('[data-issue-student-id="'+id+'"]');
      const count=async(label:string,n:number)=>expect(summary.locator("div").filter({has:page.getByText(label,{exact:true})}).locator("dd")).toHaveText(String(n));
      async function openSchool(){
        await page.goto(route);
        // The real implicit HTML label's textContent includes the option names.
        // Its rendered accessibility tree exposes the exact combobox name.
        const scope=page.getByRole("combobox",{name:"Für wen?",exact:true});
        await expect(page.getByRole("heading",{name:"Rechnung erstellen",exact:true})).toBeVisible({timeout:30_000});
        await expect(page.getByRole("combobox",{name:"Rechnungsart",exact:true})).toHaveValue("monthly");
        await expect(scope).toBeVisible({timeout:30_000});
        await expect(scope).toBeEnabled();
        await expect(scope).toHaveValue("student");
        await expect(page.getByLabel("Monat",{exact:true})).toHaveValue(period);
        const wait=previewResponse();
        await scope.selectOption("school");
        await expect(scope).toHaveValue("school");
        return invoicePreview.parse((await (await wait).json()).data);
      }
      const first=await openSchool();
      expect(first.period).toBe(period);
      expect(Object.fromEntries(first.rows.map(r=>[r.studentId,r.outcome]))).toEqual(Object.fromEntries(initial.rows.map(r=>[r.studentId,r.outcome])));
      await count("Bereit zur Ausstellung",1);
      await count("Zahler nicht verfügbar",1);
      await count("Teilnahme in diesem Zeitraum ausgesetzt",1);
      await count("Rechnung bereits ausgestellt",1);
      await page.getByText("Bereite Schüler · 1",{exact:true}).click();
      await expect(row(ids.ahmed)).toBeVisible();
      await expect(row(ids.ahmed)).toHaveAttribute("data-issue-outcome","ready");
      await expect(row(ids.ahmed)).toContainText("34,00");
      await expect(row(ids.omar)).toHaveAttribute("data-issue-outcome","payer_missing");
      await expect(row(ids.other)).toHaveAttribute("data-issue-outcome","stopped");
      await expect(row(existingStudent)).toHaveAttribute("data-issue-outcome","existing");
      await expect(row(existingStudent).getByRole("link")).toHaveAttribute("href",new RegExp("invoice="+priorId+"&period="+period));
      await page.screenshot({path:info.outputPath("w16-four-states.png"),animations:"disabled"});
      await row(ids.omar).getByRole("button",{name:"Zahler festlegen",exact:true}).click();
      const editor=row(ids.omar).locator("form");
      const payerControl=editor.getByRole("combobox",{name:"Elternteil",exact:true});
      await expect(payerControl).toBeVisible({timeout:30_000});
      await expect(payerControl).toBeEnabled();
      await payerControl.selectOption(guardian.id);
      await expect(payerControl).toHaveValue(guardian.id);
      const refreshed=previewResponse();
      await editor.getByRole("button",{name:"Speichern und weiter",exact:true}).click();
      const second=invoicePreview.parse((await (await refreshed).json()).data);
      expect(second.previewId).not.toBe(first.previewId);
      expect(second.period).toBe(period);
      expect(Object.fromEntries(second.rows.map(r=>[r.studentId,r.outcome]))).toEqual({
        [ids.ahmed]:"ready",[ids.omar]:"ready",[ids.other]:"stopped",[existingStudent]:"existing",
      });
      const payerAfter=(await fixtureApi(school,missingPath,auth)).payload.data;
      expect(payerAfter.revision).toBe(missingBefore.revision+1);
      expect(payerAfter.designations).toEqual(expect.arrayContaining([expect.objectContaining({guardianId:guardian.id,effectiveFromMonth:period})]));
      await count("Bereit zur Ausstellung",2);
      await count("Zahler nicht verfügbar",0);
      await count("Teilnahme in diesem Zeitraum ausgesetzt",1);
      await count("Rechnung bereits ausgestellt",1);
      const readyDisclosure=page.getByText("Bereite Schüler · 2",{exact:true});
      if(!await row(ids.omar).isVisible())await readyDisclosure.click();
      await expect(row(ids.omar)).toBeVisible();
      await expect(row(ids.omar)).toContainText("34,00");
      await expect(page.getByText("68,00 €",{exact:true})).toBeVisible();
      expect((await list()).map(row=>row.id)).toEqual([priorId]);
      expect(confirmationRequests).toEqual([]);
      await page.screenshot({path:info.outputPath("w16-repaired-review.png"),animations:"disabled"});
      const confirmed=page.waitForResponse(response=>new URL(response.url()).pathname==="/api/v1/finance/invoice-batches"&&response.request().method()==="POST"&&response.ok(),{timeout:30_000});
      await page.getByRole("button",{name:"2 Rechnungen erstellen",exact:true}).click();
      const result=invoiceBatch.parse((await (await confirmed).json()).data);
      expect(result.issuedIds).toHaveLength(2);expect(result.existingIds).toEqual([priorId]);
      expect(result.skipped).toEqual([{studentId:ids.other,reason:"stopped"}]);
      expect(confirmationRequests).toHaveLength(1);
      expect(JSON.parse(confirmationRequests[0])).toEqual({previewId:second.previewId,revision:second.revision});
      await expect(page.getByRole("heading",{name:"Rechnungen erstellt",exact:true})).toBeVisible();
      const after=await list();
      expect(after).toHaveLength(3);
      expect(after.map(row=>row.studentId).sort()).toEqual([ids.ahmed,ids.omar,existingStudent].sort());
      expect(after.every(row=>row.totalMinor===3400&&row.period===period)).toBe(true);
      expect(invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+priorId,auth)).payload.data)).toEqual(priorDetail);
      await page.screenshot({path:info.outputPath("w16-verified-batch-result.png"),animations:"disabled"});
      const replay=await openSchool();
      expect(replay.rows.filter(row=>row.outcome==="ready")).toHaveLength(0);
      expect(replay.rows.filter(row=>row.outcome==="existing").map(row=>row.existingId).sort()).toEqual(after.map(row=>row.id).sort());
      await count("Bereit zur Ausstellung",0);
      await count("Rechnung bereits ausgestellt",3);
      await count("Teilnahme in diesem Zeitraum ausgesetzt",1);
      await expect(page.getByRole("button",{name:"0 Rechnungen erstellen",exact:true})).toBeDisabled();
      expect((await list()).map(row=>row.id).sort()).toEqual(after.map(row=>row.id).sort());
      expect(confirmationRequests).toHaveLength(1);
    }finally{await context.close();}
  }finally{await school.close();}
});
