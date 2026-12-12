"use client";

import { NativeOverlay } from "@/ui/NativeOverlays";
import { ActiveTask } from "@/ui/ScreenMode";
import { NativeActionGroup,NativeButton,NativeMultiline,NativeScopeSelect } from "@/ui/NativeControls";
import {useEffect,useState,type FormEvent} from "react";
import Link from "next/link";
import {
  composeBroadcastCopy,broadcastDraft,broadcastOptions,broadcastPreview,broadcastReceipt,broadcastSent,
  type BroadcastKind,type BroadcastDraft,type BroadcastPreview,type BroadcastReceipt,type Locale,
} from "@madrasty/contracts";
import {ApiResponseError} from "@/api/client";
import {useSchoolCommand} from "@/api/commands";
import {Icon} from "@/ui/Icon";
import {AcademicPageItems,useAcademicPage} from "@/features/academics/shared";
import {TimetableRead,timetableError,useTimetableRead} from "@/features/school/timetable/shared";
import {useAccountScope} from "@/ui/AccountScope";

const copy={
  ar:{title:"إعلانات المدرسة",compose:"إعلان جديد",history:"الإعلانات المنشورة",
    audience:"الجمهور",all_guardians:"جميع أولياء الأمور",class_guardians:"أولياء أمور الفصل",all_teachers:"جميع المعلمين",class:"الفصل",
    ar:"العربية",de:"الألمانية",subject:"العنوان",body:"نص الإعلان",preview:"معاينة الإعلان",edit:"تعديل المسودة",
    confirm:"تأكيد النشر",preparing:"جارٍ تجهيز المعاينة",publishing:"جارٍ النشر",count:"عدد المستلمين",
    stale:"انتهت صلاحية المعاينة أو تغيّر المستلمون. أنشئ معاينة جديدة قبل النشر.",until:"المعاينة صالحة حتى",
    noRecipients:"لا يوجد مستلمون مخوّلون لهذا الإعلان.",published:"نُشرت الرسالة الجماعية",waiting:"بانتظار التجهيز",queued:"أصبح جاهزًا للتسليم",
    skipped:"خارج نطاق التوصيل",email:"البريد الإلكتروني",emailPending:"قيد الانتظار",emailAccepted:"قبله المزوّد",emailDelivered:"تم التسليم",emailUnresolved:"بحاجة لمتابعة",reload:"تحديث"},
  de:{title:"Schulmitteilungen",compose:"Neue Mitteilung",history:"Veröffentlichte Mitteilungen",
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

export function BroadcastHub({locale,contact=false}:{locale:Locale;contact?:boolean}){
  const labels=copy[locale],{persona}=useAccountScope();
  const [mode,setMode]=useState<"compose"|"history">(contact?"compose":"history");
  const [refresh,setRefresh]=useState(0),[confirmExit,setConfirmExit]=useState(false);
  const [draft,setDraft]=useState<ComposeDraft>(()=>({classId:"",language:locale,content:emptyCopy()}));
  const options=useTimetableRead(persona==="guardian"?null:"/broadcasts/options",broadcastOptions,refresh);
  const sent=useAcademicPage(mode==="history"&&persona!=="guardian"?"/broadcasts?limit=25":null,sentList,refresh);
  const allowed=!!options.value?.data?.schoolWide||!!options.value?.data?.classes.length;
  const date=(date:string)=>new Date(date).toLocaleString(locale==="ar"?"ar":"de-DE");
  const count=(n:number)=>new Intl.NumberFormat(locale).format(n);
  useEffect(()=>{
    const wake=()=>setRefresh((number)=>number+1);
    window.addEventListener("focus",wake);window.addEventListener("online",wake);
    return ()=>{window.removeEventListener("focus",wake);window.removeEventListener("online",wake);};
  },[]);
  const dirty=!!draft.kind||!!draft.classId||Object.values(draft.content).some(value=>!!(value.title||value.body));
  useEffect(()=>{
    if(!dirty)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[dirty]);
  const exitLabel=locale==="ar"?"تجاهل المسودة؟":"Entwurf verwerfen?";
  return <section className="auth-card auth-form comms-broadcast-screen">
    {mode==="compose"&&allowed&&<ActiveTask/>}
    <header className="comms-section-heading">{contact&&<Link className="plain-button" href={`/${locale}/school/messages`} onClick={event=>{if(dirty){event.preventDefault();setConfirmExit(true);}}}>{locale==="ar"?"العودة إلى التواصل":"Zurück zu Kontakt"}</Link>}<h1>{labels.title}</h1><button type="button" className="comms-icon-button" aria-label={labels.reload} onClick={()=>setRefresh((n)=>n+1)}><Icon name="retry"/></button></header>
      <NativeOverlay open={confirmExit} onDismiss={()=>setConfirmExit(false)} className="scope-sheet auth-form" aria-label={exitLabel}>
        <h2>{exitLabel}</h2><NativeActionGroup>
          <NativeButton onClick={()=>setConfirmExit(false)}>{locale==="ar"?"إكمال التعديل":"Weiter bearbeiten"}</NativeButton>
          <Link className="plain-button native-button" data-variant="destructive" href={`/${locale}/school/messages`}>{locale==="ar"?"تجاهل المسودة":"Entwurf verwerfen"}</Link>
        </NativeActionGroup>
      </NativeOverlay>
      <div className="comms-broadcast-navigation comms-segments">
        {allowed&&<>
          <button type="button" aria-label={labels.compose} aria-pressed={mode==="compose"} onClick={()=>setMode("compose")}>{locale==="ar"?"جديد":"Neu"}</button>
          <button type="button" aria-label={labels.history} aria-pressed={mode==="history"} onClick={()=>{setMode("history");setRefresh((n)=>n+1);}}>{locale==="ar"?"المرسلة":"Gesendet"}</button>
        </>}
      </div>
      {mode==="compose"&&persona!=="guardian"&&<TimetableRead locale={locale} result={options}>{(choice)=>
        choice.schoolWide||choice.classes.length?
          <BroadcastComposer locale={locale} options={choice} savedDraft={draft} saveDraft={setDraft} published={()=>setRefresh((n)=>n+1)}/>:
          <p>{labels.noRecipients}</p>
      }</TimetableRead>}
      {mode==="history"&&allowed&&<AcademicPageItems locale={locale} page={sent}>{(entries)=><ul className="group-list">
        {entries.map((item)=><li className="timetable-day" key={item.id}>
          <details><summary><bdi>{item.copy[locale].title}</bdi> · <bdi>{date(item.publishedAt)}</bdi></summary>
            <p>{labels[item.audience.kind]} {item.audience.kind==="class_guardians"&&<bdi>{locale==="ar"?item.classAr:item.classDe}</bdi>}</p>
            <p>{labels.count} · {count(item.recipientCount)}</p>
            <ul className="group-list">
              <li>{labels.waiting} · {count(item.dispatch.pending)}</li>
              <li>{labels.queued} · {count(item.dispatch.queued)}</li>
              <li>{labels.skipped} · {count(item.dispatch.suppressed)}</li>
            </ul>
            <p>{labels.email}</p>
            <ul className="group-list">
              <li>{labels.emailPending} · {count(item.emailDelivery.pending)}</li>
              <li>{labels.emailAccepted} · {count(item.emailDelivery.accepted)}</li>
              <li>{labels.emailDelivered} · {count(item.emailDelivery.delivered)}</li>
              <li>{labels.emailUnresolved} · {count(item.emailDelivery.unresolved)}</li>
            </ul>
            {locales.map((language)=><BroadcastText key={language} locale={language} {...item.copy[language]} heading={labels[language]}/>)}
          </details>
        </li>)}
      </ul>}</AcademicPageItems>}
  </section>;
}

type Options=ReturnType<typeof broadcastOptions.parse>;
function BroadcastComposer({locale,options,published,savedDraft,saveDraft}:{locale:Locale;options:Options;published:()=>void;savedDraft:ComposeDraft;saveDraft:(update:(old:ComposeDraft)=>ComposeDraft)=>void}){
  const labels=copy[locale],{persona}=useAccountScope(),command=useSchoolCommand(persona);
  const {kind,classId,language,content,translated}=savedDraft;
  const effectiveCopy=composeBroadcastCopy(locale,content[locale],translated?content[locale==="ar"?"de":"ar"]:undefined);
  const setKind=(kind?:BroadcastKind)=>saveDraft(old=>({...old,kind}));
  const setClassId=(classId:string)=>saveDraft(old=>({...old,classId}));
  const setLanguage=(language:Locale)=>saveDraft(old=>({...old,language}));
  const setContent=(update:(old:ComposeDraft["content"])=>ComposeDraft["content"])=>saveDraft(old=>({...old,content:update(old.content)}));
  const [review,setReview]=useState<BroadcastPreview>(),[receipt,setReceipt]=useState<BroadcastReceipt>();
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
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
  const change=(language:Locale,field:keyof BroadcastDraft["copy"]["ar"],value:string)=>
    setContent((old)=>({...old,[language]:{...old[language],[field]:value}}));
  async function preview(event:FormEvent){
    event.preventDefault();
    if(!draft.success||busy)return;
    setBusy(true);setError("");setReceipt(undefined);
    try{setReview(await command("/broadcasts/preview","POST",draft.data,broadcastPreview));}
    catch(problem){setError(timetableError(locale,problem));}
    finally{setBusy(false);}
  }
  async function confirm(){
    if(!review||busy||!total)return;
    // The server owns expiry and checks for a committed receipt before deciding to publish.
    setBusy(true);setError("");
    try{
      setReceipt(await command("/broadcasts","POST",{previewId:review.previewId},broadcastReceipt));
      saveDraft(old=>({...old,content:emptyCopy(),kind:undefined,classId:""}));setReview(undefined);published();
    }catch(problem){
      if(problem instanceof ApiResponseError&&[404,409].includes(problem.status)){
        setReview(undefined);setError(labels.stale);
      }else setError(timetableError(locale,problem));
    }finally{setBusy(false);}
  }

  return <div className="auth-form">
    {error&&<p role="alert">{error}</p>}
    {receipt&&<p role="status">{labels.published} · {labels.count} {formatter.format(receipt.recipientCount)}</p>}
    {review?<section className="notice auth-form">
      <h2>{labels.preview}</h2>
      <p>{labels[review.audience.kind]} {reviewClass&&<bdi>{locale==="ar"?reviewClass.nameAr:reviewClass.nameDe}</bdi>}</p>
      <p>{labels.count} · {formatter.format(total)}</p>
      <p>{labels.until} · <bdi>{new Date(review.expiresAt).toLocaleTimeString(locale==="ar"?"ar":"de-DE",{hour:"2-digit",minute:"2-digit"})}</bdi></p>
      {!total&&<p role="status">{labels.noRecipients}</p>}
      {locales.map((language)=><BroadcastText key={language} locale={language} heading={`${labels[language]} · ${formatter.format(review.counts[language])}`}
        {...review.copy[language]}/>)}
      <NativeActionGroup>
        <NativeButton type="button" variant="primary" busy={busy} busyLabel={labels.publishing} disabled={!total} onClick={()=>void confirm()}>{labels.confirm}</NativeButton>
        <NativeButton type="button" disabled={busy} onClick={()=>{setReview(undefined);setError("");}}>{labels.edit}</NativeButton>
      </NativeActionGroup>
    </section>:<form className="auth-form" onSubmit={(event)=>void preview(event)}>
      <label>{labels.audience}<NativeScopeSelect aria-label={labels.audience} value={chosen??""} disabled={busy} onChange={(event)=>{setKind(event.target.value?event.target.value as BroadcastKind:undefined);setClassId("");}}>
        <option value="">{locale==="ar"?"اختر المستلمين":"Empfänger auswählen"}</option>
        {available.map((id)=><option key={id} value={id}>{labels[id]}</option>)}
      </NativeScopeSelect></label>
      {chosen==="class_guardians"&&<label>{labels.class}<NativeScopeSelect aria-label={labels.class} value={classRef??""} disabled={busy} onChange={(event)=>setClassId(event.target.value)}>
        <option value="">{locale==="ar"?"اختر الفصل":"Klasse auswählen"}</option>
        {options.classes.map((item)=><option key={item.id} value={item.id}>{item.code} · {locale==="ar"?item.nameAr:item.nameDe}</option>)}
      </NativeScopeSelect></label>}
      <label>{locale==="ar"?"اللغة":"Sprache"}<NativeScopeSelect value={translated?"translated":"same"} disabled={busy} onChange={e=>{saveDraft(old=>({...old,translated:e.target.value==="translated",language:locale}));}}>
        <option value="same">{locale==="ar"?"نفس المحتوى للجميع":"Gleicher Inhalt für alle"}</option><option value="translated">{locale==="ar"?"إدخال ترجمة إضافية":"Eigene Übersetzung hinzufügen"}</option></NativeScopeSelect></label>
      {translated&&<div className="comms-segments" role="group" aria-label={locale==="ar"?"لغة الإعلان":"Sprache der Mitteilung"}>{locales.map(l=><button type="button" key={l} aria-pressed={language===l} disabled={busy} onClick={()=>setLanguage(l)}>{labels[l]}{content[l].title.trim()&&content[l].body.trim()?" ✓":""}</button>)}</div>}
      {[translated?language:locale].map((language)=><fieldset className="auth-form" key={language} disabled={busy}>
        <legend>{labels[language]}</legend>
        <label>{labels.subject}<input dir={language==="ar"?"rtl":"ltr"} value={content[language].title} placeholder={locale==="ar"?"عنوان اختياري":"Optionaler Titel"} maxLength={180}
          onChange={(event)=>change(language,"title",event.target.value)}/></label>
        <label>{labels.body}<NativeMultiline dir={language==="ar"?"rtl":"ltr"} value={content[language].body} required maxLength={4000} rows={4}
          onChange={(event)=>change(language,"body",event.target.value)}/></label>
      </fieldset>)}
      <NativeActionGroup><NativeButton type="submit" variant="primary" disabled={!draft.success} busy={busy} busyLabel={labels.preparing}>{labels.preview}</NativeButton></NativeActionGroup>
    </form>}
  </div>;
}

function BroadcastText({locale,title,body,date,heading}:{locale:Locale;title:string;body:string;date?:string;heading?:string}){
  return <article className="timetable-day" lang={locale} dir={locale==="ar"?"rtl":"ltr"}>
    {heading&&<small>{heading}</small>}
    <h3 dir="auto">{title}</h3>
    {date&&<small><bdi>{date}</bdi></small>}
    <p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{body}</p>
  </article>;
}
