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
 const persona=new URLSearchParams(location.search).get("persona")||"admin";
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
const ids=["11111111-1111-4111-8111-111111111111","22222222-2222-4222-8222-222222222222","33333333-3333-4333-8333-333333333333"];
const stamp="2027-01-02T10:00:00Z";
const people=["Synthetic Parent","Synthetic Teacher","Synthetic Admin"].map((displayName,i)=>({id:ids[i],displayName,role:["guardian","teacher","admin"][i],titleAr:["ولي أمر","مدرس","إدارة المدرسة"][i],titleDe:["Eltern","Lehrkraft","Schulverwaltung"][i],workEmail:null,workPhone:null,contexts:i===0?[{id:ids[1],nameAr:"الصف الأول",nameDe:"Klasse 1"}]:[],target:{kind:"person",id:ids[i]}}));
const thread={id:ids[0],kind:"office",contactName:"Synthetic Parent",inbox:"student_affairs",caseId:ids[2],caseStatus:"open",caseRevision:1,createdAt:stamp,canReply:true,canManageCase:true,activityAt:stamp,lastMessageAt:stamp,latestPreview:"A synthetic message from parent",latestSource:"human",unread:2,archived:false,pinned:false,muted:false,readThroughSeq:"0",lastSequence:"2"};
test("actual Admin Kontakt compact inbox and directory, options-only archive and direct first-contact composer",async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,args:["--no-sandbox","--disable-gpu"]});
 const artifacts=process.env.QA_KONTAKT_SCREENSHOTS;if(artifacts)mkdirSync(artifacts,{recursive:true});
 try {
 for(const width of [320,390,1280])for(const locale of ["de","ar"])for(const theme of ["light","dark"]){
  const page=await browser.newPage({viewport:{width,height:900}});let mutations=0,reads:string[]=[];
  page.on("pageerror",error=>console.error(error));
  await page.route("https://fixture.invalid/**",async route=>{
   const request=route.request(),url=new URL(request.url()),path=url.pathname,persona=request.headers()["x-school-persona"]??"admin";
   if(path==="/"||path==="/directory"){await route.fulfill({contentType:"text/html",body:`<!doctype html><html lang="${locale}" dir="${locale==="ar"?"rtl":"ltr"}" data-theme="${theme}"><body><div id="root"></div></body></html>`});return;}
   if(request.method()!=="GET"){mutations++;await route.abort();return;}
   reads.push(path+url.search);
   if(path==="/api/v1/threads"){
    const rows=url.searchParams.get("archived")==="true"?[]:url.searchParams.get("q")&&!"Synthetic Parent".toLowerCase().includes(url.searchParams.get("q")!.toLowerCase())?[]:[thread];
    await route.fulfill({json:{data:rows}});return;
   }
   if(path==="/api/v1/directory"){
    const query=(url.searchParams.get("query")??"").toLowerCase();
    const rows=url.searchParams.get("role")==="office"?[]:people.filter(row=>row.displayName.toLowerCase().includes(query)&&(persona==="admin"||row.role!=="teacher"));
    await route.fulfill({json:{data:rows}});return;
   }
   if(path.startsWith("/api/v1/directory/")){const row=people.find(row=>row.id===path.split("/").at(-1));if(!row){await route.abort();return;}await route.fulfill({json:{data:{...row,directThreadId:null}}});return;}
   await route.abort();
  });
  async function mount(path:string,persona="admin"){
    await page.goto("https://fixture.invalid"+path+"?persona="+persona);await page.addStyleTag({content:css});await page.addScriptTag({content:js});
  }
  async function capture(tag:string){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),tag);if(artifacts)await page.screenshot({path:`${artifacts}/${width}-${locale}-${theme}-${tag}.png`,fullPage:true});}
  const de=locale==="de";
  await mount("/");
  const row=page.locator("#inbox-thread-"+ids[0]);await row.waitFor();
  assert.equal(await row.locator(".native-avatar,.comms-avatar").count(),0);
  assert.equal(await page.locator(".inbox-filter-strip,.comms-segments").count(),0);
  assert.equal(await page.locator(".final-new-chat").count(),1);
  assert.equal(await page.locator(".final-new-chat").getAttribute("href"),`/${locale}/directory`);
  assert.equal(await row.locator(".notice-count").count(),1);await capture("admin-inbox");
  const filter=page.getByRole("button",{name:de?"Unterhaltungen filtern":"تصفية المحادثات",exact:true});
  await filter.click();
  const menu=page.getByRole("group",{name:de?"Unterhaltungen filtern":"تصفية المحادثات",exact:true});
  assert.equal(await menu.locator("button[aria-pressed]").count(),3);await capture("admin-options");
  await menu.getByRole("button",{name:de?/^Archiviert/:/^الأرشيف/}).click();
  await page.locator("[data-async-state=empty]").waitFor();assert.equal(await row.count(),0);await capture("admin-archive");
  await filter.click();await menu.getByRole("button",{name:de?"Alle":"الكل",exact:true}).click();
  await row.waitFor();
  await mount("/directory");
  await page.locator('[data-directory-id="'+ids[0]+'"]').waitFor();
  assert.equal(await page.locator("[data-directory-id]").count(),3);
  assert.equal(await page.locator(".comms-segments,.native-avatar,.comms-avatar").count(),0);
  assert.ok(reads.some(path=>path.includes("/api/v1/directory?")&&path.includes("view=all")));
  assert.ok(!reads.some(path=>path.includes("/api/v1/directory?")&&path.includes("role=office")));
  await capture("admin-directory");
  const search=page.getByRole("searchbox");await search.fill("Synthetic Parent");
  await page.waitForFunction(()=>document.querySelectorAll("[data-directory-id]").length===1);
  await page.locator('[data-directory-id="'+ids[0]+'"]').click();
  await page.locator('[data-compose=true]').waitFor();
  assert.equal(await page.locator(".native-avatar,.comms-avatar").count(),0);
  assert.equal(await page.getByLabel(de?"Senden als":"إرسال باسم").inputValue(),"school");
  await capture("admin-first-contact");
  assert.equal(mutations,0);
  await mount("/","teacher");await row.waitFor();assert.equal(await row.locator(".native-avatar,.comms-avatar").count(),0);
  assert.equal(await page.locator(".inbox-filter-strip").count(),0);
  await mount("/","guardian");await row.waitFor();assert.equal(await row.locator(".native-avatar").count(),0);
  assert.equal(await page.locator(".inbox-filter-strip").count(),0);await page.close();
 }
 }finally{await browser.close();}
});
