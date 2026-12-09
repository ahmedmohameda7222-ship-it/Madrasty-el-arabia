"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useContext,useEffect,useRef,useState,type FormEvent,type TouchEvent } from "react";
import { ChatThreadCountsContext } from "./useChatUnreadCount";
import {
  caseStatus,officeCase,officeCaseInput,threadDetail,threadSummary,threadReaderState,type Locale,type ThreadReferenceView,type ThreadSummary,type ThreadContact,
} from "@madrasty/contracts";
import { ApiResponseError,requestApi } from "@/api/client";
import { webHeaders } from "@/features/identity/SessionControls";
import { useAccountScope } from "@/ui/AccountScope";
import { useSchoolCommand } from "@/api/commands";
import { dictionary } from "@/i18n";
import { AcademicPageItems,useAcademicPage } from "@/features/academics/shared";
import { TimetableRead,timetableError,useTimetableRead } from "@/features/school/timetable/shared";
import { Conversation } from "./Conversation";
import { Icon } from "@/ui/Icon";
import { readInboxContext, writeInboxContext, withInboxThread, type InboxContext } from "./inbox-context";

const copy={
  ar:{heading:"المحادثات",directory:"رسالة جديدة",all:"الكل",direct:"المحادثات الخاصة",office:"المكاتب",student_affairs:"إدارة المدرسة",accounts:"إدارة المدرسة",
    back:"رجوع للمحادثات",open:"مفتوحة",in_progress:"قيد المتابعة",closed:"مغلقة",status:"حالة الطلب",caseTitle:"متابعة الطلب",
    assignee:"المسؤول",unassigned:"بدون مسؤول",save:"حفظ",saved:"اتحدث الطلب.",references:"السجلات المرتبطة",
    homework:"واجب",attendance:"الحضور",invoice:"فاتورة",refresh:"تحديث",search:"ابحث في الرسائل",find:"بحث",archived:"المؤرشفة",unread:"رسائل غير مقروءة"},
  de:{heading:"Unterhaltungen",directory:"Neue Nachricht",all:"Alle",direct:"Private Unterhaltungen",office:"Schulbüros",student_affairs:"Schulverwaltung",accounts:"Schulverwaltung",
    back:"Zurück zu den Unterhaltungen",open:"Offen",in_progress:"In Bearbeitung",closed:"Geschlossen",status:"Vorgangsstatus",caseTitle:"Vorgang bearbeiten",
    assignee:"Zuständige Person",unassigned:"Nicht zugewiesen",save:"Speichern",saved:"Vorgang aktualisiert.",references:"Verknüpfte Einträge",
    homework:"Hausaufgabe",attendance:"Anwesenheit",invoice:"Rechnung",refresh:"Aktualisieren",search:"Nachrichten durchsuchen",find:"Suchen",archived:"Archiviert",unread:"Ungelesene Nachrichten"},
} as const;
const options=threadSummary.array();
const filters=["all","unread"] as const;
function title(locale:Locale,item:ThreadSummary){
  return item.contactName??(item.inbox?copy[locale][item.inbox]:copy[locale].direct);
}

export function ThreadInbox({locale,thread}:{locale:Locale;thread?:string}){
  const text=copy[locale],actor=useAccountScope();
  const [mode,setMode]=useState<"all"|"office"|"direct">("all");
  const {archivedThreads}=useContext(ChatThreadCountsContext);
  const routeParams=useSearchParams();
  const {filter:selected,search:term,archived}=readInboxContext(routeParams,filters);
  const [version,setVersion]=useState(0);
  const [wide,setWide]=useState(false);
  useEffect(()=>{const media=window.matchMedia("(min-width:1024px)"),sync=()=>setWide(media.matches);sync();media.addEventListener("change",sync);return()=>media.removeEventListener("change",sync);},[]);
  const pull=useRef<{x:number;y:number}|null>(null);
  function pullStart(event:TouchEvent<HTMLElement>){const area=event.currentTarget.closest(".comms-split-sidebar")??event.currentTarget.closest(".school-content");const point=event.touches[0];pull.current=point&&event.touches.length===1&&(!area||area.scrollTop<=0)?{x:point.clientX,y:point.clientY}:null;}
  function pullEnd(event:TouchEvent<HTMLElement>){const start=pull.current,point=event.changedTouches[0];pull.current=null;if(start&&point&&point.clientY-start.y>80&&Math.abs(point.clientX-start.x)<45)reload();}
  const [search,setSearch]=useState(term);
  // Avoid accepting edits before React has attached the search handlers.
  const [interactive,setInteractive]=useState(false);
  useEffect(()=>setInteractive(true),[]);
  useEffect(()=>setSearch(term),[term]);
  useEffect(()=>{
    if((thread&&!wide)||search.trim()===term)return;
    const timer=window.setTimeout(()=>{
      const url=new URL(window.location.href);
      url.search=writeInboxContext(url.searchParams,{search:search.trim()}).toString();
      window.history.replaceState(null,"",url);
    },250);
    return ()=>window.clearTimeout(timer);
  },[search,term,thread,wide]);
  const reload=()=>setVersion((n)=>n+1);
  useEffect(()=>{
    const focus=()=>{if(!document.hidden&&navigator.onLine)setVersion((n)=>n+1);};
    const timer=thread&&!wide?undefined:window.setInterval(focus,15000);
    document.addEventListener("visibilitychange",focus);
    window.addEventListener("focus",focus);
    window.addEventListener("online",focus);window.addEventListener("madrasty-communication-wake",focus);
    return ()=>{if(timer!==undefined)window.clearInterval(timer);document.removeEventListener("visibilitychange",focus);window.removeEventListener("focus",focus);window.removeEventListener("online",focus);window.removeEventListener("madrasty-communication-wake",focus);};
  },[thread,wide]);
  const query=selected==="unread"?"&unread=true":"";
  const list=useAcademicPage(thread&&!wide?null:`/threads?limit=30&includeEmpty=false${query}&archived=${archived}${actor.persona==="admin"&&mode!=="all"?"&kind="+mode:""}${term?`&q=${encodeURIComponent(term)}`:""}`,options,version,true);
  const detail=useTimetableRead(thread?`/threads/${thread}`:null,threadDetail,version);
  const root=`/${locale}/school/messages`;
  const backParams=withInboxThread(routeParams).toString();
  const backHref=backParams?`${root}?${backParams}`:root;
  const patch=(changes:Partial<InboxContext>)=>{
    const url=new URL(window.location.href);
    url.search=writeInboxContext(url.searchParams,changes).toString();
    window.history.replaceState(null,"",url);
  };
  const screen=thread?<>
    {!detail.value?.data&&<Link className="comms-icon-button" href={backHref} aria-label={text.back}><Icon name="back"/></Link>}
    <TimetableRead locale={locale} result={detail}>{(value)=><section className="auth-card auth-form comms-thread-screen">
      <Conversation key={value.id} locale={locale} thread={value} changed={reload} toolbar={<>
        <Link className="comms-icon-button" href={backHref} aria-label={text.back}><Icon name="back"/></Link>
        <span className="comms-avatar" aria-hidden="true">{title(locale,value).trim().slice(0,1).toUpperCase()}</span>
        <ContactProfile key={value.id} locale={locale} name={title(locale,value)} contact={value.contact} threadId={value.id} staff={actor.persona==="admin"}/>
      </>} context={<>
      {actor.persona==="admin"&&<p>{value.kind==="office"?(locale==="ar"?"إرسال باسم إدارة المدرسة":"Senden als Schulverwaltung"):(locale==="ar"?"محادثة خاصة باسمك":"Privat unter deinem Namen")}</p>}
      {(value.caseStatus||value.references.length>0||value.canManageCase)&&<details className="comms-legacy-details"><summary>{text.references}</summary>
      {value.caseStatus&&<p>{text.status} · {text[value.caseStatus]}</p>}
      {value.references.length>0&&<ul className="group-list" aria-label={text.references}>{value.references.map((reference)=><li key={`${reference.kind}/${reference.id}`}>
        <ReferenceLink locale={locale} reference={reference}/>
      </li>)}</ul>}
      {value.canManageCase&&value.caseId&&<CaseEditor key={value.caseId} locale={locale} id={value.caseId} version={version} changed={reload}/>}
      </details>}
      </>}/>
    </section>}</TimetableRead>
  </>:null;
  const inbox=<section className="auth-card auth-form inbox-panel" onTouchStart={pullStart} onTouchEnd={pullEnd} onTouchCancel={()=>{pull.current=null;}}>
    <div className="comms-inbox-searchbar"><form className="auth-form inbox-search" role="search" onSubmit={(event)=>{event.preventDefault();patch({search});}}>
      <Icon name="search"/>
      <input aria-label={text.search} placeholder={locale==="ar"?"ابحث عن محادثة":"Chats suchen"} type="search" disabled={!interactive} value={search} maxLength={120} onChange={(event)=>setSearch(event.target.value)}/>
    </form></div>
    {actor.persona==="admin"&&<div className="comms-segments" role="group" aria-label={locale==="ar"?"نوع المحادثة":"Unterhaltungstyp"}>
      {(["all","office","direct"] as const).map(key=><button type="button" className="plain-button" key={key} aria-pressed={mode===key} onClick={()=>setMode(key)}>{key==="all"?text.all:key==="office"?(locale==="ar"?"المدرسة":"Schule"):text.direct}</button>)}
    </div>}
    <div className="inbox-filter-strip" role="group" aria-label={locale==="ar"?"تصفية المحادثات":"Unterhaltungen filtern"}>
      <button className="plain-button" type="button" aria-label={text.archived} aria-pressed={archived} onClick={()=>patch({archived:!archived,filter:"all"})}>{text.archived}{archivedThreads!==undefined&&<span className="notice-count" data-archive-count={archivedThreads}>{new Intl.NumberFormat(locale).format(archivedThreads)}</span>}</button>
      <details className="comms-publish-menu"><summary className="comms-icon-button" aria-label={locale==="ar"?"تصفية المحادثات":"Unterhaltungen filtern"}><Icon name="more"/></summary><div className="comms-publish-menu-items">
        {filters.map(filter=><button className="plain-button" type="button" key={filter} aria-pressed={!archived&&selected===filter} onClick={event=>{patch({filter,archived:false});event.currentTarget.closest("details")?.removeAttribute("open");}}>{filter==="unread"?(locale==="ar"?"غير مقروءة":"Ungelesen"):text.all}</button>)}
        <button type="button" className="plain-button" onClick={event=>{reload();event.currentTarget.closest("details")?.removeAttribute("open");}}>{text.refresh}</button>
      </div></details>
    </div>
    <AcademicPageItems locale={locale} page={list} emptyMessage={term ? undefined : archived ? (locale==="ar"?"مفيش محادثات في الأرشيف.":"Keine archivierten Unterhaltungen.") : (locale==="ar"?"مفيش محادثات هنا. افتح دليل التواصل لبدء محادثة.":"Keine Unterhaltungen hier. Öffnen Sie das Kontaktverzeichnis, um eine zu beginnen.")}>{(rows)=><ul className="group-list">{rows.map(item=><ThreadRow key={item.id} locale={locale} item={item} current={thread===item.id} href={`${root}?${withInboxThread(routeParams,item.id).toString()}`} changed={reload}/>)}</ul>}</AcademicPageItems>
  </section>;
  return thread?<div className="comms-split" data-wide={wide}>{wide&&<aside className="comms-split-sidebar"><div className="comms-hub-heading"><h2>{locale==="ar"?"المحادثات":"Chats"}</h2><Link className="comms-icon-button" href={`/${locale}/directory`} aria-label={text.directory}><Icon name="compose"/></Link></div>{inbox}</aside>}<div className="comms-split-thread">{screen}</div></div>:inbox;
}
function ThreadRow({locale,item,current,href,changed}:{locale:Locale;item:ThreadSummary;current:boolean;href:string;changed:()=>void}){
  const text=copy[locale],actor=useAccountScope(),ar=locale==="ar";
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const origin=useRef<{x:number;y:number}|null>(null),swiped=useRef(0),hold=useRef<number|undefined>(undefined);
  function clearHold(){if(hold.current!==undefined){window.clearTimeout(hold.current);hold.current=undefined;}}
  useEffect(()=>()=>{if(hold.current!==undefined)window.clearTimeout(hold.current);},[]);
  function start(event:TouchEvent){clearHold();const point=event.touches[0];origin.current=point&&event.touches.length===1?{x:point.clientX,y:point.clientY}:null;if(origin.current)hold.current=window.setTimeout(()=>{swiped.current=Date.now();setOpen(true);},500);}
  function move(event:TouchEvent){const p=event.touches[0],o=origin.current;if(!p||!o||Math.abs(p.clientX-o.x)>12||Math.abs(p.clientY-o.y)>12)clearHold();}
  function end(event:TouchEvent){clearHold();const point=event.changedTouches[0],from=origin.current;origin.current=null;if(!point||!from)return;const x=point.clientX-from.x,y=point.clientY-from.y;if(Math.abs(x)>64&&Math.abs(x)>2*Math.abs(y)){swiped.current=Date.now();setOpen(true);}}
  async function change(field:"pinned"|"archived"|"muted",next:boolean){if(busy)return;setBusy(true);setError("");try{await requestApi(`/threads/${item.id}/state`,threadReaderState,{method:"PATCH",headers:webHeaders(actor.persona),body:JSON.stringify({[field]:next})});setOpen(false);changed();window.dispatchEvent(new Event("madrasty-notices-changed"));}catch(problem){setError(timetableError(locale,problem));if(problem instanceof ApiResponseError&&[401,403,404].includes(problem.status))changed();}finally{setBusy(false);}}
  return <li className="comms-swipe-row" data-current={current} onTouchStart={start} onTouchMove={move} onTouchEnd={end} onTouchCancel={()=>{clearHold();origin.current=null;}} onContextMenu={event=>{event.preventDefault();clearHold();setOpen(true);}}>
    <div className="comms-row-main"><Link className="comms-person-row comms-thread-row" href={href} aria-current={current?"page":undefined} onClick={event=>{if(Date.now()-swiped.current<650){event.preventDefault();swiped.current=0;}}}>
        <span className="comms-avatar" aria-hidden="true">{title(locale,item).trim().slice(0,1).toUpperCase()}</span>
        <span className="comms-thread-info"><span className="comms-thread-copy"><strong><bdi>{title(locale,item)}</bdi></strong><small dir="auto">{item.latestPreview??(locale==="ar"?"محادثة":"Unterhaltung")}</small></span>
        <span className="comms-thread-meta">{(item.pinned||item.muted)&&<span className="comms-thread-indicators">{item.pinned&&<span role="img" aria-label={locale==="ar"?"مثبتة":"Angeheftet"}><Icon name="pin"/></span>}{item.muted&&<span role="img" aria-label={locale==="ar"?"مكتومة":"Stumm"}><Icon name="mute"/></span>}</span>}<small>{new Date(item.activityAt).toDateString()===new Date().toDateString()?new Date(item.activityAt).toLocaleTimeString(locale==="ar"?"ar":"de-DE",{hour:"2-digit",minute:"2-digit"}):new Date(item.activityAt).toLocaleDateString(locale==="ar"?"ar":"de-DE",{day:"numeric",month:"short"})}</small>{item.unread>0&&<span className="notice-count" aria-label={text.unread}>{new Intl.NumberFormat(locale).format(item.unread)}</span>}</span></span>

    </Link><button type="button" className="comms-icon-button comms-row-menu" aria-label={ar?"خيارات المحادثة":"Chat-Aktionen"} aria-expanded={open} onClick={()=>setOpen(value=>!value)}><Icon name="more"/></button></div>
    {open&&<div className="comms-row-actions" role="group" aria-label={ar?"خيارات المحادثة":"Chat-Aktionen"}>
      <button type="button" className="plain-button" disabled={busy} onClick={()=>void change("pinned",!item.pinned)}>{item.pinned?(ar?"إلغاء التثبيت":"Nicht mehr anheften"):(ar?"تثبيت":"Anheften")}</button>
      <button type="button" className="plain-button" disabled={busy} onClick={()=>void change("muted",!item.muted)}>{item.muted?(ar?"إلغاء الكتم":"Ton einschalten"):(ar?"كتم":"Stumm")}</button>
      <button type="button" className="plain-button" disabled={busy} onClick={()=>void change("archived",!item.archived)}>{item.archived?(ar?"إرجاع":"Zurückholen"):(ar?"أرشفة":"Archivieren")}</button>
    </div>}{error&&<p role="alert">{error}</p>}
  </li>;
}

function ContactProfile({locale,name,contact,threadId,staff}:{locale:Locale;name:string;contact?:ThreadContact|null;threadId:string;staff:boolean}){
  const ar=locale==="ar",dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null);
  const label=ar?"بيانات جهة الاتصال":"Kontaktinformationen";
  return <div className="comms-contact-title">
    <h2><button ref={trigger} type="button" className="comms-contact-trigger" aria-label={label} aria-haspopup="dialog" onClick={()=>dialog.current?.showModal()}><bdi>{name}</bdi><span>{contact?(ar?contact.titleAr:contact.titleDe):(ar?"عرض البيانات":"Kontakt ansehen")}</span></button></h2>
    <dialog ref={dialog} className="scope-sheet comms-contact-sheet" aria-label={label} onClose={()=>trigger.current?.focus({preventScroll:true})}>
      <div className="sheet-header"><h2>{label}</h2><button type="button" className="plain-button" onClick={()=>dialog.current?.close()}>{ar?"إغلاق":"Schließen"}</button></div>
      <div className="comms-contact-identity"><span className="comms-avatar" aria-hidden="true">{name.trim().slice(0,1).toUpperCase()}</span><strong><bdi>{name}</bdi></strong>{contact&&<small>{ar?contact.titleAr:contact.titleDe}</small>}</div>
      {contact?.contexts.length? <section><h3>{ar?"الفصول المرتبطة":"Zugehörige Klassen"}</h3><ul>{contact.contexts.map(context=><li key={context.id}>{ar?context.nameAr:context.nameDe}</li>)}</ul></section>:null}
      {contact?.workEmail&&<p><strong>{ar?"البريد المهني":"Dienstliche E-Mail"}</strong><br/><bdi>{contact.workEmail}</bdi></p>}
      {contact?.workPhone&&<p><strong>{ar?"هاتف العمل":"Dienstliche Telefonnummer"}</strong><br/><bdi>{contact.workPhone}</bdi></p>}
      {staff&&contact?.contactEmail&&<p>{ar?"البريد الإلكتروني":"E-Mail"}: <bdi>{contact.contactEmail}</bdi></p>}
      {staff&&contact?.contactPhone&&<p>{ar?"الهاتف":"Telefon"}: <bdi>{contact.contactPhone}</bdi></p>}
      {!!contact?.children?.length&&<section><h3>{ar?"الأبناء المرتبطون":"Verknüpfte Kinder"}</h3>
        <ul className="group-list">{contact.children.map(child=><li key={child.id}>
          {staff?<Link href={`/${locale}/school/students?student=${child.id}&from=contact&thread=${threadId}`}><bdi>{child.displayName}</bdi></Link>:<bdi>{child.displayName}</bdi>}
          <p><bdi>{child.studentNumber}</bdi> · {child.enrollmentState==="enrolled"?(ar?child.classNameAr:child.classNameDe):child.enrollmentState==="inactive"?(ar?"غير نشط":"Inaktiv"):(ar?"بدون تسجيل دراسي":"Ohne Einschreibung")}</p>
          <small>{({father:ar?"الأب":"Vater",mother:ar?"الأم":"Mutter",legal:ar?"ولي قانوني":"Sorgeberechtigt",other:ar?"آخر":"Andere",unspecified:ar?"غير محدد":"Nicht angegeben"} as Record<string,string>)[child.relationship]}</small>
        </li>)}</ul>
      </section>}
      {staff&&!!contact?.families?.length&&<section><h3>{ar?"العائلات":"Familien"}</h3><ul className="group-list">{contact.families.map(f=><li key={f.id}><Link href={`/${locale}/school/students?family=${f.id}&from=contact&thread=${threadId}`}><bdi>{f.displayName}</bdi></Link></li>)}</ul></section>}
      {!contact&&<p>{ar?"مفيش بيانات إضافية متاحة.":"Keine weiteren Kontaktdaten verfügbar."}</p>}
    </dialog>
  </div>;
}

function ReferenceLink({locale,reference}:{locale:Locale;reference:ThreadReferenceView}){
  const text=copy[locale],base=`/${locale}/school`;
  if(reference.kind==="homework")return <Link className="plain-button"
    href={`${base}/more/homework?work=${reference.id}${reference.childId?`&child=${reference.childId}`:""}`}>{text.homework}</Link>;
  if(reference.kind==="attendance")return <Link className="plain-button"
    href={reference.childId?`${base}/children/${reference.childId}/attendance`:`${base}/more/attendance/history?row=${reference.id}`}>{text.attendance}</Link>;
  return <Link className="plain-button" href={`${base}/more/invoices?invoice=${reference.id}`}>{text.invoice}</Link>;
}

function CaseEditor({locale,id,version,changed}:{locale:Locale;id:string;version:number;changed:()=>void}){
  const record=useTimetableRead(`/office-cases/${id}`,officeCase,version);
  return <TimetableRead locale={locale} result={record}>{(view)=>view.canManage&&
    <CaseFields key={view.revision} locale={locale} view={view} changed={changed}/>}</TimetableRead>;
}
function CaseFields({locale,view,changed}:{locale:Locale;view:ReturnType<typeof officeCase.parse>;changed:()=>void}){
  const text=copy[locale],command=useSchoolCommand("admin");
  const [status,setStatus]=useState(view.status),[assignee,setAssignee]=useState(view.assigneeId??"");
  const [pending,setPending]=useState(false),[notice,setNotice]=useState("");
  async function save(event:FormEvent){
    event.preventDefault();
    const parsed=officeCaseInput.safeParse({revision:view.revision,status,assigneeId:assignee||null});
    if(!parsed.success){setNotice(dictionary(locale)["error.validation"]);return;}
    setPending(true);setNotice("");
    try{
      await command(`/office-cases/${view.id}`,"PATCH",parsed.data,officeCase);
      changed();
    }catch(error){
      setNotice(timetableError(locale,error));
      if(error instanceof ApiResponseError&&[401,403,404,409].includes(error.status))changed();
    }finally{setPending(false);}
  }
  return <form className="auth-form" onSubmit={save}>
    <h3>{text.caseTitle}</h3>
    <label>{text.status}<select value={status} onChange={(event)=>setStatus(caseStatus.parse(event.target.value))}>
      {caseStatus.options.map((value)=><option value={value} key={value}>{text[value]}</option>)}
    </select></label>
    <label>{text.assignee}<select value={assignee} onChange={(event)=>setAssignee(event.target.value)}>
      <option value="">{text.unassigned}</option>{view.delegates.map((person)=><option value={person.accountId} key={person.accountId}>{person.displayName}</option>)}
    </select></label>
    {notice&&<p role="alert">{notice}</p>}
    <button type="submit" className="primary-button" disabled={pending||status===view.status&&assignee===(view.assigneeId??"")}>{text.save}</button>
  </form>;
}
