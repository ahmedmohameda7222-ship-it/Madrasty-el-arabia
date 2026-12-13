import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import {expect,test} from "@playwright/test";
import {invoiceBatch,invoiceDetail,invoicePreview,payerProfile} from "../../packages/contracts/src/finance/invoices";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";
import {browserOptionsFor} from "../support/editor-platform";
import {fixtureEmail,localOrigin,performanceProduction} from "../support/target";

const adapter=process.env.QA_V3_GUARDIAN_INVOICE_TYPOGRAPHY_ADAPTER??"android";
const line={titleDe:"Zusätzlicher Beitrag für den Schulweg und gemeinsame schulische Aktivitäten",
  titleAr:"رُسُومٌ إِضَافِيَّةٌ لِرِحْلَةِ المَدْرَسَةِ وَالأَنْشِطَةِ التَّعْلِيمِيَّةِ المُشْتَرَكَةِ",amountMinor:1234};
const naturalCompound="Schulweg";
const clean=(value:string)=>value.replace(/[\u061c\u200e\u200f\u2066-\u2069]/g,"").replace(/\s+/gu," ").trim();

test("UI-T12-11 signed Guardian invoice wraps exact bilingual fee line and preserves its authoritative amount",async({browser,browserName})=>{
  test.setTimeout(155_000);
  expect(browserName).toBe(adapter==="ios"?"webkit":"chromium");
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin={token:await school.bearer("admin","admin"),persona:"admin" as const};
    await setUpCalendar(school,admin.token);
    await school.seedFinanceGuardians();
    const payer={token:await school.bearer("guardian-finance-payer","guardian"),persona:"guardian" as const};
    const identity=(await fixtureApi(school,"/account/profile",payer)).payload.data;
    const read=async(path:string)=>(await fixtureApi(school,path,admin)).payload.data;
    const write=async(path:string,body:object,method:"POST"|"PUT"="POST")=>(await fixtureApi(school,path,
      {...admin,method,key:randomUUID(),body,status:[200,201]})).payload.data;
    const guardians=(await read("/school/guardians?query="+encodeURIComponent(identity.displayName))).filter(
      (guardian:{contactEmail:string;linkedAccount:boolean})=>guardian.contactEmail===fixtureEmail(school.run,"guardian-finance-payer")&&guardian.linkedAccount);
    expect(guardians).toHaveLength(1);
    const guardian=guardians[0];
    const family=await write("/school/families",{displayName:"QA Finance Text Family",situation:"separated",
      guardians:[{existingId:guardian.id,displayName:guardian.displayName,contactEmail:null,contactPhone:null,correspondenceLocale:"de"}],
      children:[{displayName:"QA Finance Text Pupil",classId:null,guardianLinks:[{guardianIndex:0,relationship:"mother",approved:true}]}]});
    const student=family.children[0].id,period=schoolClock.month;
    const payerPath="/finance/children/"+student+"/payer";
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
    const readOwnInvoice=async()=>invoiceDetail.parse((await fixtureApi(school,invoicePath,payer)).payload.data);
    const baseline=await readOwnInvoice();
    expect(baseline).toMatchObject({id:invoice,studentId:student,lines:[line],currency:"EUR",state:"unpaid",
      totalMinor:line.amountMinor,balanceMinor:line.amountMinor,allocatedMinor:0,receiptIds:[]});
    const observations=[];
    await mkdir("qa-artifacts/ui-after",{recursive:true});
    for(const locale of ["de","ar"] as const){
      const ctx=await browser.newContext({...browserOptionsFor(adapter),baseURL:localOrigin,ignoreHTTPSErrors:performanceProduction,
        serviceWorkers:"block",viewport:{width:320,height:844},locale:locale==="de"?"de-DE":"ar-EG"});
      let writes=0,ownReads=0;
      try{
        await ctx.addCookies([{name:performanceProduction?"__Host-madrasty-session":"madrasty-session",value:payer.token,
          url:localOrigin,httpOnly:true,secure:performanceProduction,sameSite:"Lax"},{name:"madrasty-ui-locale",value:locale,url:localOrigin}]);
        await ctx.route(u=>u.origin===localOrigin&&u.pathname.startsWith("/api/v1/"),async route=>{
          if(["GET","HEAD","OPTIONS"].includes(route.request().method()))return route.continue();
          writes++;await route.abort();
        });
        const page=await ctx.newPage();
        page.on("response",response=>{
          const u=new URL(response.url());
          if(u.origin===localOrigin&&u.pathname==="/api/v1"+invoicePath&&response.status()===200&&response.request().method()==="GET")ownReads++;
        });
        await page.goto("/"+locale+"/school/more/invoices?invoice="+invoice,{waitUntil:"domcontentloaded"});
        await expect(page.locator("html")).toHaveAttribute("dir",locale==="ar"?"rtl":"ltr");
        await expect(page.locator(".school-shell")).toHaveAttribute("data-platform",adapter);
        await expect(page.locator(".school-shell")).toHaveAttribute("data-persona","guardian");
        const fee=locale==="ar"?line.titleAr:line.titleDe;
        const row=page.locator('[data-invoice-section="positions"] dl > div')
          .filter({has:page.locator("dt > bdi").filter({hasText:fee})});
        await expect(row).toHaveCount(1,{timeout:30_000});
        await expect(row.locator("dt > bdi")).toHaveText(fee);
        const expectedAmount=new Intl.NumberFormat(locale==="ar"?"ar-EG":"de-DE",{style:"currency",currency:baseline.currency}).format(line.amountMinor/100);
        expect(clean(await row.locator("dd > bdi").textContent()??"")).toBe(clean(expectedAmount));
        await expect(row.locator("dd > bdi")).toHaveAttribute("dir","ltr");
        await expect(page.locator('[data-invoice-section="information"]').getByText(baseline.invoiceNumber,{exact:true})).toHaveCount(1);
        let base:{titleFont:number;amountFont:number}|undefined;
        for(const scale of [100,200] as const){
          await page.evaluate(value=>{document.documentElement.style.fontSize=value+"%";},scale);
          await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
          const label=locale+" "+scale+"%";
          await row.screenshot({path:"qa-artifacts/ui-after/guardian-invoice-rendered-type-"+adapter+"-"+locale+"-"+scale+".png",animations:"disabled"});
          const rendered=await row.evaluate((owner,{compound,ar})=>{
            const title=owner.querySelector("dt > bdi")!, amount=owner.querySelector("dd > bdi")!;
            const t=title.firstChild!,a=amount.firstChild!;
            const name=t.textContent??"",money=a.textContent??"",range=document.createRange();
            if(t.nodeType!==3||a.nodeType!==3)throw Error("actual mounted complete text leaves required");
            function ink(leaf:Node,start=0,end=leaf.textContent?.length??0){
              range.setStart(leaf,start);range.setEnd(leaf,end);
              return Array.from(range.getClientRects()).filter(r=>r.width>0&&r.height>0);
            }
            const c=owner.getBoundingClientRect(),tb=title.parentElement!.getBoundingClientRect(),ab=amount.parentElement!.getBoundingClientRect();
            const tR=ink(t),aR=ink(a),lineCount=(rs:DOMRect[])=>new Set(rs.map(r=>Math.round(r.top))).size;
            const tx=getComputedStyle(title),ax=getComputedStyle(amount);
            const contains=(r:DOMRect,b:DOMRect)=>r.left>=Math.max(c.left,b.left,0)-1&&r.right<=Math.min(c.right,b.right,innerWidth)+1
              &&r.top>=b.top-1&&r.bottom<=b.bottom+1;
            const disjoint=(x:DOMRect,y:DOMRect)=>x.right<=y.left+1||y.right<=x.left+1||x.bottom<=y.top+1||y.bottom<=x.top+1;
            const i=name.indexOf(compound),word=i<0?[]:ink(t,i,i+compound.length);
            const words=Array.from(name.matchAll(/\S+/gu)).map(match=>ink(t,match.index!,match.index!+match[0].length));
            const canvas=document.createElement("canvas").getContext("2d")!;
            canvas.font=tx.fontWeight+" "+tx.fontSize+" "+tx.fontFamily;
            return {root:parseFloat(getComputedStyle(document.documentElement).fontSize),titleFont:parseFloat(tx.fontSize),
              titleLine:parseFloat(tx.lineHeight),amountFont:parseFloat(ax.fontSize),amountLine:parseFloat(ax.lineHeight),
              titleLines:lineCount(tR),compoundLines:lineCount(word),amountLines:lineCount(aR),
              availableTitle:tb.width,compoundWidth:canvas.measureText(compound).width,actualMarks:(name.match(/\p{M}/gu)??[]).length,
              exactAmountGlyphs:[...money].filter(ch=>/\p{Number}/u.test(ch)).length,
              arabicFamily:ar&&tx.fontFamily.includes("IBM Plex Sans Arabic"),
              arabicFaceLoaded:ar&&Array.from(document.fonts).some(face=>face.family.includes("IBM Plex Sans Arabic")&&face.status==="loaded"),
              fits:tR.length>0&&aR.length>0&&tR.every(r=>contains(r,tb))&&aR.every(r=>contains(r,ab))&&
                words.every(rs=>rs.length>0&&rs.every(r=>contains(r,tb)))&&tR.every(r=>aR.every(q=>disjoint(r,q))),
              noGlobalOverflow:document.documentElement.scrollWidth<=innerWidth+1};
          },{compound:naturalCompound,ar:locale==="ar"});
          const evidence=label+" "+JSON.stringify(rendered);
          expect.soft(rendered.root,evidence).toBe(scale===100?16:32);
          expect.soft(rendered.titleFont,evidence).toBeGreaterThanOrEqual(12*scale/100);
          expect.soft(rendered.titleLine,evidence).toBeGreaterThanOrEqual(16*scale/100);
          expect.soft(rendered.amountFont,evidence).toBeGreaterThanOrEqual(12*scale/100);
          expect.soft(rendered.amountLine,evidence).toBeGreaterThanOrEqual(16*scale/100);
          expect.soft(rendered.titleLines,evidence).toBeGreaterThan(1);
          expect.soft(rendered.amountLines,evidence).toBe(1);
          expect.soft(rendered.exactAmountGlyphs,evidence).toBe(4);
          expect.soft(rendered.fits&&rendered.noGlobalOverflow,evidence).toBe(true);
          if(scale===100)base=rendered;
          else{
            expect.soft(rendered.titleFont,evidence).toBeGreaterThanOrEqual(base!.titleFont*2-.25);
            expect.soft(rendered.amountFont,evidence).toBeGreaterThanOrEqual(base!.amountFont*2-.25);
          }
          if(locale==="de"){
            expect.soft(rendered.compoundWidth,evidence).toBeLessThan(rendered.availableTitle);
            expect.soft(rendered.compoundLines,evidence).toBe(1);
          }else{
            expect.soft(rendered.actualMarks,evidence).toBeGreaterThan(12);
            expect.soft(rendered.titleLine/rendered.titleFont,evidence).toBeGreaterThanOrEqual(1.5);
            expect.soft(rendered.arabicFamily&&rendered.arabicFaceLoaded,evidence).toBe(true);
          }
          observations.push({locale,scale,...rendered});
        }
        expect(ownReads).toBeGreaterThan(0);
        expect(writes).toBe(0);
        expect(await readOwnInvoice()).toEqual(baseline);
      }finally{await ctx.close();}
    }
    await mkdir("qa-artifacts/ui-manifests",{recursive:true});
    await writeFile("qa-artifacts/ui-manifests/guardian-invoice-rendered-type-"+adapter+".json",JSON.stringify({
      caseId:"UI-T12-11",owner:"WF-037",profile:adapter,width:320,fixture:"signed-synthetic-guardian-real-invoice-position",observations,
    }));
  }finally{await school.close();}
});
