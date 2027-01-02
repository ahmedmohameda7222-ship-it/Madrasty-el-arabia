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
 import {ProfileEditor} from "./src/features/identity/ProfileEditor";
 import {AccountSecurity} from "./src/features/identity/SecurityForms";
 const locale=document.documentElement.lang==="ar"?"ar":"de";
 const actor={accountId:"synthetic-parent",sessionId:"synthetic-session",persona:"guardian" as const};
 const profile={displayName:"Synthetic Parent",guardian:{revision:1,birthDate:"1988-02-04",phone:"+4912345678",emergencyAddress:"Synthetic Address"},staff:null,loginEmail:"parent@example.invalid",children:[{id:"11111111-1111-4111-8111-111111111111",displayName:"Synthetic Child",birthDate:"2015-03-04",age:11,revision:1}]};
 const settings={initial:{uiLocale:locale,correspondenceLocale:"de",theme:"system",revision:1},session:{...actor,activePersona:"guardian",personas:["guardian"],assurance:"aal1",expiresAt:"2027-01-03T00:00:00Z"},returnTo:"/"+locale+"/school/home"} as any;
 createRoot(document.getElementById("root")!).render(<AccountScope actor={actor} locale={locale}><ScreenModeProvider mode="browse"><main className="school-shell" data-platform="android"><section className="school-content" id="school-content">{location.pathname==="/password"?<AccountSecurity locale={locale} persona="guardian" action="password"/>:<ProfileEditor locale={locale} initial={profile} staffSettings={settings}/> }</section></main></ScreenModeProvider></AccountScope>);
 `,loader:"tsx",sourcefile:"fixture.tsx",resolveDir:web},
 bundle:true,alias:{"@madrasty/contracts":resolve(repo,"packages/contracts/src/index.ts")},define:{"process.env":"{}"},write:false,jsx:"automatic",platform:"browser",outdir:"out",tsconfig:resolve(web,"tsconfig.json"),loader:{".module.css":"local-css"},
 plugins:[{name:"fixture-router-adapter",setup(b:any){
   b.onResolve({filter:/^next\/(navigation|link)$/},(a:any)=>({path:a.path,namespace:"fixture-router"}));
   b.onLoad({filter:/.*/,namespace:"fixture-router"},(a:any)=>({loader:"tsx",resolveDir:web,contents:a.path==="next/link"?
     'import React from "react"; export const useLinkStatus=()=>({pending:false});export default function Link(props:any){return <a {...props}/>;}':
     'export const useRouter=()=>({back:()=>history.back(),push:()=>{},replace:()=>{},refresh:()=>{},prefetch:()=>{}});export const usePathname=()=>location.pathname;export const useSearchParams=()=>new URLSearchParams(location.search);'}));
 }}]
})).outputFiles;
const js=outputs.find((x:any)=>x.path.endsWith(".js")).text;
const moduleCss=outputs.find((x:any)=>x.path.endsWith(".css"))?.text??"";
const css=readFileSync(resolve(web,"src/app/school.css"),"utf8").replace(/@import "([^"]+)";/g,(_,name)=>{
 const path=resolve(web,"node_modules",name);return readFileSync(path,"utf8").replace(/url\(\.\/files\/([^)]*)\)/g,(_,file)=>"url(data:font/woff2;base64,"+readFileSync(resolve(path,"../files",file),"base64")+")");
})+"\n"+readFileSync(resolve(web,"src/app/native-polish.css"),"utf8")+readFileSync(resolve(web,"src/app/mobile-account-polish.css"),"utf8")+moduleCss;

const profile={displayName:"Synthetic Parent",guardian:{revision:1,birthDate:"1988-02-04",phone:"+4912345678",emergencyAddress:"Synthetic Address"},staff:null,loginEmail:"parent@example.invalid",children:[{id:"11111111-1111-4111-8111-111111111111",displayName:"Synthetic Child",birthDate:"2015-03-04",age:11,revision:1}]};

test("own profile credential link performs native semantic navigation without mutating departure history",async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,args:["--no-sandbox","--disable-gpu"]});
 try{const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
 const source="https://fixture.invalid/de/account/profile?returnTo=%2Fde%2Fschool%2Fhome";
 let captured:string|undefined,mutations=0;
 await p.route("https://fixture.invalid/**",async route=>{
  const u=new URL(route.request().url()),path=u.pathname;
  if(route.request().method()!=="GET"){mutations++;return route.abort()}
  if(path==="/de/account/profile")return route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="de" dir="ltr"><body><div id="root"></div></body></html>'});
  if(path==="/de/account/security"){captured=u.href;return route.fulfill({contentType:"text/html",body:'<h1>Credential route witness</h1>'})}
  const data:Record<string,unknown>={"/api/v1/account/profile":profile,"/api/v1/account/preferences":{uiLocale:"de",correspondenceLocale:"de",theme:"system",revision:1}};
  if(path in data)return route.fulfill({json:{data:data[path]}});
  return route.abort();
 });
 await p.goto(source);await p.addStyleTag({content:css});await p.addScriptTag({content:js});
 await p.locator("#profile-edit-self").waitFor();await p.waitForFunction(()=>!(document.getElementById("profile-edit-self") as HTMLButtonElement)?.disabled);
 const link=p.getByRole("link",{name:"Passwort ändern",exact:true});
 await link.waitFor();const href=await link.getAttribute("href");assert.equal(new URL(href!,source).searchParams.get("action"),"password");
 const requested=p.waitForRequest(r=>new URL(r.url()).pathname==="/de/account/security",{timeout:5000});
 await link.tap();await requested;await p.waitForURL(/\/account\/security\?/,{timeout:5000});
 const target=new URL(captured!);assert.equal(target.searchParams.get("returnTo"),"/de/school/home");assert.equal(target.searchParams.get("profileOrigin"),"password");
 await p.goBack();assert.equal(p.url(),source,"native Back kept exact caller URL: no departure history rewrite");
 assert.equal(mutations,0);await p.close();
 }finally{await browser.close()}
});
