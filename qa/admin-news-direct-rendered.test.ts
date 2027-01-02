import {test} from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {readFileSync,mkdirSync} from "node:fs";
import {chromium} from "@playwright/test";
const require=createRequire(import.meta.url);
const {build}=createRequire(require.resolve("tsx/package.json"))("esbuild");
const web=resolve(import.meta.dirname,"../apps/web");
const id="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222",klass="55555555-5555-4555-8555-555555555555";
const longBody="Synthetische Nachricht mit vollständig sichtbarem Inhalt. ".repeat(9);
const bundle=(await build({
 stdin:{contents:`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {AccountScope} from "./src/ui/AccountScope";
 import {CommunicationFeed} from "./src/features/comms/CommunicationHub";
 import {SchoolPublishing} from "./src/features/comms/SchoolPublishing";
 const p=new URLSearchParams(location.search),locale=p.get("locale")==="ar"?"ar":"de";
 const create=p.get("create")==="1";
 createRoot(document.getElementById("root")).render(<AccountScope actor={{accountId:"33333333-3333-4333-8333-333333333333",sessionId:"44444444-4444-4444-8444-444444444444",persona:"admin"}} locale={locale}>
 <main className="school-shell" data-platform="ios"><section className="school-content">{create?<SchoolPublishing locale={locale} kind="news" create/>:<CommunicationFeed locale={locale}/>}</section></main>
 </AccountScope>);`,loader:"tsx",resolveDir:web,sourcefile:"admin-news-local-fixture.tsx"},
 bundle:true,write:false,outdir:"news-fixture",jsx:"automatic",platform:"browser",loader:{".css":"local-css"},
 plugins:[{name:"fixture-router",setup(build:any){
   build.onResolve({filter:/^next\/(navigation|link)$|^@\/ui\/Shell$/},(a:any)=>({path:a.path,namespace:"fixture-next"}));
   build.onLoad({filter:/.*/,namespace:"fixture-next"},(a:any)=>({resolveDir:web,loader:"tsx",contents:a.path.includes("Shell")?`
     export const useNewsBrowse=()=>null;export const useBroadcastBrowse=()=>null;export const useReportBrowse=()=>null;
     export const useNotificationBrowse=()=>null;export const noticeListHref=()=>"";export const noticePreferencesHref=()=>"";`:
   a.path.endsWith("navigation")?`
     export const useRouter=()=>({push:(url)=>location.assign(url),replace:(url)=>location.replace(url),back:()=>history.back(),refresh:()=>location.reload()});
     export const useSearchParams=()=>new URLSearchParams(location.search);export const usePathname=()=>location.pathname;
     export const notFound=()=>{throw Error("not found")};export const redirect=(url)=>location.assign(url);`:
     `import React from "react";export const useLinkStatus=()=>({pending:false});export default React.forwardRef(({href,children,onNavigate,...props},ref)=><a {...props} href={href} ref={ref}>{children}</a>);`}));
 }}]
})).outputFiles!;
const css=readFileSync(resolve(web,"src/app/school.css"),"utf8").replace(/@import "[^"]+";/g,"")+"\n"+readFileSync(resolve(web,"src/app/native-polish.css"),"utf8")+"\n"+bundle.find((f:any)=>f.path.endsWith(".css"))!.text;
const js=bundle.find((f:any)=>f.path.endsWith(".js"))!.text;
test("render actual Admin feed and direct review across profiles, exact retry without public or private draft creation",async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,args:["--no-sandbox","--disable-gpu"]});
 const evidence=process.env.MADRASTY_NEWS_EVIDENCE;if(evidence)mkdirSync(evidence,{recursive:true});
 try {
  for(const [width,locale,theme] of [320,390,1280].flatMap(width=>["de","ar"].flatMap(locale=>["light","dark"].map(theme=>[width,locale,theme] as const)))){
   const page=await browser.newPage({viewport:{width,height:900}});
   const posts:{path:string;body:string|null;key:string|undefined}[]=[],errors:string[]=[];
   page.on("pageerror",error=>errors.push(String(error)));
   const row={id,kind:"news",publishedAt:"2027-01-02T10:00:00Z",title:"QA News 1",body:longBody,canManage:true};
   const older={...row,id:other,title:"QA News 2",publishedAt:"2027-01-01T10:00:00Z"};
   await page.route("http://localhost:43991/**",async route=>{
     const url=new URL(route.request().url()),path=url.pathname,method=route.request().method();
     if(method!=="GET"){
       posts.push({path,body:route.request().postData(),key:route.request().headers()["idempotency-key"]});
       if(path!=="/api/v1/news/publish"||posts.length===1){await route.fulfill({status:503,body:"synthetic lost response"});return;}
       const request=JSON.parse(route.request().postData()!);
       await route.fulfill({status:201,contentType:"application/json",body:JSON.stringify({data:{
         id,kind:"news",...request.content,classAr:"فصل تجريبي",classDe:"QA Klasse",state:"published",revision:2,canEdit:true,
         publishedAt:"2027-01-02T10:00:00Z",updatedAt:"2027-01-02T10:00:00Z",document:null
       }})});return;
     }
     if(path==="/fixture"){await route.fulfill({contentType:"text/html",body:`<!doctype html><html lang="${locale}" dir="${locale==="ar"?"rtl":"ltr"}" data-theme="${theme}"><body><div id="root"></div></body></html>`});return;}
     const data=path.endsWith("publishing-options")?{schoolDate:"2027-01-02",timezone:"Europe/Berlin",schoolWide:true,
       classes:[{id:klass,code:"QA",nameAr:"فصل تجريبي",nameDe:"QA Klasse",canWrite:true}],notificationPreview:{asOf:"2027-01-02T10:00:00Z",counts:[{classId:null,eligibleCount:4},{classId:klass,eligibleCount:2}]}}:
       path.endsWith("comms/feed")?[row,row,older]:null;
     await route.fulfill({status:data?200:404,contentType:"application/json",body:JSON.stringify({data})});
   });
   const mount=async(create:boolean)=>{
     await page.goto("http://localhost:43991/fixture?locale="+locale+(create?"&create=1&from=updates":""));
     await page.addStyleTag({content:css});
     await page.evaluate(()=>{(window as any).process={env:{NODE_ENV:"production"}};});
     await page.addScriptTag({content:js});
   };
   await mount(false);
   const create=page.locator("#admin-news-create");
   await create.waitFor();assert.match((await create.getAttribute("href"))||"",/news\?create=1&from=updates/);
   await page.getByText("QA News 1",{exact:true}).waitFor();assert.equal(await page.getByText("QA News 1",{exact:true}).count(),1);
   assert.equal(await page.getByText(longBody.trim(),{exact:false}).count(),2);
   assert.equal(await page.locator(".comms-feed-filters").count(),0);
   assert.equal(await page.locator(".comms-feed-toolbar a").count(),1);
   assert.ok((await page.locator("article").first().innerText()).includes("QA News 1"));
   if(evidence)await page.screenshot({path:resolve(evidence,`${width}-${locale}-${theme}-feed.png`),fullPage:true});
   await mount(true);
   const ar=locale==="ar", audience=page.getByRole("combobox",{name:ar?"الجمهور":"Zielgruppe"});
   await audience.waitFor();await audience.selectOption(klass);
   await page.getByRole("textbox",{name:ar?"العنوان":"Titel",exact:true}).fill(ar?"خبر تجريبي":"QA Direct");
   await page.getByRole("textbox",{name:ar?"النص":"Text",exact:true}).fill(ar?"نص تجريبي":"Synthetic approved content");
   await page.getByRole("button",{name:ar?"معاينة":"Vorschau",exact:true}).click();
   const publish=page.getByRole("button",{name:ar?"نشر":"Veröffentlichen",exact:true});
   await publish.waitFor();assert.equal(await page.getByRole("button",{name:ar?"حفظ":"Speichern",exact:true}).count(),0);
   if(evidence)await page.screenshot({path:resolve(evidence,`${width}-${locale}-${theme}-review.png`),fullPage:true});
   await publish.click();
   const retry=page.getByRole("button",{name:ar?"أعد تأكيد النشر":"Veröffentlichung erneut bestätigen",exact:true});
   await retry.waitFor();assert.equal(await page.getByRole("button",{name:ar?"تعديل":"Bearbeiten",exact:true}).isEnabled(),false);
   await retry.click();
   await page.getByRole("status").filter({hasText:ar?"تم النشر.":"Veröffentlicht."}).waitFor();
   assert.equal(posts.length,2);assert.equal(posts[0].path,"/api/v1/news/publish");assert.deepEqual(posts[0],posts[1]);assert.ok(posts[0].key);
   assert.equal(JSON.parse(posts[0].body!).content.audience.classId,klass);
   assert.deepEqual(errors,[]);
   if(evidence)await page.screenshot({path:resolve(evidence,`${width}-${locale}-${theme}-published.png`),fullPage:true});
   await page.close();
  }
 }finally{await browser.close();}
});
