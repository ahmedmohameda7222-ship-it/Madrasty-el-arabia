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
 import {SchoolPublishing} from "./src/features/comms/SchoolPublishing";
 const locale=document.documentElement.lang==="ar"?"ar":"de";
 const persona=new URLSearchParams(location.search).get("persona")||"admin";
 const actor={accountId:"synthetic-user",sessionId:"synthetic-session",persona:persona as any};
 createRoot(document.getElementById("root")!).render(<AccountScope actor={actor} locale={locale}><ScreenModeProvider mode="browse"><main className="school-shell" data-platform="android"><section className="school-content" id="school-content"><SchoolPublishing locale={locale} kind="event"/></section></main></ScreenModeProvider></AccountScope>);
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
const classId="11111111-1111-4111-8111-111111111111",eventId="22222222-2222-4222-8222-222222222222";
const event={kind:"event",id:eventId,sourceLocale:"de",copy:{de:{title:"Schulfest",body:"Synthetic event"}},state:"published",publishedAt:"2027-01-01T10:00:00Z",updatedAt:"2027-01-01T10:00:00Z",revision:2,audience:{kind:"class",classId},classAr:"الصف الأول",classDe:"Klasse 1",canEdit:true,timezone:"Europe/Berlin",timing:{start:{date:"2027-01-12",time:null},end:null,allDay:true,reminderEnabled:false}};
test("actual event calendar compact browse, direct publish review and exclusively read-only parent and teacher",async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,args:["--no-sandbox","--disable-gpu"]});
 const artifacts=process.env.QA_EVENT_SCREENSHOTS;if(artifacts)mkdirSync(artifacts,{recursive:true});
 try{
 for(const width of [320,390,1280])for(const locale of ["de","ar"])for(const theme of ["light","dark"]){
  const page=await browser.newPage({viewport:{width,height:900}});let mutationCount=0,writes:{path:string;body:any;key:string|undefined}[]=[];
  const opts={schoolDate:"2027-01-02",timezone:"Europe/Berlin",schoolWide:true,classes:[{id:classId,code:"1",nameAr:"الصف الأول",nameDe:"Klasse 1",canWrite:true}]};
  await page.route("https://fixture.invalid/**",async route=>{
   const request=route.request(),url=new URL(request.url()),path=url.pathname,persona=request.headers()["x-school-persona"]??"admin";
   if(path==="/"){await route.fulfill({contentType:"text/html",body:`<!doctype html><html lang="${locale}" dir="${locale==="ar"?"rtl":"ltr"}" data-theme="${theme}"><body><div id="root"></div></body></html>`});return;}
   if(request.method()!=="GET"){
    mutationCount++;const body=request.postDataJSON();writes.push({path,body,key:request.headers()["idempotency-key"]});
    if(path!=="/api/v1/events/publish"||persona!=="admin"){await route.abort();return;}
    await route.fulfill({json:{data:{...event,...body.content,id:"33333333-3333-4333-8333-333333333333",revision:2}}});return;
   }
   const options=persona==="admin"?opts:{...opts,schoolWide:false,classes:opts.classes.map(c=>({...c,canWrite:false}))};
   if(path==="/api/v1/comms/calendar"){await route.fulfill({json:{data:{options,days:Array.from({length:31},(_,i)=>({date:"2027-01-"+String(i+1).padStart(2,"0"),teaching:i%2===0,events:i===11?1:0})),items:[{...event,canEdit:persona==="admin"}]}}});return;}
   if(path==="/api/v1/school/publishing-options"){await route.fulfill({json:{data:options}});return;}
   if(path==="/api/v1/events"){await route.fulfill({json:{data:[{...event,canEdit:persona==="admin"}]}});return;}
   await route.abort();
  });
  async function mount(persona:string){await page.goto("https://fixture.invalid/?persona="+persona);await page.addStyleTag({content:css});await page.addScriptTag({content:js});await page.locator("[data-calendar-ready=true]").waitFor();}
  async function capture(tag:string){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),tag);if(artifacts)await page.screenshot({path:`${artifacts}/${width}-${locale}-${theme}-${tag}.png`,fullPage:true});}
  const de=locale==="de";
  await mount("admin");
  assert.equal(await page.locator("[data-teaching]").count(),0);
  assert.equal(await page.getByRole("button",{name:de?"Beiträge verwalten":"إدارة المنشورات",exact:true}).count(),0);
  await page.locator('[data-day-cell="2027-01-12"]').click();
  await page.locator('[data-events-ready=true]').waitFor();
  await capture("admin-day");
  await page.locator("#calendar-new-event").click();
  await page.locator('input[type="date"]').waitFor();assert.equal(await page.locator('input[type="date"]').inputValue(),"2027-01-12");
  await page.locator("select").first().selectOption("school");
  await page.getByLabel(de?"Titel":"العنوان",{exact:true}).fill(de?"Direkter Termin":"موعد جديد");
  await page.getByLabel(de?"Text":"النص",{exact:true}).fill(de?"Details zum Termin":"تفاصيل الموعد");
  await capture("author");
  await page.getByRole("button",{name:de?"Vorschau":"معاينة",exact:true}).click();
  await page.getByRole("button",{name:de?"Veröffentlichen":"نشر",exact:true}).waitFor();assert.equal(mutationCount,0);
  await capture("review");
  await page.getByRole("button",{name:de?"Veröffentlichen":"نشر",exact:true}).click();
  await page.locator("#calendar-new-event").waitFor();
  assert.equal(mutationCount,1);assert.equal(writes[0].path,"/api/v1/events/publish");assert.ok(writes[0].key);
  assert.equal(writes[0].body.content.timing.start.date,"2027-01-12");
  for(const persona of ["teacher","guardian"]){await mount(persona);assert.equal(await page.locator("#calendar-new-event").count(),0);assert.equal(await page.locator("[data-teaching]").count(),0);await capture(persona);}
  await page.close();
 }
 }finally{await browser.close();}
});
