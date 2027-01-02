import {test} from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {readFileSync,mkdirSync} from "node:fs";
import {chromium} from "@playwright/test";
const require=createRequire(import.meta.url);
const {build}=createRequire(require.resolve("tsx/package.json"))("esbuild");
const web=resolve(import.meta.dirname,"../apps/web");
const id="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222";
const invoice=(uuid:string,studentName:string,balanceMinor:number)=>({
  id:uuid,invoiceNumber:uuid===id?"MA-0101":"MA-0102",studentId:uuid,studentNumber:uuid===id?"101":"102",
  studentName,payerName:"QA Familie",period:"2027-01",kind:"monthly",dueDate:"2027-01-25",currency:"EUR",
  totalMinor:balanceMinor,allocatedMinor:0,balanceMinor,state:"unpaid",issuedAt:"2027-01-01T10:00:00Z",cancelledAt:null,revision:1,
  lines:[{titleAr:"رسوم",titleDe:"Monatsbeitrag",amountMinor:balanceMinor}],paymentInstructions:null,issueInstructions:null,receiptIds:[],canInquire:false
});
const bundle=(await build({
  stdin:{contents:`
    import React from 'react';
    import {createRoot} from 'react-dom/client';
    import {AccountScope} from "./src/ui/AccountScope";
    import {RecordPayment} from "./src/features/finance/RecordPayment";
    const p=new URLSearchParams(location.search);
    const locale=p.get("locale")==="ar"?"ar":"de";
    createRoot(document.getElementById("root")).render(<AccountScope actor={{accountId:"33333333-3333-4333-8333-333333333333",sessionId:"44444444-4444-4444-8444-444444444444",persona:"admin"}} locale={locale}>
      <main className="school-shell" data-platform="ios"><section className="school-content"><RecordPayment locale={locale} invoice="${id}" advanced/></section></main>
    </AccountScope>);
  `,loader:"tsx",resolveDir:web,sourcefile:"receipt-exact-fixture.tsx"},
  bundle:true,write:false,outdir:"receipt-fixture",jsx:"automatic",platform:"browser",loader:{".css":"local-css"},
  plugins:[{name:"fixture-navigation",setup(build:any){
    build.onResolve({filter:/^next\/(navigation|link)$/},(a:any)=>({path:a.path,namespace:"fixture-next"}));
    build.onLoad({filter:/.*/,namespace:"fixture-next"},(a:any)=>({resolveDir:web,loader:"tsx",contents:a.path.endsWith("navigation")?`
      export const useRouter=()=>({push:(url)=>location.assign(url),replace:(url)=>location.replace(url),back:()=>history.back(),refresh:()=>location.reload()});
      export const useSearchParams=()=>new URLSearchParams(location.search);
      export const usePathname=()=>location.pathname;
      export const notFound=()=>{throw Error("not found")};
      export const redirect=(url)=>location.assign(url);
    `:`import React from "react";export default React.forwardRef(({href,children,onNavigate,...props},ref)=><a {...props} href={href} ref={ref}>{children}</a>);`}));
  }}]
})).outputFiles!;
const css=readFileSync(resolve(web,"src/app/school.css"),"utf8").replace(/@import "[^"]+";/g,"")+"\n"+readFileSync(resolve(web,"src/app/native-polish.css"),"utf8")+"\n"+bundle.find((f:any)=>f.path.endsWith(".css"))!.text;
const js=bundle.find((f:any)=>f.path.endsWith(".js"))!.text;
test("rendered exact payment: mismatches cannot post; exact multi-invoice review is enabled in both locales and themes",async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,args:["--no-sandbox","--disable-gpu"]});
 const evidence=process.env.MADRASTY_RECEIPT_EVIDENCE;
 if(evidence)mkdirSync(evidence,{recursive:true});
 try {
  for(const [width,locale,theme] of [320,390,1280].flatMap(width=>["de","ar"].flatMap(locale=>["light","dark"].map(theme=>[width,locale,theme] as const)))){
   const page=await browser.newPage({viewport:{width,height:900}});
   const posts:string[]=[];
   const errors:string[]=[];page.on("pageerror",error=>errors.push(String(error)));
   await page.route("http://localhost:43991/**",async route=>{
     const url=new URL(route.request().url()),path=url.pathname,method=route.request().method();
     if(method!=="GET"){posts.push(method);await route.fulfill({status:403,body:"no fixture writes"});return;}
     if(path==="/fixture"){await route.fulfill({contentType:"text/html",body:`<!doctype html><html lang="${locale}" dir="${locale==="ar"?"rtl":"ltr"}" data-theme="${theme}"><body><div id="root"></div></body></html>`});return;}
     const data=path.endsWith("receipt-options")?{schoolDate:"2027-01-02",currency:"EUR",cashEnabled:true}:
        path.endsWith(id)?invoice(id,"QA Kind Eins",3200):path==="/api/v1/finance/invoices"?[invoice(other,"QA Kind Zwei",1800)]:null;
     await route.fulfill({status:data?200:404,contentType:"application/json",body:JSON.stringify({data})});
   });
   await page.goto("http://localhost:43991/fixture?locale="+locale);
   await page.addStyleTag({content:css});
   await page.evaluate(()=>{(window as any).process={env:{NODE_ENV:"production"}};});
   await page.addScriptTag({content:js});
   const form=page.locator("form").first();
   const amount=form.locator('input[inputmode="decimal"]').first();
   await amount.waitFor();
   const review=page.getByRole("button",{name:locale==="ar"?"مراجعة":"Prüfen",exact:true});
   const checked=form.locator('input[type="checkbox"]');
   await checked.check();
   assert.equal(await amount.inputValue(),"32.00");
   assert.equal(await review.isEnabled(),true);
   await amount.fill("31.00");
   assert.equal(await review.isEnabled(),false);
   await amount.fill("33.00");
   assert.equal(await review.isEnabled(),false);
   assert.equal(await page.getByRole("alert").filter({hasText:locale==="ar"?"يجب توزيع كامل المبلغ":"Der gesamte erhaltene Betrag"}).count(),1);
   if(evidence)await page.screenshot({path:resolve(evidence,`${width}-${locale}-${theme}-mismatch.png`),fullPage:true});
   await amount.fill("50.00");
   await page.getByRole("button",{name:locale==="ar"?"+ اختيار فاتورة":"+ Rechnung auswählen",exact:true}).click();
   await page.getByRole("button",{name:locale==="ar"?"اختيار الفاتورة":"Rechnung auswählen",exact:true}).click();
   assert.equal(await amount.inputValue(),"50.00");
   assert.equal(await review.isEnabled(),true);
   await review.click();
   assert.equal(await page.getByRole("button",{name:locale==="ar"?"تأكيد":"Bestätigen",exact:true}).count(),1);
   assert.deepEqual(posts,[]);assert.deepEqual(errors,[]);
   if(evidence)await page.screenshot({path:resolve(evidence,`${width}-${locale}-${theme}-exact-review.png`),fullPage:true});
   await page.close();
  }
 } finally {await browser.close();}
});
