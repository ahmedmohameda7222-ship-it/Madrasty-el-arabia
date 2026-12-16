import {createHash,randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test,type BrowserContext,type Locator,type Page} from "@playwright/test";
import {directoryEntrySchema} from "../../packages/contracts/src/account";
import {invoiceBatch,invoiceDetail,invoicePreview,payerProfile} from "../../packages/contracts/src/finance/invoices";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {fixtureEmail,localOrigin,performanceProduction} from "../support/target";

const active=process.env.QA_V3_ADAPTIVE_BROWSE_ACTIVE==="1";
const profile=process.env.QA_V3_ADAPTIVE_BROWSE_ADAPTER??"web";
if(!["ios","android","web"].includes(profile))throw Error("Expected established adaptive browse profile");
const clean=(value:string)=>value.replace(/[\u061c\u200e\u200f\u2066-\u2069]/g,"").replace(/\s+/gu," ").trim();

if(active)test("UI-T03-07 signed Directory and Invoice keep their authorized single pane across adaptive widths",async({browser,browserName})=>{
 test.setTimeout(180_000);
 expect(browserName).toBe(profile==="ios"?"webkit":"chromium");
 const school=schoolFixtures(),observations:Record<string,unknown>[]=[],screenshots:{path:string;sha256:string}[]=[];
 const dir="qa-artifacts/ui-after",manifests="qa-artifacts/ui-manifests";
 await mkdir(dir,{recursive:true});await mkdir(manifests,{recursive:true});
 try{
  await school.seed();
  const admin={token:await school.bearer("admin","admin"),persona:"admin" as const};
  await setUpCalendar(school,admin.token);
  const contactActor={token:await school.bearer("guardian-de","guardian"),persona:"guardian" as const};
  const directory=directoryEntrySchema.array().parse((await fixtureApi(school,"/directory?limit=100",contactActor)).payload.data);
  const teacher=directory.find(row=>row.target.kind==="person"&&row.displayName==="يوسف عبد الرحمن محمود");
  expect(teacher,"Actual assigned Guardian contact required").toBeTruthy();
  const contactPath="/directory/"+teacher!.id;
  const readContact=async()=>directoryEntrySchema.parse((await fixtureApi(school,contactPath,contactActor)).payload.data);
  const contactBefore=await readContact();
  expect(contactBefore.id).toBe(teacher!.id);

  await school.seedFinanceGuardians();
  const payer={token:await school.bearer("guardian-finance-payer","guardian"),persona:"guardian" as const};
  const identity=(await fixtureApi(school,"/account/profile",payer)).payload.data;
  const read=async(path:string)=>(await fixtureApi(school,path,admin)).payload.data;
  const write=async(path:string,body:object,method:"POST"|"PUT"="POST")=>(await fixtureApi(school,path,
    {...admin,method,key:randomUUID(),body,status:[200,201]})).payload.data;
  const guardians=(await read("/school/guardians?query="+encodeURIComponent(identity.displayName))).filter(
    (row:{contactEmail:string;linkedAccount:boolean})=>row.contactEmail===fixtureEmail(school.run,"guardian-finance-payer")&&row.linkedAccount);
  expect(guardians).toHaveLength(1);
  const guardian=guardians[0],line={titleDe:"QA Schulweg und schulische Aktivitäten",titleAr:"رسوم الرحلة والأنشطة المدرسية",amountMinor:1234};
  const family=await write("/school/families",{displayName:"QA Adaptive Browse Family",situation:"separated",
    guardians:[{existingId:guardian.id,displayName:guardian.displayName,contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
    children:[{displayName:"QA Adaptive Browse Pupil",classId:null,guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true}]}]});
  const student=family.children[0].id,period=schoolClock.month,payerPath="/finance/children/"+student+"/payer";
  const beforePayer=payerProfile.parse(await read(payerPath));
  await write(payerPath,{guardianId:guardian.id,effectiveFromMonth:period,revision:beforePayer.revision},"PUT");
  const preview=invoicePreview.parse(await write("/finance/invoice-previews",{
    kind:"manual",period,studentIds:[student],chargeSourceId:randomUUID(),lineItems:[line],
  }));
  expect(preview.rows).toHaveLength(1);
  expect(preview.rows[0]).toMatchObject({outcome:"ready",studentId:student,payerId:guardian.id,lines:[line],currency:"EUR"});
  const batch=invoiceBatch.parse(await write("/finance/invoice-batches",{previewId:preview.previewId,revision:preview.revision}));
  expect(batch.issuedIds).toHaveLength(1);
  const invoice=batch.issuedIds[0],invoicePath="/finance/invoices/"+invoice;
  const readInvoice=async()=>invoiceDetail.parse((await fixtureApi(school,invoicePath,payer)).payload.data);
  const invoiceBefore=await readInvoice();
  expect(invoiceBefore).toMatchObject({id:invoice,studentId:student,lines:[line],currency:"EUR",state:"unpaid",totalMinor:1234,balanceMinor:1234,allocatedMinor:0,receiptIds:[]});

  for(const locale of ["de","ar"] as const){
   for(const owner of ["directory","invoice"] as const){
    const token=owner==="directory"?contactActor.token:payer.token,apiPath=owner==="directory"?contactPath:invoicePath;
    const ctx=await browser.newContext({...browserOptionsFor(profile),baseURL:localOrigin,ignoreHTTPSErrors:performanceProduction,
      serviceWorkers:"block",viewport:{width:600,height:844},locale:locale==="de"?"de-DE":"ar-EG"});
    let writes=0,ownReads=0;
    try{
     await ctx.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:token,
       url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
     await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/"),async route=>{
      if(["GET","HEAD","OPTIONS"].includes(route.request().method()))return route.continue();
      writes++;await route.abort();
     });
     const page=await ctx.newPage();
     page.on("response",response=>{
      const u=new URL(response.url());
      if(u.origin===localOrigin&&u.pathname==="/api/v1"+apiPath&&response.status()===200&&response.request().method()==="GET")ownReads++;
     });
     const route=owner==="directory"?"/"+locale+"/directory?contact="+contactBefore.id:"/"+locale+"/school/more/invoices?invoice="+invoice;
     await page.goto(route,{waitUntil:"domcontentloaded"});
     const shell=page.locator(".school-shell"),main=page.locator("#school-content");
     await expect(shell).toHaveAttribute("data-platform",profile);
     await expect(shell).toHaveAttribute("data-persona","guardian");
     await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
     const pane=owner==="directory"?page.locator(".comms-directory"):page.locator('[data-finance-audience="guardian"]');
     const detail=owner==="directory"?pane.locator(".comms-contact-detail"):pane.locator('[data-invoice-section="balance"]');
     const amount=owner==="invoice"?pane.locator('[data-invoice-section="positions"] dl > div').filter({hasText:locale==="ar"?line.titleAr:line.titleDe}).locator("dd > bdi"):null;
     const expectedAmount=new Intl.NumberFormat(locale==="ar"?"ar-EG":"de-DE",{style:"currency",currency:invoiceBefore.currency}).format(12.34);
     const exact=async()=>{
      await expect(pane).toHaveCount(1);await expect(detail).toBeVisible();
      if(owner==="directory"){
       await expect(detail.getByRole("heading",{name:contactBefore.displayName!,exact:true})).toBeVisible();
       await expect(pane.locator(".comms-people")).toHaveCount(0);
       await expect(pane.getByRole("button",{name:locale==="de"?"Zurück zu Personen":"العودة إلى الأشخاص",exact:true})).toBeVisible();
       expect(new URL(page.url()).searchParams.get("contact")).toBe(contactBefore.id);
      }else{
       await expect(amount!).toHaveCount(1);
       expect(clean(await amount!.textContent()??"")).toBe(clean(expectedAmount));
       await expect(pane.locator('a[href*="/api/v1/finance/invoices/'+invoice+'/pdf"]')).toBeVisible();
       expect(new URL(page.url()).searchParams.get("invoice")).toBe(invoice);
      }
      await expect(page.locator(".comms-split-sidebar")).toHaveCount(0);
     };
     await exact();await expect.poll(()=>ownReads).toBeGreaterThan(0);
     const timeOrigin=await page.evaluate(()=>performance.timeOrigin);
     const samples=[];
     for(const [stage,width] of [["600",600],["840",840],["1200",1200],["collapse",600]] as const){
      await page.setViewportSize({width,height:844});
      await exact();
      const bounds=await pane.evaluate(el=>{
       const main=el.closest("#school-content")!,root=el.getBoundingClientRect(),chrome=main.getBoundingClientRect();
       const rect=(r:DOMRect)=>[r.left,r.top,r.right,r.bottom];
       return {root:rect(root),chrome:rect(chrome),available:main.clientWidth,
        paneOverflow:el.scrollWidth-el.clientWidth,mainOverflow:main.scrollWidth-main.clientWidth,
        documentOverflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,viewport:innerWidth};
      });
      const d=(await detail.boundingBox())!;
      expect(bounds.viewport).toBe(width);
      expect(bounds.documentOverflow).toBeLessThanOrEqual(1);
      expect(bounds.mainOverflow).toBeLessThanOrEqual(1);
      expect(bounds.paneOverflow).toBeLessThanOrEqual(1);
      const readingBudgetWidth=owner==="invoice"?bounds.root[2]-bounds.root[0]:null;
      if(readingBudgetWidth!==null)expect.soft(readingBudgetWidth,`D15 Guardian invoice reading cap ${locale}/${stage}`).toBeLessThanOrEqual(760);
      expect(bounds.root[0]).toBeGreaterThanOrEqual(Math.max(0,bounds.chrome[0])-1);
      expect(bounds.root[2]).toBeLessThanOrEqual(Math.min(width,bounds.chrome[2])+1);
      expect(d.x).toBeGreaterThanOrEqual(bounds.root[0]-1);
      expect(d.x+d.width).toBeLessThanOrEqual(bounds.root[2]+1);
      expect(await page.evaluate(()=>performance.timeOrigin)).toBe(timeOrigin);
      const path=dir+"/adaptive-browse-"+profile+"-"+owner+"-"+locale+"-"+stage+".png";
      const png=await page.screenshot({animations:"disabled"});
      await writeFile(path,png);screenshots.push({path,sha256:createHash("sha256").update(png).digest("hex")});
      samples.push({stage,width,...bounds,readingBudgetWidth,detail:[d.x,d.y,d.x+d.width,d.y+d.height]});
     }
     expect(writes).toBe(0);
     if(owner==="directory")expect(await readContact()).toEqual(contactBefore);
     else expect(await readInvoice()).toEqual(invoiceBefore);
     observations.push({owner,locale,samples,ownReads,mutations:writes,selectedRecordRetained:true,authorityUnchanged:true});
    }finally{await ctx.close();}
   }
  }
  await writeFile(manifests+"/adaptive-browse-"+profile+".json",JSON.stringify({
    candidate:process.env.GITHUB_SHA??null,caseId:"UI-T03-07",owners:["WF-051","WF-037"],profile,
    fixture:"signed-assigned-contact-and-real-guardian-invoice",observations,screenshots
  }));
 }finally{await school.close();}
});
