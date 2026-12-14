"use client";
import { useEffect, useLayoutEffect, useState, useTransition } from "react";
import { dictionary } from "@/i18n";
import { useRouter } from "next/navigation";
import { NativeButton } from "./NativeControls";
import type { Locale } from "@madrasty/contracts";
import { UI_LOCALE_COOKIE } from "@/i18n/presentation";

export function usePresentationLanguage(){
 const router=useRouter();
 const [pending,startTransition]=useTransition();
 function select(locale:Locale){
  // Persist only the language code. Keep the current route, form instances,
  // query, history and authentication untouched.
  document.cookie=UI_LOCALE_COOKIE+"="+locale+"; Path=/; Max-Age=31536000; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");
  startTransition(()=>router.refresh());
 }
 return {select,pending};
}
// A presentation hint only; never use it to authorize capabilities.
export function presentationPlatform(ua:string,maxTouchPoints:number){
 return /Android/i.test(ua)?"android":/iPhone|iPad|iPod/i.test(ua)||(/Macintosh/i.test(ua)&&maxTouchPoints>1)?"ios":"web";
}
export function PresentationDocument({locale}:{locale:Locale}){
 useLayoutEffect(()=>{
  document.documentElement.dataset.publicPlatform=presentationPlatform(navigator.userAgent,navigator.maxTouchPoints);
 },[]);
 useLayoutEffect(()=>{
  document.documentElement.lang=locale;
  document.documentElement.dir=locale==="ar"?"rtl":"ltr";
 },[locale]);
 return null;
}
export function LanguageSettings({locale,onPendingChange}:{locale:Locale;onPendingChange?:(pending:boolean)=>void}){
 const {select,pending}=usePresentationLanguage();
 const [requested,setRequested]=useState<Locale>();
 useLayoutEffect(()=>{onPendingChange?.(pending)},[pending,onPendingChange]);
 useEffect(()=>{if(!pending&&requested)setRequested(undefined)},[pending,requested]);
 const label=locale==="ar"?"لغة التطبيق":"App-Sprache";
 return <section className="app-language-settings" aria-label={label} aria-busy={pending}>
  <h3>{label}</h3>
  <div className="app-language-options" role="group" aria-label={label}>
   {(["ar","de"] as const).map(language=><NativeButton key={language} type="button"
    lang={language} aria-pressed={language===locale} disabled={pending} busy={pending&&requested===language}
    busyLabel={dictionary(locale).loading} onClick={()=>{if(language!==locale){setRequested(language);select(language);}}}>
    {language==="ar"?"العربية":"Deutsch"}
   </NativeButton>)}
  </div>
 </section>;
}
