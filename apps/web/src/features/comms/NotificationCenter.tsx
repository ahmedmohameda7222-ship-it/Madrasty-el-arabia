"use client";

import { NativeButton, NativeChoiceRow } from "../../ui/NativeControls";
import Link from "next/link";
import {useRouter,useSearchParams} from "next/navigation";
import {profileReturn} from "@/ui/contextual-back";
import {useCallback,useEffect,useRef,useState} from "react";
import {noticeListHref,noticePreferencesHref,useNotificationBrowse} from "@/ui/Shell";
import {
  noticeCount,noticeDestination,noticeContext,type NoticeTarget,noticeReadReceipt,noticeReadAllReceipt,noticeRecord,preferencesSchema,type Locale,
} from "@madrasty/contracts";
import {ApiResponseError,requestApi} from "@/api/client";
import {webHeaders} from "@/api/client-headers";
import {AcademicPageItems,useAcademicPage} from "@/features/academics/shared";
import {timetableError} from "@/features/school/timetable/shared";
import {useAccountScope} from "@/ui/AccountScope";
import {schoolResourceLinkSchema} from "@madrasty/contracts";
import {schoolResourceDestination,schoolResourceLanding} from "@/features/school/resourceDestination";
import {AsyncRegion,AsyncSurface} from "@/ui/AsyncSurface";
import {AccountIcon} from "@/ui/AccountIcon";
import {Icon} from "@/ui/Icon";
import {dictionary} from "@/i18n";
import {PullToRefresh} from "@/ui/PullToRefresh";
import {ConfirmedAt} from "@/ui/RecordValues";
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
    homework:"الواجب",activity:"النشاط",invoice:"الفاتورة",receipt:"الإيصال",fee_stop:"طلب عدم الاستمرار",message_report:"مراجعة البلاغ"},
  de:{title:"Benachrichtigungen",unread:"Ungelesen",all:"Alle Benachrichtigungen",mark:"Als gelesen markieren",markAll:"Alle als gelesen markieren",open:"Benachrichtigung öffnen",
    updated:"Aktualisiert",back:"Zurück zu den Benachrichtigungen",refresh:"Aktualisieren",unavailable:"Die Details sind für dein Konto derzeit nicht verfügbar.",
    preferences:"Kontoeinstellungen",correspondence:"Sprache für Mitteilungen",ar:"Arabisch",de:"Deutsch",device:"Gerätebenachrichtigungen",
    enable:"Auf diesem Gerät aktivieren",disable:"Auf diesem Gerät deaktivieren",enabled:"Gerätebenachrichtigungen sind aktiviert.",
    denied:"Gerätebenachrichtigungen sind in den Einstellungen blockiert.",
    pushUnavailable:"Gerätebenachrichtigungen sind nicht verfügbar. Mitteilungen in der App und per E-Mail bleiben verfügbar.",
    install:"Wähle in Safari im Teilen-Menü „Zum Home-Bildschirm“ und öffne die App anschließend über ihr Symbol.",
    offer:"Erhalte Hinweise auf Schultermine, Aufgaben und neue Nachrichten, auch wenn die App geschlossen ist. Du kannst sie jederzeit wieder ausschalten.",later:"Nicht jetzt",notConfigured:"Gerätebenachrichtigungen sind noch nicht eingerichtet. Das Postfach in der App bleibt verfügbar.",
    news:"Schulnachrichten",event:"Veranstaltung",calendar_day:"Schultag",timetable:"Stundenplan",thread:"Unterhaltung",broadcast:"Mitteilung",child:"Schülerprofil",attendance:"Anwesenheit",exam:"Prüfung",evaluation:"Beurteilung",
    homework:"Hausaufgabe",activity:"Aktivität",invoice:"Rechnung",receipt:"Beleg",fee_stop:"Abmeldeantrag",message_report:"Meldung prüfen"},
} as const;

const listSchema=noticeRecord.array();
function contextText(value:{title?:string;child?:string;subject?:string;date?:string},locale:Locale){
  return [value.title,value.child,value.subject,value.date?new Intl.DateTimeFormat(locale==="de"?"de-DE":"ar-EG",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(value.date+"T12:00:00Z")):undefined].filter(Boolean).join(" · ");
}
const changed="madrasty-notices-changed";
const noticeURL=(...args:Parameters<typeof noticeListHref>)=>noticeListHref(...args);
const noticeTargetId=(href:string,occurrence:number)=>`notice-target-${encodeURIComponent(href.replace(/^\/(ar|de)(?=\/)/,""))}-${occurrence}`;
const noticeDenied=(error:unknown)=>error instanceof ApiResponseError&&[401,403,404].includes(error.status);
const noticeAccountDenied=(error:unknown)=>error instanceof ApiResponseError&&[401,403].includes(error.status);
function noticeCallerKey(locale:Locale,returnTo?:string,fromPreferences=false){return JSON.stringify([fromPreferences,returnTo?profileReturn(locale,returnTo).replace(/^\/(ar|de)(?=\/)/,""):null]);}
function NoticeReadRetry({locale,id,message,pending,retry}:{locale:Locale;id:string;message:string;pending:boolean;retry:()=>void}){
  return <div className="notice comms-notice-retry" data-async-state="error"><p role="alert">{message}</p><NativeButton id={id} busy={pending} busyLabel={dictionary(locale).loading} onClick={retry}>{dictionary(locale).retry}</NativeButton></div>;
}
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
  const params=useSearchParams(),returnTo=params.get("returnTo")??undefined,fromPreferences=params.get("from")==="preferences";
  const caller=noticeCallerKey(locale,returnTo,fromPreferences);
  return <ScopedNotificationCenter key={JSON.stringify([actor.accountId,actor.sessionId,actor.persona,caller])} locale={locale} selected={selected} returnTo={returnTo} fromPreferences={fromPreferences} caller={caller}/>;
}
function ScopedNotificationCenter({locale,selected,returnTo,fromPreferences,caller}:{locale:Locale;selected?:string;returnTo?:string;fromPreferences:boolean;caller:string}){
  const labels=copy[locale],{persona}=useAccountScope(),browse=useNotificationBrowse();
  const compact=persona==="teacher"||persona==="admin"||persona==="guardian";
  const initialBrowse=useRef(browse?.peek(caller)).current;
  const [onlyUnread,setOnlyUnread]=useState(!compact&&(initialBrowse?.onlyUnread??false)),[refresh,setRefresh]=useState(0);
  const [restoreCount,setRestoreCount]=useState(initialBrowse&&initialBrowse.onlyUnread===onlyUnread?initialBrowse.loadedCount:0);
  const [busy,setBusy]=useState<string>(),[error,setError]=useState("");
  const [writeDenied,setWriteDenied]=useState(false);
  const [receipt,setReceipt]=useState<string>();
  const operation=useRef<AbortController|null>(null);
  const focusAfter=useRef<{trigger:string;target:string}|null>(null);
  const rows=useAcademicPage(selected||writeDenied?null:`/notifications?limit=25&unread=${onlyUnread}&locale=${locale}`,listSchema,refresh,true,true,undefined,restoreCount);
  const denied=writeDenied||noticeDenied(rows.visible?.error);
  const [read,setRead]=useState<Record<string,string>>({});
  const [invalidNoticeIds,setInvalidNoticeIds]=useState<Set<string>>(new Set());
  const rememberRead=useCallback((id:string,readAt:string)=>setRead(previous=>({...previous,[id]:readAt})),[]);
  function wake(){setRefresh((old)=>old+1);}
  useEffect(()=>()=>operation.current?.abort(),[]);
  const onDenied=useCallback((broad=false)=>{if(broad)setWriteDenied(true);browse?.forget();setRead({});setInvalidNoticeIds(new Set());setRestoreCount(0);setReceipt(undefined);focusAfter.current=null;},[browse]);
  useEffect(()=>{if(denied&&!selected){setWriteDenied(true);onDenied();}},[denied,selected,onDenied]);
  useEffect(()=>{if(!selected&&!denied&&rows.visible?.items&&!rows.refreshing)browse?.remember({caller,onlyUnread,loadedCount:rows.visible.items.length});},[selected,denied,rows.visible?.items,rows.refreshing,caller,onlyUnread,browse]);
  const confirmedNoticeRead=useRef<string|undefined>(undefined);
  useEffect(()=>{const confirmedAt=rows.visible?.confirmedAt;if(!selected&&confirmedAt&&!rows.refreshing&&rows.notice===undefined&&confirmedNoticeRead.current!==confirmedAt){confirmedNoticeRead.current=confirmedAt;setInvalidNoticeIds(previous=>previous.size?new Set():previous);}},[selected,rows.visible?.confirmedAt,rows.refreshing,rows.notice]);
  function chooseFilter(unread:boolean){if(operation.current||rows.busy||unread===onlyUnread)return;setRestoreCount(0);setOnlyUnread(unread);setError("");setReceipt(undefined);}
  function captureNoticeFocus(id:string){browse?.captureNoticeFocus(id);}
  function afterFocus(trigger:string,target=trigger){focusAfter.current={trigger,target};captureNoticeFocus(trigger);}
  useEffect(()=>{
    if(selected||busy||rows.busy||!focusAfter.current)return;
    const request=focusAfter.current;
    const frame=requestAnimationFrame(()=>{
      if(focusAfter.current!==request)return;focusAfter.current=null;
      const active=document.activeElement;
      if(active!==document.body&&active?.id!==request.trigger)return;
      const visible=(id:string)=>{const node=document.getElementById(id);return node&&!node.matches(":disabled")&&node.getClientRects().length?node:null;};
      const target=visible(request.target)??visible(compact?"notice-mark-all":onlyUnread?"notice-filter-unread":"notice-filter-all")??visible("notice-heading");target?.focus({preventScroll:true});target?.scrollIntoView({block:"nearest"});
    });
    return ()=>cancelAnimationFrame(frame);
  },[selected,busy,rows.busy,rows.visible,onlyUnread,compact]);
  useEffect(()=>{
    if(selected||denied)return;
    let scheduled:number|undefined;
    function schedule(){
      if(document.hidden||!navigator.onLine||scheduled!==undefined||operation.current)return;
      scheduled=window.setTimeout(()=>{scheduled=undefined;if(!operation.current)wake();},150);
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
  },[selected,denied]);
  async function mark(id:string){
    if(operation.current||denied||rows.busy)return;
    const abort=new AbortController();operation.current=abort;
    setBusy(id);setError("");setReceipt(undefined);afterFocus(`notice-mark-${id}`,`notice-open-${id}`);
    try{
      const result=await requestApi(`/notifications/${id}`,noticeReadReceipt,{
        method:"PATCH",headers:webHeaders(persona),signal:abort.signal,body:JSON.stringify({read:true}),
      });
      if(abort.signal.aborted)return;
      rememberRead(id,result.data.readAt);
      setReceipt(locale==="ar"?"تم تحديد الإشعار كمقروء.":"Benachrichtigung als gelesen markiert.");
      wake();window.dispatchEvent(new Event(changed));
    }catch(problem){if(!abort.signal.aborted){if(noticeAccountDenied(problem)){setWriteDenied(true);onDenied();}else {setError(timetableError(locale,problem));if(problem instanceof ApiResponseError&&problem.status===404){setInvalidNoticeIds(previous=>new Set([...previous,id]));afterFocus(`notice-mark-${id}`,onlyUnread?"notice-filter-unread":"notice-filter-all");wake();}else afterFocus(`notice-mark-${id}`);}}}
    finally{if(operation.current===abort){operation.current=null;if(!abort.signal.aborted)setBusy(undefined);}}
  }
  async function markAll(){
    if(operation.current||denied||rows.busy)return;
    const abort=new AbortController();operation.current=abort;
    setBusy("all");setError("");setReceipt(undefined);afterFocus("notice-mark-all");
    try{
      const result=await requestApi("/notifications/read-all",noticeReadAllReceipt,{method:"POST",headers:webHeaders(persona),signal:abort.signal});
      if(abort.signal.aborted)return;
      setReceipt((locale==="ar"?"تم تحديد الإشعارات كمقروءة":"Als gelesen markierte Benachrichtigungen")+" · "+new Intl.NumberFormat(locale).format(result.data.marked));
      wake();window.dispatchEvent(new Event(changed));
    }catch(problem){if(!abort.signal.aborted){if(noticeDenied(problem)){setWriteDenied(true);onDenied();}else setError(timetableError(locale,problem));}}
    finally{if(operation.current===abort){operation.current=null;if(!abort.signal.aborted)setBusy(undefined);}}
  }
  const listReady=!selected&&(denied||((!!rows.visible?.items||rows.visible?.error!==undefined)&&!rows.refreshing));
  const readProblem=rows.notice??rows.visible?.error;
  return <section className="comms-notifications" data-notice-compact={compact||undefined} data-mode={selected?"detail":"list"} data-notice-ready={listReady} data-notice-denied={!selected&&denied||undefined}>
    <h1 id="notice-heading" tabIndex={-1}>{labels.title}</h1>
    {selected?<NoticeDetail key={selected} locale={locale} selected={selected} onRead={rememberRead} onDenied={onDenied} captureNoticeFocus={captureNoticeFocus}/>:
      denied?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:
      <PullToRefresh locale={locale} refreshing={rows.refreshing&&!!rows.visible?.items}
        disabled={!!busy||!rows.visible?.items||rows.busy&&!rows.refreshing} onRefresh={wake}>
        <div className="comms-notice-list">
        <div className="comms-notice-controls">
          {!compact&&<><button id="notice-filter-all" type="button" className="plain-button" aria-label={labels.all} aria-pressed={!onlyUnread} data-selected={!onlyUnread} disabled={!!busy||rows.busy} onClick={()=>chooseFilter(false)}><span className="comms-notice-check"><Icon name="check" density="dense"/></span>{locale==="ar"?"الكل":"Alle"}</button>
          <button id="notice-filter-unread" type="button" className="plain-button" aria-pressed={onlyUnread} data-selected={onlyUnread} disabled={!!busy||rows.busy} onClick={()=>chooseFilter(true)}><span className="comms-notice-check"><Icon name="check" density="dense"/></span>{labels.unread}</button></>}
          <NativeButton id="notice-mark-all" className="comms-notice-mark-all" busy={busy==="all"} busyLabel={dictionary(locale).pending} disabled={!!busy||rows.busy} onClick={()=>void markAll()}>{labels.markAll}</NativeButton>
        </div>
        {error&&<p role="alert">{error}</p>}
        {receipt&&<p role="status">{receipt}</p>}
        {rows.refreshing&&rows.visible?.items&&<AsyncSurface locale={locale} state={{kind:"refreshing",content:null,lastConfirmed:rows.visible.confirmedAt}}/>}
        <AsyncRegion shape="notifications">{rows.visible?.error===undefined&&<AcademicPageItems locale={locale} page={{...rows,notice:undefined,busy:rows.busy&&!rows.refreshing}} moreDisabled={!!busy||rows.refreshing} moreId="notice-more" onMore={()=>afterFocus("notice-more","notice-more")} filteredEmpty={onlyUnread} emptyMessage={locale==="ar"?"لا توجد إشعارات في هذه القائمة.":"In dieser Liste gibt es keine Benachrichtigungen."}>{(entries)=>{
          const visible=entries.filter((item)=>!invalidNoticeIds.has(item.id)&&(!onlyUnread||!item.readAt&&!read[item.id]&&!item.superseded));
          if(!visible.length)return <AsyncSurface locale={locale} state={{kind:"empty",filtered:onlyUnread,message:locale==="ar"?"لا توجد إشعارات في هذه القائمة.":"In dieser Liste gibt es keine Benachrichtigungen."}}/>;
          return <ul className="comms-notice-group group-list">{visible.map((entry)=>{
            const unread=!entry.readAt&&!read[entry.id]&&!entry.superseded;
            return <li key={entry.id}>
              <Link id={`notice-open-${entry.id}`} className="comms-notice-row" href={noticeURL(locale,returnTo,entry.id,fromPreferences)} aria-disabled={!!busy||undefined} onClick={event=>{if(operation.current){event.preventDefault();return;}captureNoticeFocus(`notice-open-${entry.id}`);}}>
                {compact?<span className="teacher-notice-dot" data-unread={unread||undefined} aria-hidden="true"/>:<AccountIcon name="notification"/>}
                <span className="comms-notice-copy">
                  {unread?<strong>{entry.title}</strong>:<span>{entry.title}</span>}
                  {unread&&<small className={compact?"teacher-notice-unread-label":undefined}>{labels.unread}</small>}
                  {entry.contexts?.map((context,index)=>contextText(context,locale)?<small key={index}><bdi>{contextText(context,locale)}</bdi></small>:null)}
                  {entry.contexts?.length===0&&<small>{labels.unavailable}</small>}
                  <small><bdi>{compact?new Intl.DateTimeFormat(locale==="ar"?"ar":"de-DE",{dateStyle:"short",timeStyle:"short"}).format(new Date(entry.createdAt)):new Date(entry.createdAt).toLocaleString(locale==="ar"?"ar":"de-DE")}</bdi></small>
                  {entry.superseded&&<small>{labels.updated}</small>}
                </span>
                <Icon name="chevron"/>
              </Link>
              {!compact&&unread&&<div className="comms-notice-action"><NativeButton id={`notice-mark-${entry.id}`} busy={busy===entry.id} busyLabel={dictionary(locale).pending} disabled={!!busy||rows.busy} onClick={()=>void mark(entry.id)}>{labels.mark}</NativeButton></div>}
            </li>;
          })}</ul>;
        }}</AcademicPageItems>}</AsyncRegion>
        {onlyUnread&&rows.visible?.items&&!rows.visible.items.some(item=>!invalidNoticeIds.has(item.id)&&!item.readAt&&!read[item.id]&&!item.superseded)&&<NativeButton id="notice-clear-filter" type="button" disabled={!!busy||rows.busy} onClick={()=>{afterFocus("notice-clear-filter","notice-filter-all");chooseFilter(false);}}>{dictionary(locale).clearFilter}</NativeButton>}
        {readProblem!==undefined&&<div className="comms-notice-retry">
          {rows.notice!==undefined&&rows.visible?.items&&rows.visible.confirmedAt&&<ConfirmedAt locale={locale} value={rows.visible.confirmedAt}/>}
          <NoticeReadRetry locale={locale} id="notice-read-retry" pending={rows.busy} message={timetableError(locale,readProblem)} retry={()=>{if(rows.busy||operation.current||focusAfter.current?.trigger==="notice-read-retry")return;afterFocus("notice-read-retry");rows.retry();}}/>
        </div>}
        {!compact&&<Link id="notice-preferences" className="plain-button" href={noticePreferencesHref(locale,returnTo,fromPreferences)} onClick={()=>captureNoticeFocus("notice-preferences")}>{labels.preferences}</Link>}
        </div>
      </PullToRefresh>}
  </section>;
}

function NoticeDetail({locale,selected,onRead,onDenied,captureNoticeFocus}:{locale:Locale;selected:string;onRead:(id:string,readAt:string)=>void;onDenied:(broad?:boolean)=>void;captureNoticeFocus:(id:string)=>void}){
  const {persona}=useAccountScope(),labels=copy[locale],router=useRouter();
  const exactReceipt=persona==="teacher"||persona==="admin"||persona==="guardian";
  const [value,setValue]=useState<ReturnType<typeof noticeDestination.parse>>(),[error,setError]=useState("");
  const [retry,setRetry]=useState(0);
  const [pending,setPending]=useState(true);
  const retryFocus=useRef(false);
  useEffect(()=>{
    const abort=new AbortController();
    setPending(true);
    // Compact inbox destinations must not be actionable before the exact read receipt.
    if(exactReceipt)setValue(undefined);
    const route=`/notifications/${selected}` as const;
    void requestApi(`${route}?locale=${locale}`,noticeDestination,{headers:{"X-School-Persona":persona},signal:abort.signal})
      .then(async({data})=>{
        if(abort.signal.aborted)return;
        const reportDestination=data.state==="open"&&data.targets.some(target=>target.kind==="message_report");
        if(reportDestination&&persona!=="admin"){setValue({state:"unavailable"});onDenied(false);return;}
        if(!exactReceipt)setValue(data);
        const receipt=await requestApi(route,noticeReadReceipt,{
          method:"PATCH",headers:webHeaders(persona),signal:abort.signal,body:JSON.stringify({read:true}),
        });
        if(abort.signal.aborted)return;
        if(exactReceipt&&receipt.data.id!==selected)throw new Error("Unmatched notification read receipt");
        if(exactReceipt)setValue(data);
        onRead(selected,receipt.data.readAt);
        setError("");
        window.dispatchEvent(new Event(changed));
        if(data.state==="open"&&data.targets.length===1&&!(persona==="guardian"&&data.targets[0]?.kind==="activity")){
          const target=data.targets[0]!;
          const href=target.kind==="message_report"?(persona==="admin"?`/${locale}/school/more/message-reports?report=${target.id}`:null):schoolResourceLanding(locale,schoolResourceLinkSchema.parse(target));
          if(href)router.replace(href);
        }
      }).catch((problem)=>{
        if(!abort.signal.aborted){
          if(noticeDenied(problem)){setValue({state:"unavailable"});setError("");onDenied(noticeAccountDenied(problem));return;}
          setError(timetableError(locale,problem));
        }
      }).finally(()=>{if(!abort.signal.aborted)setPending(false);});
    return ()=>abort.abort();
  },[selected,persona,exactReceipt,retry,locale,router,onRead,onDenied]);
  useEffect(()=>{if(!pending&&retryFocus.current){retryFocus.current=false;const frame=requestAnimationFrame(()=>{if(document.activeElement===document.body||document.activeElement?.id==="notice-detail-retry") (document.getElementById(error?"notice-detail-retry":"notice-heading"))?.focus({preventScroll:true});});return()=>cancelAnimationFrame(frame);}},[pending,error]);
  const occurrences=new Map<string,number>();
  const links=value?.state==="open"?value.targets.flatMap<{item:NoticeTarget;href:string;targetId:string;context?:ReturnType<typeof noticeContext.parse>}>((item,index)=>{if(persona==="guardian"&&item.kind==="activity")return [];if(item.kind==="message_report"){if(persona!=="admin")return [];const href=`/${locale}/school/more/message-reports?report=${item.id}`;const occurrence=(occurrences.get(href)??0)+1;occurrences.set(href,occurrence);return [{item,href,targetId:noticeTargetId(href,occurrence),context:undefined}];}const external=schoolResourceLinkSchema.parse(item);const href=schoolResourceDestination(locale,external),occurrence=(occurrences.get(href)??0)+1;occurrences.set(href,occurrence);return [{item,href:schoolResourceLanding(locale,external),targetId:noticeTargetId(href,occurrence),context:value.contexts?.[index]}];}):[];
  return <div className="comms-notice-detail" data-notice-ready={!pending&&(!!value||!!error)} data-notice-denied={value?.state==="unavailable"||undefined}>
    {value&&pending&&<AsyncSurface locale={locale} state={{kind:"refreshing",content:null}}/>}
    {error&&<NoticeReadRetry locale={locale} id="notice-detail-retry" message={error} pending={pending} retry={()=>{if(pending)return;retryFocus.current=true;setPending(true);setRetry((n)=>n+1);}}/>}
    {!value&&!error&&<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"detail"}}/>}
    {value&&!links.length&&<p>{labels.unavailable}</p>}
    {links.length>0&&<ul className="comms-notice-group group-list">{links.map(({item,href,context,targetId},index)=><li key={`${item.kind}/${item.id}/${index}`}>
      <Link id={targetId} className="comms-notice-row comms-notice-target" href={href!} onClick={()=>captureNoticeFocus(targetId)}><AccountIcon name="notification"/><span className="comms-notice-copy"><strong>{labels[item.kind]}</strong>{context&&contextText(context,locale)?<small><bdi>{contextText(context,locale)}</bdi></small>:links.length>1&&<small>{new Intl.NumberFormat(locale).format(index+1)}</small>}</span><Icon name="chevron"/></Link>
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
    <div className="editor-action-area native-action-group"><Link className="plain-button" href={`/${locale}/account/preferences?returnTo=${encodeURIComponent(`/${locale}/school/home`)}`}>{labels.preferences}</Link>
    <NativeButton type="button" onClick={()=>{setOffer(null);void dismissPushOnboarding(actor).catch(()=>undefined);}}>{labels.later}</NativeButton></div>
  </section>;
}
export function PushPreferences({locale,showCorrespondence=true,onWorkingChange}:{locale:Locale;showCorrespondence?:boolean;onWorkingChange?:(value:boolean)=>void}){
  const actor=useAccountScope();
  return <ScopedPushPreferences key={JSON.stringify([actor.accountId,actor.sessionId,actor.persona])} locale={locale} showCorrespondence={showCorrespondence} onWorkingChange={onWorkingChange}/>;
}
function ScopedPushPreferences({locale,showCorrespondence,onWorkingChange}:{locale:Locale;showCorrespondence:boolean;onWorkingChange?:(value:boolean)=>void}){
  const actor=useAccountScope(),labels=copy[locale];
  const [option,setOption]=useState<Awaited<ReturnType<typeof prepareBrowserPush>>>();
  const [state,setState]=useState<"loading"|"enabled"|"denied"|"disabled"|"unavailable"|"notConfigured"|"install">("loading");
  const [preference,setPreference]=useState<Locale>();
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>onWorkingChange?.(busy),[busy,onWorkingChange]);
  const [revision,setRevision]=useState(0),[reading,setReading]=useState(true),[readFailed,setReadFailed]=useState(false);
  const togglePending=useRef(false),readPending=useRef(false),alive=useRef(false),retryFocus=useRef(false),deferredDeviceRead=useRef(false),toggleFocus=useRef(false);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  function retryDevice(){if(togglePending.current||readPending.current)return;readPending.current=true;retryFocus.current=true;setReading(true);setRevision(n=>n+1);}
  useEffect(()=>{
    if(togglePending.current){deferredDeviceRead.current=true;return;}
    const abort=new AbortController();readPending.current=true;setReading(true);
    const options={signal:abort.signal,headers:{"X-School-Persona":actor.persona}};
    if(showCorrespondence)void requestApi(`/account/preferences?locale=${locale}`,preferencesSchema,options)
      .then(({data})=>{if(!abort.signal.aborted)setPreference(data.correspondenceLocale);}).catch(()=>undefined);
    const settle=()=>{if(!abort.signal.aborted){readPending.current=false;setReading(false);}};
    if(!standaloneOnIPhone()){setState("install");setReadFailed(false);settle();}
    else if(!browserPushSupported()){setState("unavailable");setReadFailed(false);settle();}
    else {
      const fail=()=>{setOption(undefined);setState(old=>old==="loading"?"unavailable":old);setReadFailed(true);settle();};
      const finish=setTimeout(()=>{if(!abort.signal.aborted){fail();abort.abort();}},5000);
      void prepareBrowserPush(actor,abort.signal).then(async(output)=>{
        if(abort.signal.aborted)return;
        if(!output){setOption(undefined);setState("notConfigured");setReadFailed(false);return;}
        const active=output.needsRotation?false:await reconcileBrowserPush(actor,abort.signal);
        if(!abort.signal.aborted){setOption(output);setState(active?"enabled":Notification.permission==="denied"?"denied":"disabled");setReadFailed(false);setError("");}
      }).catch(()=>{if(!abort.signal.aborted)fail();}).finally(()=>{clearTimeout(finish);settle();});
      return ()=>{clearTimeout(finish);abort.abort();};
    }
    return ()=>abort.abort();
  },[actor.accountId,actor.sessionId,actor.persona,locale,revision,showCorrespondence]);
  useEffect(()=>{
    if(!browserPushSupported()||!standaloneOnIPhone())return;
    let previous=Notification.permission;
    function permissionWake(){if(document.hidden||togglePending.current||readPending.current)return;const next=Notification.permission;if(next!==previous){previous=next;setRevision(n=>n+1);}}
    window.addEventListener("focus",permissionWake);document.addEventListener("visibilitychange",permissionWake);
    return()=>{window.removeEventListener("focus",permissionWake);document.removeEventListener("visibilitychange",permissionWake);};
  },[state]);
  useEffect(()=>{if(!reading&&retryFocus.current){retryFocus.current=false;const frame=requestAnimationFrame(()=>{if(document.activeElement===document.body||document.activeElement?.id==="notice-device-retry")document.getElementById(readFailed?"notice-device-retry":state==="enabled"||state==="disabled"?"notice-device-switch":"notice-device-heading")?.focus({preventScroll:true});});return()=>cancelAnimationFrame(frame);}},[reading,readFailed,state]);
  async function toggle(){
    if(togglePending.current||readPending.current||readFailed||!option)return;
    togglePending.current=true;toggleFocus.current=true;setBusy(true);setError("");
    try{
      if(state==="enabled"){await disableBrowserPush(actor);if(alive.current)setState("disabled");}
      else if(option){const result=await activateBrowserPush(actor,option);if(alive.current)setState(result);}
    }catch(problem){if(alive.current)setError(timetableError(locale,problem));}
    finally{togglePending.current=false;if(alive.current){setBusy(false);if(deferredDeviceRead.current){deferredDeviceRead.current=false;setRevision(n=>n+1);}}}
  }
  useEffect(()=>{if(!busy&&toggleFocus.current){toggleFocus.current=false;const frame=requestAnimationFrame(()=>{if(document.activeElement===document.body||document.activeElement?.id==="notice-device-switch")document.getElementById(state==="enabled"||state==="disabled"?"notice-device-switch":"notice-device-heading")?.focus({preventScroll:true});});return()=>cancelAnimationFrame(frame);}},[busy,state]);
  return <section>
    <h2 id="notice-device-heading" tabIndex={-1} className="reference-preference-heading">{showCorrespondence?labels.device:labels.title}</h2>
    <div className="reference-preference-device auth-form">
    {state==="loading"&&<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"settings"}}/>}
    {showCorrespondence&&preference&&<p>{labels.correspondence} · {labels[preference]}</p>}
    {state==="install"&&<p>{labels.install}</p>}
    {state==="unavailable"&&!readFailed&&<p>{labels.pushUnavailable}</p>}
    {state==="notConfigured"&&<p>{labels.notConfigured}</p>}
    {state==="denied"&&<p>{labels.denied}</p>}
    {state==="enabled"&&<p role="status">{labels.enabled}</p>}
    {(state==="enabled"||state==="disabled")&&<NativeChoiceRow id="notice-device-switch" kind="switch" disabled={busy||reading||readFailed} checked={state==="enabled"}
      onChange={()=>void toggle()}>{labels.device}</NativeChoiceRow>}
    {busy&&<p role="status">{dictionary(locale).pending}</p>}
    {state!=="loading"&&reading&&<AsyncSurface locale={locale} state={{kind:"refreshing",content:null}}/>}
    {readFailed&&<NoticeReadRetry locale={locale} id="notice-device-retry" message={labels.pushUnavailable} pending={reading} retry={retryDevice}/>}
    {error&&<p role="alert">{error}</p>}
    </div>
  </section>;
}
