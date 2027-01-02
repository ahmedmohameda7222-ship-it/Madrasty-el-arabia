import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,mkdirSync} from "node:fs";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {chromium} from "@playwright/test";
const repo=resolve(import.meta.dirname,".."),web=resolve(repo,"apps/web");
const require=createRequire(import.meta.url),{build}=createRequire(require.resolve("tsx/package.json"))("esbuild");
const outputs=(await build({stdin:{contents:`
 import React from "react";import {createRoot} from "react-dom/client";
 import {AccountScope} from "./src/ui/AccountScope";import {ScreenModeProvider} from "./src/ui/ScreenMode";
 import {CommunicationHub} from "./src/features/comms/CommunicationHub";
 import {ContactDirectory} from "./src/features/identity/ContactDirectory";
 const locale=document.documentElement.lang==="ar"?"ar":"de";
 const persona=new URLSearchParams(location.search).get("persona")||"guardian";
 const actor={accountId:"synthetic-user",sessionId:"synthetic-session",persona:persona as any};
 createRoot(document.getElementById("root")!).render(<AccountScope actor={actor} locale={locale}><ScreenModeProvider mode="browse"><main className="school-shell" data-platform="android" data-persona={persona}><section className="school-content" id="school-content">{location.pathname==="/directory"?<ContactDirectory locale={locale}/>:<CommunicationHub locale={locale}/>}</section></main></ScreenModeProvider></AccountScope>);
 `,loader:"tsx",sourcefile:"fixture.tsx",resolveDir:web},bundle:true,define:{"process.env":"{}"},write:false,jsx:"automatic",platform:"browser",outdir:"out",tsconfig:resolve(web,"tsconfig.json"),loader:{".module.css":"local-css"},
 plugins:[{name:"fixture-router-adapter",setup(b:any){
   b.onResolve({filter:/^next\/(navigation|link)$/},(a:any)=>({path:a.path,namespace:"fixture-router"}));
   b.onLoad({filter:/.*/,namespace:"fixture-router"},(a:any)=>({loader:"tsx",resolveDir:web,contents:a.path==="next/link"?
     'import React from "react"; export const useLinkStatus=()=>({pending:false});export default function Link(props:any){return <a {...props}/>;}':
     'import {useSyncExternalStore} from "react";const sub=(fn)=>{window.addEventListener("fixture-navigation",fn);return ()=>window.removeEventListener("fixture-navigation",fn)};const orig=window.history.replaceState.bind(window.history);window.history.replaceState=(...args)=>{orig(...args);window.dispatchEvent(new Event("fixture-navigation"));};export const useRouter=()=>({back:()=>history.back(),push:()=>{},replace:()=>{},refresh:()=>{},prefetch:()=>{}});export const usePathname=()=>location.pathname;export const useSearchParams=()=>new URLSearchParams(useSyncExternalStore(sub,()=>location.search));'}));
 }}]})).outputFiles;
const js=outputs.find((x:any)=>x.path.endsWith(".js")).text;
const moduleCss=outputs.find((x:any)=>x.path.endsWith(".css")).text;
const css=readFileSync(resolve(web,"src/app/school.css"),"utf8").replace(/@import "([^"]+)";/g,(_,name)=>{
 const path=resolve(web,"node_modules",name);return readFileSync(path,"utf8").replace(/url\(\.\/files\/([^)]*)\)/g,(_,file)=>"url(data:font/woff2;base64,"+readFileSync(resolve(path,"../files",file),"base64")+")");
})+"\n"+readFileSync(resolve(web,"src/app/native-polish.css"),"utf8")+moduleCss;

const ids=["11111111-1111-4111-8111-111111111111","22222222-2222-4222-8222-222222222222","33333333-3333-4333-8333-333333333333","44444444-4444-4444-8444-444444444444"];
const stamp="2027-01-02T10:00:00Z";
const people=["Other Guardian","Own Teacher","School Admin","Unrelated Teacher"].map((displayName,i)=>({id:ids[i],displayName,role:["guardian","teacher","admin","teacher"][i],titleAr:["ولي أمر","مدرس","إدارة المدرسة","مدرس"][i],titleDe:["Eltern","Lehrkraft","Schulverwaltung","Lehrkraft"][i],workEmail:null,workPhone:null,contexts:i===1?[{id:ids[1],nameAr:"الصف الأول",nameDe:"Klasse 1"}]:[],target:{kind:"person",id:ids[i]}}));
const office={id:"student_affairs",displayName:null,role:"office",titleAr:"إدارة المدرسة",titleDe:"Schulverwaltung",workEmail:null,workPhone:null,contexts:[],target:{kind:"office",id:"student_affairs"}};
const thread={id:ids[0],kind:"direct",contactName:"Own Teacher",inbox:null,caseId:null,caseStatus:null,caseRevision:null,createdAt:stamp,canReply:true,canManageCase:false,activityAt:stamp,lastMessageAt:stamp,latestPreview:"Synthetic message",latestSource:"human",unread:2,archived:false,pinned:false,muted:false,readThroughSeq:"0",lastSequence:"2"};
const prior={...thread,id:ids[3],contactName:"School Admin",archived:true,unread:1,latestPreview:"Historic conversation"};
test("Parent Kontakt includes archived history in one compact list, no archive actions, only authorized own teachers/admin",async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,args:["--no-sandbox","--disable-gpu"]});
 const artifacts=process.env.QA_PARENT_KONTAKT_SCREENSHOTS;if(artifacts)mkdirSync(artifacts,{recursive:true});try{
 for(const width of [320,390,1280])for(const locale of ["de","ar"])for(const theme of ["light","dark"]){
  const page=await browser.newPage({viewport:{width,height:900}});let mutations:unknown[]=[],reads:string[]=[];page.on("pageerror",error=>console.error(error));
  await page.route("https://fixture.invalid/**",async route=>{
   const request=route.request(),url=new URL(request.url()),path=url.pathname;
   if(path==="/"||path==="/directory"){await route.fulfill({contentType:"text/html",body:`<!doctype html><html lang="${locale}" dir="${locale==="ar"?"rtl":"ltr"}" data-theme="${theme}"><body><div id="root"></div></body></html>`});return;}
   if(request.method()!=="GET"){
    mutations.push(request.postDataJSON());
    if(request.method()==="POST"&&path==="/api/v1/threads"){await route.fulfill({json:{data:{threadId:ids[3],kind:"office",canReply:true,caseId:ids[2]}}});return;}
    await route.abort();return;
   }reads.push(path+url.search);
   if(path==="/api/v1/threads"){await route.fulfill({json:{data:url.searchParams.get("includeArchived")==="true"?[thread,prior]:[thread]}});return;}
   if(path==="/api/v1/directory"){const query=(url.searchParams.get("query")??"").toLowerCase();await route.fulfill({json:{data:url.searchParams.get("role")==="office"?[office]:people.filter(row=>row.displayName.toLowerCase().includes(query))}});return;}
   if(path.startsWith("/api/v1/directory/")){const row=people.find(row=>row.id===path.split("/").at(-1));if(!row){await route.abort();return;}await route.fulfill({json:{data:{...row,directThreadId:null}}});return;}await route.abort();
  });
  async function mount(path:string){await page.goto("https://fixture.invalid"+path);await page.addStyleTag({content:css});await page.addScriptTag({content:js});}
  async function capture(tag:string){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),tag);if(artifacts)await page.screenshot({path:`${artifacts}/${width}-${locale}-${theme}-${tag}.png`,fullPage:true});}
  const de=locale==="de";
  await mount("/?archived=1");const row=page.locator("#inbox-thread-"+ids[0]);const old=page.locator("#inbox-thread-"+ids[3]);await row.waitFor();await old.waitFor();
  assert.equal(await page.locator(".native-avatar,.comms-avatar,.inbox-filter-strip").count(),0);assert.equal(await page.locator(".final-new-chat").count(),1);
  assert.equal(await old.locator(".notice-count").count(),1);assert.equal(await old.getByRole("img",{name:de?"Für dich archiviert":"مؤرشفة لديك",exact:true}).count(),0);await capture("inbox");
  const filter=page.getByRole("button",{name:de?"Unterhaltungen filtern":"تصفية المحادثات",exact:true});await filter.click();const menu=page.getByRole("group",{name:de?"Unterhaltungen filtern":"تصفية المحادثات",exact:true});assert.equal(await menu.locator("button[aria-pressed]").count(),2);assert.equal(await menu.getByRole("button",{name:de?/^Archiviert/:/^الأرشيف/}).count(),0);await capture("options");await page.keyboard.press("Escape");
  const oldRow=old.locator("..").locator(".comms-row-menu");await oldRow.click();const actions=page.getByRole("group",{name:de?"Chat-Aktionen":"خيارات المحادثة",exact:true});assert.equal(await actions.locator("button").count(),2);assert.equal(await actions.getByRole("button",{name:de?"Zurückholen":"إرجاع"}).count(),0);await capture("historic-row-options");
  assert.ok(reads.some(path=>path.includes("includeArchived=true")));assert.ok(!reads.some(path=>path.includes("archived=true")));
  await mount("/directory");await page.locator('[data-directory-id="'+ids[1]+'"]').waitFor();await page.locator('[data-directory-id="student_affairs"]').waitFor();assert.equal(await page.locator(".comms-office-group h2").count(),0);assert.equal(await page.locator("[data-directory-id]").count(),2);assert.equal(await page.locator(".comms-segments,.native-avatar,.comms-avatar").count(),0);assert.equal(await page.locator('[data-directory-id="'+ids[0]+'"],[data-directory-id="'+ids[2]+'"],[data-directory-id="'+ids[3]+'"]').count(),0);assert.ok(reads.some(path=>path.includes("view=mine")));assert.ok(reads.some(path=>path.includes("role=office")));assert.ok(!reads.some(path=>path.includes("view=all")));await capture("directory");
  await page.locator('[data-directory-id="'+ids[1]+'"]').click();await page.locator('[data-compose=true]').waitFor();assert.equal(await page.locator(".native-avatar,.comms-avatar").count(),0);await capture("first-contact");assert.equal(mutations.length,0);
  await mount("/directory");const admin=page.locator('[data-directory-id="student_affairs"]');await admin.waitFor();await admin.click();await page.waitForFunction(()=>!document.querySelector('[data-directory-id="student_affairs"]')?.hasAttribute('aria-busy'));assert.deepEqual(mutations,[{target:{kind:"office",id:"student_affairs"}}]);await page.close();
 }}finally{await browser.close();}
});
