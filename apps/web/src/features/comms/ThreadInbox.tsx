"use client";

import { AsyncRegion } from "@/ui/AsyncSurface";
import {gestureAxis,inboxReveal,recentGestureSamples,releaseHorizontal,type GestureSample} from "../../ui/NativeMotion";
import {NativeAnchoredMenu,NativeOverlay} from "../../ui/NativeOverlays";
import { NativeAvatar, NativeSearchField } from "@/ui/NativeControls";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useContext,useEffect,useRef,useState,type ReactNode,type PointerEvent } from "react";
import { ChatThreadCountsContext } from "./useChatUnreadCount";
import {
  threadDetail,threadSummary,threadReaderState,type Locale,type ThreadSummary,type ThreadContact,
} from "@madrasty/contracts";
import { ApiResponseError,requestApi } from "@/api/client";
import { webHeaders } from "@/features/identity/SessionControls";
import { useAccountScope } from "@/ui/AccountScope";
import { AcademicPageItems,useAcademicPage } from "@/features/academics/shared";
import { TimetableRead,timetableError,useTimetableRead } from "@/features/school/timetable/shared";
import { Conversation } from "./Conversation";
import { PullToRefresh } from "@/ui/PullToRefresh";
import { Icon } from "@/ui/Icon";
import { readInboxContext, writeInboxContext, withInboxThread, type InboxContext } from "./inbox-context";

const copy={
  ar:{directory:"رسالة جديدة",all:"الكل",direct:"المحادثات الخاصة",student_affairs:"إدارة المدرسة",accounts:"إدارة المدرسة",
    back:"العودة إلى المحادثات",refresh:"تحديث",search:"البحث في المحادثات",archived:"الأرشيف",unread:"الرسائل غير المقروءة"},
  de:{directory:"Neue Nachricht",all:"Alle",direct:"Privat",student_affairs:"Schulverwaltung",accounts:"Schulverwaltung",
    back:"Zurück zu den Chats",refresh:"Aktualisieren",search:"Nachrichten durchsuchen",archived:"Archiviert",unread:"Ungelesene Nachrichten"},
} as const;
const options=threadSummary.array();
const filters=["all","unread"] as const;
function title(locale:Locale,item:ThreadSummary){
  return item.contactName??(item.inbox?copy[locale][item.inbox]:copy[locale].direct);
}

export function ThreadInbox({locale,thread,compose}:{locale:Locale;thread?:string;compose?:ReactNode}){
  const text=copy[locale],actor=useAccountScope();
  const [openActions,setOpenActions]=useState<string>();
  const [mode,setMode]=useState<"all"|"office"|"direct">("all");
  const {archivedThreads}=useContext(ChatThreadCountsContext);
  const routeParams=useSearchParams();
  const {filter:selected,search:term,archived}=readInboxContext(routeParams,filters);
  const [version,setVersion]=useState(0);
  const [wide,setWide]=useState(false),split=useRef<HTMLDivElement>(null);
  const showingThread=!!thread;
  useEffect(()=>{
    const pane=split.current;
    if(!showingThread||!pane){setWide(false);return;}
    const measure=()=>setWide(pane.getBoundingClientRect().width>=704);
    measure();
    if(typeof ResizeObserver!=="function"){
      window.addEventListener("resize",measure);
      return ()=>window.removeEventListener("resize",measure);
    }
    const observer=new ResizeObserver(([entry])=>setWide((entry?.contentRect.width??0)>=704));
    observer.observe(pane);
    return ()=>observer.disconnect();
  },[showingThread]);
  const [pulling,setPulling]=useState(false);
  const [search,setSearch]=useState(term);
  const localQueryWrite=useRef<string|undefined>(undefined);
  // Avoid accepting edits before React has attached the search handlers.
  const [interactive,setInteractive]=useState(false);
  useEffect(()=>setInteractive(true),[]);
  useEffect(()=>{
    // Next publishes our replaceState asynchronously. Its echo must not overwrite
    // characters typed after Clear (or after another local URL update).
    if(localQueryWrite.current===term){localQueryWrite.current=undefined;return;}
    setSearch(term);
  },[term]);
  useEffect(()=>{
    if((thread&&!wide)||search.trim()===term)return;
    const timer=window.setTimeout(()=>{
      const url=new URL(window.location.href),query=search.trim();
      if((url.searchParams.get("q")??"")===query)return;
      localQueryWrite.current=query;
      url.search=writeInboxContext(url.searchParams,{search:query}).toString();
      window.history.replaceState(null,"",url);
    },250);
    return ()=>window.clearTimeout(timer);
  },[search,term,thread,wide]);
  const reload=()=>setVersion((n)=>n+1);
  useEffect(()=>{
    const focus=()=>{if(!pulling&&!document.hidden&&navigator.onLine)setVersion((n)=>n+1);};
    const timer=thread&&!wide?undefined:window.setInterval(focus,15000);
    document.addEventListener("visibilitychange",focus);
    window.addEventListener("focus",focus);
    window.addEventListener("online",focus);window.addEventListener("madrasty-communication-wake",focus);
    return ()=>{if(timer!==undefined)window.clearInterval(timer);document.removeEventListener("visibilitychange",focus);window.removeEventListener("focus",focus);window.removeEventListener("online",focus);window.removeEventListener("madrasty-communication-wake",focus);};
  },[thread,wide,pulling]);
  const query=selected==="unread"?"&unread=true":"";
  const list=useAcademicPage(thread&&!wide?null:`/threads?limit=30&includeEmpty=false${query}&archived=${archived}${actor.persona==="admin"&&mode!=="all"?"&kind="+mode:""}${term?`&q=${encodeURIComponent(term)}`:""}`,options,version,true);
  useEffect(()=>{if(pulling&&list.visible?.refresh===version)setPulling(false);},[pulling,list.visible?.refresh,version]);
  const detail=useTimetableRead(thread?`/threads/${thread}`:null,threadDetail,version);
  const root=`/${locale}/school/messages`;
  const backParams=withInboxThread(routeParams).toString();
  const backHref=backParams?`${root}?${backParams}`:root;
  const patch=(changes:Partial<InboxContext>)=>{
    const url=new URL(window.location.href);
    if(changes.search!==undefined&&(url.searchParams.get("q")??"")!==changes.search.trim())localQueryWrite.current=changes.search.trim();
    url.search=writeInboxContext(url.searchParams,changes).toString();
    window.history.replaceState(null,"",url);
  };
  const screen=thread?<>
    {!detail.value?.data&&<Link className="comms-icon-button" href={backHref} aria-label={text.back}><Icon name="back"/></Link>}
    <AsyncRegion shape="detail"><TimetableRead locale={locale} result={detail}>{(value)=><section className="auth-card auth-form comms-thread-screen">
      <Conversation key={value.id} locale={locale} thread={value} changed={reload} toolbar={<>
        <Link className="comms-icon-button" href={backHref} aria-label={text.back}><Icon name="back"/></Link>
        <NativeAvatar name={title(locale,value)} locale={locale} size={48}/>
        <ContactProfile key={value.id} locale={locale} name={title(locale,value)} contact={value.contact} threadId={value.id} staff={actor.persona==="admin"}/>
      </>} context={<>
      {actor.persona==="admin"&&<p>{value.kind==="office"?(locale==="ar"?"إرسال باسم إدارة المدرسة":"Senden als Schulverwaltung"):(locale==="ar"?"محادثة خاصة باسمك":"Privat unter deinem Namen")}</p>}
      </>}/>
    </section>}</TimetableRead></AsyncRegion>
  </>:null;
  const inbox=<section className="auth-card auth-form inbox-panel">
    <div className="comms-inbox-searchbar"><form className="auth-form inbox-search" role="search" onSubmit={(event)=>{event.preventDefault();patch({search});}}>
      <NativeSearchField locale={locale} label={text.search} placeholder={locale==="ar"?"ابحث عن محادثة":"Chats suchen"}
        disabled={!interactive} value={search} maxLength={120} onValueChange={setSearch}
        clear={()=>{setSearch("");patch({search:""});}}/>
    </form></div>
    {actor.persona==="admin"&&<div className="comms-segments" role="group" aria-label={locale==="ar"?"نوع المحادثة":"Unterhaltungstyp"}>
      {(["all","office","direct"] as const).map(key=><button type="button" className="plain-button" key={key} aria-pressed={mode===key} onClick={()=>setMode(key)}>{key==="all"?text.all:key==="office"?(locale==="ar"?"المدرسة":"Schule"):text.direct}</button>)}
    </div>}
    <div className="inbox-filter-strip" role="group" aria-label={text.archived}>
      <button className="plain-button" type="button" aria-label={text.archived} aria-pressed={archived} onClick={()=>patch({archived:!archived,filter:"all"})}>{text.archived}{archivedThreads!==undefined&&<span className="notice-count" data-archive-count={archivedThreads}>{new Intl.NumberFormat(locale).format(archivedThreads)}</span>}</button>

    </div>
    <AsyncRegion shape="inbox"><AcademicPageItems locale={locale} page={list} emptyMessage={term ? undefined : archived ? (locale==="ar"?"لا توجد محادثات في الأرشيف.":"Keine archivierten Unterhaltungen.") : (locale==="ar"?"لا توجد محادثات هنا. افتح دليل التواصل لبدء محادثة.":"Keine Unterhaltungen hier. Öffnen Sie das Kontaktverzeichnis, um eine zu beginnen.")}>{(rows)=><ul className="group-list">{rows.map(item=><ThreadRow key={item.id} locale={locale} item={item} current={thread===item.id} open={openActions===item.id} setOpen={value=>setOpenActions(old=>value?item.id:old===item.id?undefined:old)} href={`${root}?${withInboxThread(routeParams,item.id).toString()}`} changed={reload}/>)}</ul>}</AcademicPageItems></AsyncRegion>
  </section>;
  return thread?<div className="comms-split" ref={split} data-wide={wide}>{wide&&<aside className="comms-split-sidebar"><div className="comms-hub-heading"><h2>{locale==="ar"?"المحادثات":"Chats"}</h2><Link className="comms-icon-button" href={`/${locale}/directory`} aria-label={text.directory}><Icon name="compose"/></Link></div>{inbox}</aside>}<div className="comms-split-thread">{screen}</div></div>:<PullToRefresh locale={locale} refreshing={pulling} onRefresh={()=>{setPulling(true);reload();}}>
    <header className="comms-hub-heading">
      <h1>{locale==="ar"?"التواصل":"Kontakt"}</h1>
      <div className="comms-inbox-actions">{compose}
      <details className="comms-publish-menu"><summary className="comms-icon-button" aria-label={locale==="ar"?"تصفية المحادثات":"Unterhaltungen filtern"}><Icon name="more"/></summary><div className="comms-publish-menu-items">
        {filters.map(filter=><button className="plain-button" type="button" key={filter} aria-pressed={!archived&&selected===filter} onClick={event=>{patch({filter,archived:false});event.currentTarget.closest("details")?.removeAttribute("open");}}>{filter==="unread"?(locale==="ar"?"غير مقروءة":"Ungelesen"):text.all}</button>)}
        <button type="button" className="plain-button" onClick={event=>{reload();event.currentTarget.closest("details")?.removeAttribute("open");}}>{text.refresh}</button>
      </div></details>
      </div>
    </header>
    {inbox}
  </PullToRefresh>;
}
function ThreadRow({locale,item,current,href,changed,open,setOpen}:{locale:Locale;item:ThreadSummary;current:boolean;href:string;changed:()=>void;open:boolean;setOpen:(value:boolean)=>void}){
  const text=copy[locale],actor=useAccountScope(),ar=locale==="ar";
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [swipeOpened,setSwipeOpened]=useState(false);
  const menuOpener=useRef<HTMLButtonElement>(null);
  const origin=useRef<{id:number;x:number;y:number;axis?:ReturnType<typeof gestureAxis>;samples:GestureSample[]}|null>(null);
  const surface=useRef<HTMLLIElement>(null),foreground=useRef<HTMLDivElement>(null);
  const swiped=useRef(0),hold=useRef<number|undefined>(undefined);
  const actionWidth=96;
  const activity=new Date(item.activityAt),day=new Date().toDateString()===activity.toDateString();
  const activityLabel=new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short"}).format(activity);
  const shortActivity=new Intl.DateTimeFormat(locale,day?{hour:"2-digit",minute:"2-digit"}:{day:"numeric",month:"short"}).format(activity);
  function closeActions(){setSwipeOpened(false);setOpen(false);}
  function clearHold(){if(hold.current!==undefined){window.clearTimeout(hold.current);hold.current=undefined;}}
  function reset(){
    clearHold();origin.current=null;
    foreground.current?.style.removeProperty("transform");
    surface.current?.removeAttribute("data-dragging");
  }
  useEffect(()=>{
    const cancelExtraPointer=(event:globalThis.PointerEvent)=>{if(!event.isPrimary)reset();};
    window.addEventListener("blur",reset);
    window.addEventListener("pointerdown",cancelExtraPointer,true);
    return()=>{window.removeEventListener("blur",reset);window.removeEventListener("pointerdown",cancelExtraPointer,true);reset();};
  },[]);
  function start(event:PointerEvent<HTMLLIElement>){
    reset();
    if(!event.isPrimary||event.button!==0||event.pointerType==="mouse"||open||busy||
        event.clientX<20||event.clientX>innerWidth-20||
        (event.target instanceof Element&&event.target.closest("button,input,textarea,select,[contenteditable=true]")))return;
    const {pointerId:id,clientX:x,clientY:y,timeStamp}=event;
    origin.current={id,x,y,samples:[{x,time:timeStamp}]};
    hold.current=window.setTimeout(()=>{if(!origin.current)return;reset();swiped.current=Date.now();setSwipeOpened(false);setOpen(true);},450);
  }
  function move(event:PointerEvent<HTMLLIElement>){
    const from=origin.current;
    if(!from||event.pointerId!==from.id)return;
    const x=event.clientX-from.x,y=event.clientY-from.y;
    if(Math.hypot(x,y)>=10)clearHold();
    from.axis??=gestureAxis(x,y);
    if(from.axis==="vertical"){reset();return;}
    if(from.axis!=="horizontal")return;
    from.samples=recentGestureSamples(from.samples,{x:event.clientX,time:event.timeStamp});
    if(!event.currentTarget.hasPointerCapture(event.pointerId)) {
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* Browser did not provide an active pointer. */ }
    }
    surface.current?.setAttribute("data-dragging","true");
    const dx=inboxReveal(ar?x:-x,actionWidth);
    if(foreground.current)foreground.current.style.transform=`translateX(${ar?dx:-dx}px)`;
  }
  function end(event:PointerEvent<HTMLLIElement>){
    const from=origin.current;
    reset();
    if(!from||event.pointerId!==from.id||from.axis!=="horizontal")return;
    swiped.current=Date.now();
    const x=event.clientX-from.x;
    const final=recentGestureSamples(from.samples,{x:event.clientX,time:event.timeStamp});
    if((ar?x:-x)>0&&releaseHorizontal(x,final,actionWidth/2,10)){setSwipeOpened(true);setOpen(true);}
    else closeActions();
  }
  async function change(field:"pinned"|"archived"|"muted",next:boolean){if(busy)return;setBusy(true);setError("");try{await requestApi(`/threads/${item.id}/state`,threadReaderState,{method:"PATCH",headers:webHeaders(actor.persona),body:JSON.stringify({[field]:next})});closeActions();menuOpener.current?.focus({preventScroll:true});changed();window.dispatchEvent(new Event("madrasty-notices-changed"));}catch(problem){setError(timetableError(locale,problem));if(problem instanceof ApiResponseError&&[401,403,404].includes(problem.status))changed();}finally{setBusy(false);}}
  return <li ref={surface} className="comms-swipe-row" data-current={current} data-swipe-open={open&&swipeOpened||undefined} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={reset}
    onLostPointerCapture={event=>{if(event.target===event.currentTarget)reset();}}
    onContextMenu={event=>{event.preventDefault();reset();setSwipeOpened(false);setOpen(true);}}>
    <div className="comms-swipe-preview" aria-hidden="true"><Icon name="more"/></div>
    <div ref={foreground} className="comms-row-main"><Link className="comms-person-row comms-thread-row" href={href} aria-current={current?"page":undefined} onClick={event=>{if(Date.now()-swiped.current<650){event.preventDefault();swiped.current=0;}}}>
        <NativeAvatar name={title(locale,item)} locale={locale} size={48}/>
        <span className="comms-thread-info"><span className="comms-thread-copy"><strong><bdi>{title(locale,item)}</bdi></strong><small dir="auto">{item.latestPreview??(locale==="ar"?"محادثة":"Unterhaltung")}</small></span>
        <span className="comms-thread-meta">
          {(item.pinned||item.muted||item.archived)&&<span className="comms-thread-indicators">
            {item.pinned&&<span role="img" aria-label={ar?"مثبتة":"Angeheftet"}><Icon name="pin"/></span>}
            {item.muted&&<span role="img" aria-label={ar?"مكتومة":"Stumm"}><Icon name="mute"/></span>}
            {item.archived&&<span role="img" aria-label={ar?"مؤرشفة لديك":"Für dich archiviert"}><Icon name="archive"/></span>}
          </span>}
          <time dateTime={item.activityAt} aria-label={activityLabel}>{shortActivity}</time>
          {item.unread>0&&<span className="notice-count" role="img" aria-label={`${text.unread}: ${new Intl.NumberFormat(locale).format(item.unread)}`}>{item.unread>99?"99+":new Intl.NumberFormat(locale).format(item.unread)}</span>}
        </span></span>

    </Link><button type="button" ref={menuOpener} className="comms-icon-button comms-row-menu" aria-label={ar?"خيارات المحادثة":"Chat-Aktionen"} aria-expanded={open} onClick={()=>{setSwipeOpened(false);setOpen(!open);}}><Icon name="more"/></button></div>
    <NativeAnchoredMenu opener={menuOpener} open={open} onDismiss={closeActions} label={ar?"خيارات المحادثة":"Chat-Aktionen"}>
      <div className="native-menu-actions">
      <button type="button" className="plain-button" disabled={busy} onClick={()=>void change("pinned",!item.pinned)}>{item.pinned?(ar?"إلغاء التثبيت":"Nicht mehr anheften"):(ar?"تثبيت":"Anheften")}</button>
      <button type="button" className="plain-button" disabled={busy} onClick={()=>void change("muted",!item.muted)}>{item.muted?(ar?"إلغاء الكتم":"Ton einschalten"):(ar?"كتم":"Stumm")}</button>
      <button type="button" className="plain-button" disabled={busy} onClick={()=>void change("archived",!item.archived)}>{item.archived?(ar?"إرجاع":"Zurückholen"):(ar?"أرشفة":"Archivieren")}</button>
      </div>
    </NativeAnchoredMenu>{error&&<p role="alert">{error}</p>}
  </li>;
}

function ContactProfile({locale,name,contact,threadId,staff}:{locale:Locale;name:string;contact?:ThreadContact|null;threadId:string;staff:boolean}){
  const ar=locale==="ar",trigger=useRef<HTMLButtonElement>(null);
  const [open,setOpen]=useState(false);
  const label=ar?"بيانات جهة الاتصال":"Kontaktinformationen";
  return <div className="comms-contact-title">
    <h2><button ref={trigger} type="button" className="comms-contact-trigger" aria-label={label} aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}><bdi>{name}</bdi><span>{contact?(ar?contact.titleAr:contact.titleDe):(ar?"عرض البيانات":"Kontakt ansehen")}</span></button></h2>
    <NativeOverlay open={open} trigger={trigger} className="scope-sheet comms-contact-sheet" aria-label={label} onDismiss={()=>setOpen(false)}>
      <div className="sheet-header"><h2>{label}</h2><button type="button" className="plain-button" onClick={()=>setOpen(false)}>{ar?"إغلاق":"Schließen"}</button></div>
      <div className="comms-contact-identity"><NativeAvatar name={name} locale={locale} size={48}/><strong><bdi>{name}</bdi></strong>{contact&&<small>{ar?contact.titleAr:contact.titleDe}</small>}</div>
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
      {!contact&&<p>{ar?"لا توجد بيانات إضافية متاحة.":"Keine weiteren Kontaktdaten verfügbar."}</p>}
    </NativeOverlay>
  </div>;
}
