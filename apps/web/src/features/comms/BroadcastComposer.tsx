"use client";

import { NativeOverlay } from "@/ui/NativeOverlays";
import { ActiveTask } from "@/ui/ScreenMode";
import { NativeActionGroup,NativeButton,NativeMultiline,NativeScopeSelect } from "@/ui/NativeControls";
import {useEffect,useLayoutEffect,useRef,useState,type FormEvent} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useBroadcastBrowse} from "@/ui/Shell";
import {
  composeBroadcastCopy,broadcastDraft,broadcastOptions,broadcastPreview,broadcastReceipt,broadcastSent,
  type BroadcastKind,type BroadcastDraft,type BroadcastPreview,type BroadcastReceipt,type Locale,
} from "@madrasty/contracts";
import {ApiResponseError} from "@/api/client";
import {useSchoolCommand} from "@/api/commands";
import {Icon} from "@/ui/Icon";
import {AcademicPageItems,useAcademicPage} from "@/features/academics/shared";
import {timetableError,useTimetableRead} from "@/features/school/timetable/shared";
import {useAccountScope} from "@/ui/AccountScope";
import {AsyncRegion,AsyncSurface} from "@/ui/AsyncSurface";
import {ConfirmedAt} from "@/ui/RecordValues";
import {dictionary} from "@/i18n";

const copy={
  ar:{title:"إعلانات المدرسة",compose:"إعلان جديد",history:"الإعلانات المنشورة",
    audience:"الجمهور",all_guardians:"جميع أولياء الأمور",class_guardians:"أولياء أمور الفصل",all_teachers:"جميع المعلمين",class:"الفصل",
    ar:"العربية",de:"الألمانية",subject:"العنوان",body:"نص الإعلان",preview:"معاينة الإعلان",edit:"تعديل المسودة",
    confirm:"تأكيد النشر",preparing:"جارٍ تجهيز المعاينة",publishing:"جارٍ النشر",count:"عدد المستلمين",
    stale:"انتهت صلاحية المعاينة أو تغيّر المستلمون. أنشئ معاينة جديدة قبل النشر.",until:"المعاينة صالحة حتى",
    noRecipients:"لا يوجد مستلمون مخوّلون لهذا الإعلان.",published:"نُشرت الرسالة الجماعية",waiting:"بانتظار التجهيز",queued:"أصبح جاهزًا للتسليم",
    skipped:"خارج نطاق التوصيل",email:"البريد الإلكتروني",emailPending:"قيد الانتظار",emailAccepted:"قبله المزوّد",emailDelivered:"تم التسليم",emailUnresolved:"بحاجة لمتابعة",reload:"تحديث"},
  de:{title:"Mitteilungen",compose:"Neue Mitteilung",history:"Veröffentlichte Mitteilungen",
    audience:"Zielgruppe",all_guardians:"Alle Sorgeberechtigten",class_guardians:"Sorgeberechtigte der Klasse",all_teachers:"Alle Lehrkräfte",class:"Klasse",
    ar:"Arabisch",de:"Deutsch",subject:"Titel",body:"Text der Mitteilung",preview:"Vorschau erstellen",edit:"Entwurf bearbeiten",
    confirm:"Veröffentlichung bestätigen",preparing:"Vorschau wird erstellt",publishing:"Wird veröffentlicht",count:"Anzahl der Empfänger",
    stale:"Die Vorschau ist abgelaufen oder die Zielgruppe hat sich geändert. Erstelle eine neue Vorschau.",
    until:"Vorschau gültig bis",noRecipients:"Für diese Mitteilung gibt es keine berechtigten Empfänger.",published:"Mitteilung veröffentlicht",
    waiting:"Wartet auf Vorbereitung",queued:"Für die Zustellung vorbereitet",skipped:"Nicht mehr zustellberechtigt",
    email:"E-Mail",emailPending:"In der Warteschlange",emailAccepted:"Vom Anbieter angenommen",emailDelivered:"Zugestellt",
    emailUnresolved:"Prüfung erforderlich",reload:"Aktualisieren"},
} as const;
const locales=["ar","de"] as const;
const emptyCopy=()=>({ar:{title:"",body:""},de:{title:"",body:""}});
const sentList=broadcastSent.array();
type ComposeDraft={kind?:BroadcastKind;classId:string;language:Locale;content:ReturnType<typeof emptyCopy>; translated?:boolean};

const emptyDraft=(locale:Locale):ComposeDraft=>({classId:"",language:locale,content:emptyCopy()});
const readDenied=(problem:unknown)=>problem instanceof ApiResponseError&&[401,403,404].includes(problem.status);
const commandDenied=(problem:unknown)=>problem instanceof ApiResponseError&&[401,403].includes(problem.status);
type BroadcastNavigation=EventTarget&{traverseTo:(key:string)=>{committed:Promise<unknown>;finished:Promise<unknown>}};
type BroadcastHistoryEvent=Event&{navigationType?:string;destination?:{sameDocument?:boolean;key?:string}};

export function BroadcastHub({locale,contact=false}:{locale:Locale;contact?:boolean}){
  const [epoch,setEpoch]=useState(0);
  return <BroadcastScope key={epoch} locale={locale} contact={contact} retryDenied={()=>setEpoch(n=>n+1)}/>;
}
function BroadcastScope({locale,contact,retryDenied}:{locale:Locale;contact:boolean;retryDenied:()=>void}){
  const labels=copy[locale],{persona}=useAccountScope(),router=useRouter(),browse=useBroadcastBrowse();
  const [initialBrowse]=useState(()=>contact?undefined:browse?.peek());
  const restoreCount=initialBrowse?.loadedCount??0;
  const [expandedIds,setExpandedIds]=useState<string[]>(initialBrowse?.expandedIds??[]);
  const [publicationTarget,setPublicationTarget]=useState<string>();
  const [mode,setMode]=useState<"compose"|"history">(contact?"compose":"history");
  const [historyStarted,setHistoryStarted]=useState(!contact);
  const [refresh,setRefresh]=useState(0),[confirmExit,setConfirmExit]=useState(false);
  const [busy,setBusy]=useState(false),pendingRef=useRef(false);
  const exitTrigger=useRef<HTMLElement|null>(null),exitAction=useRef<(()=>void)|undefined>(undefined);
  const detachExitGuard=useRef<(()=>void)|undefined>(undefined);
  const [draft,setDraft]=useState<ComposeDraft>(()=>emptyDraft(locale));
  const [review,setReview]=useState<BroadcastPreview>(),[receipt,setReceipt]=useState<BroadcastReceipt>();
  const [error,setError]=useState("");
  const [touched,setTouched]=useState<string[]>([]),[fieldErrors,setFieldErrors]=useState<Record<string,string>>({});
  const [denied,setDenied]=useState(false),deniedRef=useRef(false),command=useSchoolCommand(persona);
  const options=useTimetableRead(persona==="guardian"||denied?null:"/broadcasts/options",broadcastOptions,refresh);
  const sent=useAcademicPage(historyStarted&&persona!=="guardian"&&!denied?"/broadcasts?limit=25":null,sentList,refresh,true,true,undefined,restoreCount);
  const date=(date:string)=>new Date(date).toLocaleString(locale==="ar"?"ar":"de-DE");
  const count=(n:number)=>new Intl.NumberFormat(locale).format(n);
  const dirty=!!review||!!draft.kind||!!draft.classId||Object.values(draft.content).some(value=>!!(value.title||value.body));
  const permissionDenied=denied||readDenied(options.value?.error)||readDenied(sent.visible?.error);
  const choice=options.value?.data;
  const optionError=options.value?.error;
  const noScope=!!choice&&!(choice.schoolWide||choice.classes.length);
  const denyScope=()=>{deniedRef.current=true;setDenied(true);setDraft(emptyDraft(locale));setReview(undefined);setReceipt(undefined);setError("");setTouched([]);setFieldErrors({});setExpandedIds([]);setPublicationTarget(undefined);setConfirmExit(false);if(!contact)browse?.forget();};
  useLayoutEffect(()=>{if(permissionDenied&&!denied)denyScope();},[permissionDenied,denied]);
  useEffect(()=>{if(noScope&&!optionError&&!options.pending&&!pendingRef.current){setDraft(emptyDraft(locale));setReview(undefined);setReceipt(undefined);setError("");setTouched([]);setFieldErrors({});setExpandedIds([]);if(!contact)browse?.forget();}},[noScope,optionError,options.pending,busy,locale,contact,browse]);
  useEffect(()=>{
    const wake=()=>{if(!pendingRef.current)setRefresh((number)=>number+1);};
    window.addEventListener("focus",wake);window.addEventListener("online",wake);
    return ()=>{window.removeEventListener("focus",wake);window.removeEventListener("online",wake);};
  },[]);
  useLayoutEffect(()=>{
    if(contact||mode!=="history"||dirty||busy||permissionDenied||options.pending||!choice||!(choice.schoolWide||choice.classes.length)||sent.refreshing||!sent.visible?.items)return;
    const rows=sent.visible.items;
    browse?.remember({loadedCount:rows.length,expandedIds:expandedIds.filter(id=>rows.some(row=>row.id===id))});
  },[browse,contact,mode,dirty,busy,permissionDenied,options.pending,choice,sent.refreshing,sent.visible?.items,expandedIds]);
  useLayoutEffect(()=>{
    const unload=(event:BeforeUnloadEvent)=>{if(dirty||pendingRef.current){event.preventDefault();event.returnValue="";}};
    const request=(commit:()=>void,origin:HTMLElement|null)=>{
      if(pendingRef.current)return;
      exitAction.current=commit;exitTrigger.current=origin;setConfirmExit(true);
    };
    const link=(event:MouseEvent)=>{
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey||!(event.target instanceof Element))return;
      const anchor=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download")||anchor.getAttribute("href")?.startsWith("#"))return;
      const target=new URL(anchor.href);
      if(target.origin!==window.location.origin||target.href===window.location.href||!dirty&&!pendingRef.current)return;
      event.preventDefault();event.stopPropagation();
      const href=target.pathname+target.search+target.hash;
      request(()=>{if(anchor.classList.contains("more-back-link"))router.replace(href);else router.push(href);},anchor);
    };
    const navigation=(window as Window&{navigation?:BroadcastNavigation}).navigation;
    const traverse=(event:Event)=>{
      const {navigationType,destination}=event as BroadcastHistoryEvent;
      if(!navigation||!event.cancelable||navigationType!=="traverse"||!destination?.sameDocument||!destination.key||!dirty&&!pendingRef.current)return;
      event.preventDefault();const key=destination.key;
      request(()=>{const {committed,finished}=navigation.traverseTo(key);void Promise.all([committed,finished]).catch(()=>{});},document.activeElement instanceof HTMLElement?document.activeElement:null);
    };
    navigation?.addEventListener("navigate",traverse);document.addEventListener("click",link,true);window.addEventListener("beforeunload",unload);
    const detach=()=>{navigation?.removeEventListener("navigate",traverse);document.removeEventListener("click",link,true);window.removeEventListener("beforeunload",unload);};
    detachExitGuard.current=detach;return()=>{detach();detachExitGuard.current=undefined;};
  },[dirty,router]);
  const restoreHistoryFocus=useRef<string|undefined>(undefined);
  const historyFocus=useRef<string|undefined>(undefined);
  const retryFocus=useRef<string|undefined>(undefined);
  const retryOptions=()=>{retryFocus.current="broadcast-options-retry";options.retry();};
  const retryHistory=()=>{retryFocus.current="broadcast-history-retry";sent.retry();};
  useLayoutEffect(()=>{
    const id=retryFocus.current;
    if(!id||options.pending||sent.busy||sent.refreshing)return;
    const active=document.activeElement;
    if(active===document.body||active?.id===id||active?.id==="broadcast-heading"){
      const target=document.getElementById(id)??(id==="broadcast-history-more"&&sent.visible?.items?.length?document.getElementById(`broadcast-history-${sent.visible.items.at(-1)?.id}`):null)??document.getElementById("broadcast-heading");target?.focus({preventScroll:true});
    }
    retryFocus.current=undefined;
  },[options.pending,sent.busy,sent.refreshing,options.value,sent.visible]);
  useLayoutEffect(()=>{
    const id=restoreHistoryFocus.current;
    if(mode!=="history"||!id||sent.refreshing||!sent.visible)return;
    const active=document.activeElement;
    if(active===document.body||active?.id==="broadcast-history-mode") (document.getElementById(id)??document.getElementById("broadcast-heading"))?.focus({preventScroll:true});
    restoreHistoryFocus.current=undefined;
  },[mode,sent.visible,sent.refreshing]);
  const exitLabel=locale==="ar"?"تجاهل المسودة؟":"Entwurf verwerfen?";
  const shape=mode==="compose"?"excuse":"list";
  useLayoutEffect(()=>{
    if(mode!=="history"||!publicationTarget||sent.refreshing||sent.busy||sent.visible?.error||sent.notice!==undefined||!sent.visible?.items?.some(item=>item.id===publicationTarget))return;
    document.getElementById(`broadcast-history-${publicationTarget}`)?.focus();
    setPublicationTarget(undefined);
  },[mode,publicationTarget,sent.refreshing,sent.busy,sent.visible,sent.notice]);
  const historyReady=permissionDenied||!!optionError&&!choice||!!choice&&(!(choice.schoolWide||choice.classes.length)||!!sent.visible&&!sent.refreshing);
  return <section className="comms-broadcast-screen" data-mode={mode} data-broadcast-ready={mode==="history"&&historyReady} data-broadcast-denied={permissionDenied||noScope}>
    {(mode==="compose"||dirty||busy)&&persona!=="guardian"&&!permissionDenied&&<ActiveTask/>}
    <header className="comms-broadcast-header">{contact&&<Link className="plain-button native-button" href={`/${locale}/school/messages`} aria-disabled={busy}>{locale==="ar"?"العودة إلى التواصل":"Zurück zu Kontakt"}</Link>}<h1 id="broadcast-heading" tabIndex={-1}>{labels.title}</h1><button id="broadcast-reload" type="button" className="comms-icon-button" aria-label={labels.reload} disabled={busy||options.pending} onClick={()=>{if(!pendingRef.current){if(permissionDenied)retryDenied();else setRefresh(n=>n+1);}}}><Icon name="retry"/></button></header>
      <NativeOverlay open={confirmExit} onDismiss={()=>setConfirmExit(false)} className="comms-report-confirmation" trigger={exitTrigger} restoreFallback aria-label={exitLabel}>
        <h2>{exitLabel}</h2><NativeActionGroup>
          <NativeButton autoFocus onClick={()=>setConfirmExit(false)}>{locale==="ar"?"إكمال التعديل":"Weiter bearbeiten"}</NativeButton>
          <NativeButton variant="destructive" disabled={busy} onClick={()=>{if(pendingRef.current)return;const commit=exitAction.current;detachExitGuard.current?.();setConfirmExit(false);setDraft(emptyDraft(locale));setReview(undefined);setReceipt(undefined);setError("");exitAction.current=undefined;commit?.();}}>{locale==="ar"?"تجاهل المسودة":"Entwurf verwerfen"}</NativeButton>
        </NativeActionGroup>
      </NativeOverlay>
      {persona!=="guardian"&&(permissionDenied?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:<>
        {optionError!==undefined&&<div className="notice"><p role="alert">{timetableError(locale,optionError)}</p>{options.value?.confirmedAt&&<ConfirmedAt locale={locale} value={options.value.confirmedAt}/>}<NativeButton id="broadcast-options-retry" busy={options.pending} busyLabel={dictionary(locale).loading} disabled={busy} onClick={retryOptions}>{dictionary(locale).retry}</NativeButton></div>}
        {!choice?(!optionError&&<AsyncSurface locale={locale} state={{kind:"initialLoading",shape}}/>):
        !(choice.schoolWide||choice.classes.length)?<AsyncSurface locale={locale} state={{kind:"empty",message:labels.noRecipients}}/>:<><div className="comms-broadcast-navigation comms-segments">
          <button id="broadcast-compose-mode" type="button" aria-label={labels.compose} aria-pressed={mode==="compose"} disabled={busy} onClick={()=>{if(!pendingRef.current)setMode("compose");}}><span className="broadcast-segment-check"><Icon name="check" density="dense"/></span><span className="broadcast-navigation-label">{locale==="ar"?"جديد":"Neu"}</span></button>
          <button id="broadcast-history-mode" type="button" aria-label={labels.history} aria-pressed={mode==="history"} disabled={busy} onClick={()=>{if(!pendingRef.current){restoreHistoryFocus.current=historyFocus.current;setMode("history");setHistoryStarted(true);setRefresh(n=>n+1);}}}><span className="broadcast-segment-check"><Icon name="check" density="dense"/></span><span className="broadcast-navigation-label">{locale==="ar"?"المنشورة":"Veröffentlicht"}</span></button>
      </div>
      {mode==="compose"?<BroadcastComposer locale={locale} options={choice} savedDraft={draft} saveDraft={setDraft} busy={busy} setBusy={setBusy} pendingRef={pendingRef} deniedRef={deniedRef} command={command} review={review} setReview={setReview} receipt={receipt} setReceipt={setReceipt} error={error} setError={setError} touched={touched} setTouched={setTouched} fieldErrors={fieldErrors} setFieldErrors={setFieldErrors} denyScope={denyScope} published={()=>setRefresh((n)=>n+1)} openPublished={id=>{if(!dirty&&!pendingRef.current){setPublicationTarget(id);setExpandedIds(old=>old.includes(id)?old:[...old,id]);setMode("history");setHistoryStarted(true);setRefresh(n=>n+1);}}}/>:<>
        {publicationTarget&&!sent.refreshing&&!sent.busy&&!sent.visible?.error&&sent.notice===undefined&&sent.visible?.items&&!sent.visible.items.some(item=>item.id===publicationTarget)&&<p role="status">{locale==="ar"?"المنشور المؤكد غير ظاهر في الصفحة الحالية. حدّث السجل أو اعرض المزيد.":"Die bestätigte Mitteilung ist auf dieser Seite nicht sichtbar. Aktualisiere die Liste oder zeige weitere Einträge an."}</p>}
        {sent.refreshing&&sent.visible?.items&&<AsyncSurface locale={locale} state={{kind:"refreshing",content:null,lastConfirmed:sent.visible.confirmedAt}}/>}
        <AsyncRegion shape="list"><AcademicPageItems locale={locale} page={sent} moreId="broadcast-history-more" onMore={()=>{retryFocus.current="broadcast-history-more";}}>{(entries)=><ul className="comms-broadcast-history" onFocusCapture={event=>{if(event.target.id)historyFocus.current=event.target.id;}}>
        {entries.map((item)=><li key={item.id}>
          <details open={expandedIds.includes(item.id)} onToggle={event=>{const open=event.currentTarget.open;setExpandedIds(old=>open?(old.includes(item.id)?old:[...old,item.id]):old.filter(id=>id!==item.id));}}><summary id={`broadcast-history-${item.id}`} className="comms-broadcast-row"><span><strong><bdi>{item.copy[locale].title}</bdi></strong><small className="comms-broadcast-meta"><bdi>{date(item.publishedAt)}</bdi></small>
            <small data-broadcast-publication-status>{locale==="ar"?"نُشر في التطبيق":"In der App veröffentlicht"}</small>
            <small data-broadcast-dispatch-summary>{labels.waiting} · {count(item.dispatch.pending)} · {labels.queued} · {count(item.dispatch.queued)}</small>
            <small data-broadcast-email-summary>{labels.email}: {labels.emailDelivered} · {count(item.emailDelivery.delivered)}</small>
          </span><Icon name="chevronDown"/></summary><div className="comms-broadcast-detail">
            <p>{item.audience.kind==="class_guardians"?(locale==="ar"?"أولياء الأمور":"Sorgeberechtigte"):labels[item.audience.kind]} {item.audience.kind==="class_guardians"&&<>· <bdi>{locale==="ar"?item.classAr:item.classDe}</bdi></>}</p>
            <p>{labels.count} · {count(item.recipientCount)}</p>
            <ul className="comms-broadcast-counts">
              <li>{labels.waiting} · {count(item.dispatch.pending)}</li>
              <li>{labels.queued} · {count(item.dispatch.queued)}</li>
              <li>{labels.skipped} · {count(item.dispatch.suppressed)}</li>
            </ul>
            <p>{labels.email}</p>
            <ul className="comms-broadcast-counts">
              <li>{labels.emailPending} · {count(item.emailDelivery.pending)}</li>
              <li>{labels.emailAccepted} · {count(item.emailDelivery.accepted)}</li>
              <li>{labels.emailDelivered} · {count(item.emailDelivery.delivered)}</li>
              <li>{labels.emailUnresolved} · {count(item.emailDelivery.unresolved)}</li>
            </ul>
            {locales.map((language)=><BroadcastText key={language} locale={language} {...item.copy[language]} heading={labels[language]}/>)}
          </div></details>
        </li>)}
      </ul>}</AcademicPageItems></AsyncRegion>
      {sent.notice!==undefined&&sent.visible?.items&&<div className="comms-notice-retry">
        {sent.visible.confirmedAt&&<ConfirmedAt locale={locale} value={sent.visible.confirmedAt}/>}
        <NativeButton id="broadcast-history-retry" busy={sent.refreshing} busyLabel={dictionary(locale).loading} disabled={sent.busy} onClick={retryHistory}>{dictionary(locale).retry}</NativeButton>
      </div>}
      </>}</>}
      </>)}
  </section>;
}

type Options=ReturnType<typeof broadcastOptions.parse>;
function BroadcastComposer({locale,options,published,openPublished,savedDraft,saveDraft,busy,setBusy,pendingRef,command,review,setReview,receipt,setReceipt,error,setError,denyScope,deniedRef,touched,setTouched,fieldErrors,setFieldErrors}:{
  locale:Locale;options:Options;published:()=>void;savedDraft:ComposeDraft;saveDraft:(update:(old:ComposeDraft)=>ComposeDraft)=>void;busy:boolean;setBusy:(busy:boolean)=>void;
  pendingRef:{current:boolean};deniedRef:{current:boolean};command:ReturnType<typeof useSchoolCommand>;review:BroadcastPreview|undefined;setReview:(value:BroadcastPreview|undefined)=>void;
  openPublished:(id:string)=>void;
  receipt:BroadcastReceipt|undefined;setReceipt:(value:BroadcastReceipt|undefined)=>void;error:string;setError:(value:string)=>void;denyScope:()=>void;touched:string[];setTouched:(update:(old:string[])=>string[])=>void;fieldErrors:Record<string,string>;setFieldErrors:(update:Record<string,string>|((old:Record<string,string>)=>Record<string,string>))=>void;
}){
  const labels=copy[locale];
  const {kind,classId,language,content,translated}=savedDraft;
  const effectiveCopy=composeBroadcastCopy(locale,content[locale],translated?content[locale==="ar"?"de":"ar"]:undefined);
  const setKind=(kind?:BroadcastKind)=>saveDraft(old=>({...old,kind}));
  const setClassId=(classId:string)=>saveDraft(old=>({...old,classId}));
  const setLanguage=(language:Locale)=>saveDraft(old=>({...old,language}));
  const setContent=(update:(old:ComposeDraft["content"])=>ComposeDraft["content"])=>saveDraft(old=>({...old,content:update(old.content)}));
  const available:BroadcastKind[]=[
    ...(options.schoolWide?["all_guardians","all_teachers"] as const:[]),
    ...(options.classes.length?["class_guardians"] as const:[]),
  ];
  const chosen=kind&&available.includes(kind)?kind:undefined;
  const classRef=options.classes.find((item)=>item.id===classId)?.id;
  const draft=broadcastDraft.safeParse({
    audience:chosen==="class_guardians"?{kind:chosen,classId:classRef}:{kind:chosen},copy:effectiveCopy,
  });
  const formatter=new Intl.NumberFormat(locale);
  const total=review?review.counts.ar+review.counts.de:0;
  const reviewedClassId=review?.audience.kind==="class_guardians"?review.audience.classId:undefined;
  const reviewClass=options.classes.find((item)=>item.id===reviewedClassId);
  const reviewScopeValid=!!review&&available.includes(review.audience.kind)&&(review.audience.kind!=="class_guardians"||!!reviewClass);
  const mark=(key:string)=>setTouched(old=>old.includes(key)?old:[...old,key]);
  const required=locale==="ar"?"أكمل هذا الحقل":"Bitte dieses Feld ausfüllen";
  const fieldError=(key:string,invalid:boolean)=>fieldErrors[key]||(touched.includes(key)&&invalid?required:undefined);
  const audienceError=fieldError("audience",!chosen),classError=fieldError("class",!classRef);
  const bodyError=(language:Locale)=>fieldError(`body-${language}`,!content[language].body.trim());
  const incompleteTranslation=translated&&locales.some(l=>!content[l].body.trim());
  const priorReview=useRef(review),priorReceipt=useRef(receipt),priorError=useRef(error);
  useLayoutEffect(()=>{
    let target:string|undefined;
    if(review&&review!==priorReview.current)target="broadcast-preview-heading";
    else if(receipt&&receipt!==priorReceipt.current)target="broadcast-publish-receipt";
    else if(error&&error!==priorError.current)target="broadcast-editor-error";
    else if(priorReview.current&&!review)target="broadcast-audience";
    priorReview.current=review;priorReceipt.current=receipt;priorError.current=error;
    if(target)document.getElementById(target)?.focus();
  },[review,receipt,error]);
  useEffect(()=>{if(review&&!reviewScopeValid&&!busy&&!pendingRef.current){setReview(undefined);setError(labels.stale);}},[review,reviewScopeValid,busy]);
  const reportFailure=(problem:unknown)=>{
    if(commandDenied(problem)){denyScope();return;}
    const fields=problem instanceof ApiResponseError?problem.fields:undefined;
    const mapped:Record<string,string>={};
    for(const key of Object.keys(fields??{})){
      const target=key.includes("classId")?"class":key.startsWith("audience")?"audience":key.includes("body")?`body-${key.includes(".ar")?"ar":key.includes(".de")?"de":language}`:undefined;
      if(target)mapped[target]=timetableError(locale,problem);
    }
    setFieldErrors(mapped);setError(timetableError(locale,problem));
    const target=Object.keys(mapped)[0];
    if(target?.startsWith("body-"))setLanguage(target.slice(5) as Locale);
    if(target)requestAnimationFrame(()=>document.getElementById(`broadcast-${target}`)?.focus());
  };
  const change=(language:Locale,field:keyof BroadcastDraft["copy"]["ar"],value:string)=>
    setContent((old)=>({...old,[language]:{...old[language],[field]:value}}));
  async function preview(event:FormEvent){
    event.preventDefault();
    if(pendingRef.current||!draft.success||busy)return;
    pendingRef.current=true;setBusy(true);setError("");setFieldErrors({});setReceipt(undefined);
    try{const result=await command("/broadcasts/preview","POST",draft.data,broadcastPreview);if(!deniedRef.current)setReview(result);}
    catch(problem){if(!deniedRef.current)reportFailure(problem);}
    finally{pendingRef.current=false;setBusy(false);}
  }
  async function confirm(){
    if(pendingRef.current||!review||!reviewScopeValid||busy||!total)return;
    // The server owns expiry and checks for a committed receipt before deciding to publish.
    pendingRef.current=true;setBusy(true);setError("");
    try{
      const result=await command("/broadcasts","POST",{previewId:review.previewId},broadcastReceipt);
      if(deniedRef.current)return;
      setReceipt(result);setTouched(()=>[]);setFieldErrors({});
      saveDraft(old=>({...old,content:emptyCopy(),kind:undefined,classId:""}));setReview(undefined);published();
    }catch(problem){
      if(deniedRef.current)return;
      if(problem instanceof ApiResponseError&&[404,409].includes(problem.status)){
        setReview(undefined);setError(labels.stale);
      }else reportFailure(problem);
    }finally{pendingRef.current=false;setBusy(false);}
  }

  return <div className="comms-broadcast-editor">
    {error&&<p id="broadcast-editor-error" tabIndex={-1} role="alert">{error}</p>}
    {receipt&&<><p id="broadcast-publish-receipt" tabIndex={-1} role="status">{labels.published} · {labels.count} {formatter.format(receipt.recipientCount)}</p>{!kind&&!classId&&Object.values(content).every(item=>!item.title&&!item.body)&&<NativeButton disabled={busy} onClick={()=>openPublished(receipt.publicationId)}>{locale==="ar"?"عرض المنشور":"Mitteilung ansehen"}</NativeButton>}</>}
    {review?<section className="comms-broadcast-review native-surface">
      <h2 id="broadcast-preview-heading" tabIndex={-1}>{labels.preview}</h2>
      <p data-preview-audience>{reviewClass?(locale==="ar"?"أولياء الأمور":"Sorgeberechtigte"):labels[review.audience.kind]} {reviewClass&&<>· <bdi>{locale==="ar"?reviewClass.nameAr:reviewClass.nameDe}</bdi></>}</p>
      <p>{labels.count} · {formatter.format(total)}</p>
      {!total&&<p role="status">{labels.noRecipients}</p>}
      {locales.map((language)=><BroadcastText key={language} locale={language} heading={`${labels[language]} · ${formatter.format(review.counts[language])}`}
        {...review.copy[language]}/>)}
      <p data-preview-channel-summary>{locale==="ar"?"نشر في التطبيق ومحادثات خاصة. لا يوجد رد جماعي. التسليم مسجل بشكل مستقل.":"App-Mitteilung und private Unterhaltungen. Keine Gruppen-Antwort; Zustellung wird getrennt erfasst."}</p>
      <p>{labels.until} · <bdi>{new Date(review.expiresAt).toLocaleTimeString(locale==="ar"?"ar":"de-DE",{hour:"2-digit",minute:"2-digit"})}</bdi></p>
      <details data-preview-delivery-help><summary>{locale==="ar"?"كيف يتم الإرسال؟":"Wie erfolgt die Zustellung?"}</summary>
        <p>{locale==="ar"?"يتم النشر بعد التأكيد. عدد المستلمين المخوّلين في المعاينة لا يعني أن الرسالة وصلت إليهم. حالة التسليم تظهر بشكل مستقل في سجل الإعلانات.":"Die Mitteilung wird nach Bestätigung veröffentlicht. Die Anzahl der berechtigten Empfänger in der Vorschau ist keine Zustellbestätigung. Der Zustellstatus erscheint getrennt im Verlauf."}</p>
        <p>{locale==="ar"?"القناة: إعلان المدرسة والمحادثات الخاصة بشؤون المدرسة. الردّ متاح فقط حسب صلاحية المحادثة الفردية، وليس ردًا جماعيًا. حالة الإشعارات والبريد منفصلة.":"Kanal: Schulmitteilung und private Unterhaltungen mit der Schulverwaltung. Antworten hängen von den Rechten der jeweiligen Unterhaltung ab; es gibt keine Gruppen-Antwort. Benachrichtigungs- und E-Mail-Status sind getrennt."}</p>
      </details>
      <NativeActionGroup>
        <NativeButton type="button" variant="primary" busy={busy} busyLabel={labels.publishing} disabled={!total||!reviewScopeValid} onClick={()=>void confirm()}>{labels.confirm}</NativeButton>
        <NativeButton type="button" disabled={busy} onClick={()=>{setReview(undefined);setError("");}}>{labels.edit}</NativeButton>
      </NativeActionGroup>
    </section>:<form className="auth-form comms-broadcast-form" onSubmit={(event)=>void preview(event)}>
      <label>{labels.audience}<NativeScopeSelect id="broadcast-audience" aria-label={labels.audience} aria-invalid={!!audienceError} aria-describedby={audienceError?"broadcast-audience-error":undefined} onBlur={()=>mark("audience")} value={chosen??""} disabled={busy} onChange={(event)=>{setKind(event.target.value?event.target.value as BroadcastKind:undefined);setClassId("");setFieldErrors(old=>({...old,audience:"",class:""}));}}>
        <option value="">{locale==="ar"?"اختر المستلمين":"Empfänger auswählen"}</option>
        {available.map((id)=><option key={id} value={id}>{labels[id]}</option>)}
      </NativeScopeSelect>{audienceError&&<small id="broadcast-audience-error" role="alert">{audienceError}</small>}</label>
      {chosen==="class_guardians"&&<label>{labels.class}<NativeScopeSelect id="broadcast-class" aria-label={labels.class} aria-invalid={!!classError} aria-describedby={classError?"broadcast-class-error":undefined} onBlur={()=>mark("class")} value={classRef??""} disabled={busy} onChange={(event)=>{setClassId(event.target.value);setFieldErrors(old=>({...old,class:""}));}}>
        <option value="">{locale==="ar"?"اختر الفصل":"Klasse auswählen"}</option>
        {options.classes.map((item)=><option key={item.id} value={item.id}>{item.code} · {locale==="ar"?item.nameAr:item.nameDe}</option>)}
      </NativeScopeSelect>{classError&&<small id="broadcast-class-error" role="alert">{classError}</small>}</label>}
      <label htmlFor="broadcast-language">{locale==="ar"?"اللغة":"Sprache"}<NativeScopeSelect id="broadcast-language" aria-label={locale==="ar"?"اللغة":"Sprache"} value={translated?"translated":"same"} disabled={busy} onChange={e=>{saveDraft(old=>({...old,translated:e.target.value==="translated",language:locale}));}}>
        <option value="same">{locale==="ar"?"نفس المحتوى للجميع":"Gleicher Inhalt für alle"}</option><option value="translated">{locale==="ar"?"إدخال ترجمة إضافية":"Eigene Übersetzung hinzufügen"}</option></NativeScopeSelect></label>
      {translated&&<div className="comms-segments" role="group" aria-label={locale==="ar"?"لغة الإعلان":"Sprache der Mitteilung"}>{locales.map(l=><button type="button" key={l} aria-pressed={language===l} disabled={busy} onClick={()=>setLanguage(l)}><span className="broadcast-segment-check"><Icon name="check" density="dense"/></span>{labels[l]}{content[l].title.trim()&&content[l].body.trim()?" ✓":""}</button>)}</div>}
      {[translated?language:locale].map((language)=><fieldset className="auth-form" key={language} disabled={busy}>
        <legend>{labels[language]}</legend>
        <label>{labels.subject}<input className="native-field" dir={language==="ar"?"rtl":"ltr"} value={content[language].title} placeholder={locale==="ar"?"عنوان اختياري":"Optionaler Titel"} maxLength={180}
          onChange={(event)=>change(language,"title",event.target.value)}/></label>
        <label>{labels.body}<NativeMultiline id={`broadcast-body-${language}`} aria-invalid={!!bodyError(language)} aria-describedby={bodyError(language)?`broadcast-body-${language}-error`:undefined} onBlur={()=>mark(`body-${language}`)} dir={language==="ar"?"rtl":"ltr"} value={content[language].body} required maxLength={4000} rows={4}
          onChange={(event)=>{change(language,"body",event.target.value);setFieldErrors(old=>({...old,[`body-${language}`]:""}));}}/>{bodyError(language)&&<small id={`broadcast-body-${language}-error`} role="alert">{bodyError(language)}</small>}</label>
      </fieldset>)}
      {incompleteTranslation&&<p role="status">{locale==="ar"?"أدخل نص الإعلان باللغتين.":"Gib den Mitteilungstext in beiden Sprachen ein."}</p>}
      <NativeActionGroup><NativeButton type="submit" variant="primary" disabled={!draft.success} busy={busy} busyLabel={labels.preparing}>{labels.preview}</NativeButton></NativeActionGroup>
    </form>}
  </div>;
}

function BroadcastText({locale,title,body,date,heading}:{locale:Locale;title:string;body:string;date?:string;heading?:string}){
  return <article className="comms-broadcast-copy" lang={locale} dir={locale==="ar"?"rtl":"ltr"}>
    {heading&&<small>{heading}</small>}
    <h3 dir="auto">{title}</h3>
    {date&&<small><bdi>{date}</bdi></small>}
    <p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{body}</p>
  </article>;
}
