"use client";
import Link from "next/link";
import {communicationFeedEntry,type Locale} from "@madrasty/contracts";
import {TimetableRead,useTimetableRead} from "@/features/school/timetable/shared";
const entries=communicationFeedEntry.array();
export function HomeUpdates({locale,refresh=0}:{locale:Locale;refresh?:number}){
 const ar=locale==="ar";
 const result=useTimetableRead(`/comms/feed?limit=2&locale=${locale}&filter=all`,entries,refresh);
 return <section className="home-updates"><header className="home-updates-heading"><h2>{ar?"المستجدات":"Aktuelles"}</h2><Link href={`/${locale}/school/more/updates`}>{ar?"عرض الكل":"Alle ansehen"}</Link></header>
 <TimetableRead locale={locale} result={result}>{items=>items.length?<div className="home-updates-list">{items.slice(0,2).map(item=><article key={item.kind+item.id}><strong dir="auto">{item.title}</strong><p dir="auto">{item.body}</p></article>)}</div>:<p>{ar?"لا توجد مستجدات حاليًا.":"Keine aktuellen Einträge."}</p>}</TimetableRead>
 </section>;
}
