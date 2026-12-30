"use client";

import {useEffect,useState} from "react";
import type {Locale} from "@madrasty/contracts";
import {useAccountScope} from "@/ui/AccountScope";
import {NativeButton} from "@/ui/NativeControls";

const guide={
 ar:{heading:"دليل البداية",open:"عرض دليل البداية",dismiss:"إخفاء الدليل",admin:["ابدأ بإعداد المدرسة والسنة الدراسية والفصول من أقسام الإدارة المتاحة لك.","أضف الفريق والطلاب والأسر، ثم راجع الرسوم إن كانت ضمن صلاحياتك.","تابع المهام التي تحتاج إلى إجراء في الصفحة الرئيسية."],teacher:["راجع فصولك الحالية والدرس الجاري أو القادم في الصفحة الرئيسية.","افتح الحضور للفصل المكلّف به، ثم تابع الواجب والتقييمات من التدريس.","تظهر لك فقط الفصول والمهام المصرح بها."],guardian:["اختر الطفل الذي تريد متابعته من الصفحة الرئيسية.","استخدم إجراءات الطفل السريعة للغياب والواجبات والاختبارات والرسوم.","افتح الرسائل من شريط التنقل للتواصل مع المدرسة."]},
 de:{heading:"Erste Schritte",open:"Erste Schritte anzeigen",dismiss:"Anleitung ausblenden",admin:["Beginnen Sie mit Schule, Schuljahr und Klassen in den für Sie freigegebenen Verwaltungsbereichen.","Erfassen Sie Team, Kinder und Familien; prüfen Sie Gebühren, sofern Sie berechtigt sind.","Verfolgen Sie offene Aufgaben auf der Startseite."],teacher:["Prüfen Sie auf der Startseite Ihre Klassen und die laufende oder nächste Stunde.","Öffnen Sie die Anwesenheit Ihrer Klasse und bearbeiten Sie Hausaufgaben und Beurteilungen im Unterrichtsbereich.","Sie sehen nur freigegebene Klassen und Aufgaben."],guardian:["Wählen Sie das Kind aus, das Sie auf der Startseite begleiten möchten.","Verwenden Sie den Schnellzugriff für Abwesenheit, Hausaufgaben, Prüfungen und Gebühren.","Unter Nachrichten können Sie mit der Schule Kontakt aufnehmen."]},
} as const;

export function HomeGuide({locale}:{locale:Locale}){
 const {accountId,persona}=useAccountScope();
 const scope=JSON.stringify([accountId,persona]);
 const [state,setState]=useState<{scope:string;key?:string;expanded:boolean}>();
 const current=state?.scope===scope?state:undefined;
 const text=guide[locale];
 useEffect(()=>{
  let cancelled=false;
  void (async()=>{
   let key:string|undefined,expanded=true;
   try{
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("home-guide-v1:"+scope));
    key="madrasty:guide:"+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
    expanded=window.localStorage.getItem(key)!=="1";
   }catch{/* No access to storage: the disclosure still works in this view. */}
   if(!cancelled)setState({scope,key,expanded});
  })();
  return()=>{cancelled=true;};
 },[scope]);
 if(!current)return null;
 const setExpanded=(expanded:boolean)=>setState(previous=>previous?.scope===scope?{...previous,expanded}:previous);
 function dismiss(){
  const key=current?.key;
  if(key)try{window.localStorage.setItem(key,"1");}catch{/* optional guide preference */}
  setExpanded(false);
 }
 return <section className="auth-card" aria-labelledby="home-guide-title" data-home-guide>
  <h2 id="home-guide-title">{text.heading}</h2>
  {current.expanded?<><ol className="group-list" id="home-guide-content">{text[persona].map(step=><li key={step}>{step}</li>)}</ol><NativeButton aria-controls="home-guide-content" aria-expanded={true} onClick={dismiss}>{text.dismiss}</NativeButton></>:
  <NativeButton aria-expanded={false} onClick={()=>setExpanded(true)}>{text.open}</NativeButton>}
 </section>;
}
