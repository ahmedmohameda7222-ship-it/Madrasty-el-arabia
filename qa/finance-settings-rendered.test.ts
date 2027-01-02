import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync,mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";
const repo=resolve(import.meta.dirname,".."),web=resolve(repo,"apps/web");
const require=createRequire(import.meta.url);
const {build}=createRequire(require.resolve("tsx/package.json"))("esbuild");
const outputs=(await build({
 stdin:{contents:`
 import React from "react";import {createRoot} from "react-dom/client";
 import {AccountScope} from "./src/ui/AccountScope";
 import {ScreenModeProvider} from "./src/ui/ScreenMode";
 import {FeeSettings,FeeSettingsHeading} from "./src/features/finance/FeeSettings";
 import {BankSettings} from "./src/features/finance/BankSettings";
 const locale=document.documentElement.lang==="ar"?"ar":"de";
 const actor={accountId:"synthetic-admin",sessionId:"synthetic-session",persona:"admin" as const};
 createRoot(document.getElementById("root")!).render(<AccountScope actor={actor} locale={locale}><ScreenModeProvider mode="browse"><main className="school-shell" data-platform="android"><section className="school-content" id="school-content">{location.pathname==="/bank"?<BankSettings locale={locale}/>:<><FeeSettingsHeading locale={locale} bank={true}/><FeeSettings locale={locale}/></>}</section></main></ScreenModeProvider></AccountScope>);
 `,loader:"tsx",sourcefile:"fixture.tsx",resolveDir:web},
 bundle:true,define:{"process.env":"{}"},write:false,jsx:"automatic",platform:"browser",outdir:"out",tsconfig:resolve(web,"tsconfig.json"),loader:{".module.css":"local-css"},
 plugins:[{name:"fixture-router-adapter",setup(b:any){
   b.onResolve({filter:/^next\/(navigation|link)$/},(a:any)=>({path:a.path,namespace:"fixture-router"}));
   b.onLoad({filter:/.*/,namespace:"fixture-router"},(a:any)=>({loader:"tsx",resolveDir:web,contents:a.path==="next/link"?
     'import React from "react"; export default function Link(props:any){return <a {...props}/>;}':
     'export const useRouter=()=>({back:()=>history.back(),push:()=>{},replace:()=>{},refresh:()=>{},prefetch:()=>{}});export const usePathname=()=>location.pathname;export const useSearchParams=()=>new URLSearchParams(location.search);'}));
 }}]
})).outputFiles;
const js=outputs.find((x:any)=>x.path.endsWith(".js")).text;
const moduleCss=outputs.find((x:any)=>x.path.endsWith(".css")).text;
const css=readFileSync(resolve(web,"src/app/school.css"),"utf8").replace(/@import "([^"]+)";/g,(_,name)=>{
 const path=resolve(web,"node_modules",name);return readFileSync(path,"utf8").replace(/url\(\.\/files\/([^)]*)\)/g,(_,file)=>"url(data:font/woff2;base64,"+readFileSync(resolve(path,"../files",file),"base64")+")");
})+"\n"+readFileSync(resolve(web,"src/app/native-polish.css"),"utf8")+moduleCss;
const tariff={id:"11111111-1111-4111-8111-111111111111",currency:"EUR",effectiveFromMonth:"2027-01",dueDay:10,lines:[{titleDe:"Monatsbeitrag",titleAr:"اشتراك شهري",amountMinor:4000}],createdAt:"2026-12-01T10:00:00Z"};
const schedule={enabled:false,startMonth:"2027-02",revision:1,issueDay:1,issueTime:"06:00",schoolMonth:"2027-01",missingPayers:0,payerIssues:[],timezone:"Europe/Berlin",nextIssueAt:null,currentIssueAt:null,dueDay:10};
test("synthetic fee and bank settings mount real components, compact browse/editor and no mutations",async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,args:["--no-sandbox","--disable-gpu"]});
 const artifacts=process.env.QA_SETTINGS_SCREENSHOTS; if(artifacts)mkdirSync(artifacts,{recursive:true});
 try {
 for(const width of [320,390,1280])for(const locale of ["de","ar"])for(const theme of ["light","dark"]){
  const page=await browser.newPage({viewport:{width,height:900}});let mutations=0,unexpected=0;page.on("pageerror",error=>console.error(error));
  await page.route("https://fixture.invalid/**",async route=>{
   const url=new URL(route.request().url()),path=url.pathname;
   if(route.request().method()!=="GET"){mutations++;await route.abort();return;}
   if(path==="/"||path==="/bank"){await route.fulfill({contentType:"text/html",body:`<!doctype html><html lang="${locale}" dir="${locale==="ar"?"rtl":"ltr"}" data-theme="${theme}"><body><div id="root"></div></body></html>`});return;}
   const data:Record<string,unknown>={
    "/api/v1/finance/billing-options":{schoolMonth:"2027-01",period:"2027-01",currency:"EUR",dueDay:10,bankReady:true,classes:[],currentTariff:tariff,nextTariff:null,latestTariff:tariff},
    "/api/v1/finance/automatic-billing":schedule,
    "/api/v1/finance/bank":{revision:1,active:{versionId:tariff.id,beneficiary:"Synthetic School Treasury",iban:"DE89370400440532013000",effectiveAt:tariff.createdAt}},
    "/api/v1/finance/receipt-options":{schoolDate:"2027-01-02",currency:"EUR",cashEnabled:true},
   };
   if(!(path in data)){unexpected++;await route.abort();return;}
   await route.fulfill({json:{data:data[path]}});
  });
  async function mount(path:string){await page.goto("https://fixture.invalid"+path);await page.addStyleTag({content:css});await page.addScriptTag({content:js});}
  const record=async(tag:string)=>{assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),tag);if(artifacts)await page.screenshot({path:`${artifacts}/${width}-${locale}-${theme}-${tag}.png`,fullPage:true});};
  await mount("/");
  await page.locator("[data-fee-tariff-summary]").waitFor();await page.locator("[data-automatic-billing-summary]").waitFor();
  assert.equal(await page.locator("[data-billing-enabled]").getAttribute("data-billing-enabled"),"false");
  assert.equal(await page.locator("form").count(),0);
  await record("fee-browse");
  await page.locator("#fee-tariff-edit").click();await page.locator("form").waitFor();
  assert.equal(await page.locator('input[type="month"]').inputValue(),"2027-02");await record("fee-edit");
  await page.getByRole("button",{name:locale==="ar"?"رجوع":"Zurück",exact:true}).click();
  await page.locator("#automatic-billing-edit").click();await page.locator('input[type="month"]').waitFor();await record("billing-edit");
  await mount("/bank");
  await page.getByText("Synthetic School Treasury",{exact:true}).waitFor();
  assert.equal(await page.locator("#bank-beneficiary").count(),0);
  await page.getByText(locale==="ar"?"نقدًا":"Barzahlung",{exact:true}).waitFor();await record("bank-browse");
  await page.getByRole("button",{name:locale==="ar"?"تعديل":"Bearbeiten",exact:true}).click();
  assert.equal(await page.locator("#bank-beneficiary").inputValue(),"Synthetic School Treasury");await record("bank-edit");
  assert.equal(mutations,0); assert.equal(unexpected,0); await page.close();
 }
 }finally{await browser.close();}
});
