"use client";

import {useEffect,useState} from "react";
import {stopOptions,type Locale} from "@madrasty/contracts";
import {ApiResponseError} from "@/api/client";
import {SchoolLink} from "@/ui/SchoolLink";
import {useStopQueueBrowse} from "@/ui/Shell";
import {Icon} from "@/ui/Icon";
import {useTimetableRead} from "@/features/school/timetable/shared";
import {nextBillingMonth} from "./stop-ui";

// An informational Admin shortcut, not an approval queue. The authorized
// server count is distinct children, not length of the first list page.
export function AdminPauseNotice({locale}:{locale:Locale}){
  const [refresh,setRefresh]=useState(0);
  const browse=useStopQueueBrowse();
  const read=useTimetableRead("/enrollment-stops/options",stopOptions,refresh,undefined,true);
  useEffect(()=>{
    const update=()=>{if(document.visibilityState==="visible"&&navigator.onLine)setRefresh(n=>n+1);};
    document.addEventListener("visibilitychange",update);window.addEventListener("online",update);
    const interval=window.setInterval(update,30_000);
    return()=>{document.removeEventListener("visibilitychange",update);window.removeEventListener("online",update);window.clearInterval(interval);};
  },[]);
  const error=read.value?.error,data=read.value?.data;
  if(error instanceof ApiResponseError&&[401,403,404].includes(error.status)||data&&!data.mayDecide)return null;
  const count=!error&&data?.mayDecide?data.upcomingPauseCount:undefined;
  const month=data?nextBillingMonth(data.schoolMonth):undefined;
  const ar=locale==="ar",title=ar?"التوقفات في الشهر القادم":"Teilnahmepausen im nächsten Monat";
  const monthLabel=month?new Intl.DateTimeFormat(locale,{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(month+"-01T12:00:00Z")):undefined;
  return <section className="admin-start-panel" aria-label={title} aria-busy={read.pending||undefined} data-admin-pause-notice>
    <SchoolLink className="admin-start-row" href={`/${locale}/school/more/enrollment-stops`} onClick={()=>browse?.forget(JSON.stringify([true,null]))}>
      <span><strong>{title}</strong>{monthLabel&&<small>{monthLabel}</small>}</span>
      {count!==undefined?<bdi className="confirmed-number" data-upcoming-pause-count aria-live="polite">{new Intl.NumberFormat(locale).format(count)}</bdi>:
        <small>{error||data&&!read.pending?ar?"غير متاح":"Nicht verfügbar":ar?"جارٍ التحميل":"Wird geladen"}</small>}
      <Icon name="chevron"/>
    </SchoolLink>
  </section>;
}
