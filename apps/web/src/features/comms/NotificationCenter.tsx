"use client";

import { NativeChoiceRow } from "../../ui/NativeControls";
import Link from "next/link";
import {useRouter,useSearchParams} from "next/navigation";
import {profileReturn} from "@/ui/contextual-back";
import {useEffect,useState} from "react";
import {
  noticeCount,noticeDestination,noticeReadReceipt,noticeReadAllReceipt,noticeRecord,preferencesSchema,type Locale,
} from "@madrasty/contracts";
import {ApiResponseError,requestApi} from "@/api/client";
import {webHeaders} from "@/api/client-headers";
import {AcademicPageItems,useAcademicPage} from "@/features/academics/shared";
import {timetableError} from "@/features/school/timetable/shared";
import {useAccountScope} from "@/ui/AccountScope";
import {schoolResourceDestination} from "@/features/school/resourceDestination";
import {AsyncRegion,AsyncSurface} from "@/ui/AsyncSurface";
import {AccountIcon} from "@/ui/AccountIcon";
import {
  activateBrowserPush,browserPushSupported,detachBrowserPush,disableBrowserPush,prepareBrowserPush,reconcileBrowserPush,standaloneOnIPhone,dismissPushOnboarding,pushOnboardingState,
} from "./push-device";

const copy={
  ar:{title:"الإشعارات",unread:"غير المقروءة",all:"كل الإشعارات",mark:"تحديد كمقروء",markAll:"تحديد الكل كمقروء",open:"افتح الإشعار",updated:"تم التحديث",back:"العودة إلى الإشعارات",
    refresh:"تحديث",unavailable:"التفاصيل غير متاحة لحسابك حاليًا.",preferences:"تفضيلات الحساب",correspondence:"لغة المراسلات",
    ar:"العربية",de:"الألمانية",device:"إشعارات الجهاز",enable:"تفعيل على الجهاز ده",disable:"إيقاف على الجهاز ده",enabled:"إشعارات الجهاز مفعّلة.",
    denied:"السماح بإشعارات الجهاز موقوف في إعداداته.",pushUnavailable:"إشعارات الجهاز غير متاحة. الإشعارات داخل التطبيق والبريد شغّالين حسب إعداداتك.",
    install:"على iPhone اختار إضافة إلى الشاشة الرئيسية من قائمة المشاركة في Safari، وبعدها افتح التطبيق من الأيقونة.",
    offer:"فعّل الإشعارات لتلقّي مواعيد الدراسة والواجبات والرسائل الجديدة. يمكنك إيقافها في أي وقت.",later:"لاحقًا",notConfigured:"إشعارات الجهاز غير متاحة حاليًا. يمكنك الاطّلاع على الإشعارات داخل التطبيق.",
    news:"أخبار المدرسة",event:"الحدث المدرسي",calendar_day:"يوم الدراسة",timetable:"جدول الحصص",thread:"المحادثة",broadcast:"الإعلان",child:"ملف الطالب",attendance:"سجل الحضور",exam:"الامتحان",evaluation:"التقييم",
    homework:"الواجب",activity:"النشاط",invoice:"الفاتورة",receipt:"الإيصال",fee_stop:"طلب عدم الاستمرار"},
  de:{title:"Benachrichtigungen",unread:"Ungelesen",all:"Alle Benachrichtigungen",mark:"Als gelesen markieren",markAll:"Alle als gelesen markieren",open:"Benachrichtigung öffnen",
    updated:"Aktualisiert",back:"Zurück zu den Benachrichtigungen",refresh:"Aktualisieren",unavailable:"Die Details sind für dein Konto derzeit nicht verfügbar.",
    preferences:"Kontoeinstellungen",correspondence:"Sprache für Mitteilungen",ar:"Arabisch",de:"Deutsch",device:"Gerätebenachrichtigungen",
    enable:"Auf diesem Gerät aktivieren",disable:"Auf diesem Gerät deaktivieren",enabled:"Gerätebenachrichtigungen sind aktiviert.",
    denied:"Gerätebenachrichtigungen sind in den Einstellungen blockiert.",
    pushUnavailable:"Gerätebenachrichtigungen sind nicht verfügbar. Mitteilungen in der App und per E-Mail bleiben verfügbar.",
    install:"Wähle in Safari im Teilen-Menü „Zum Home-Bildschirm“ und öffne die App anschließend über ihr Symbol.",
    offer:"Erhalte Hinweise auf Schultermine, Aufgaben und neue Nachrichten, auch wenn die App geschlossen ist. Du kannst sie jederzeit wieder ausschalten.",later:"Nicht jetzt",notConfigured:"Gerätebenachrichtigungen sind noch nicht eingerichtet. Das Postfach in der App bleibt verfügbar.",
    news:"Schulnachrichten",event:"Veranstaltung",calendar_day:"Schultag",timetable:"Stundenplan",thread:"Unterhaltung",broadcast:"Mitteilung",child:"Schülerprofil",attendance:"Anwesenheit",exam:"Prüfung",evaluation:"Beurteilung",
    homework:"Hausaufgabe",activity:"Aktivität",invoice:"Rechnung",receipt:"Beleg",fee_stop:"Abmeldeantrag"},
} as const;

const listSchema=noticeRecord.array();
function contextText(value:{title?:string;child?:string;subject?:string;date?:string},locale:Locale){
  return [value.title,value.child,value.subject,value.date?new Intl.DateTimeFormat(locale==="de"?"de-DE":"ar-EG",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(value.date+"T12:00:00Z")):undefined].filter(Boolean).join(" · ");
}
const changed="madrasty-notices-changed";
const noticeURL=(locale:Locale,returnTo?:string,notice?:string)=>{const params=new URLSearchParams();if(returnTo)params.set("returnTo",profileReturn(locale,returnTo));if(notice)params.set("notice",notice);return `/${locale}/school/more/notifications`+(params.size?"?"+params:"");};
export function NotificationLink({locale,returnTo}:{locale:Locale;returnTo?:string}){
  const actor=useAccountScope();
  return <ScopedNotificationLink key={JSON.stringify([actor.accountId,actor.sessionId,actor.persona])} locale={locale} returnTo={returnTo}/>;
}
function ScopedNotificationLink({locale,returnTo}:{locale:Locale;returnTo?:string}){
  const actor=useAccountScope(),labels=copy[locale];
  const [count,setCount]=useState(0);
  useEffect(()=>{
    const abort=new AbortController();
    let pending=false;
    setCount(0);
    const sync=async()=>{
      if(pending||document.hidden||!navigator.onLine)return;
      pending=true;
      try{
        const {data}=await requestApi("/notifications/count",noticeCount,{headers:{"X-School-Persona":actor.persona},signal:abort.signal});
        if(abort.signal.aborted)return;
        setCount(data.unread);
        const badge=navigator as Navigator&{setAppBadge?:(amount?:number)=>Promise<void>;clearAppBadge?:()=>Promise<void>};
        if(data.unread)void badge.setAppBadge?.(data.unread).catch(()=>undefined);
        else void badge.clearAppBadge?.().catch(()=>undefined);
      }catch(error){
        if(!abort.signal.aborted&&error instanceof ApiResponseError&&[401,403].includes(error.status)){
          setCount(0);void detachBrowserPush(false);
        }
      }finally{pending=false;}
    };
    const reconcile=()=>{void reconcileBrowserPush(actor,abort.signal).catch(()=>undefined);};
    function wake(){void sync();reconcile();}
    function rotate(message:MessageEvent){
      if(message.data?.type==="madrasty-push-refresh")void reconcileBrowserPush(actor,abort.signal,true).catch(()=>undefined);
      if(message.data?.type==="madrasty-communication-wake"){window.dispatchEvent(new Event(changed));window.dispatchEvent(new Event("madrasty-communication-wake"));}
    }
    navigator.serviceWorker?.addEventListener("message",rotate);
    const timer=window.setInterval(()=>void sync(),25000);
    window.addEventListener(changed,sync);window.addEventListener("focus",wake);window.addEventListener("online",wake);
    document.addEventListener("visibilitychange",sync);
    wake();
    return ()=>{
      abort.abort();window.clearInterval(timer);
      window.removeEventListener(changed,sync);window.removeEventListener("focus",wake);window.removeEventListener("online",wake);
      document.removeEventListener("visibilitychange",sync);
      navigator.serviceWorker?.removeEventListener("message",rotate);
    };
  },[actor.accountId,actor.sessionId,actor.persona]);
  const amount=new Intl.NumberFormat(locale).format(count);
  return <Link className="plain-button notice-link" href={noticeURL(locale,returnTo)}
    aria-label={count?`${labels.title} · ${labels.unread} ${amount}`:labels.title}>
    <AccountIcon name="notification"/>{count>0&&<span className="notice-count" aria-hidden="true">{count>99?"99+":amount}</span>}
  </Link>;
}

export function NotificationCenter({locale,selected}:{locale:Locale;selected?:string}){
  const actor=useAccountScope();
  return <ScopedNotificationCenter key={JSON.stringify([actor.accountId,actor.sessionId,actor.persona])} locale={locale} selected={selected}/>;
}
function ScopedNotificationCenter({locale,selected}:{locale:Locale;selected?:string}){
  const labels=copy[locale],{persona}=useAccountScope();
  const returnTo=useSearchParams().get("returnTo")??undefined;
  const [onlyUnread,setOnlyUnread]=useState(false),[refresh,setRefresh]=useState(0);
  const [busy,setBusy]=useState<string>(),[error,setError]=useState("");
  const rows=useAcademicPage(selected?null:`/notifications?limit=25&unread=${onlyUnread}&locale=${locale}`,listSchema,refresh,true,true);
  const [read,setRead]=useState<Record<string,string>>({});
  function wake(){setRefresh((old)=>old+1);}
  useEffect(()=>{
    if(selected)return;
    let scheduled:number|undefined;
    function schedule(){
      if(document.hidden||!navigator.onLine||scheduled!==undefined)return;
      scheduled=window.setTimeout(()=>{scheduled=undefined;wake();},150);
    }
    const signals=[changed,"madrasty-communication-wake","focus","online"];
    for(const signal of signals)window.addEventListener(signal,schedule);
    document.addEventListener("visibilitychange",schedule);
    const timer=window.setInterval(schedule,25000);
    return ()=>{
      for(const signal of signals)window.removeEventListener(signal,schedule);
      document.removeEventListener("visibilitychange",schedule);
      window.clearInterval(timer);
      if(scheduled!==undefined)window.clearTimeout(scheduled);
    };
  },[selected]);
  async function mark(id:string){
    if(busy)return;
    setBusy(id);setError("");
    try{
      const result=await requestApi(`/notifications/${id}`,noticeReadReceipt,{
        method:"PATCH",headers:webHeaders(persona),body:JSON.stringify({read:true}),
      });
      setRead((previous)=>({...previous,[id]:result.data.readAt}));
      window.dispatchEvent(new Event(changed));
    }catch(problem){setError(timetableError(locale,problem));}
    finally{setBusy(undefined);}
  }
  async function markAll(){
    if(busy)return;
    setBusy("all");setError("");
    try{
      await requestApi("/notifications/read-all",noticeReadAllReceipt,{method:"POST",headers:webHeaders(persona)});
      wake();window.dispatchEvent(new Event(changed));
    }catch(problem){setError(timetableError(locale,problem));}
    finally{setBusy(undefined);}
  }
  return <section className="auth-card auth-form comms-notifications">
    <h1>{labels.title}</h1>
    {selected?<NoticeDetail key={selected} locale={locale} selected={selected} returnTo={returnTo}/>:
      <>
        <div className="comms-notice-controls">
          <button type="button" className="plain-button" aria-label={labels.all} aria-pressed={!onlyUnread} onClick={()=>setOnlyUnread(false)}>{locale==="ar"?"الكل":"Alle"}</button>
          <button type="button" className="plain-button" aria-pressed={onlyUnread} onClick={()=>setOnlyUnread(true)}>{labels.unread}</button>
          <button type="button" className="plain-button" disabled={!!busy} onClick={()=>void markAll()}>{labels.markAll}</button>
        </div>
        {error&&<p role="alert">{error}</p>}
        <AsyncRegion shape="list"><AcademicPageItems locale={locale} page={rows}>{(entries)=>{
          const visible=entries.filter((item)=>!onlyUnread||!item.readAt&&!read[item.id]&&!item.superseded);
          if(!visible.length)return <AsyncSurface locale={locale} state={{kind:"empty",message:locale==="ar"?"لا توجد إشعارات في هذه القائمة.":"In dieser Liste gibt es keine Benachrichtigungen."}}/>;
          return <ul className="group-list">{visible.map((entry)=>{
            const unread=!entry.readAt&&!read[entry.id]&&!entry.superseded;
            return <li key={entry.id} className="timetable-day">
              <Link className="group-row" href={noticeURL(locale,returnTo,entry.id)}>
                {unread?<strong>{entry.title}</strong>:<span>{entry.title}</span>}
                {entry.contexts?.map((context,index)=>contextText(context,locale)?<small key={index}><bdi>{contextText(context,locale)}</bdi></small>:null)}
                {entry.contexts?.length===0&&<small>{labels.unavailable}</small>}
                <small><bdi>{new Date(entry.createdAt).toLocaleString(locale==="ar"?"ar":"de-DE")}</bdi></small>
              </Link>
              {entry.superseded&&<small>{labels.updated}</small>}
              {unread&&<button className="plain-button" type="button" disabled={!!busy} onClick={()=>void mark(entry.id)}>{labels.mark}</button>}
            </li>;
          })}</ul>;
        }}</AcademicPageItems></AsyncRegion>
        <Link className="plain-button" href={`/${locale}/account/preferences`}>{labels.preferences}</Link>
      </>}
  </section>;
}

function NoticeDetail({locale,selected,returnTo}:{locale:Locale;selected:string;returnTo?:string}){
  const {persona}=useAccountScope(),labels=copy[locale],router=useRouter();
  const [value,setValue]=useState<ReturnType<typeof noticeDestination.parse>>(),[error,setError]=useState("");
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const abort=new AbortController();
    const route=`/notifications/${selected}` as const;
    void requestApi(`${route}?locale=${locale}`,noticeDestination,{headers:{"X-School-Persona":persona},signal:abort.signal})
      .then(async({data})=>{
        if(abort.signal.aborted)return;
        setValue(data);
        await requestApi(route,noticeReadReceipt,{
          method:"PATCH",headers:webHeaders(persona),signal:abort.signal,body:JSON.stringify({read:true}),
        });
        if(abort.signal.aborted)return;
        window.dispatchEvent(new Event(changed));
        if(data.state==="open"&&data.targets.length===1){
          const href=schoolResourceDestination(locale,data.targets[0]!);
          if(href)router.replace(href);
        }
      }).catch((problem)=>{
        if(!abort.signal.aborted){
          if(problem instanceof ApiResponseError&&[401,403,404].includes(problem.status)){setValue({state:"unavailable"});return;}
          setError(timetableError(locale,problem));
        }
      });
    return ()=>abort.abort();
  },[selected,persona,retry,locale,router]);
  const links=value?.state==="open"?value.targets.map((item,index)=>({item,href:schoolResourceDestination(locale,item),context:value.contexts?.[index]})):[];
  return <div className="auth-form">
    <Link className="plain-button" href={noticeURL(locale,returnTo)}>{labels.back}</Link>
    {error&&<AsyncSurface locale={locale} state={{kind:"error",message:error,retry:()=>{setError("");setRetry((n)=>n+1);}}}/>}
    {!value&&!error&&<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"detail"}}/>}
    {value&&!links.length&&<p>{labels.unavailable}</p>}
    {links.length>0&&<ul className="group-list">{links.map(({item,href,context},index)=><li key={`${item.kind}/${item.id}/${index}`}>
      <Link className="plain-button" href={href!}>{labels[item.kind]} {context&&contextText(context,locale)?<bdi> · {contextText(context,locale)}</bdi>:links.length>1&&new Intl.NumberFormat(locale).format(index+1)}</Link>
    </li>)}</ul>}
  </div>;
}

// An invitation to settings, never an automatic browser/OS permission prompt.
export function NotificationOnboarding({locale}:{locale:Locale}){
  const actor=useAccountScope(),labels=copy[locale];
  const [offer,setOffer]=useState<"install"|"offer"|null>(null);
  useEffect(()=>{
    const abort=new AbortController();setOffer(null);
    void pushOnboardingState(actor,abort.signal).then(result=>{
      if(!abort.signal.aborted)setOffer(result);
    }).catch(()=>undefined);
    return ()=>abort.abort();
  },[actor.accountId,actor.sessionId,actor.persona]);
  if(!offer)return null;
  return <section className="auth-card auth-form" aria-label={labels.device}>
    <h2>{labels.device}</h2><p>{offer==="install"?labels.install:labels.offer}</p>
    <Link className="plain-button" href={`/${locale}/account/preferences`}>{labels.preferences}</Link>
    <button className="plain-button" type="button" onClick={()=>{setOffer(null);void dismissPushOnboarding(actor).catch(()=>undefined);}}>{labels.later}</button>
  </section>;
}
export function PushPreferences({locale}:{locale:Locale}){
  const actor=useAccountScope();
  return <ScopedPushPreferences key={JSON.stringify([actor.accountId,actor.sessionId,actor.persona])} locale={locale}/>;
}
function ScopedPushPreferences({locale}:{locale:Locale}){
  const actor=useAccountScope(),labels=copy[locale];
  const [option,setOption]=useState<Awaited<ReturnType<typeof prepareBrowserPush>>>();
  const [state,setState]=useState<"loading"|"enabled"|"denied"|"disabled"|"unavailable"|"notConfigured"|"install">("loading");
  const [preference,setPreference]=useState<Locale>();
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{
    const abort=new AbortController();
    const options={signal:abort.signal,headers:{"X-School-Persona":actor.persona}};
    void requestApi(`/account/preferences?locale=${locale}`,preferencesSchema,options)
      .then(({data})=>{if(!abort.signal.aborted)setPreference(data.correspondenceLocale);}).catch(()=>undefined);
    if(!standaloneOnIPhone())setState("install");
    else if(!browserPushSupported())setState("unavailable");
    else {
      const finish=setTimeout(()=>{if(!abort.signal.aborted)setState((old)=>old==="loading"?"unavailable":old);},5000);
      void prepareBrowserPush(actor,abort.signal).then(async(output)=>{
        if(abort.signal.aborted)return;
        if(!output){setState("notConfigured");return;}
        setOption(output);
        const active=output.needsRotation?false:await reconcileBrowserPush(actor,abort.signal).catch(()=>false);
        if(!abort.signal.aborted)setState(active?"enabled":Notification.permission==="denied"?"denied":"disabled");
      }).catch(()=>{if(!abort.signal.aborted)setState("unavailable");}).finally(()=>clearTimeout(finish));
    }
    return ()=>abort.abort();
  },[actor.accountId,actor.sessionId,actor.persona,locale]);
  async function toggle(){
    if(busy)return;
    setBusy(true);setError("");
    try{
      if(state==="enabled"){await disableBrowserPush(actor);setState("disabled");}
      else if(option)setState(await activateBrowserPush(actor,option));
    }catch(problem){setError(timetableError(locale,problem));}
    finally{setBusy(false);}
  }
  return <section className="timetable-day auth-form">
    <h2>{labels.device}</h2>
    {preference&&<p>{labels.correspondence} · {labels[preference]}</p>}
    {state==="install"&&<p>{labels.install}</p>}
    {state==="unavailable"&&<p>{labels.pushUnavailable}</p>}
    {state==="notConfigured"&&<p>{labels.notConfigured}</p>}
    {state==="denied"&&<p>{labels.denied}</p>}
    {state==="enabled"&&<p role="status">{labels.enabled}</p>}
    {(state==="enabled"||state==="disabled")&&<NativeChoiceRow kind="switch" disabled={busy} checked={state==="enabled"}
      onChange={()=>void toggle()}>{labels.device}</NativeChoiceRow>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}
