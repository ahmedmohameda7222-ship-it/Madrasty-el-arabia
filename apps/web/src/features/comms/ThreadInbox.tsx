"use client";
import styles from "./TeacherContact.module.css";

import { AsyncRegion, AsyncSurface } from "@/ui/AsyncSurface";
import {gestureAxis,inboxReveal,recentGestureSamples,releaseHorizontal,type GestureSample} from "../../ui/NativeMotion";
import {NativeAnchoredMenu,NativeOverlay} from "../../ui/NativeOverlays";
import { NativeAvatar, NativeButton, NativeSearchField } from "@/ui/NativeControls";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback,useContext,useEffect,useId,useLayoutEffect,useRef,useState,type ReactNode,type PointerEvent,type MouseEvent } from "react";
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
import { chatDrafts } from "./chat-drafts";
import { PullToRefresh } from "@/ui/PullToRefresh";
import { Icon } from "@/ui/Icon";
import { ConfirmedAt } from "@/ui/RecordValues";
import { dictionary } from "@/i18n";
import { readInboxContext, writeInboxContext, withInboxThread, type InboxContext } from "./inbox-context";

const copy={
  ar:{directory:"رسالة جديدة",all:"الكل",direct:"المحادثات الخاصة",student_affairs:"إدارة المدرسة",accounts:"إدارة المدرسة",
    back:"العودة إلى المحادثات",refresh:"تحديث",search:"البحث في المحادثات",archived:"الأرشيف",unread:"الرسائل غير المقروءة"},
  de:{directory:"Neue Nachricht",all:"Alle",direct:"Privat",student_affairs:"Schulverwaltung",accounts:"Schulverwaltung",
    back:"Zurück zu den Chats",refresh:"Aktualisieren",search:"Nachrichten durchsuchen",archived:"Archiviert",unread:"Ungelesene Nachrichten"},
} as const;
const options=threadSummary.array();
const filters=["all","unread"] as const;
const inboxFilters=[...filters,"office","office-unread","direct","direct-unread"] as const;
function title(locale:Locale,item:ThreadSummary){
  return item.contactName??(item.inbox?copy[locale][item.inbox]:copy[locale].direct);
}

export function ThreadInbox({locale,thread,compose}:{locale:Locale;thread?:string;compose?:ReactNode}){
  const text=copy[locale],actor=useAccountScope();
  const teacher=actor.persona==="teacher";
  const administrator=actor.persona==="admin",parent=actor.persona==="guardian",compact=teacher||administrator||parent;
  const [openActions,setOpenActions]=useState<string>();
  const {archivedThreads}=useContext(ChatThreadCountsContext);
  const routeParams=useSearchParams();
  const {filter,search:term,archived:legacyArchived}=readInboxContext(routeParams,inboxFilters);
  const archived=!parent&&legacyArchived;
  const {selected,mode}=readInboxKind(filter,actor.persona==="admin");
  const [version,setVersion]=useState(0);
  const [detailVersion,setDetailVersion]=useState(0);
  const pendingRefresh=useRef<{path:string;revision:number}|null>(null);
  const deferredReload=useRef<string|null>(null);
  const returnAnchor=useRef<{id:string;offset:number;keyboard:boolean}|null>(null);
  const lastThread=useRef<string|undefined>(thread);
  const [restore,setRestore]=useState<{id:string;offset:number;keyboard:boolean}>();
  const [restoreListFocus,setRestoreListFocus]=useState(false);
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
      // Let Next copy its own history metadata and synchronize search parameters.
      window.history.replaceState(null,"",url);
    },250);
    return ()=>window.clearTimeout(timer);
  },[search,term,thread,wide]);
  const active=!thread||wide;
  const listPath=active?buildInboxPath(selected,archived,mode,term,parent):null;
  const listScope=useRef(listPath);
  const list=useAcademicPage(listPath,options,version,true,true);
  const canShowRefresh=!!list.visible?.items&&list.refreshing&&!pulling;
  const settledInbox=list.visible?.refresh===version&&!list.busy;
  const currentRows=settledInbox&&list.notice===undefined&&!list.visible?.error&&search.trim()===term;
  const rows=uniqueInboxRows(list.visible?.items??[]);
  const refreshInbox=useCallback((pull=false,afterWrite=false)=>{
    if(!listPath||listScope.current!==listPath||openActions!==undefined&&!afterWrite)return;
    if(pendingRefresh.current?.path===listPath||!settledInbox){
      if(afterWrite)deferredReload.current=listPath;
      return;
    }
    const revision=version+1;
    pendingRefresh.current={path:listPath,revision};
    if(pull)setPulling(true);
    setVersion(revision);
  },[listPath,settledInbox,version,openActions]);
  useEffect(()=>{
    const operation=pendingRefresh.current;
    if(operation&&(operation.path!==listPath||list.visible?.refresh===operation.revision&&!list.busy)){
      pendingRefresh.current=null;setPulling(false);
    }
    if(deferredReload.current&&deferredReload.current!==listPath)deferredReload.current=null;
    if(deferredReload.current&&settledInbox&&!pendingRefresh.current){
      deferredReload.current=null;refreshInbox();
    }
  },[listPath,list.visible?.refresh,list.busy,settledInbox,refreshInbox]);
  useEffect(()=>{
    const focus=()=>{
      if(document.hidden||!navigator.onLine)return;
      refreshInbox();
      if(thread)setDetailVersion(n=>n+1);
    };
    const timer=active?window.setInterval(focus,15000):undefined;
    document.addEventListener("visibilitychange",focus);
    window.addEventListener("focus",focus);
    window.addEventListener("online",focus);window.addEventListener("madrasty-communication-wake",focus);
    return ()=>{
      if(timer!==undefined)window.clearInterval(timer);
      document.removeEventListener("visibilitychange",focus);window.removeEventListener("focus",focus);
      window.removeEventListener("online",focus);window.removeEventListener("madrasty-communication-wake",focus);
    };
  },[active,thread,refreshInbox]);
  useLayoutEffect(()=>{
    if(listScope.current!==listPath){listScope.current=listPath;setOpenActions(undefined);}
  },[listPath]);
  useLayoutEffect(()=>{
    if(!thread&&lastThread.current&&returnAnchor.current?.id===lastThread.current){
      setRestore(returnAnchor.current);returnAnchor.current=null;
    }
    lastThread.current=thread;
  },[thread]);
  useLayoutEffect(()=>{
    if(!restore||!settledInbox||thread)return;
    const host=document.getElementById("school-content");
    if(host)host.scrollTop=restore.offset;
    if(restore.keyboard)focusInboxRow(restore.id);
    setRestore(undefined);
  },[restore,settledInbox,thread]);
  useLayoutEffect(()=>{
    if(restoreListFocus&&settledInbox){
      const active=document.activeElement;
      if(!active||active===document.body||!active.isConnected)focusInboxRow(rows[0]?.id);
      setRestoreListFocus(false);
    }
  },[restoreListFocus,settledInbox,rows]);
  const loadThread=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<ReturnType<typeof threadDetail.parse>>>)=>{
    const {data:confirmed}=await read(path);
    if(confirmed.id!==thread)throw new ApiResponseError(404,"not_found","error.notFound");
    return confirmed;
  },[thread]);
  const detail=useTimetableRead(thread?`/threads/${thread}`:null,threadDetail,detailVersion,loadThread);
  const readable=detail.value?.data?.id===thread&&!!thread&&!detail.value?.error;
  const failure=detail.value?.error;
  useLayoutEffect(()=>{
    if(thread&&failure instanceof ApiResponseError&&[401,403,404].includes(failure.status))chatDrafts.remove(actor,thread);
  },[thread,failure,actor]);
  const reload=()=>{setDetailVersion(n=>n+1);refreshInbox();};
  const root=`/${locale}/school/messages`;
  const backParams=withInboxThread(routeParams).toString();
  const backHref=backParams?`${root}?${backParams}`:root;
  const patch=(changes:Partial<InboxContext>,kind?:InboxKind)=>{
    const url=new URL(window.location.href);
    if(changes.search!==undefined&&(url.searchParams.get("q")??"")!==changes.search.trim())localQueryWrite.current=changes.search.trim();
    const nextFilter=kind!==undefined||changes.filter!==undefined
      ?encodeInboxFilter(changes.filter??selected,kind??mode)
      :undefined;
    url.search=writeInboxContext(url.searchParams,{...changes,filter:nextFilter}).toString();
    if(url.href!==window.location.href)window.history.replaceState(null,"",url);
  };
  const visibleFilter=selected;
  const filtered=!!term||visibleFilter==="unread"||mode!=="all";
  const confirmedEmpty=!thread&&!archived&&!filtered&&currentRows&&list.visible?.items?.length===0&&!list.visible.cursor;
  // Staff has one direct contact action; the parent empty-state action remains.
  const toolbar=<InboxActions locale={locale} compose={confirmedEmpty&&!compact?undefined:compose} archived={archived} selected={visibleFilter}
    teacher={teacher} administrator={administrator} archivedThreads={archivedThreads} toggleArchive={()=>patch({archived:!archived,filter:"all",search},administrator?"all":undefined)}
    canRefresh={settledInbox} choose={filter=>patch({filter,archived:false,search},administrator?"all":undefined)} refresh={()=>refreshInbox()}/>;
  const backControl=<Link className="comms-icon-button" href={backHref} aria-label={text.back}><Icon name="back"/></Link>;
  const screen=thread?<>
    {!detail.value?.data&&backControl}
    <AsyncRegion shape="detail"><TimetableRead locale={locale} result={detail} showRefresh>{(value)=><section className="auth-card auth-form comms-thread-screen">
      <Conversation key={value.id} locale={locale} thread={value} readable={readable} changed={reload} back={backControl} toolbar={<>
        {!compact&&<NativeAvatar name={title(locale,value)} locale={locale} size={48}/>}
        <ContactProfile key={value.id} locale={locale} name={title(locale,value)} contact={value.contact} threadId={value.id}
          staff={actor.persona==="admin"} enabled={readable}/>
      </>} context={<>
      {actor.persona==="admin"&&<p>{value.kind==="office"?(locale==="ar"?"إرسال باسم إدارة المدرسة":"Senden als Schulverwaltung"):(locale==="ar"?"محادثة خاصة باسمك":"Privat unter deinem Namen")}</p>}
      </>}/>
    </section>}</TimetableRead></AsyncRegion>
  </>:null;
  const initialOffline=!!list.visible?.error&&!(list.visible.error instanceof ApiResponseError)&&typeof navigator!=="undefined"&&!navigator.onLine;
  const inbox=<section className={`auth-card auth-form inbox-panel${compact?" "+styles.teacherInbox:""}`} data-teacher-contact={teacher||undefined} data-admin-contact={administrator||undefined}>
    <div className="comms-inbox-searchbar"><form className="auth-form inbox-search" role="search" onSubmit={(event)=>{event.preventDefault();patch({search});}}>
      <NativeSearchField locale={locale} label={text.search} placeholder={locale==="ar"?"ابحث عن محادثة":"Chats suchen"}
        disabled={!interactive} value={search} maxLength={120} onValueChange={setSearch}
        clear={()=>{setSearch("");patch({search:""});}}/>
    </form></div>
    {!compact&&<div className="inbox-filter-strip" role="group" aria-label={text.archived}>
      <button className="plain-button" type="button" aria-label={text.archived} aria-pressed={archived} onClick={()=>patch({archived:!archived,filter:"all",search})}>{text.archived}{archivedThreads!==undefined&&<span className="notice-count" data-archive-count={archivedThreads}>{new Intl.NumberFormat(locale).format(archivedThreads)}</span>}</button>

    </div>}
    {compact&&archived&&<p className={styles.archiveCaption} role="status">{text.archived}</p>}
    <div className="screen-reader-only">
      {canShowRefresh&&<AsyncSurface locale={locale} state={{kind:"refreshing",content:null,lastConfirmed:list.visible?.confirmedAt}}/>}
      {list.notice!==undefined&&list.visible?.confirmedAt&&<ConfirmedAt locale={locale} value={list.visible.confirmedAt}/>}
    </div>
    <AsyncRegion shape="inbox">{initialOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:list.retry}}/>
      :<AcademicPageItems locale={locale} page={list} filteredEmpty={filtered}
      emptyMessage={filtered?undefined:archived?(locale==="ar"?"لا توجد محادثات في الأرشيف.":"Keine archivierten Unterhaltungen.")
        :(locale==="ar"?"لا توجد محادثات بعد.":"Noch keine Unterhaltungen.")}>{()=>(
      <ul className="group-list">{rows.map(item=><ThreadRow key={item.id} locale={locale} item={item} current={thread===item.id}
        allowed={currentRows} open={openActions===item.id}
        setOpen={value=>setOpenActions(old=>value?item.id:old===item.id?undefined:old)}
        href={`${root}?${withInboxThread(routeParams,item.id).toString()}`}
        onOpen={event=>{returnAnchor.current={id:item.id,offset:document.getElementById("school-content")?.scrollTop??0,keyboard:event.detail===0};}}
        changed={removed=>{if(listScope.current!==listPath)return;if(removed)setRestoreListFocus(true);refreshInbox(false,true);}}/>)}</ul>
    )}</AcademicPageItems>}
    {filtered&&settledInbox&&list.visible?.items?.length===0&&list.notice===undefined&&
      <NativeButton onClick={()=>{setSearch("");patch({search:"",filter:"all"},"all");}}>{dictionary(locale).clearFilter}</NativeButton>}
    {confirmedEmpty&&!compact&&
      <Link data-inbox-start-conversation className="primary-button native-button" href={`/${locale}/directory`}>
        <span>{locale==="ar"?"ابدأ محادثة":"Unterhaltung beginnen"}</span>
      </Link>}
    </AsyncRegion>
  </section>;
  return thread?<div className="comms-split" ref={split} data-wide={wide}>{wide&&<aside className="comms-split-sidebar">
    <div className="comms-hub-heading"><h2 tabIndex={-1} id="inbox-heading">{locale==="ar"?"المحادثات":"Chats"}</h2>{toolbar}</div>{inbox}
  </aside>}<div className="comms-split-thread">{screen}</div></div>:<PullToRefresh locale={locale} refreshing={pulling}
    disabled={!settledInbox&&!pulling} onRefresh={()=>refreshInbox(true)}>
    <header className="comms-hub-heading">
      <h1 tabIndex={-1} id="inbox-heading">{locale==="ar"?"التواصل":"Kontakt"}</h1>
      {toolbar}
    </header>
    {inbox}
  </PullToRefresh>;
}

type InboxKind="all"|"office"|"direct";
function readInboxKind(filter:string,isAdministrator:boolean):{mode:InboxKind;selected:typeof filters[number]} {
  const root=filter.split("-")[0];
  const mode=isAdministrator&&(root==="office"||root==="direct")?root:"all";
  return {mode,selected:filter==="unread"||mode!=="all"&&filter===`${mode}-unread`?"unread":"all"};
}
function encodeInboxFilter(selected:string,mode:InboxKind){
  return mode==="all"?selected==="unread"?"unread":"all":selected==="unread"?`${mode}-unread`:mode;
}
function buildInboxPath(filter:string,archived:boolean,kind:InboxKind,term:string,parent=false):`/${string}` {
  const query=new URLSearchParams({limit:"30",includeEmpty:"false"});
  if(filter==="unread")query.set("unread","true");
  if(parent)query.set("includeArchived","true");else query.set("archived",String(archived));
  if(kind!=="all")query.set("kind",kind);
  if(term.trim())query.set("q",term.trim().slice(0,120));
  return `/threads?${query}`;
}
function uniqueInboxRows<T extends {id:string}>(items:readonly T[]):T[]{
  const seen=new Set<string>();
  return items.filter(item=>{if(seen.has(item.id))return false;seen.add(item.id);return true;});
}
function focusInboxRow(id?:string){
  (id&&document.getElementById(`inbox-thread-${id}`)||document.getElementById("inbox-heading"))?.focus({preventScroll:true});
}
function InboxActions({locale,compose,archived,selected,canRefresh,choose,refresh,teacher=false,administrator=false,archivedThreads,toggleArchive}:{
  locale:Locale;compose?:ReactNode;archived:boolean;selected:string;canRefresh:boolean;choose:(filter:typeof filters[number])=>void;refresh:()=>void;teacher?:boolean;administrator?:boolean;archivedThreads?:number;toggleArchive:()=>void;
}){
  const text=copy[locale],ar=locale==="ar";
  const label=ar?"تصفية المحادثات":"Unterhaltungen filtern";
  const [open,setOpen]=useState(false);
  const opener=useRef<HTMLButtonElement>(null);
  function apply(action:()=>void){
    setOpen(false);opener.current?.focus({preventScroll:true});action();
  }
  return <div className="comms-inbox-actions">{compose}
    <button type="button" ref={opener} className="comms-icon-button" aria-label={label} aria-expanded={open}
      onClick={()=>setOpen(value=>!value)}><Icon name="more"/></button>
    <NativeAnchoredMenu open={open} opener={opener} onDismiss={()=>setOpen(false)} label={label}>
      <div className="native-menu-actions">
        {filters.map(filter=><NativeButton key={filter} aria-pressed={!archived&&selected===filter} onClick={()=>apply(()=>choose(filter))}>
          {filter==="unread"?(ar?"غير مقروءة":"Ungelesen"):text.all}
        </NativeButton>)}
        {(teacher||administrator)&&<NativeButton aria-pressed={archived} onClick={()=>apply(toggleArchive)}>{text.archived}{archivedThreads!==undefined&&<span className="notice-count" data-archive-count={archivedThreads}>{new Intl.NumberFormat(locale).format(archivedThreads)}</span>}</NativeButton>}
        <NativeButton disabled={!canRefresh} onClick={()=>apply(refresh)}>{text.refresh}</NativeButton>
      </div>
    </NativeAnchoredMenu>
  </div>;
}

function ThreadRow({locale,item,current,href,changed,open,setOpen,allowed,onOpen}:{
  locale:Locale;item:ThreadSummary;current:boolean;href:string;changed:(removed:boolean)=>void;
  open:boolean;setOpen:(value:boolean)=>void;allowed:boolean;onOpen:(event:MouseEvent<HTMLAnchorElement>)=>void;
}){
  const text=copy[locale],actor=useAccountScope(),ar=locale==="ar";
  const teacher=actor.persona==="teacher";
  const parent=actor.persona==="guardian",compact=teacher||actor.persona==="admin"||parent;
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const inFlight=useRef(false);
  const permitted=useRef(allowed);
  permitted.current=allowed;
  const [swipeOpened,setSwipeOpened]=useState(false);
  const menuOpener=useRef<HTMLButtonElement>(null),restoreMenuFocus=useRef(false);
  useLayoutEffect(()=>{
    // The row stays mounted but its actions are disabled until its signed
    // refresh completes. Restoring to a disabled opener loses focus.
    if(!restoreMenuFocus.current||open||busy||!allowed)return;
    restoreMenuFocus.current=false;
    const active=document.activeElement;
    if(!active||active===document.body||!active.isConnected)menuOpener.current?.focus({preventScroll:true});
  },[open,busy,allowed]);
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
    const cancelOnScroll=()=>{if(origin.current)reset();};
    const scrollOwner=surface.current?.closest(".comms-split-sidebar,#school-content");
    scrollOwner?.addEventListener("scroll",cancelOnScroll,{passive:true});
    window.addEventListener("blur",reset);
    window.addEventListener("pointerdown",cancelExtraPointer,true);
    return()=>{
      scrollOwner?.removeEventListener("scroll",cancelOnScroll);
      window.removeEventListener("blur",reset);window.removeEventListener("pointerdown",cancelExtraPointer,true);reset();
    };
  },[]);
  useEffect(()=>{if(!allowed)reset();},[allowed]);
  function start(event:PointerEvent<HTMLLIElement>){
    reset();
    if(!event.isPrimary||event.button!==0||event.pointerType==="mouse"||open||busy||!permitted.current||window.getSelection()?.isCollapsed===false||
        event.clientX<20||event.clientX>innerWidth-20||
        (event.target instanceof Element&&event.target.closest("button,input,textarea,select,[contenteditable=true]")))return;
    const {pointerId:id,clientX:x,clientY:y,timeStamp}=event;
    origin.current={id,x,y,samples:[{x,time:timeStamp}]};
    hold.current=window.setTimeout(()=>{if(!origin.current||!permitted.current||window.getSelection()?.isCollapsed===false)return;reset();swiped.current=Date.now();setSwipeOpened(false);setOpen(true);},450);
  }
  function move(event:PointerEvent<HTMLLIElement>){
    const from=origin.current;
    if(!from||event.pointerId!==from.id)return;
    if(window.getSelection()?.isCollapsed===false){reset();return;}
    const x=event.clientX-from.x,y=event.clientY-from.y;
    if(Math.hypot(x,y)>10)clearHold();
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
    if(!from||event.pointerId!==from.id||from.axis!=="horizontal"||window.getSelection()?.isCollapsed===false)return;
    swiped.current=Date.now();
    const x=event.clientX-from.x;
    const final=recentGestureSamples(from.samples,{x:event.clientX,time:event.timeStamp});
    if((ar?x:-x)>0&&releaseHorizontal(x,final,actionWidth/2,10)){setSwipeOpened(true);setOpen(true);}
    else closeActions();
  }
  async function change(field:"pinned"|"archived"|"muted",next:boolean){
    if(inFlight.current||!permitted.current||parent&&field==="archived")return;
    inFlight.current=true;setBusy(true);setError("");
    try{
      const {data:confirmed}=await requestApi(`/threads/${item.id}/state`,threadReaderState,{
        method:"PATCH",headers:webHeaders(actor.persona),body:JSON.stringify({[field]:next}),
      });
      if(confirmed[field]!==next)throw new ApiResponseError(422,"unavailable","error.unavailable");
      const active=document.activeElement;
      restoreMenuFocus.current=field!=="archived"&&(!active||active===document.body||!!surface.current?.contains(active));
      closeActions();changed(field==="archived");
      window.dispatchEvent(new Event("madrasty-notices-changed"));
    }catch(problem){
      setError(timetableError(locale,problem));
      if(problem instanceof ApiResponseError&&[401,403,404].includes(problem.status)){closeActions();changed(true);}
    }finally{inFlight.current=false;setBusy(false);}
  }
  return <li ref={surface} className="comms-swipe-row" data-current={current} data-swipe-open={open&&swipeOpened||undefined} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={reset}
    onLostPointerCapture={event=>{if(event.target===event.currentTarget)reset();}}
    onContextMenu={event=>{if(!allowed||busy||(event.target instanceof Element&&event.target.closest("button")))return;event.preventDefault();reset();setSwipeOpened(false);setOpen(true);}}>
    <div className="comms-swipe-preview" aria-hidden="true"><Icon name="more"/></div>
    <div ref={foreground} className="comms-row-main"><Link id={`inbox-thread-${item.id}`} className="comms-person-row comms-thread-row" href={href} aria-current={current?"page":undefined} onClick={event=>{
      if(event.detail!==0&&Date.now()-swiped.current<650){event.preventDefault();swiped.current=0;return;}
      if(!event.defaultPrevented&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&!event.altKey)onOpen(event);
    }}>
        {!compact&&<NativeAvatar name={title(locale,item)} locale={locale} size={48}/>}
        <span className="comms-thread-info"><span className="comms-thread-copy"><strong><bdi>{title(locale,item)}</bdi></strong>{!compact&&item.kind==="office"&&item.contactName&&<small>{locale==="ar"?"محادثة رسمية":"Offizieller Kontakt"}</small>}{!compact&&item.latestSource==="system"&&<small>{locale==="ar"?"رسالة من النظام":"Systemnachricht"}</small>}<small dir="auto">{compact&&item.latestSource==="system"&&<>{locale==="ar"?"النظام: ":"System: "}</>}{item.latestPreview??(locale==="ar"?"محادثة":"Unterhaltung")}</small></span>
        <span className="comms-thread-meta">
          {(item.pinned||item.muted||!parent&&item.archived)&&<span className="comms-thread-indicators">
            {item.pinned&&<span role="img" aria-label={ar?"مثبتة":"Angeheftet"}><Icon name="pin"/></span>}
            {item.muted&&<span role="img" aria-label={ar?"مكتومة":"Stumm"}><Icon name="mute"/></span>}
            {!parent&&item.archived&&<span role="img" aria-label={ar?"مؤرشفة لديك":"Für dich archiviert"}><Icon name="archive"/></span>}
          </span>}
          <time dateTime={item.activityAt} aria-label={activityLabel}>{shortActivity}</time>
          {item.unread>0&&<span className="notice-count" role="img" aria-label={`${text.unread}: ${new Intl.NumberFormat(locale).format(item.unread)}`}>{item.unread>99?"99+":new Intl.NumberFormat(locale).format(item.unread)}</span>}
        </span></span>

    </Link><button type="button" ref={menuOpener} className="comms-icon-button comms-row-menu" aria-label={ar?"خيارات المحادثة":"Chat-Aktionen"} aria-expanded={open} disabled={!allowed||busy} onClick={()=>{setSwipeOpened(false);setOpen(!open);}}><Icon name="more"/></button></div>
    <NativeAnchoredMenu opener={menuOpener} open={open} onDismiss={closeActions} label={ar?"خيارات المحادثة":"Chat-Aktionen"}>
      <div className="native-menu-actions" aria-busy={busy}>
      <button type="button" className="plain-button" disabled={busy||!allowed} onClick={()=>void change("pinned",!item.pinned)}>{item.pinned?(ar?"إلغاء التثبيت":"Nicht mehr anheften"):(ar?"تثبيت":"Anheften")}</button>
      <button type="button" className="plain-button" disabled={busy||!allowed} onClick={()=>void change("muted",!item.muted)}>{item.muted?(ar?"إلغاء الكتم":"Ton einschalten"):(ar?"كتم":"Stumm")}</button>
      {!parent&&<button type="button" className="plain-button" disabled={busy||!allowed} onClick={()=>void change("archived",!item.archived)}>{item.archived?(ar?"إرجاع":"Zurückholen"):(ar?"أرشفة":"Archivieren")}</button>}
      </div>
    </NativeAnchoredMenu>{busy&&<span className="screen-reader-only" role="status">{ar?"جاري الحفظ":"Wird gespeichert"}</span>}{error&&<p role="alert">{error}</p>}
  </li>;
}

function ContactProfile({locale,name,contact,threadId,staff,enabled}:{locale:Locale;name:string;contact?:ThreadContact|null;threadId:string;staff:boolean;enabled:boolean}){
  const ar=locale==="ar",trigger=useRef<HTMLButtonElement>(null),persona=useAccountScope().persona,compact=persona==="teacher"||persona==="admin"||persona==="guardian";
  const [open,setOpen]=useState(false);
  const label=ar?"بيانات جهة الاتصال":"Kontaktinformationen";
  const personId=useId();
  useEffect(()=>{if(!enabled)setOpen(false);},[enabled]);
  return <div className="comms-contact-title">
    <h2 aria-label={name}><button ref={trigger} type="button" className="comms-contact-trigger" disabled={!enabled} aria-label={label} aria-describedby={personId} aria-haspopup="dialog" aria-expanded={open&&enabled} onClick={()=>setOpen(true)}><bdi id={personId}>{name}</bdi><span>{contact?(ar?contact.titleAr:contact.titleDe):(ar?"عرض البيانات":"Kontakt ansehen")}</span></button></h2>
    <NativeOverlay open={open&&enabled} trigger={trigger} restoreFallback className="scope-sheet comms-contact-sheet" aria-label={label} onDismiss={()=>setOpen(false)}>
      <div className="sheet-header"><h2>{label}</h2><button type="button" className="plain-button" onClick={()=>setOpen(false)}>{ar?"إغلاق":"Schließen"}</button></div>
      <div className="comms-contact-identity">{!compact&&<NativeAvatar name={name} locale={locale} size={48}/>}<strong><bdi>{name}</bdi></strong>{contact&&<small>{ar?contact.titleAr:contact.titleDe}</small>}</div>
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
