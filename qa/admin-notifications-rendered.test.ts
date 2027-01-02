import {test} from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {readFileSync,mkdirSync} from "node:fs";
import {chromium} from "@playwright/test";
const require=createRequire(import.meta.url);
const {build}=createRequire(require.resolve("tsx/package.json"))("esbuild");
const web=resolve(import.meta.dirname,"../apps/web");
const id="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",already="66666666-6666-4666-8666-666666666666";
const receipt="77777777-7777-4777-8777-777777777777",attendance="88888888-8888-4888-8888-888888888888",child="99999999-9999-4999-8999-999999999999",feeStop="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const sourceRows=[
 {id,template:"payment_recorded",title:"QA Zahlung",createdAt:"2027-01-02T10:00:00Z",readAt:null,superseded:false,contexts:[{title:"Rechnung QA",child:"QA Kind"}]},
 {id:other,template:"fee_stop_changed",title:"QA Pause",createdAt:"2027-01-01T10:00:00Z",readAt:null,superseded:false,contexts:[{title:"Februar",child:"QA Kind"}]},
 {id:already,template:"attendance_corrected",title:"QA Anwesenheit",createdAt:"2026-12-31T10:00:00Z",readAt:"2027-01-01T10:00:00Z",superseded:false,contexts:[{subject:"QA Unterricht",date:"2026-12-31"}]}
];
const bundle=(await build({
 stdin:{contents:`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {AccountScope} from "./src/ui/AccountScope";
 import {NotificationCenter} from "./src/features/comms/NotificationCenter";
 const p=new URLSearchParams(location.search),locale=p.get("locale")==="ar"?"ar":"de";
 const persona=p.get("role")==="guardian"?"guardian":p.get("role")==="teacher"?"teacher":"admin";
 createRoot(document.getElementById("root")).render(<AccountScope actor={{accountId:"33333333-3333-4333-8333-333333333333",sessionId:"44444444-4444-4444-8444-444444444444",persona}} locale={locale}>
 <main className="school-shell" data-platform="ios"><section className="school-content"><NotificationCenter locale={locale} selected={p.get("notice")||undefined}/></section></main>
 </AccountScope>);`,loader:"tsx",resolveDir:web,sourcefile:"admin-notices-local-fixture.tsx"},
 bundle:true,write:false,outdir:"notices-fixture",jsx:"automatic",platform:"browser",loader:{".css":"local-css"},
 plugins:[{name:"fixture-router",setup(build:any){
   build.onResolve({filter:/^next\/(navigation|link)$|^@\/ui\/Shell$/},(a:any)=>({path:a.path,namespace:"fixture-next"}));
   build.onLoad({filter:/.*/,namespace:"fixture-next"},(a:any)=>({resolveDir:web,loader:"tsx",contents:a.path.includes("Shell")?`
     export const useNotificationBrowse=()=>null;
     export const noticeListHref=(locale,returnTo,notice)=>"/"+locale+"/school/more/notifications"+(notice?"?notice="+notice:"");
     export const noticePreferencesHref=(locale)=>"/"+locale+"/account/preferences";`:
   a.path.endsWith("navigation")?`
     const router={push:(url)=>{window.__noticeTarget=url},replace:(url)=>{window.__noticeTarget=url},back:()=>history.back(),refresh:()=>location.reload()};
     export const useRouter=()=>router;export const useSearchParams=()=>new URLSearchParams(location.search);export const usePathname=()=>location.pathname;
     export const notFound=()=>{throw Error("not found")};export const redirect=(url)=>location.assign(url);`:
     `import React from "react";export const useLinkStatus=()=>({pending:false});export default React.forwardRef(({href,children,onNavigate,...props},ref)=><a {...props} href={href} ref={ref}>{children}</a>);`}));
 }}]
})).outputFiles!;
const css=readFileSync(resolve(web,"src/app/school.css"),"utf8").replace(/@import "[^"]+";/g,"")+"\n"+readFileSync(resolve(web,"src/app/native-polish.css"),"utf8")+"\n"+(bundle.find((f:any)=>f.path.endsWith(".css"))?.text??"");
const js=bundle.find((f:any)=>f.path.endsWith(".js"))!.text;
for(const role of ["admin","guardian"] as const)test(`actual shared compact ${role} inbox: scoped mark-all, receipt-before-destination, exact multi-target, denied retry`,async()=>{
 const guardian=role==="guardian";
 const roleRows=guardian?sourceRows.map((row,i)=>({...row,title:["QA Hausaufgaben","QA Rechnung","QA Ergebnis"][i],template:["homework_assigned","invoice_issued","result_published"][i],contexts:[{child:"QA Kind",title:["QA Aufgabe","QA Januar","QA Prüfung"][i]}]})):sourceRows;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,args:["--no-sandbox","--disable-gpu"]});
 const evidence=process.env.MADRASTY_NOTICE_EVIDENCE;if(evidence)mkdirSync(evidence,{recursive:true});
 try {
  for(const [width,locale,theme] of [320,390,1280].flatMap(width=>["de","ar"].flatMap(locale=>["light","dark"].map(theme=>[width,locale,theme] as const)))){
   const page=await browser.newPage({viewport:{width,height:900}});
   const errors:string[]=[],writes:{path:string;actor:string|undefined}[]=[],reads:string[]=[];
   page.on("pageerror",error=>errors.push(String(error)));
   let markAll=false,attempts=0,releaseWrong!:()=>void;
   const holdWrong=new Promise<void>(resolve=>{releaseWrong=resolve});
   await page.route("http://localhost:43991/**",async route=>{
     const url=new URL(route.request().url()),path=url.pathname,method=route.request().method();
     const respond=async(data:unknown,status=200)=>route.fulfill({status,contentType:"application/json",body:JSON.stringify({data})});
     if(path==="/fixture"){await route.fulfill({contentType:"text/html",body:`<!doctype html><html lang="${locale}" dir="${locale==="ar"?"rtl":"ltr"}" data-theme="${theme}"><body><div id="root"></div></body></html>`});return;}
     if(path.startsWith("/api/v1/notifications"))reads.push(path);
     if(method!=="GET")writes.push({path,actor:route.request().headers()["x-school-persona"]});
     if(path==="/api/v1/notifications"&&method==="GET"){
       assert.equal(url.searchParams.get("unread"),"false");
       await respond(roleRows.map(row=>({...row,readAt:markAll?row.readAt??"2027-01-02T12:00:00Z":row.readAt})));return;
     }
     if(path==="/api/v1/notifications/read-all"&&method==="POST"){markAll=true;await respond({marked:2});return;}
     if(path.endsWith("/"+id)){
       if(method==="GET"){await respond({state:"open",targets:guardian?[{kind:"homework",id:receipt,childId:child},{kind:"exam",id:attendance,childId:child}]:[{kind:"receipt",id:receipt},{kind:"attendance",id:attendance,childId:child,date:"2027-01-02"}],contexts:guardian?[{title:"QA Aufgabe",child:"QA Kind"},{child:"QA Kind",subject:"QA Prüfung"}]:[{title:"QA Rechnung"},{child:"QA Kind",subject:"QA Unterricht",date:"2027-01-02"}]});return;}
       attempts++;
       if(attempts===1){await holdWrong;await respond({id:other,readAt:"2027-01-02T12:00:00Z"});}
       else await respond({id,readAt:"2027-01-02T12:00:00Z"});return;
     }
     if(path.endsWith("/"+other)){await respond(method==="GET"?{state:"open",targets:[{kind:guardian?"invoice":"fee_stop",id:feeStop}]}:{id:other,readAt:"2027-01-02T12:00:00Z"});return;}
     if(path.endsWith("/"+already)){await route.fulfill({status:403,contentType:"application/json",body:JSON.stringify({error:{code:"forbidden",messageKey:"error.forbidden"}})});return;}
     await respond(null,404);
   });
   const mount=async(notice?:string,persona:string=role)=>{
     await page.goto("http://localhost:43991/fixture?locale="+locale+"&role="+persona+(notice?"&notice="+notice:""));
     await page.addStyleTag({content:css});
     await page.evaluate(()=>{(window as any).process={env:{NODE_ENV:"production"}};});
     await page.addScriptTag({content:js});
   };
   await mount();
   const list=page.locator(".comms-notice-group"),first=list.locator("li").first();
   await first.waitFor();
   assert.equal(await list.locator("li").count(),3);
   assert.ok((await first.innerText()).includes(guardian?"QA Hausaufgaben":"QA Zahlung"));
   assert.equal(await page.locator("#notice-filter-all,#notice-filter-unread,#notice-preferences,.comms-notice-action").count(),0);
   assert.equal(await page.locator("#notice-mark-all").count(),1);
   assert.equal(await page.locator(".teacher-notice-dot[data-unread=true]").count(),2);
   const name=locale==="ar"?"غير المقروءة":"Ungelesen";
   assert.equal(await first.getByRole("link",{name:new RegExp(name)}).count(),1);
   if(evidence)await page.screenshot({path:resolve(evidence,`${role}-${width}-${locale}-${theme}-list.png`),fullPage:true});
   await page.locator("#notice-mark-all").click();
   await page.locator(".teacher-notice-dot[data-unread=true]").first().waitFor({state:"detached"});
   assert.equal(writes.filter(row=>row.path.endsWith("read-all")).length,1);
   await mount(id);
   await page.waitForFunction(()=>document.querySelector(".comms-notice-detail")?.getAttribute("data-notice-ready")==="false");
   assert.equal(await page.locator(".comms-notice-target").count(),0);
   releaseWrong();
   await page.locator("#notice-detail-retry").waitFor();
   assert.equal(await page.locator(".comms-notice-target").count(),0);
   assert.equal(await page.evaluate(()=>(window as any).__noticeTarget),undefined);
   if(evidence)await page.screenshot({path:resolve(evidence,`${role}-${width}-${locale}-${theme}-receipt-rejected.png`),fullPage:true});
   await page.locator("#notice-detail-retry").click();
   await page.locator(".comms-notice-target").first().waitFor();
   assert.deepEqual(await page.locator(".comms-notice-target").evaluateAll(rows=>rows.map(row=>row.getAttribute("href"))),guardian?["/"+locale+"/open/homework/"+receipt+"?child="+child,"/"+locale+"/open/exam/"+attendance+"?child="+child]:[
      "/"+locale+"/open/receipt/"+receipt,"/"+locale+"/open/attendance/"+attendance+"?child="+child+"&date=2027-01-02"]);
   assert.equal(attempts,2);
   if(evidence)await page.screenshot({path:resolve(evidence,`${role}-${width}-${locale}-${theme}-exact-targets.png`),fullPage:true});
   await mount(other);
   await page.waitForFunction(()=>(window as any).__noticeTarget!==undefined);
   assert.equal(await page.evaluate(()=>(window as any).__noticeTarget),"/"+locale+"/open/"+(guardian?"invoice":"fee_stop")+"/"+feeStop);
   await mount(already);
   await page.locator(".comms-notice-detail[data-notice-denied=true]").waitFor();
   assert.equal(await page.locator(".comms-notice-target").count(),0);
   assert.ok(!writes.some(row=>row.path.endsWith(already)));
   assert.ok(writes.every(row=>row.actor===role));
   assert.deepEqual(errors,[]);
   if(!guardian&&width===390&&locale==="de"&&theme==="light"){
     await mount(undefined,"guardian");
     await page.locator("#notice-mark-all").waitFor();
     assert.equal(await page.locator("#notice-filter-all,#notice-filter-unread,#notice-preferences,.comms-notice-action").count(),0);
     await mount(undefined,"teacher");
     await page.locator("#notice-mark-all").waitFor();
     assert.equal(await page.locator("#notice-filter-all,#notice-filter-unread,#notice-preferences").count(),0);
   }
   await page.close();
  }
 }finally{await browser.close();}
});
