import {devices,expect,test} from "@playwright/test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {localOrigin,performanceProduction} from "../support/target";
import {invoiceDetail,invoicePreview,invoiceBatch} from "../../packages/contracts/src/finance/invoices";
import {financeReportSummary} from "../../packages/contracts/src/finance/reports";

// Dedicated disposable job: no reuse of other finance mutations or real school data.
test("approved finance arithmetic uses actual issued invoices and applied receipt",async({browser},info)=>{
  test.setTimeout(240_000);
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin");
    const {ids}=await setUpCalendar(school,admin);
    const payer=await school.bearer("guardian-ar","guardian"),other=await school.bearer("guardian-other","guardian");
    const bank={beneficiary:"Musterschule QA",iban:"DE89370400440532013000",revision:0};
    const proof=(await fixtureApi(school,"/finance/bank/step-up",{method:"POST",token:admin,persona:"admin",status:201,body:{...bank,currentPassword:school.password}})).payload.data;
    await fixtureApi(school,"/finance/bank",{method:"PUT",token:admin,persona:"admin",key:school.run+".reference-bank",body:{...bank,stepUpProof:proof.stepUpProof}});
    const finance=await school.bearer("finance","admin");
    const command=async(path:string,name:string,body:unknown,method:"POST"|"PUT"="POST",status=201)=>(await fixtureApi(school,path,{token:finance,persona:"admin",method,key:school.run+".reference-finance."+name,body,status})).payload.data;
    for(const studentId of [ids.ahmed,ids.omar]){
      const payerPath="/finance/children/"+studentId+"/payer";
      const profile=(await fixtureApi(school,payerPath,{token:finance})).payload.data;
      const guardian=profile.choices.find((choice:{displayName:string})=>choice.displayName==="سلمى عبد الرحمن محمد");
      expect(guardian?.id).toBeTruthy();
      await command(payerPath,"payer-"+studentId,{guardianId:guardian.id,effectiveFromMonth:clock.month,revision:profile.revision},"PUT",200);
    }
    const lineItems=[{titleAr:"رسوم التعليم الشهرية (اختبار)",titleDe:"Monatliche Unterrichtsgebühr (Demo)",amountMinor:3500},{titleAr:"الأنشطة والمراجعة (اختبار)",titleDe:"Aktivitäten und Wiederholung (Demo)",amountMinor:1000}];
    const records=[];
    for(const [studentId,period] of [[ids.ahmed,clock.month],[ids.omar,clock.nextMonth]]){
      const preview=invoicePreview.parse(await command("/finance/invoice-previews","preview-"+period,{kind:"manual",period,studentIds:[studentId],chargeSourceId:crypto.randomUUID(),lineItems}));
      expect(preview.rows[0].outcome).toBe("ready");
      const batch=invoiceBatch.parse(await command("/finance/invoice-batches","issue-"+period,{previewId:preview.previewId,revision:preview.revision}));
      expect(batch.issuedIds).toHaveLength(1);
      records.push(invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+batch.issuedIds[0],{token:payer})).payload.data));
    }
    await command("/finance/receipts","payment",{externalReceiptRef:school.run+"-REFERENCE",method:"cash",receivedDate:clock.day,currency:"EUR",amountMinor:2000,verified:true,allocations:[{invoiceId:records[0].id,invoiceRevision:records[0].revision,amountMinor:2000}]});
    const partial=invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+records[0].id,{token:payer})).payload.data);
    const open=invoiceDetail.parse((await fixtureApi(school,"/finance/invoices/"+records[1].id,{token:payer})).payload.data);
    expect([partial.state,partial.totalMinor,partial.allocatedMinor,partial.balanceMinor]).toEqual(["partial",4500,2000,2500]);
    expect([open.state,open.totalMinor,open.allocatedMinor,open.balanceMinor]).toEqual(["unpaid",4500,0,4500]);
    const summary=financeReportSummary.parse((await fixtureApi(school,"/finance/reports/summary",{token:payer})).payload.data);
    expect(summary.scope).toBe("payer");
    expect(summary.totals).toHaveLength(1);
    expect(summary.totals[0]).toMatchObject({currency:"EUR",collectibleMinor:9000,appliedMinor:2000,outstandingMinor:7000,invoiceCount:2});
    expect(partial.studentId).toBe(ids.ahmed);
    expect(open.studentId).toBe(ids.omar);
    for(const [studentId,appliedMinor,outstandingMinor] of [[ids.ahmed,2000,2500],[ids.omar,0,4500]] as const){
      const scoped=financeReportSummary.parse((await fixtureApi(school,"/finance/reports/summary?studentId="+studentId,{token:payer})).payload.data);
      expect(scoped.scope).toBe("payer");
      expect(scoped.totals).toHaveLength(1);
      expect(scoped.totals[0]).toMatchObject({currency:"EUR",collectibleMinor:4500,appliedMinor,outstandingMinor,invoiceCount:1});
    }
    const linkedNonPayer=await school.bearer("guardian-de","guardian");
    for(const token of [other,linkedNonPayer]){
      for(const record of [partial,open]){
        await fixtureApi(school,"/finance/invoices/"+record.id,{token,status:404});
        await fixtureApi(school,"/finance/invoices/"+record.id+"/pdf",{token,status:404});
      }
    }
    for(const colorScheme of ["light","dark"] as const){
      const ctx=await browser.newContext({...devices["iPhone 13"],viewport:{width:393,height:852},deviceScaleFactor:1,baseURL:localOrigin,locale:"de-DE",colorScheme});
      try{
        await ctx.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:payer,url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"}]);
        let page=await ctx.newPage();
        await page.goto("/de/school/more/finance-reports");
        await expect(page.getByText("70,00 €",{exact:true})).toBeVisible({timeout:30000});
        await expect(page.getByText("90,00 €",{exact:true})).toBeVisible();
        await expect(page.getByText("20,00 €",{exact:true})).toBeVisible();
        let preview=page.locator("[data-parent-open-invoices]");
        await expect(preview.locator("[data-invoice-id]")).toHaveCount(2);
        await expect(page.locator(".school-nav [aria-current=page]")).toHaveText("Kinder");
        for(const [record,state] of [[partial,"Teilweise bezahlt"],[open,"Offen"]] as const){
          const row=preview.locator('[data-invoice-id="'+record.id+'"]');
          await expect(row.getByText(record.studentName,{exact:true})).toBeVisible();
          await expect(row.getByText(record.invoiceNumber,{exact:true})).toBeVisible();
          await expect(row.locator("[data-state]")).toHaveText(state);
          await expect(row.getByText("45,00 €",{exact:true})).toBeVisible();
          await expect(row.getByText("Rechnungsbetrag",{exact:true})).toHaveCount(0);
          const geometry=await row.evaluate(el=>{
            const name=el.querySelector("span:first-child strong")!.getBoundingClientRect();
            const status=el.querySelector("[data-state]")!.getBoundingClientRect();
            const amount=el.querySelector("span:nth-child(2) strong")!.getBoundingClientRect();
            // The compact design gives the name a full-width top row.
            // Overlapping inline coordinates are valid across separate rows.
            const disjoint=(a:DOMRect,b:DOMRect)=>a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1;
            return {statusBelowName:status.top>=name.bottom-1,nonoverlap:disjoint(name,amount)&&disjoint(status,amount),overflow:el.scrollWidth-el.clientWidth,height:el.getBoundingClientRect().height};
          });
          expect(geometry.statusBelowName).toBe(true);
          expect(geometry.nonoverlap).toBe(true);
          expect(geometry.overflow).toBeLessThanOrEqual(1);
          expect(geometry.height).toBeGreaterThanOrEqual(44);
        }
        await expect(preview.locator('[data-invoice-id="'+partial.id+'"]')).toContainText("25,00 €");
        await page.screenshot({path:info.outputPath("finance-exact-de-"+colorScheme+"-393.png"),animations:"disabled"});
        await preview.locator('[data-invoice-id="'+partial.id+'"]').click();
        await expect(page.getByText(partial.invoiceNumber,{exact:true})).toBeVisible({timeout:30000});
        await expect(page.locator('[data-invoice-section="balance"] strong')).toHaveText("25,00 €");
        await expect(page.locator('[data-invoice-section="positions"] dl>div')).toHaveCount(4);
        await page.screenshot({path:info.outputPath("invoice-exact-de-"+colorScheme+"-393.png"),animations:"disabled"});
        if(colorScheme==="light"){
          const current=new URL(page.url()),caller=current.pathname+current.search;
          expect(current.searchParams.get("invoice")).toBe(partial.id);
          expect(current.searchParams.get("returnFinanceOverview")).toBe("1");
          const header=page.locator(".school-header");
          for(const path of ["/de/account/profile","/de/school/more/notifications"]){
            const profile=path==="/de/account/profile";
            if(profile)await header.getByRole("button",{name:"Profil",exact:true}).click();
            const link=profile?header.getByRole("dialog",{name:"Profil",exact:true}).getByRole("link",{name:"Profil",exact:true}):header.locator(".notice-link");
            await expect(link).toBeVisible();
            expect(new URL((await link.getAttribute("href"))!,localOrigin).searchParams.get("returnTo")).toBe(caller);
            await link.click();
            await expect(page).toHaveURL(url=>url.pathname===path,{timeout:30000});
            if(profile){
              // WR-002 hides tabs in Profile; the original owning tab returns with the invoice.
              await expect(page.locator(".school-shell")).toHaveAttribute("data-screen-mode","account");
              await expect(page.locator(".school-nav")).toHaveCount(0);
            }else{
              await expect(page.locator(".school-nav [aria-current=page]")).toHaveText("Kinder");
            }
            const back=page.locator(".school-header-context .more-back-link:visible, .school-content > .more-back-link:visible, .shell-context-back .more-back-link:visible");
            await expect(back).toHaveCount(1);
            await expect(back).toHaveAttribute("href",caller);
            await back.click();
            await expect(page).toHaveURL(new URL(caller,localOrigin).href,{timeout:30000});
            await expect(page.locator('[data-invoice-section="balance"] strong')).toHaveText("25,00 €");
            await expect(page.locator(".school-nav [aria-current=page]")).toHaveText("Kinder");
          }
        }
        // Independently entered Kinder journey: close the invoice document so
        // a pending Next dev reload cannot interrupt the new document navigation.
        // Keep the same authenticated context, fixture and appearance.
        await page.close();
        page=await ctx.newPage();
        preview=page.locator("[data-parent-open-invoices]");
        await page.goto("/de/school/children?child="+ids.ahmed);
        await expect(page.locator(".guardian-child-identity h2")).toBeVisible({timeout:30000});
        const entry=page.locator("#child-action-finance-reports");
        await expect(entry).toHaveAttribute("href","/de/school/more/finance-reports?returnChild="+ids.ahmed+"&student="+ids.ahmed);
        await entry.click();
        await expect(page).toHaveURL(url=>url.pathname.endsWith("/finance-reports")&&url.searchParams.get("returnChild")===ids.ahmed&&url.searchParams.get("student")===ids.ahmed);
        await expect(preview.locator("[data-invoice-id]")).toHaveCount(1);
        await expect(preview.locator(`[data-invoice-id="${partial.id}"]`)).toBeVisible();
        await expect(page.getByText("25,00 €",{exact:true})).toBeVisible();
        const select=async(label:string,option:string)=>{
          await page.getByRole("button",{name:new RegExp("^"+label)}).click();
          const sheet=page.getByRole("dialog",{name:label,exact:true});
          await expect(sheet).toBeVisible();
          await sheet.getByRole("button",{name:option,exact:true}).click();
          await expect(sheet).toBeHidden();
        };
        const assertRows=async(expected:string[])=>{
          const rows=page.locator("[data-invoice-id]");
          await expect(rows).toHaveCount(expected.length);
          for(const id of expected)await expect(page.locator('[data-invoice-id="'+id+'"]')).toBeVisible();
          await expect(page.locator(".school-nav [aria-current=page]")).toHaveText("Kinder");
        };
        await page.getByText("Filter (optional)",{exact:true}).click();
        await expect(page.getByRole("button",{name:/^Geltungsbereich/})).toHaveCount(0);
        await assertRows([partial.id]);
        await page.getByRole("group",{name:"Rechnungen",exact:true}).getByRole("button",{name:"Verlauf",exact:true}).click();
        await assertRows([]);
        await expect(page.getByText("Keine bezahlten oder stornierten Rechnungen.",{exact:true})).toBeVisible();
        await page.getByRole("group",{name:"Rechnungen",exact:true}).getByRole("button",{name:"Offen",exact:true}).click();
        await assertRows([partial.id]);
        await page.goto("/de/school/children?child="+ids.omar);
        await page.locator("#child-action-finance-reports").click();
        await expect(page).toHaveURL(url=>url.pathname.endsWith("/finance-reports")&&url.searchParams.get("student")===ids.omar&&url.searchParams.get("returnChild")===ids.omar);
        await assertRows([open.id]);
        await page.screenshot({path:info.outputPath("finance-second-child-de-"+colorScheme+"-393.png"),animations:"disabled"});
        // Account-wide payer view remains available, independently of the child-bound route.
        await page.goto("/de/school/more/finance-reports");
        await assertRows([partial.id,open.id]);
        const revealFilters=async()=>{const summary=page.getByText("Filter (optional)",{exact:true});if(!(await summary.locator("..").evaluate(el=>(el as HTMLDetailsElement).open)))await summary.click();};
        const selectOptional=async(label:string,option:string)=>{await revealFilters();await select(label,option);};
        await selectOptional("Geltungsbereich",partial.studentName);await assertRows([partial.id]);
        await selectOptional("Geltungsbereich","Alle meine Kinder");await assertRows([partial.id,open.id]);
        const label=(period:string)=>new Intl.DateTimeFormat("de-DE",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(period+"-01T00:00:00Z"));
        await selectOptional("Monat",label(clock.month));await assertRows([partial.id]);
        await expect(page).toHaveURL(url=>url.searchParams.get("period")===clock.month);
        await selectOptional("Monat",label(clock.nextMonth));await assertRows([open.id]);
        await selectOptional("Monat","Alle Monate");await assertRows([partial.id,open.id]);
        await page.getByRole("group",{name:"Rechnungen",exact:true}).getByRole("button",{name:"Verlauf",exact:true}).click();
        await assertRows([]);await expect(page.getByText("Keine bezahlten oder stornierten Rechnungen.",{exact:true})).toBeVisible();
        await page.getByRole("group",{name:"Rechnungen",exact:true}).getByRole("button",{name:"Offen",exact:true}).click();await assertRows([partial.id,open.id]);
        await page.screenshot({path:info.outputPath("finance-all-invoices-de-"+colorScheme+"-393.png"),animations:"disabled"});

      }finally{await ctx.close();}
    }
  }finally{await school.close();}
});
