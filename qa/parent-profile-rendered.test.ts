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
 bundle:true,define:{"process.env":"{}"},write:false,jsx:"automatic",platform:"browser",outdir:"out",tsconfig:resolve(web,"tsconfig.json"),loader:{".module.css":"local-css"},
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
test("Parent profile renders compact own identity, no guardian DOB or child details, editable phone/address and existing password settings",async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,args:["--no-sandbox","--disable-gpu"]});const artifacts=process.env.QA_PARENT_PROFILE_SCREENSHOTS;if(artifacts)mkdirSync(artifacts,{recursive:true});try{
 for(const width of [320,390,1280])for(const locale of ["de","ar"])for(const theme of ["light","dark"]){
  const page=await browser.newPage({viewport:{width,height:900}});let mutations=0,unexpected:string[]=[];page.on("pageerror",error=>console.error(error));
  await page.route("https://fixture.invalid/**",async route=>{const url=new URL(route.request().url()),path=url.pathname;if(route.request().method()!=="GET"){mutations++;await route.abort();return;}
   if(path==="/"||path==="/password"){await route.fulfill({contentType:"text/html",body:`<!doctype html><html lang="${locale}" dir="${locale==="ar"?"rtl":"ltr"}" data-theme="${theme}"><body><div id="root"></div></body></html>`});return;}
   const data:Record<string,unknown>={"/api/v1/account/profile":profile,"/api/v1/account/preferences":{uiLocale:locale,correspondenceLocale:"de",theme,revision:1}};
   if(!(path in data)){if(!path.includes("push"))unexpected.push(path);await route.abort();return;}await route.fulfill({json:{data:data[path]}});});
  async function mount(path:string){await page.goto("https://fixture.invalid"+path);await page.addStyleTag({content:css});await page.addScriptTag({content:js});}
  async function capture(tag:string){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),tag);if(artifacts)await page.screenshot({path:`${artifacts}/${width}-${locale}-${theme}-${tag}.png`,fullPage:true});}
  const de=locale==="de";await mount("/");const card=page.locator("[data-parent-profile=true]");await card.waitFor();await page.locator("#profile-edit-self").waitFor();assert.equal(await page.locator(".profile-identity,.native-avatar,#profile-edit-child").count(),0);assert.equal(await page.getByText("Synthetic Child",{exact:true}).count(),0);assert.equal(await page.getByText("1988-02-04",{exact:true}).count(),0);assert.equal(await page.getByText("Synthetic Parent",{exact:true}).count(),1);assert.equal(await page.getByText("parent@example.invalid",{exact:true}).count(),1);assert.equal(await page.getByRole("combobox").count(),2);await capture("profile");
  await page.locator("#profile-edit-self").click();await page.locator('input[name="phone"]').waitFor();assert.equal(await page.locator('input[name="name"],input[name="birth"]').count(),0);assert.equal(await page.locator('textarea[name="address"]').inputValue(),"Synthetic Address");await capture("edit");await page.getByRole("button",{name:de?"Abbrechen":"إلغاء",exact:true}).click();await page.locator("#profile-security-password").waitFor();
  await mount("/password");await page.locator('input[name="currentPassword"]').waitFor();assert.equal(await page.locator('input[name="newPassword"],input[name="confirmPassword"]').count(),2);await capture("password");assert.equal(mutations,0);assert.deepEqual(unexpected,[]);await page.close();
 }}finally{await browser.close();}
});
