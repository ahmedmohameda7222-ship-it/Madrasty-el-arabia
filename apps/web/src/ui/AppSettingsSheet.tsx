"use client";
import {NativeOverlay} from "./NativeOverlays";
import {useRef,useState,type ReactNode} from "react";
import type {Locale} from "@madrasty/contracts";
import {dictionary} from "@/i18n";
import {Icon} from "./Icon";
import {LanguageSettings} from "./PresentationLanguage";

export function AppSettingsSheet({locale,children,languageOnly=false}:{locale:Locale;children?:ReactNode;languageOnly?:boolean}){
 const trigger=useRef<HTMLButtonElement>(null);
 const [open,setOpen]=useState(false);
 const [pending,setPending]=useState(false);
 const dismiss=()=>{if(!pending)setOpen(false)};
 const title=languageOnly?(locale==="ar"?"لغة التطبيق":"App-Sprache"):(locale==="ar"?"إعدادات التطبيق":"App-Einstellungen");
 const close=dictionary(locale).close;
 return <>
  <button ref={trigger} type="button" className="plain-button app-settings-trigger" aria-label={title} aria-haspopup="dialog"
    aria-expanded={open} onClick={()=>setOpen(true)}>{languageOnly?<span>{title}</span>:<Icon name="settings"/>}</button>
  <NativeOverlay open={open} trigger={trigger} className="scope-sheet app-settings-sheet" aria-label={title}
    dismissOutside sheet={{blocked:pending}} onDismiss={dismiss}>
    <div className="sheet-header"><h2>{title}</h2><button className="plain-button" type="button" data-sheet-close aria-keyshortcuts="ArrowUp ArrowDown" disabled={pending} onClick={dismiss}>{close}</button></div>
    {open&&<><LanguageSettings locale={locale} onPendingChange={setPending}/>{children}</>}
  </NativeOverlay>
 </>;
}
