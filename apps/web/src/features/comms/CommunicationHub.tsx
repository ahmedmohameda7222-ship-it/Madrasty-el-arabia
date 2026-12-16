"use client";
import Link from "next/link";
import {useEffect,useId,useLayoutEffect,useRef,useState,type PointerEvent,type SyntheticEvent} from "react";
import {AsyncRegion,AsyncSurface} from "@/ui/AsyncSurface";
import {NativeButton,NativeSurface} from "@/ui/NativeControls";
import {NativeAnchoredMenu} from "@/ui/NativeOverlays";
import {Icon} from "@/ui/Icon";
import {communicationFeedEntry,publishingOptions,type Locale} from "@madrasty/contracts";
import {AcademicPageItems,AcademicReadError,useAcademicPage} from "@/features/academics/shared";
import {useTimetableRead} from "@/features/school/timetable/shared";
import {useAccountScope} from "@/ui/AccountScope";
import {useSearchParams} from "next/navigation";
import {ApiResponseError} from "@/api/client";
import {dictionary} from "@/i18n";
import {ConfirmedAt} from "@/ui/RecordValues";
import type {z} from "zod";
import {BroadcastHub} from "./BroadcastComposer";
import {ThreadInbox} from "./ThreadInbox";
const records=communicationFeedEntry.array();
// Touch browsers don't always apply :active during the held pointer.
// This only paints the control; never capture the pointer or intercept the tap.
const releaseComposePress=(event:SyntheticEvent<HTMLElement>)=>{delete event.currentTarget.dataset.touchPressed;};
const composePress={
  onPointerDown:(event:PointerEvent<HTMLElement>)=>{
    if(event.pointerType==="touch"&&event.isPrimary&&event.button===0)event.currentTarget.dataset.touchPressed="true";
  },
  onPointerUp:releaseComposePress,onPointerCancel:releaseComposePress,onPointerLeave:releaseComposePress,
  onLostPointerCapture:releaseComposePress,onBlur:releaseComposePress,onContextMenu:releaseComposePress,
};
function InboxCompose({locale,administrator,root}:{locale:Locale;administrator:boolean;root:string}){
  const ar=locale==="ar",label=ar?"إنشاء":"Erstellen";
  const [menu,setMenu]=useState(false);
  const composeOpener=useRef<HTMLButtonElement>(null),first=useRef<HTMLAnchorElement>(null);
  const focusFallback=()=>first.current?.focus({preventScroll:true});
  useEffect(()=>{
    if(menu)focusFallback();
  },[menu]);
  if(!administrator)return <Link {...composePress} className="comms-icon-button comms-compose-action final-new-chat"
    href={`/${locale}/directory`} aria-label={ar?"رسالة جديدة":"Neue Nachricht"}><Icon name="plus"/></Link>;
  return <>
    <button {...composePress} ref={composeOpener} type="button" className="comms-icon-button comms-compose-action final-new-chat"
      aria-label={label} aria-expanded={menu} onClick={()=>setMenu(value=>!value)}>
      <Icon name="plus"/>
    </button>
    <NativeAnchoredMenu open={menu} opener={composeOpener} onDismiss={()=>setMenu(false)} label={label}>
      <div className="native-menu-actions inbox-compose-options">
        <Link ref={first} href={`/${locale}/directory`} className="plain-button native-button" onClick={()=>setMenu(false)}>
          {ar?"رسالة جديدة":"Neue Nachricht"}
        </Link>
        <Link href={`${root}?section=broadcast-compose`} className="plain-button native-button" onClick={()=>setMenu(false)}>
          {ar?"رسالة جماعية":"Broadcast"}
        </Link>
      </div>
    </NativeAnchoredMenu>
  </>;
}
export function CommunicationHub({locale,section,thread}:{locale:Locale;section?:string;thread?:string}){
 const actor=useAccountScope();
 const root=`/${locale}/school/messages`;
 if(!thread&&section==="broadcast-compose"&&actor.persona==="admin")return <BroadcastHub locale={locale} contact/>;
 return <div className="comms-hub" data-chat-open={!!thread}><ThreadInbox locale={locale} thread={thread}
   compose={<InboxCompose locale={locale} root={root} administrator={actor.persona==="admin"}/>}/></div>;
}
type FeedFilter="all"|"announcement"|"news";
type FeedRow=z.infer<typeof communicationFeedEntry>;
function feedFilterFromRoute(raw:string|null):FeedFilter{
  return raw==="announcement"||raw==="news"?raw:"all";
}
function visibleFeedRows(input:FeedRow[],filter:FeedFilter){
  const rows=new Map<string,FeedRow>();
  for(const item of input){
    const key=item.kind+"/"+item.id,old=rows.get(key);
    if(filter!=="all"&&item.kind!==filter||old&&(old.publishedAt!==item.publishedAt||old.title!==item.title||old.body!==item.body||old.canManage!==item.canManage))return undefined;
    if(!old)rows.set(key,item);
  }
  return [...rows.values()];
}
function feedPreview(body:string,locale:Locale,limit=280){
  const chars=typeof Intl.Segmenter==="function"?[...new Intl.Segmenter(locale,{granularity:"grapheme"}).segment(body)].map(value=>value.segment):Array.from(body);
  return chars.length>limit?chars.slice(0,limit).join(""):undefined;
}
function FeedArticle({locale,item}:{locale:Locale;item:FeedRow}){
  const ar=locale==="ar",feedCardId=useId();
  const [expanded,setExpanded]=useState(false),preview=feedPreview(item.body,locale);
  return <article className="auth-card comms-feed-card" data-kind={item.kind} aria-labelledby={feedCardId+"-title"}>
    <NativeSurface variant="content">
      <small>{item.kind==="news"?(ar?"خبر":"Neuigkeit"):(ar?"إعلان":"Mitteilung")} · <time dateTime={item.publishedAt}>
        <bdi>{new Intl.DateTimeFormat(locale,{dateStyle:"medium"}).format(new Date(item.publishedAt))}</bdi></time></small>
      <h2 id={feedCardId+"-title"} dir="auto">{item.title}</h2>
      {preview!==undefined&&!expanded&&<p dir="auto">{preview}…</p>}
      {preview!==undefined&&<NativeButton aria-expanded={expanded} aria-controls={feedCardId} onClick={()=>setExpanded(value=>!value)}>
        {expanded?(ar?"عرض الملخص":"Kurzansicht zeigen"):(ar?"اقرأ المنشور بالكامل":"Ganzen Beitrag lesen")}
      </NativeButton>}
      <p id={feedCardId} dir="auto" hidden={preview!==undefined&&!expanded}>{item.body}</p>
    </NativeSurface>
  </article>;
}

export function CommunicationFeed({locale}:{locale:Locale}){
  const ar=locale==="ar",actor=useAccountScope(),route=useSearchParams(),filter=feedFilterFromRoute(route.get("filter"));
  const labels=dictionary(locale),[refresh,setRefresh]=useState(0),[publish,setPublish]=useState(false);
  const feedPublishOpener=useRef<HTMLButtonElement>(null),fallback=useRef<HTMLButtonElement>(null),first=useRef<HTMLAnchorElement>(null);
  const pane=useId(),returnFeedDepth=useRef<Partial<Record<FeedFilter,number>>>({});
  const page=useAcademicPage(`/comms/feed?limit=25&locale=${locale}&filter=${filter}`,records,refresh,true,true,undefined,returnFeedDepth.current[filter]??0);
  const raw=page.visible?.items,rows=raw&&visibleFeedRows(raw,filter);
  const communicationFeedCurrent=!!rows&&page.visible?.refresh===refresh&&!page.visible.error&&!page.busy&&page.notice===undefined;
  const feedOffline=!raw&&!!page.visible?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&
    !(page.visible.error instanceof ApiResponseError&&[401,403,404].includes(page.visible.error.status));
  const options=useTimetableRead(actor.persona==="guardian"?null:"/school/publishing-options",publishingOptions,refresh);
  const currentPublishingOptions=actor.persona!=="guardian"&&!options.pending&&!options.value?.error&&options.value?.readRevision===refresh?options.value.data:undefined;
  const write=!!(currentPublishingOptions?.schoolWide||currentPublishingOptions?.classes.some(item=>item.canWrite));
  const readyOnRestore=write&&publish;
  useLayoutEffect(()=>{if(readyOnRestore)first.current?.focus({preventScroll:true});},[readyOnRestore]);
  useEffect(()=>{
    if(publish&&!write){setPublish(false);fallback.current?.focus({preventScroll:true});}
  },[publish,write]);
  useEffect(()=>{
    const wake=()=>{if(!document.hidden&&navigator.onLine)setRefresh(n=>n+1);};
    window.addEventListener("online",wake);window.addEventListener("focus",wake);document.addEventListener("visibilitychange",wake);
    return ()=>{window.removeEventListener("online",wake);window.removeEventListener("focus",wake);document.removeEventListener("visibilitychange",wake);};
  },[]);
  function select(key:FeedFilter){
    if(key===filter)return;
    returnFeedDepth.current[filter]=raw?.length??0;
    const url=new URL(window.location.href);
    if(key==="all")url.searchParams.delete("filter");else url.searchParams.set("filter",key);
    window.history.replaceState(null,"",url);
  }
  const title=ar?"المستجدات":"Aktuelles",publishLabel=ar?"نشر وإدارة":"Veröffentlichen & verwalten";
  return <section className="auth-form comms-feed">
    <div className="comms-feed-toolbar"><h1>{title}</h1>
      {write&&<>
        <button type="button" ref={feedPublishOpener} className="comms-icon-button" aria-label={publishLabel} aria-expanded={publish}
          onClick={()=>setPublish(open=>!open)}><Icon name="plus"/></button>
        <NativeAnchoredMenu open={readyOnRestore} opener={feedPublishOpener} onDismiss={()=>setPublish(false)} label={publishLabel}>
          <div className="native-menu-actions">
            <Link ref={first} className="plain-button native-button" href={`/${locale}/school/more/news?create=1&from=updates`} onClick={()=>setPublish(false)}>{ar?"خبر جديد":"Neue Neuigkeit"}</Link>
            <Link className="plain-button native-button" href={`/${locale}/school/more/broadcasts?from=updates`} onClick={()=>setPublish(false)}>{ar?"الإعلانات":"Mitteilungen"}</Link>
            <Link className="plain-button native-button" href={`/${locale}/school/more/news?view=managed&from=updates`} onClick={()=>setPublish(false)}>{ar?"إدارة الأخبار والمسودات":"Neuigkeiten und Entwürfe"}</Link>
          </div>
        </NativeAnchoredMenu>
      </>}
      <button type="button" ref={fallback} className="comms-icon-button" aria-label={ar?"تحديث":"Aktualisieren"} onClick={()=>setRefresh(n=>n+1)}><Icon name="retry"/></button>
    </div>
    <div className="comms-segments comms-feed-filters" role="group" aria-label={ar?"تصفية المستجدات":"Aktuelles filtern"}>
      {(["all","announcement","news"] as const).map(key=><NativeButton key={key} aria-controls={pane} aria-pressed={filter===key} onClick={()=>select(key)}>
        {key==="all"?(ar?"الكل":"Alle"):key==="news"?(ar?"الأخبار":"Neuigkeiten"):(ar?"الإعلانات":"Mitteilungen")}</NativeButton>)}
    </div>
    <div id={pane}><AsyncRegion shape="list">
      {rows&&page.refreshing&&<p role="status">{labels.loading}</p>}
      {!!rows?.length&&!communicationFeedCurrent&&<p role="status">{labels.readOnly}</p>}
      {page.notice!==undefined&&page.visible?.confirmedAt&&<ConfirmedAt locale={locale} value={page.visible.confirmedAt}/>}
      {page.notice!==undefined&&!!rows?.length&&<NativeButton onClick={page.retry}>{labels.retry}</NativeButton>}
      {raw&&!rows?<AsyncSurface locale={locale} state={{kind:"error",message:labels["error.unavailable"],retry:page.retry}}/>:
        feedOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:page.retry}}/>:
        rows?.length===0&&!communicationFeedCurrent?page.notice!==undefined?<AcademicReadError locale={locale} error={page.notice} retry={page.retry}/>:null:
        <AcademicPageItems locale={locale} page={page} filteredEmpty={filter!=="all"} moreDisabled={!communicationFeedCurrent}>{()=> <div className="auth-form">
          {(rows??[]).map(item=><FeedArticle key={item.kind+"/"+item.id} locale={locale} item={item}/>)}
        </div>}</AcademicPageItems>}
    </AsyncRegion></div>
  </section>;
}
