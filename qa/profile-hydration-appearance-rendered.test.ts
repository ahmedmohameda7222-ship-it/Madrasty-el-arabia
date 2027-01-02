import {test} from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {readFileSync} from "node:fs";
import {chromium} from "@playwright/test";
import {createAppearanceStore} from "../apps/web/src/ui/confirmed-appearance";
const repo=resolve(import.meta.dirname,".."),web=resolve(repo,"apps/web");
const require=createRequire(import.meta.url),{build}=createRequire(require.resolve("tsx/package.json"))("esbuild");
test("appearance cache cannot apply stale revision or other account",()=>{
 const store=createAppearanceStore(),a="a+session+guardian",b="b+session+guardian";
 store.activate(a,{theme:"light",revision:2});
 assert.equal(store.publish(a,{theme:"dark",revision:3}),true);
 assert.equal(store.theme(a,{theme:"light",revision:2}),"dark");
 assert.equal(store.publish(a,{theme:"light",revision:2}),false);
 assert.equal(store.publish(a,{theme:"light",revision:3}),false,"conflicting equal revision cannot overwrite");
 store.activate(a,{theme:"light",revision:4});
 assert.equal(store.theme(a,{theme:"light",revision:4}),"light");
 store.activate(b,{theme:"system",revision:1});
 assert.equal(store.publish(a,{theme:"dark",revision:5}),false);
 assert.equal(store.theme(b,{theme:"system",revision:1}),"system");
 assert.equal(store.theme(a,{theme:"light",revision:4}),"light");
});
const files=(await build({
 stdin:{contents:`
 import React,{useEffect,useState} from "react";import {createRoot,hydrateRoot} from "react-dom/client";import {renderToString} from "react-dom/server";
 import {AccountScope} from "./src/ui/AccountScope";import {PasswordField} from "./src/features/identity/PasswordField";
 import {PasswordChecklist} from "./src/features/identity/PasswordChecklist";import {AccountPreferences} from "./src/features/identity/AccountPreferences";import {useConfirmedAppearance} from "./src/ui/confirmed-appearance";import {SchoolHeader} from "./src/ui/Shell";
 const actor={accountId:"synthetic-parent",sessionId:"synthetic-session",persona:"guardian"};
 const initial={uiLocale:"de",correspondenceLocale:"de",theme:"light",revision:1};
 function Passwords(){return <form onSubmit={event=>event.preventDefault()}><label htmlFor="current">Current</label><PasswordField locale="de" name="currentPassword" id="current" required/><label htmlFor="new">New</label><PasswordField locale="de" name="newPassword" id="new" required/><PasswordChecklist locale="de" id="rules" passwordName="newPassword" confirmationName="confirmPassword"/><label htmlFor="confirm">Confirm</label><PasswordField locale="de" name="confirmPassword" id="confirm" required/><button type="submit">Submit</button></form>}
 function Prefs(){const [route,setRoute]=useState("settings");const [which,setWhich]=useState(false);const current=which?{...actor,accountId:"second-account"}:actor;const theme=useConfirmedAppearance(current,"light",1);
 useEffect(()=>{window.leaveFixture=()=>setRoute("home");window.switchFixture=()=>setWhich(true);},[]);
 return <AccountScope actor={current} locale="de"><main data-fixture-route={route} data-fixture-theme={theme}>{route==="settings"?<AccountPreferences locale="de" initial={initial} session={{...actor,activePersona:"guardian",personas:["guardian"],assurance:"aal1",expiresAt:"2099-01-01"}} returnTo="/de/school/home" embedded singleLanguage/>:<h1>Home</h1>}</main></AccountScope>}
 if(location.pathname==="/header"){createRoot(document.getElementById("root")).render(<SchoolHeader locale="de" profileHref="/de/account/profile?returnTo=%2Fde%2Fschool%2Fhome" profileLabelOverride="Profil & Einstellungen"/>);}else if(location.pathname==="/password"){const root=document.getElementById("root");root.innerHTML=renderToString(<Passwords/>);window.hydrateFixture=()=>hydrateRoot(root,<Passwords/>);}else createRoot(document.getElementById("root")).render(<Prefs/>);
 `,loader:"tsx",sourcefile:"fixture.tsx",resolveDir:web},bundle:true,alias:{"@madrasty/contracts":resolve(repo,"packages/contracts/src/index.ts")},define:{"process.env":"{}"},write:false,jsx:"automatic",platform:"browser",outdir:"out",tsconfig:resolve(web,"tsconfig.json"),loader:{".module.css":"local-css"},
 plugins:[{name:"fixture-router-adapter",setup(b:any){
 b.onResolve({filter:/^next\/(navigation|link)$/},(a:any)=>({path:a.path,namespace:"fixture-router"}));
 b.onLoad({filter:/.*/,namespace:"fixture-router"},(a:any)=>({loader:"tsx",resolveDir:web,contents:a.path==="next/link"?'import React from "react";export const useLinkStatus=()=>({pending:false});export default function Link({onNavigate,...props}:any){return <a {...props} onClick={(event)=>{props.onClick?.(event);if(location.pathname!=="/header"||event.defaultPrevented)return;event.preventDefault();onNavigate?.({preventDefault:()=>{}});window.commitFixtureNavigation=()=>{history.pushState(null,"",props.href);window.dispatchEvent(new Event("popstate"));};}}/>;}':'export const useRouter=()=>({back:()=>history.back(),push:()=>{window.routerCalls=(window.routerCalls||0)+1},replace:()=>{window.routerCalls=(window.routerCalls||0)+1},refresh:()=>{window.routerCalls=(window.routerCalls||0)+1},prefetch:()=>{}});import {useSyncExternalStore} from "react";const subscribe=(listener)=>{window.addEventListener("popstate",listener);return()=>window.removeEventListener("popstate",listener)};export const usePathname=()=>useSyncExternalStore(subscribe,()=>location.pathname,()=>location.pathname);export const useSearchParams=()=>new URLSearchParams(location.search);'}));
 }}]})).outputFiles;
const js=files.find((x:any)=>x.path.endsWith(".js")).text;
const css=readFileSync(resolve(web,"src/app/mobile-account-polish.css"),"utf8")+files.find((x:any)=>x.path.endsWith(".css"))?.text;
test("real SSR password controls are disabled until hydration, then keyboard and touch preserve values and mask on submit",async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,args:["--no-sandbox","--disable-gpu"]});
 try{const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true});await p.route("https://fixture.invalid/password",r=>r.fulfill({contentType:"text/html",body:'<div id="root"></div>'}));await p.goto("https://fixture.invalid/password");await p.addStyleTag({content:css});await p.addScriptTag({content:js});
 const current=p.locator("#current"),eye=p.locator('button[aria-controls="current"]');
 assert.equal(await current.isDisabled(),true);assert.equal(await eye.isDisabled(),true);
 await p.evaluate(()=>{(window as any).hydrateFixture()});await current.fill("synthetic-demo-current");await p.locator("#new").fill("Aa1!Example");await p.locator("#confirm").fill("Aa1!Different");
 assert.equal(await p.locator('[data-password-rule="upper"]').getAttribute("data-met"),"true");assert.equal(await p.locator('[data-password-rule="match"]').getAttribute("data-met"),"false");
 await eye.tap();assert.equal(await current.getAttribute("type"),"text");assert.equal(await current.inputValue(),"synthetic-demo-current");
 await eye.focus();await eye.press("Enter");assert.equal(await current.getAttribute("type"),"password");
 await current.focus();await eye.click();assert.equal(await current.getAttribute("type"),"text");
 await p.getByRole("button",{name:"Submit",exact:true}).click();assert.equal(await current.getAttribute("type"),"password");
 await p.close();}finally{await b.close()}
});
test("actual preference component accepts held response after route exit without invoking router refresh or overriding new account",async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,args:["--no-sandbox","--disable-gpu"]});
 try{for(const changedScope of [false,true]){const p=await b.newPage({viewport:{width:390,height:844}});let release!:()=>void,request!:()=>void;const held=new Promise<void>(r=>release=r),received=new Promise<void>(r=>request=r);
 await p.route("https://fixture.invalid/**",async route=>{const path=new URL(route.request().url()).pathname;
 if(path==="/settings")return route.fulfill({contentType:"text/html",body:'<div id="root"></div>'});
 if(path==="/api/v1/account/preferences"&&route.request().method()==="PATCH"){request();await held;return route.fulfill({json:{data:{uiLocale:"de",correspondenceLocale:"de",theme:"dark",revision:2}}})}
 return route.fulfill({status:404,json:{error:{code:"not_found",messageKey:"error.notFound",requestId:"fixture"}}});
 });
 await p.goto("https://fixture.invalid/settings");await p.addScriptTag({content:js});const main=p.locator("[data-fixture-route]");
 await p.getByLabel("Darstellung",{exact:true}).selectOption("dark");await p.getByRole("button",{name:"Einstellungen speichern"}).click();await received;
 assert.equal(await main.getAttribute("data-fixture-theme"),"light","unconfirmed preference remains unchanged");
 await p.evaluate(scope=>{(window as any).leaveFixture();if(scope)(window as any).switchFixture()},changedScope);
 await p.getByRole("heading",{name:"Home"}).waitFor();const response=p.waitForResponse(r=>new URL(r.url()).pathname==="/api/v1/account/preferences"&&r.request().method()==="PATCH");release();
 await response;await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 assert.equal(await p.evaluate(()=>(window as any).routerCalls||0),0,"late response cannot refresh/navigation");
 if(!changedScope)await p.waitForFunction(()=>document.querySelector("[data-fixture-route]")?.getAttribute("data-fixture-theme")==="dark");
 else{await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));assert.equal(await main.getAttribute("data-fixture-theme"),"light");}
 assert.equal(await main.getAttribute("data-fixture-route"),"home");assert.equal(await p.evaluate(()=>(window as any).routerCalls||0),0);
 await p.close();}}finally{await b.close()}
});

test("actual profile sheet remains open during held same-origin navigation, then closes on route commit",async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,args:["--no-sandbox","--disable-gpu"]});
 try{const p=await b.newPage({viewport:{width:390,height:844},hasTouch:true});await p.route("https://fixture.invalid/header",r=>r.fulfill({contentType:"text/html",body:'<div id="root"></div>'}));await p.goto("https://fixture.invalid/header");await p.addScriptTag({content:js});
 await p.getByRole("button",{name:"Profil",exact:true}).tap();const dialog=p.getByRole("dialog",{name:"Profil"});
 await dialog.getByRole("link",{name:"Profil & Einstellungen"}).tap();
 assert.equal(await dialog.isVisible(),true,"do not dismiss before confirmed navigation");
 await p.evaluate(()=>{(window as any).commitFixtureNavigation()});await p.waitForURL(/\/account\/profile/);await dialog.waitFor({state:"hidden"});
 await p.close();}finally{await b.close()}
});
