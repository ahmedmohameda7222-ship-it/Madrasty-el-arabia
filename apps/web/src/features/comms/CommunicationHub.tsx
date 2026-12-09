"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {Icon} from "@/ui/Icon";
import {communicationFeedEntry,publishingOptions,type Locale} from "@madrasty/contracts";
import {AcademicPageItems,useAcademicPage} from "@/features/academics/shared";
import {useTimetableRead} from "@/features/school/timetable/shared";
import {useAccountScope} from "@/ui/AccountScope";
import {BroadcastHub} from "./BroadcastComposer";
import {ThreadInbox} from "./ThreadInbox";
const records=communicationFeedEntry.array();
export function CommunicationHub({locale,section,thread,announcement}:{locale:Locale;section?:string;thread?:string;announcement?:string}){
 const ar=locale==="ar",actor=useAccountScope(),[menu,setMenu]=useState(false);
 const root=`/${locale}/school/messages`;
 if(!thread&&["broadcasts","broadcast-compose"].includes(section??""))return <BroadcastHub key={section} locale={locale} selected={announcement} contact compose={section==="broadcast-compose"}/>;
 return <div className="comms-hub" data-chat-open={!!thread}>{!thread&&<><header className="comms-hub-heading"><h1>{ar?"التواصل":"Kontakt"}</h1>
   {actor.persona==="admin"?<div><button type="button" className="comms-icon-button comms-compose-action final-new-chat" aria-label={ar?"إنشاء":"Erstellen"} aria-expanded={menu} onClick={()=>setMenu(v=>!v)}><Icon name="plus"/></button>
   {menu&&<div className="auth-form"><Link href={`/${locale}/directory`}>{ar?"رسالة جديدة":"Neue Nachricht"}</Link><Link href={`${root}?section=broadcast-compose`}>{ar?"إعلان جديد":"Broadcast"}</Link></div>}</div>:<Link className="comms-icon-button comms-compose-action final-new-chat" href={`/${locale}/directory`} aria-label={ar?"رسالة جديدة":"Neue Nachricht"}><Icon name="plus"/></Link>}</header>
   <nav className="comms-segments"><Link href={root} aria-current="page">{ar?"المحادثات":"Chats"}</Link><Link href={`${root}?section=broadcasts`}>{ar?"الإعلانات":"Broadcasts"}</Link></nav></>}
   <ThreadInbox locale={locale} thread={thread}/>
 </div>;
}
export function CommunicationFeed({locale}:{locale:Locale}){
  const ar=locale==="ar",actor=useAccountScope(),[filter,setFilter]=useState<"all"|"announcement"|"news">("all"),[refresh,setRefresh]=useState(0);
  const page=useAcademicPage(`/comms/feed?limit=25&locale=${locale}&filter=${filter}`,records,refresh);
  const options=useTimetableRead(actor.persona==="guardian"?null:"/school/publishing-options",publishingOptions);
  const write=options.value?.data?.schoolWide||options.value?.data?.classes.some(item=>item.canWrite);
  useEffect(()=>{const wake=()=>{if(!document.hidden&&navigator.onLine)setRefresh(n=>n+1);};window.addEventListener("online",wake);window.addEventListener("focus",wake);document.addEventListener("visibilitychange",wake);return()=>{window.removeEventListener("online",wake);window.removeEventListener("focus",wake);document.removeEventListener("visibilitychange",wake);};},[]);
  return <section className="auth-form">
    <div className="comms-segments comms-feed-filters" role="group" aria-label={ar?"تصفية المستجدات":"Aktuelles filtern"}>
      {(["all","announcement","news"] as const).map(key=><button className="plain-button" key={key} type="button" aria-pressed={filter===key} onClick={()=>setFilter(key)}>{key==="all"?(ar?"الكل":"Alle"):key==="news"?(ar?"الأخبار":"Neuigkeiten"):(ar?"الإعلانات":"Mitteilungen")}</button>)}
    </div>
    <div className="comms-feed-toolbar"><h2>{ar?"المستجدات":"Aktuelles"}</h2>
      {write&&<details className="comms-publish-menu"><summary className="comms-icon-button" aria-label={ar?"نشر وإدارة":"Veröffentlichen & verwalten"}><Icon name="plus"/></summary><div className="comms-publish-menu-items">
        <Link href={`/${locale}/school/more/news?create=1&from=updates`}>{ar?"خبر جديد":"Neue Neuigkeit"}</Link>
        <Link href={`/${locale}/school/more/broadcasts?from=updates`}>{ar?"الإعلانات":"Mitteilungen"}</Link>
        <Link href={`/${locale}/school/more/news?view=managed&from=updates`}>{ar?"إدارة الأخبار والمسودات":"Neuigkeiten und Entwürfe"}</Link>
      </div></details>}
      <button type="button" className="comms-icon-button" aria-label={ar?"تحديث":"Aktualisieren"} onClick={()=>setRefresh(n=>n+1)}><Icon name="retry"/></button>
    </div>
    <AcademicPageItems locale={locale} page={page}>{items=><div className="auth-form">{items.map(item=><article key={item.kind+item.id} className="auth-card comms-feed-card" data-kind={item.kind}>
      <small>{item.kind==="news"?(ar?"خبر":"Neuigkeit"):(ar?"إعلان":"Mitteilung")} · {new Date(item.publishedAt).toLocaleDateString(ar?"ar":"de-DE")}</small>
      <h3 dir="auto">{item.title}</h3>{item.body.length>280?<><p dir="auto">{item.body.slice(0,280)}…</p><details><summary>{ar?"اقرأ المنشور بالكامل":"Ganzen Beitrag lesen"}</summary><p dir="auto">{item.body}</p></details></>:<p dir="auto">{item.body}</p>}
    </article>)}</div>}</AcademicPageItems>
  </section>;
}
