"use client";
import styles from "../comms/TeacherContact.module.css";

import {ActiveTask} from "@/ui/ScreenMode";
import { NativeActionGroup, NativeAvatar, NativeButton, NativeSearchField } from "@/ui/NativeControls";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { useRouter,useSearchParams } from "next/navigation";
import Link from "next/link";
import { directoryEntrySchema,directoryIdSchema, threadReceipt, type DirectoryEntry, type Locale } from "@madrasty/contracts";
import { ApiResponseError, requestApi } from "@/api/client";
import { useSchoolCommand } from "@/api/commands";
import { dictionary, localizedError } from "@/i18n";
import {rememberVoiceIntent} from "@/features/comms/voice-intent";
import { chatDrafts } from "@/features/comms/chat-drafts";
import { useComposerHeight } from "@/features/comms/useComposerHeight";
import { TimetableRead, useTimetableRead } from "@/features/school/timetable/shared";
import { StartConversation } from "@/features/comms/StartConversation";
import { useAccountScope } from "@/ui/AccountScope";
import { AsyncSurface, type AsyncState } from "@/ui/AsyncSurface";
import { Icon } from "@/ui/Icon";

const words = {
  ar: { title:"رسالة جديدة", query:"ابحث عن شخص", mine:"جهات اتصالي", all:"كل الأشخاص", teacher:"المدرسون",
    ownTeachers:"مدرسو أبنائي", admin:"إدارة المدرسة", guardian:"أولياء الأمور", more:"عرض المزيد",
    empty:"لا توجد جهات اتصال مطابقة.", back:"العودة إلى الأشخاص", unavailable:"جهة الاتصال غير متاحة.",
    mail:"بريد العمل", call:"هاتف العمل", start:"اكتب رسالة", send:"إرسال", media:"إضافة مرفق" },
  de: { title:"Neue Nachricht", query:"Person suchen", mine:"Meine Kontakte", all:"Alle Personen", teacher:"Lehrkräfte",
    ownTeachers:"Lehrkräfte meiner Kinder", admin:"Schulverwaltung", guardian:"Eltern", more:"Weitere anzeigen",
    empty:"Keine passenden Kontakte.", back:"Zurück zu Personen", unavailable:"Dieser Kontakt ist nicht verfügbar.",
    mail:"Dienstliche E-Mail", call:"Diensttelefon", start:"Nachricht schreiben", send:"Senden", media:"Anhang hinzufügen" },
} as const;
type Mode = "mine" | "all";
type Page = { data: DirectoryEntry[]; meta?: { nextCursor?: string } };
const directoryList = directoryEntrySchema.array();
const label = (entry: DirectoryEntry, locale: Locale) => locale === "ar" ? entry.titleAr : entry.titleDe;
const group = (entry: DirectoryEntry) => entry.role === "teacher" ? "teacher" : entry.role === "guardian" ? "guardian" : "admin";
const groups = ["teacher","admin","guardian"] as const;

function message(locale: Locale, error: unknown) {
  return error instanceof ApiResponseError ? localizedError(locale,error.messageKey) : dictionary(locale)["error.unavailable"];
}
// This is an extra UI restriction, not a new authority. The server's existing
// mine projection still decides the actual authorized school contacts.
function teacherContactAllowed(row:DirectoryEntry){
  return row.target.kind==="office"||row.role==="guardian"&&row.contexts.length>0||["admin","principal","deputy","office"].includes(row.role);
}
function parentContactAllowed(row:DirectoryEntry){
  // The actual guardian ACL exposes assigned teachers and a single shared
  // administration office, never individual administrator directory entries.
  return row.target.kind==="office"?row.target.id==="student_affairs":row.role==="teacher"&&row.contexts.length>0;
}
function filter(term:string,mode:Mode) {
  const query=new URLSearchParams({limit:"30",view:mode});
  if(term)query.set("query",term);
  return query;
}

export function DirectoryRouteRecovery({locale,failure}:{locale:Locale;failure:"error"|"forbidden"}){
  const router=useRouter(), labels=dictionary(locale);
  const [pending,startRetry]=useTransition();
  return <main className="public-page profile-route-recovery" dir={locale==="ar"?"rtl":"ltr"}>
    <header className="security-task-header"><Link href={`/${locale}/school/messages`} className="plain-button"><Icon name="back"/>{labels.back}</Link><h1>{words[locale].title}</h1></header>
    {failure==="forbidden"?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:<section className="notice" data-async-state="error">
      <p role="alert">{labels.error}</p>
      <NativeButton busy={pending} busyLabel={labels.loading} onClick={()=>startRetry(()=>router.refresh())}>{labels.retry}</NativeButton>
    </section>}
  </main>;
}

export function ContactDirectory({ locale, contact }: { locale: Locale; contact?: string }) {
  const text=words[locale], actor=useAccountScope(), router=useRouter(), command=useSchoolCommand(actor.persona);
  const teacher=actor.persona==="teacher";
  const adminDirectory=actor.persona==="admin",parent=actor.persona==="guardian",compact=teacher||adminDirectory||parent;
  const [query,setQuery]=useState(""), [term,setTerm]=useState("");
  const [interactive,setInteractive]=useState(false);
  useEffect(()=>setInteractive(true),[]);
  const [mode,setMode]=useState<Mode>("mine");
  const contactMode=teacher||parent?"mine":adminDirectory?"all":mode;
  const search=useSearchParams();
  const selected=directoryIdSchema.safeParse(search?search.get("contact"):contact).data;
  const [detailPendingKey,setDetailPendingKey]=useState<string>();
  const detailFocus=useRef<string>(undefined);
  const [revision,setRevision]=useState(0),[view,setView]=useState<AsyncState>({kind:"initialLoading"});
  const [entry,setEntry]=useState<DirectoryEntry>(),[rows,setRows]=useState<Page>();
  const viewKey=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,selected??null,term,contactMode]);
  const detailOpening=detailPendingKey===viewKey;
  const setDetailOpening=(pending:boolean)=>setDetailPendingKey(previous=>pending?viewKey:previous===viewKey?undefined:previous);
  const [renderedKey,setRenderedKey]=useState<string>();
  const confirmed=useRef<{key:string;at:string}|undefined>(undefined);
  const offices=useTimetableRead(adminDirectory?null:`/directory?role=office&limit=10${term?`&query=${encodeURIComponent(term)}`:""}`,directoryList,revision);
  const [gettingMore,setGettingMore]=useState(false),[moreError,setMoreError]=useState("");
  const moreRequest=useRef<AbortController|null>(null);
  useEffect(()=>{
    setGettingMore(false);
    return ()=>{moreRequest.current?.abort();moreRequest.current=null};
  },[viewKey,revision]);
  useLayoutEffect(()=>{
    if(!selected){detailFocus.current=undefined;return;}
    if(selected&&entry&&renderedKey===viewKey&&detailFocus.current!==viewKey){
      detailFocus.current=viewKey;document.getElementById("directory-contact-name")?.focus({preventScroll:true});
    }
  },[selected,entry,renderedKey,viewKey]);
  const [opening,setOpening]=useState<string>(),[openError,setOpenError]=useState("");
  const openingRef=useRef(false);
  const [draft,setDraft]=useState<DirectoryEntry>(),[body,setBody]=useState(""),[firstId,setFirstId]=useState("");
  const draftInput=useRef<HTMLTextAreaElement>(null);
  const [firstAction,setFirstAction]=useState<"send"|"attachments"|"voice"|"open">();
  const browseRef=useRef<HTMLElement>(null);
  const returnBrowse=useRef<{key:string;id:string;top:number}|undefined>(undefined);
  const [returnPending,setReturnPending]=useState(false);
  useLayoutEffect(()=>{
    const origin=returnBrowse.current;
    if(!returnPending||draft||!browseRef.current||renderedKey!==viewKey)return;
    if(origin?.key===viewKey&&(view.kind==="initialLoading"||view.kind==="refreshing"))return;
    const pane=browseRef.current.closest<HTMLElement>(".school-content");
    const target=(origin?.key===viewKey?Array.from(browseRef.current.querySelectorAll<HTMLButtonElement>("[data-directory-id]")).find(button=>button.dataset.directoryId===origin.id&&!button.disabled):null)??browseRef.current.querySelector<HTMLElement>("h1");
    if(pane)pane.scrollTop=origin?.key===viewKey?origin.top:0;
    target?.focus({preventScroll:true});
    returnBrowse.current=undefined;setReturnPending(false);
  },[draft,returnPending,renderedKey,viewKey,view.kind,rows]);
  const [sendAs,setSendAs]=useState<"school"|"personal">("school");
  const adminCompose=actor.persona==="admin";
  useComposerHeight(draftInput,body,draft?.id);
  useEffect(()=>{
    const timer=window.setTimeout(()=>setTerm(query.trim()),250);
    return ()=>window.clearTimeout(timer);
  },[query]);
  useEffect(()=>{
    const refresh=()=>{if(document.visibilityState==="visible")setRevision(count=>count+1);};
    window.addEventListener("focus",refresh);
    window.addEventListener("pageshow",refresh);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{
      window.removeEventListener("focus",refresh);
      window.removeEventListener("pageshow",refresh);
      document.removeEventListener("visibilitychange",refresh);
    };
  },[]);
  useEffect(()=>{
    const abort=new AbortController();
    const options={signal:abort.signal,headers:{"X-School-Persona":actor.persona}};
    const retry=()=>setRevision(count=>count+1);
    setRenderedKey(viewKey);
    // Keep confirmed results visible only while refreshing the identical scope and query.
    if(confirmed.current?.key===viewKey)setView({kind:"refreshing",content:null,lastConfirmed:confirmed.current.at});
    else{confirmed.current=undefined;setView({kind:"initialLoading"});setEntry(undefined);setRows(undefined);}
    setMoreError("");
    async function refresh(){
      try{
        if(selected){
          const result=await requestApi(`/directory/${selected}`,directoryEntrySchema,options);
          if((adminDirectory||parent)&&result.data.id!==selected||parent&&!parentContactAllowed(result.data)||teacher&&!teacherContactAllowed(result.data))throw new ApiResponseError(404,"not_found","error.notFound");
          if(!abort.signal.aborted)setEntry(result.data);
        }else{
          const result=await requestApi(`/directory?${filter(term,contactMode)}`,directoryList,options);
          if(!abort.signal.aborted)setRows(result);
        }
        if(!abort.signal.aborted){confirmed.current={key:viewKey,at:new Date().toISOString()};setView({kind:"ready",content:null});}
      }catch(error){
        if(abort.signal.aborted)return;
        const transient=!(error instanceof ApiResponseError)||error.status>=500;
        if(transient&&confirmed.current?.key===viewKey){
          setView({kind:"stale",content:null,lastConfirmed:confirmed.current.at,retry});
        }else{
          confirmed.current=undefined;setEntry(undefined);setRows(undefined);
          if(error instanceof ApiResponseError&&[401,403,404].includes(error.status))setView({kind:"forbidden",action:<p>{text.unavailable}</p>});
          else setView({kind:"error",message:message(locale,error),retry});
        }
      }
    }
    void refresh();
    return ()=>abort.abort();
  },[selected,revision,term,mode,actor.accountId,actor.sessionId,actor.persona]);

  function back(){
    if(detailOpening)return;
    const url=new URL(window.location.href);url.searchParams.delete("contact");
    window.history.replaceState(null,"",url);setReturnPending(true);
  }
  async function openPerson(row:DirectoryEntry){
    if(openingRef.current||(adminDirectory||parent)&&(view.kind!=="ready"||renderedKey!==viewKey)||parent&&!parentContactAllowed(row)||teacher&&!teacherContactAllowed(row))return;
    openingRef.current=true;setOpening(row.id);setOpenError("");
    try{
      if(row.target.kind==="office"){
        const value=await command("/threads","POST",{target:row.target},threadReceipt);
        router.push(`/${locale}/school/messages?thread=${value.threadId}`);return;
      }
      const detail=(await requestApi(`/directory/${row.id}`,directoryEntrySchema,{headers:{"X-School-Persona":actor.persona}})).data;
      if((adminDirectory||parent)&&detail.id!==row.id||parent&&!parentContactAllowed(detail)||teacher&&!teacherContactAllowed(detail))throw new ApiResponseError(404,"not_found","error.notFound");
      if(detail.directThreadId&&!adminCompose)router.push(`/${locale}/school/messages?thread=${detail.directThreadId}`);
      else {
        returnBrowse.current={key:viewKey,id:row.id,top:browseRef.current?.closest<HTMLElement>(".school-content")?.scrollTop??0};
        setDraft(detail);setBody("");setFirstId(crypto.randomUUID());setSendAs(detail.role==="admin"?"personal":"school");
      }
    }catch(error){setOpenError(message(locale,error));}
    finally{openingRef.current=false;setOpening(undefined);}
  }
  async function sendFirst(media:false|"attachments"|"voice"|"open"=false){
    if(!draft||openingRef.current||(!media&&!body.trim()))return;
    openingRef.current=true;setOpening(draft.id);setFirstAction(media||"send");setOpenError("");
    try{
      const value=await command("/threads","POST",{target:draft.target,...(adminCompose?{sendAs}:{}),
        ...(media?{}:{firstMessage:{clientMessageId:firstId,body:body.trim()}})},threadReceipt);
      if(media&&media!=="open")chatDrafts.write(actor,value.threadId,{body,openMedia:media==="attachments"});
      if(media==="voice")rememberVoiceIntent(actor,value.threadId);
      router.push(`/${locale}/school/messages?thread=${value.threadId}`);
    }catch(error){setOpenError(message(locale,error));}
    finally{openingRef.current=false;setOpening(undefined);setFirstAction(undefined);}
  }
  async function more(){
    const cursor=rows?.meta?.nextCursor;
    if(!cursor||gettingMore||moreRequest.current)return;
    const operation=new AbortController();moreRequest.current=operation;
    const from=rows;setGettingMore(true);setMoreError("");
    try{
      const params=filter(term,contactMode);params.set("cursor",cursor);
      const page=await requestApi(`/directory?${params}`,directoryList,{headers:{"X-School-Persona":actor.persona},signal:operation.signal});
      if(!operation.signal.aborted&&moreRequest.current===operation)setRows(current=>current===from?{data:[...current.data,...page.data.filter(item=>!current.data.some(old=>old.id===item.id))],meta:page.meta}:current);
    }catch(error){if(!operation.signal.aborted&&moreRequest.current===operation)setMoreError(message(locale,error));}
    finally{if(moreRequest.current===operation){moreRequest.current=null;setGettingMore(false);}}
  }
  const peopleRows=rows?.data.filter(row=>row.target.kind==="person"&&(!teacher||teacherContactAllowed(row))&&(!parent||parentContactAllowed(row)))??[];
  const officeRows=offices.value?.data?.filter(row=>row.target.kind==="office"&&(!parent||parentContactAllowed(row)));
  const currentView:AsyncState=renderedKey===viewKey?view:{kind:"initialLoading"};
  const content=selected&&entry?<DirectoryCard entry={entry} locale={locale} onPending={setDetailOpening}/>:rows&&<section className="comms-people">
    {currentView.kind==="ready"&&(!compact||!rows.meta?.nextCursor)&&peopleRows.length===0&&(adminDirectory||officeRows?.length===0&&!offices.pending&&!offices.value?.error)&&<AsyncSurface locale={locale} state={{kind:"empty",filtered:term.length>0,message:term?text.empty:undefined}}/>}
    {groups.map(key=>{
      const people=peopleRows.filter(row=>group(row)===key);
      if(!people.length)return null;
      return <div key={key} className="comms-people-group">
        <h2>{key==="teacher"&&mode==="mine"&&actor.persona==="guardian"?text.ownTeachers:text[key]}</h2>
        <ul className="group-list">{people.map(row=><li key={row.id}>
          <button className="comms-person-row" data-directory-id={row.id} data-lines={row.contexts.length>0?3:2} type="button" disabled={!!opening||(adminDirectory||parent)&&currentView.kind!=="ready"} aria-busy={opening===row.id||undefined} onClick={()=>void openPerson(row)}>
            {!compact&&<NativeAvatar name={row.displayName??label(row,locale)} locale={locale}/>}
            <span className="comms-person-label"><span className="comms-person-name"><bdi>{row.displayName??label(row,locale)}</bdi></span><small>{label(row,locale)}</small>
              {row.contexts.length>0&&<small>{row.contexts.map(c=>locale==="ar"?c.nameAr:c.nameDe).join(" · ")}</small>}
            </span>
            <span className="comms-person-action" aria-hidden="true">{opening===row.id?<span className="native-button-indicator" data-pending="true"/>:<Icon name="messages"/>}</span>
          </button>
        </li>)}</ul>
      </div>;
    })}
    {!adminDirectory&&<TimetableRead locale={locale} result={offices} shape="directory" showRefresh={!parent}>{data=>{
      const allowed=data.filter(row=>row.target.kind==="office"&&(!parent||parentContactAllowed(row)));
      return allowed.length>0?<div className="comms-people-group comms-office-group">
        {!parent&&<h2>{locale==="ar"?"مكاتب المدرسة":"Schulbüros"}</h2>}
        <ul className="group-list">{allowed.map(row=><li key={row.id}>
          <button className="comms-person-row" data-directory-id={row.id} data-lines={1} type="button" disabled={!!opening||parent&&(currentView.kind!=="ready"||offices.pending||!!offices.value?.error)} aria-busy={opening===row.id||undefined} onClick={()=>void openPerson(row)}>
            {!compact&&<span className="comms-avatar" aria-hidden="true"><Icon name={row.target.id==="accounts"?"receipt":"school"}/></span>}
            <span className="comms-person-label"><span className="comms-person-name">{label(row,locale)}</span></span>
            <span className="comms-person-action" aria-hidden="true">{opening===row.id?<span className="native-button-indicator" data-pending="true"/>:<Icon name="chevron"/>}</span>
          </button>
        </li>)}</ul>
      </div>:null;
    }}</TimetableRead>}
    <span role="status" className="screen-reader-only">{opening?dictionary(locale).loading:""}</span>
    {rows.meta?.nextCursor&&<NativeButton busy={gettingMore} busyLabel={dictionary(locale).loading} onClick={()=>void more()}>{text.more}</NativeButton>}
    {moreError&&<p role="alert">{moreError}</p>}
    {openError&&<p role="alert">{openError}</p>}
  </section>;
  if(draft)return <section className={`comms-directory${compact?" "+styles.teacherDirectory:""}`} data-compose="true">
    <ActiveTask/>
    <header className="comms-first-contact-toolbar">
      <button className="comms-icon-button" type="button" aria-label={text.back} disabled={!!opening} onClick={()=>{draftInput.current?.blur();setDraft(undefined);setOpenError("");setReturnPending(true);}}><Icon name="back"/></button>
      <div className="comms-first-contact">{!compact&&<NativeAvatar name={draft.displayName??label(draft,locale)} locale={locale} size={48}/>}<div><h1><bdi>{draft.displayName??label(draft,locale)}</bdi></h1><p>{label(draft,locale)}</p></div></div>
    </header>
    <p className="comms-first-error" data-contact-channel={!adminCompose||sendAs==="personal"?"direct":"office"}>
      {!adminCompose||sendAs==="personal"?(locale==="ar"?"مستلم واحد · محادثة خاصة. يظهر اسمك للمستلم، والرد حسب صلاحية المحادثة.":"1 Empfänger · Private Unterhaltung. Dein Name ist sichtbar; Antworten nach bestätigter Berechtigung."):(locale==="ar"?"جهة اتصال واحدة تم اختيارها · وصول موظفي الإدارة المخوّلين حسب الصلاحيات؛ العدد غير معروف.":"Ein Kontakt ausgewählt · Zugriff für berechtigte Mitarbeitende der Schulverwaltung; Anzahl nicht bekannt. Antworten nach bestätigter Berechtigung.")}
    </p>
    {adminCompose&&<div className="auth-form comms-first-sender">
      <label>{locale==="ar"?"إرسال باسم":"Senden als"}<select value={sendAs} disabled={!!opening} onChange={event=>{setSendAs(event.target.value as typeof sendAs);setFirstId(crypto.randomUUID());}}>
        {draft.role!=="admin"&&<option value="school">{locale==="ar"?"إدارة المدرسة":"Schulverwaltung"}</option>}
        <option value="personal">{locale==="ar"?"باسمي الشخصي (خاص)":"Mein Name (privat)"}</option>
      </select></label>
      <NativeButton disabled={!!opening} busy={firstAction==="open"} busyLabel={dictionary(locale).loading} onClick={()=>void sendFirst("open")}>{locale==="ar"?"فتح المحادثة":"Unterhaltung öffnen"}</NativeButton>
    </div>}
    <form className="comms-composer auth-form" onSubmit={event=>{event.preventDefault();void sendFirst();}}>
      {openError&&<p role="alert" className="comms-first-error">{openError}</p>}
      <div className="comms-input-bar">
        <button className="comms-icon-button comms-attach-button" type="button" aria-label={text.media} aria-busy={firstAction==="attachments"||undefined} disabled={!!opening} onClick={()=>void sendFirst("attachments")}>{firstAction==="attachments"?<span className="native-button-indicator" data-pending="true" aria-hidden="true"/>:<Icon name="plus"/>}</button>
        <label className="comms-input-field"><textarea ref={draftInput} aria-label={text.start} placeholder={text.start} dir="auto" rows={2} value={body} maxLength={4000} disabled={!!opening} onChange={event=>{setBody(event.target.value);setFirstId(crypto.randomUUID());setOpenError("");}}/></label>
        {body.trim()?<button className="comms-icon-button comms-send-button" type="submit" aria-label={text.send} aria-busy={firstAction==="send"||undefined} disabled={!!opening}>{firstAction==="send"?<span className="native-button-indicator" data-pending="true" aria-hidden="true"/>:<Icon name={openError?"retry":"sendUp"}/>}</button>:
          <button className="comms-icon-button comms-send-button" type="button" aria-label={locale==="ar"?"تسجيل رسالة صوتية":"Sprachnachricht aufnehmen"} aria-busy={firstAction==="voice"||undefined} disabled={!!opening} onClick={()=>void sendFirst("voice")}>{firstAction==="voice"?<span className="native-button-indicator" data-pending="true" aria-hidden="true"/>:<Icon name="mic"/>}</button>}
      </div>
      <span className="screen-reader-only" role="status">{firstAction&&firstAction!=="open"?dictionary(locale)[firstAction==="send"?"pending":"loading"]:""}</span>
    </form>
  </section>;
  return <section ref={browseRef} className={`comms-directory${compact?" "+styles.teacherDirectory:""}`} data-detail={selected?"true":undefined}>
    <h1 tabIndex={-1}>{text.title}</h1>
    {selected?<button type="button" className="plain-button" disabled={detailOpening} onClick={back}>{text.back}</button>:<>
      <NativeSearchField locale={locale} label={text.query} placeholder={text.query} maxLength={120} disabled={!interactive} value={query} onValueChange={setQuery}/>
      {!compact&&<div className="comms-segments" role="group" aria-label={text.title}>
        {(["mine","all"] as const).map(key=><button key={key} type="button" disabled={!interactive} aria-pressed={mode===key} onClick={()=>setMode(key)}><span className="directory-segment-check" aria-hidden="true">{mode===key&&<Icon name="check" density="dense"/>}</span><span>{text[key]}</span></button>)}
      </div>}
    </>}
    <AsyncSurface locale={locale} state={currentView.kind==="ready"||currentView.kind==="refreshing"||currentView.kind==="stale"?{...currentView,content}:currentView.kind==="initialLoading"?{...currentView,shape:selected?"detail":"directory"}:currentView}/>
  </section>;
}
export function DirectoryCard({entry,locale,onPending}:{entry:DirectoryEntry;locale:Locale;onPending:(value:boolean)=>void}) {
  const text=words[locale],phone=entry.workPhone?.replace(/[^\d+]/g,""),persona=useAccountScope().persona,compact=persona==="teacher"||persona==="admin"||persona==="guardian";
  return <section className="comms-contact-detail" aria-labelledby="directory-contact-name">
    <div className="comms-contact-identity">
      {!compact&&<NativeAvatar name={entry.displayName??label(entry,locale)} locale={locale} size={80}/>}
      <div><h2 id="directory-contact-name" tabIndex={-1}><bdi>{entry.displayName??label(entry,locale)}</bdi></h2>
      {entry.displayName&&<p>{label(entry,locale)}</p>}</div>
    </div>
    {entry.contexts.length>0&&<ul className="group-list">{entry.contexts.map(item=><li key={item.id}><bdi>{locale==="ar"?item.nameAr:item.nameDe}</bdi></li>)}</ul>}
    <div className="auth-form comms-contact-command">
      <StartConversation key={entry.id} locale={locale} target={entry.target} onPending={onPending} label={text.start} personalOnly={entry.role==="admin"}/>
    </div>
    {(entry.workEmail||phone&&/\d/.test(phone))&&<NativeActionGroup className="comms-contact-links">
      {entry.workEmail&&<a className="plain-button" href={`mailto:${encodeURIComponent(entry.workEmail).replace("%40","@")}`}>{text.mail}</a>}
      {phone&&/\d/.test(phone)&&<a className="plain-button" href={`tel:${phone}`}>{text.call}</a>}
    </NativeActionGroup>}
  </section>;
}
