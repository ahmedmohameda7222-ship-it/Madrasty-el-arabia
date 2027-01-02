"use client";
import {ApiResponseError,requestApi} from "@/api/client";
import {AsyncRegion} from "@/ui/AsyncSurface";
import {NativeSurface} from "@/ui/NativeControls";
import {ConfirmedAt} from "@/ui/RecordValues";
import Link from "next/link";
import {communicationFeedEntry,type Locale} from "@madrasty/contracts";
import {TimetableRead,useTimetableRead} from "@/features/school/timetable/shared";
import {selectParentHomeUpdates} from "./parent-home-updates";
const entries=communicationFeedEntry.array();
type HomeFeed=ReturnType<typeof entries.parse>;
async function readParentHomeUpdates(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<HomeFeed>>){
 const {data}=await read(path);
 try{return selectParentHomeUpdates(data);}catch{throw new ApiResponseError(400,"unavailable","error.unavailable");}
}
export function HomeUpdates({locale,refresh=0,readOnly=false,showReadStates=false,presentation="standard",publicationOnly=false,childId}:{locale:Locale;refresh?:number;readOnly?:boolean;showReadStates?:boolean;presentation?:"standard"|"parent-home"|"admin-home";publicationOnly?:boolean;childId?:string}){
 const ar=locale==="ar",parent=presentation==="parent-home",compact=parent||presentation==="admin-home";
 const result=useTimetableRead(`/comms/feed?limit=${compact?8:2}&locale=${locale}&filter=all${parent&&childId?"&childId="+encodeURIComponent(childId):""}`,entries,refresh,compact?readParentHomeUpdates:undefined,true);
 const canOpen=!readOnly&&(!showReadStates||!!result.value?.data&&result.value.readRevision===refresh&&!result.pending&&!result.value.error);
 const publishedDate=new Intl.DateTimeFormat(locale,{dateStyle:"medium"});
 const actionClass=compact?"plain-button parent-home-updates-action":undefined;
 const linkLabel=ar?"عرض الكل":"Alle ansehen";
 return <section className="home-updates"><header className="home-updates-heading"><h2>{ar?"المستجدات":"Aktuelles"}</h2>{canOpen
   ?<Link className={actionClass} href={`/${locale}/school/more/updates${parent&&childId?"?child="+encodeURIComponent(childId):""}`}>{linkLabel}</Link>:<span className={actionClass} aria-disabled="true">{linkLabel}</span>}</header>
 <AsyncRegion shape="list"><TimetableRead locale={locale} result={result} showRefresh={showReadStates}>{items=>items.length?<div className="home-updates-list">{items.slice(0,2).map(item=><article key={item.kind+item.id} data-parent-home-update={parent?`${item.kind}:${item.id}`:undefined}><NativeSurface variant="content"><strong dir="auto">{item.title}</strong>{compact?<><time dateTime={item.publishedAt}><bdi>{publishedDate.format(new Date(item.publishedAt))}</bdi>{parent&&item.kind==="announcement"&&<> · {ar?"إعلان للحساب":"Mitteilung an das Konto"}</>}</time><p dir="auto">{item.body}</p></>:<><p dir="auto">{item.body}</p><small>{publicationOnly?<time dateTime={item.publishedAt}>{publishedDate.format(new Date(item.publishedAt))}</time>:<><span data-home-update-source={item.kind}>{item.kind==="announcement"?(ar?"إدارة المدرسة":"Schulverwaltung"):(ar?"أخبار المدرسة":"Schulnachrichten")}</span> · <ConfirmedAt locale={locale} value={item.publishedAt}/></>}</small></>}</NativeSurface></article>)}</div>:<p>{ar?"لا توجد مستجدات حاليًا.":"Keine aktuellen Einträge."}</p>}</TimetableRead></AsyncRegion>
 </section>;
}
