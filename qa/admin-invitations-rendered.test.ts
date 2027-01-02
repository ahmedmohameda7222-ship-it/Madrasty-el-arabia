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
 import {StudentsDirectoryWorkspace} from "./src/features/school/Families";
 const locale=document.documentElement.lang==="ar"?"ar":"de";
 const actor={accountId:"synthetic-admin",sessionId:"synthetic-session",persona:"admin" as const};
 createRoot(document.getElementById("root")!).render(<AccountScope actor={actor} locale={locale}><ScreenModeProvider mode="browse"><main className="school-shell" data-platform="android"><section className="school-content" id="school-content"><StudentsDirectoryWorkspace locale={locale} access={{financeIssue:true,financeRead:true,oversight:true,stops:true}}/></section></main></ScreenModeProvider></AccountScope>);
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
const moduleCss=outputs.find((x:any)=>x.path.endsWith(".css"))?.text??"";
const css=readFileSync(resolve(web,"src/app/school.css"),"utf8").replace(/@import "([^"]+)";/g,(_,name)=>{
 const path=resolve(web,"node_modules",name);return readFileSync(path,"utf8").replace(/url\(\.\/files\/([^)]*)\)/g,(_,file)=>"url(data:font/woff2;base64,"+readFileSync(resolve(path,"../files",file),"base64")+")");
})+"\n"+readFileSync(resolve(web,"src/app/native-polish.css"),"utf8")+moduleCss;

const guardianId="11111111-1111-4111-8111-111111111111",studentId="22222222-2222-4222-8222-222222222222",inviteId="33333333-3333-4333-8333-333333333333";
const guardian={id:guardianId,displayName:"Synthetic Guardian",contactEmail:"parent@example.invalid",contactPhone:null,correspondenceLocale:"de",linkedAccount:false,revision:1,invitationEligible:true,birthDate:null,emergencyAddress:null,familyGroups:[],links:[{id:"44444444-4444-4444-8444-444444444444",guardianId,studentId,state:"approved",studentName:"Synthetic Child",studentNumber:"MA-000001",reason:"Synthetic",revision:1,relationship:"mother"}]};
const invite={id:inviteId,recipientId:guardianId,batchId:null,generation:1,kind:"guardian",locale:"de",delivery:"bounced",validity:"pending",email:"parent@example.invalid",expiresAt:"2027-01-03T00:00:00Z",revision:2};
test("real directory contains no standalone invitation queue; authorized exact profile has real recovery controls",async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,args:["--no-sandbox","--disable-gpu"]});
 const artifacts=process.env.QA_INVITE_SCREENSHOTS;if(artifacts)mkdirSync(artifacts,{recursive:true});
 try{for(const width of [320,390,1280])for(const locale of ["de","ar"])for(const theme of ["light","dark"]){
  const page=await browser.newPage({viewport:{width,height:900}});let mutations=0,unexpected=0;const paths:string[]=[];
  page.on("pageerror",e=>console.error(e));await page.route("https://fixture.invalid/**",async route=>{
   const u=new URL(route.request().url()),path=u.pathname;
   if(route.request().method()!=="GET"){mutations++;await route.abort();return;}
   if(path==="/students"){await route.fulfill({contentType:"text/html",body:`<!doctype html><html lang="${locale}" dir="${locale==="ar"?"rtl":"ltr"}" data-theme="${theme}"><body><div id="root"></div></body></html>`});return;}
   paths.push(path);const data:Record<string,unknown>={"/api/v1/school/classes":[],"/api/v1/school/years":[],"/api/v1/school/students":[],["/api/v1/school/guardians/"+guardianId]:guardian,["/api/v1/school/guardians/"+guardianId+"/invitations"]:[invite]};
   if(!(path in data)){unexpected++;await route.abort();return;}await route.fulfill({json:{data:data[path]}});
  });
  async function mount(query=""){await page.goto("https://fixture.invalid/students"+query);await page.addStyleTag({content:css});await page.addScriptTag({content:js});}
  const save=async(name:string)=>{if(artifacts)await page.screenshot({path:resolve(artifacts,`${width}-${locale}-${theme}-${name}.png`),fullPage:true});};
  await mount("?batchId=33333333-3333-4333-8333-333333333333");await page.locator("[data-admin-directory=true]").waitFor();await page.waitForTimeout(300);
  assert.equal(await page.locator(".family-inline-invitations").count(),0);assert.equal(paths.some(p=>p.includes("/invitations")),false);await save("directory");
  await mount("?guardian="+guardianId);const panel=page.locator(".family-guardian-invitation");await panel.waitFor();await panel.getByText(locale==="de"?"Einladung konnte nicht zugestellt werden":"تعذّر تسليم الدعوة",{exact:true}).waitFor();
  await save("profile-bounced");await panel.getByRole("button",{name:locale==="de"?"Einladung neu ausstellen":"إعادة إصدار الدعوة"}).click();await panel.getByLabel(locale==="de"?"Korrigierte E-Mail (optional)":"تصحيح البريد (اختياري)").waitFor();await save("profile-reissue");
  assert.equal(mutations,0);assert.equal(unexpected,0,JSON.stringify(paths));assert.ok(paths.filter(p=>p.includes("invitations")).every(p=>p==="/api/v1/school/guardians/"+guardianId+"/invitations"));await page.close();
 }}finally{await browser.close();}
});
