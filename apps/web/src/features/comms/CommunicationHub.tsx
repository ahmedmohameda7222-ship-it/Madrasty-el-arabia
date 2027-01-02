"use client";
import Link from "next/link";
import {useEffect,useId,useLayoutEffect,useRef,useState,type PointerEvent,type SyntheticEvent} from "react";
import {AsyncRegion,AsyncSurface} from "@/ui/AsyncSurface";
import {NativeButton,NativeSurface} from "@/ui/NativeControls";
import {Icon} from "@/ui/Icon";
import {communicationFeedEntry,publishingOptions,type Locale} from "@madrasty/contracts";
import {AcademicPageItems,AcademicReadError,useAcademicPage} from "@/features/academics/shared";
import {useTimetableRead} from "@/features/school/timetable/shared";
import {useAccountScope} from "@/ui/AccountScope";
import {useSearchParams} from "next/navigation";
import {ApiResponseError} from "@/api/client";
import {dictionary} from "@/i18n";
import {ConfirmedAt} from "@/ui/RecordValues";
import {z} from "zod";
import {ThreadInbox} from "./ThreadInbox";
import teacherNewsStyles from "./TeacherNews.module.css";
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
function InboxCompose({locale}:{locale:Locale}){
  const ar=locale==="ar";
  return <Link {...composePress} className="comms-icon-button comms-compose-action final-new-chat"
    href={`/${locale}/directory`} aria-label={ar?"رسالة جديدة":"Neue Nachricht"}><Icon name="plus"/></Link>;
}
export function CommunicationHub({locale,thread}:{locale:Locale;section?:string;thread?:string}){
 return <div className="comms-hub" data-chat-open={!!thread}><ThreadInbox locale={locale} thread={thread}
   compose={<InboxCompose locale={locale}/>}/></div>;
}
type FeedFilter="all"|"announcement"|"news";
type FeedRow=z.infer<typeof communicationFeedEntry>;
function feedFilterFromRoute(raw:string|null):FeedFilter{
  return raw==="announcement"||raw==="news"?raw:"all";
}
function visibleFeedRows(input:FeedRow[],filter:FeedFilter,teacher:boolean){
  const rows=new Map<string,FeedRow>();
  for(const item of input){
    const key=item.kind+"/"+item.id,old=rows.get(key);
    if(teacher&&item.canManage||filter!=="all"&&item.kind!==filter||old&&(old.publishedAt!==item.publishedAt||old.title!==item.title||old.body!==item.body||old.canManage!==item.canManage||JSON.stringify(old.document)!==JSON.stringify(item.document)))return undefined;
    if(!old)rows.set(key,item);
  }
  return [...rows.values()];
}
function feedPreview(body:string,locale:Locale,limit=280){
  const chars=typeof Intl.Segmenter==="function"?[...new Intl.Segmenter(locale,{granularity:"grapheme"}).segment(body)].map(value=>value.segment):Array.from(body);
  return chars.length>limit?chars.slice(0,limit).join(""):undefined;
}
function FeedArticle({locale,item,teacher,administrator,current,guardian,child}:{locale:Locale;item:FeedRow;teacher:boolean;administrator:boolean;current:boolean;guardian:boolean;child?:string}){
  const ar=locale==="ar",feedCardId=useId();
  const [expanded,setExpanded]=useState(false),preview=teacher||administrator?undefined:feedPreview(item.body,locale);
  return <article className={`auth-card comms-feed-card${teacher||administrator?" "+teacherNewsStyles.card:""}`} data-kind={item.kind} aria-labelledby={feedCardId+"-title"}>
    <NativeSurface variant="content">
      <small>{!administrator&&<>{item.kind==="news"?(ar?"خبر":"Neuigkeit"):(guardian?(ar?"إعلان للحساب":"Mitteilung an das Konto"):(ar?"إعلان":"Mitteilung"))} · </>}<time dateTime={item.publishedAt}>
        <bdi>{new Intl.DateTimeFormat(locale,{dateStyle:"medium"}).format(new Date(item.publishedAt))}</bdi></time></small>
      <h2 id={feedCardId+"-title"} dir="auto">{item.title}</h2>
      {preview!==undefined&&!expanded&&<p dir="auto">{preview}…</p>}
      {preview!==undefined&&<NativeButton aria-expanded={expanded} aria-controls={feedCardId} onClick={()=>setExpanded(value=>!value)}>
        {expanded?(ar?"عرض الملخص":"Kurzansicht zeigen"):(ar?"اقرأ المنشور بالكامل":"Ganzen Beitrag lesen")}
      </NativeButton>}
      <p id={feedCardId} dir="auto" hidden={preview!==undefined&&!expanded}>{item.body}</p>
      {administrator&&current&&item.kind==="news"&&<Link className={teacherNewsStyles.action} href={`/${locale}/school/more/news?item=${item.id}&from=updates`}>{item.canManage?(ar?"تعديل أو عرض":"Ansehen & bearbeiten"):(ar?"التفاصيل":"Details")}</Link>}
      {guardian&&current&&item.kind==="news"&&<Link className="plain-button" href={`/${locale}/school/more/news?item=${item.id}&from=updates${child?"&child="+encodeURIComponent(child):""}`}>{ar?"التفاصيل":"Details"}</Link>}
      {teacher&&current&&item.kind==="news"&&item.document&&<Link className={teacherNewsStyles.action} href={`/${locale}/school/more/news?item=${item.id}&from=updates`}>{ar?"عرض المرفق":"Anhang ansehen"}</Link>}
    </NativeSurface>
  </article>;
}

export function CommunicationFeed({locale}:{locale:Locale}){
  const ar=locale==="ar",actor=useAccountScope(),route=useSearchParams();
  const teacher=actor.persona==="teacher",administrator=actor.persona==="admin",filter=teacher||administrator?"all":feedFilterFromRoute(route.get("filter"));
  const guardian=actor.persona==="guardian",requestedChild=route.get("child"),child=guardian?z.uuid().safeParse(requestedChild).data:undefined;
  const invalidChild=guardian&&requestedChild!==null&&!child;
  const labels=dictionary(locale),[refresh,setRefresh]=useState(0);
  const fallback=useRef<HTMLButtonElement>(null),createLink=useRef<HTMLAnchorElement>(null);
  const pane=useId(),returnFeedDepth=useRef<Partial<Record<FeedFilter,number>>>({});
  const page=useAcademicPage(invalidChild?null:`/comms/feed?limit=25&locale=${locale}&filter=${filter}${child?"&childId="+encodeURIComponent(child):""}`,records,refresh,true,true,undefined,returnFeedDepth.current[filter]??0);
  const raw=page.visible?.items,rows=raw&&visibleFeedRows(raw,filter,teacher);
  const communicationFeedCurrent=!!rows&&page.visible?.refresh===refresh&&!page.visible.error&&!page.busy&&page.notice===undefined;
  const feedOffline=!raw&&!!page.visible?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&
    !(page.visible.error instanceof ApiResponseError&&[401,403,404].includes(page.visible.error.status));
  const options=useTimetableRead(actor.persona==="admin"?"/school/publishing-options":null,publishingOptions,refresh);
  const currentPublishingOptions=actor.persona==="admin"&&!options.pending&&!options.value?.error&&options.value?.readRevision===refresh?options.value.data:undefined;
  const write=!!(currentPublishingOptions?.schoolWide||currentPublishingOptions?.classes.some(item=>item.canWrite));
  useLayoutEffect(()=>{
    if(!administrator||route.get("focusNewsCreate")!=="1"||!currentPublishingOptions)return;
    (write?createLink.current:fallback.current)?.focus({preventScroll:true});
    const url=new URL(location.href);url.searchParams.delete("focusNewsCreate");window.history.replaceState(null,"",url);
  },[administrator,route,currentPublishingOptions,write]);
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
  const title=ar?"المستجدات":"Aktuelles";
  return <section className="auth-form comms-feed" data-teacher-feed={teacher||undefined}>
    <div className="comms-feed-toolbar"><h1>{title}</h1>
      {write&&<Link ref={createLink} id="admin-news-create" className="primary-button" href={`/${locale}/school/more/news?create=1&from=updates`}><Icon name="plus"/>{ar?"خبر جديد":"Nachricht"}</Link>}
      <button type="button" ref={fallback} className="comms-icon-button" aria-label={ar?"تحديث":"Aktualisieren"} onClick={()=>setRefresh(n=>n+1)}><Icon name="retry"/></button>
    </div>
    {!teacher&&!administrator&&<div className="comms-segments comms-feed-filters" role="group" aria-label={ar?"تصفية المستجدات":"Aktuelles filtern"}>
      {(["all","announcement","news"] as const).map(key=><NativeButton key={key} aria-controls={pane} aria-pressed={filter===key} onClick={()=>select(key)}>
        {key==="all"?(ar?"الكل":"Alle"):key==="news"?(ar?"الأخبار":"Neuigkeiten"):(ar?"الإعلانات":"Mitteilungen")}</NativeButton>)}
    </div>}
    <div id={pane}><AsyncRegion shape="list">
      {rows&&page.refreshing&&<p role="status">{labels.loading}</p>}
      {!!rows?.length&&!communicationFeedCurrent&&<p role="status">{labels.readOnly}</p>}
      {page.notice!==undefined&&page.visible?.confirmedAt&&<ConfirmedAt locale={locale} value={page.visible.confirmedAt}/>}
      {page.notice!==undefined&&!!rows?.length&&<NativeButton onClick={page.retry}>{labels.retry}</NativeButton>}
      {invalidChild?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:raw&&!rows?<AsyncSurface locale={locale} state={{kind:"error",message:labels["error.unavailable"],retry:page.retry}}/>:
        feedOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:page.retry}}/>:
        rows?.length===0&&!communicationFeedCurrent?page.notice!==undefined?<AcademicReadError locale={locale} error={page.notice} retry={page.retry}/>:null:
        <AcademicPageItems locale={locale} page={page} filteredEmpty={filter!=="all"} moreDisabled={!communicationFeedCurrent}>{()=> <div className="auth-form">
          {(rows??[]).map(item=><FeedArticle key={item.kind+"/"+item.id} locale={locale} item={item} teacher={teacher} administrator={administrator} current={communicationFeedCurrent} guardian={guardian} child={child}/>)}
        </div>}</AcademicPageItems>}
    </AsyncRegion></div>
  </section>;
}
