"use client";
import {AsyncRegion} from "@/ui/AsyncSurface";
import {NativeSurface} from "@/ui/NativeControls";
import {ConfirmedAt} from "@/ui/RecordValues";
import Link from "next/link";
import {communicationFeedEntry,type Locale} from "@madrasty/contracts";
import {TimetableRead,useTimetableRead} from "@/features/school/timetable/shared";
const entries=communicationFeedEntry.array();
export function HomeUpdates({locale,refresh=0,readOnly=false,showReadStates=false}:{locale:Locale;refresh?:number;readOnly?:boolean;showReadStates?:boolean}){
 const ar=locale==="ar";
 const result=useTimetableRead(`/comms/feed?limit=2&locale=${locale}&filter=all`,entries,refresh,undefined,true);
 const canOpen=!readOnly&&(!showReadStates||!!result.value?.data&&result.value.readRevision===refresh&&!result.pending&&!result.value.error);
 const linkLabel=ar?"عرض الكل":"Alle ansehen";
 return <section className="home-updates"><header className="home-updates-heading"><h2>{ar?"المستجدات":"Aktuelles"}</h2>{canOpen
   ?<Link href={`/${locale}/school/more/updates`}>{linkLabel}</Link>:<span aria-disabled="true">{linkLabel}</span>}</header>
 <AsyncRegion shape="list"><TimetableRead locale={locale} result={result} showRefresh={showReadStates}>{items=>items.length?<div className="home-updates-list">{items.slice(0,2).map(item=><article key={item.kind+item.id}><NativeSurface variant="content"><strong dir="auto">{item.title}</strong><p dir="auto">{item.body}</p><small><span data-home-update-source={item.kind}>{item.kind==="announcement"?(ar?"إدارة المدرسة":"Schulverwaltung"):(ar?"أخبار المدرسة":"Schulnachrichten")}</span> · <ConfirmedAt locale={locale} value={item.publishedAt}/></small></NativeSurface></article>)}</div>:<p>{ar?"لا توجد مستجدات حاليًا.":"Keine aktuellen Einträge."}</p>}</TimetableRead></AsyncRegion>
 </section>;
}
