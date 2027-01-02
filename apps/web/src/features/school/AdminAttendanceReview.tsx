"use client";
import {useState} from "react";
import {useSearchParams} from "next/navigation";
import {adminClassOversight,workQueuesSchema,schoolDateSchema,type Locale} from "@madrasty/contracts";
import {useAccountScope} from "@/ui/AccountScope";
import {SchoolLink} from "@/ui/SchoolLink";
import {AsyncSurface} from "@/ui/AsyncSurface";
import {LessonAdminAttendance} from "@/features/attendance/LessonAttendance";
import {useTimetableRead,TimetableRead} from "./timetable/shared";
import styles from "./AdminClassMonitor.module.css";
/** The only unscoped monitor use is the actual dated attendance review from Home. */
export function AdminAttendanceReview({locale,date}:{locale:Locale;date?:string}){
 const actor=useAccountScope(),ar=locale==="ar",params=useSearchParams(),[version,setVersion]=useState(0);
 const requested=params.get("date"),selected=requested===null?date:schoolDateSchema.safeParse(requested).data;
 const summary=useTimetableRead(actor.persona==="admin"&&!selected?"/school/work-queues":null,workQueuesSchema);
 const change=(day:string)=>{setVersion(n=>n+1);const url=new URL(location.href);url.searchParams.set("date",day);history.replaceState(null,"",url.pathname+url.search)};
 if(actor.persona!=="admin"||requested!==null&&!selected)return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
 return <section className={styles.root} data-admin-attendance-review><header className={styles.header}><h1>{ar?"مراجعة الحضور":"Anwesenheit prüfen"}</h1></header>
  {selected?<LessonAdminAttendance locale={locale} date={selected} onDateChange={change} legacy={<LegacyAttendance locale={locale} date={selected} version={version}/>}/>:<TimetableRead locale={locale} result={summary} showRefresh shape="roster">{data=>{const day=data.setupRequired?null:data.overview?.schoolDays?.last;return day?<LessonAdminAttendance locale={locale} date={day} onDateChange={change} legacy={<LegacyAttendance locale={locale} date={day} version={version}/>}/>:<AsyncSurface locale={locale} state={{kind:"empty",message:ar?"لا يوجد يوم دراسي مؤكد بعد.":"Noch kein bestätigter Unterrichtstag."}}/>}}</TimetableRead>}
 </section>;
}
function officialUnmarkedCount(row:import("@madrasty/contracts").AdminClassOversight["classes"][number]|undefined){
 return row&&row.attendanceFollowUp==="approved"&&row.attendanceState==="approved"&&row.unmarkedCount!==null?row.unmarkedCount:undefined;
}
function LegacyAttendance({locale,date,version}:{locale:Locale;date?:string;version:number}){
 const ar=locale==="ar",actor=useAccountScope();
 const result=useTimetableRead(actor.persona==="admin"?`/school/oversight${date?`?date=${encodeURIComponent(date)}`:""}`:null,adminClassOversight,version,undefined,true);
 return <TimetableRead locale={locale} result={result} showRefresh shape="roster">{data=>{
  if(date&&data.date!==date||new Set(data.classes.map(row=>row.classId)).size!==data.classes.length)return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
  const current=!result.pending&&!result.value?.error&&result.value?.readRevision===version;
  const labels={approved:ar?"معتمد":"Bestätigt",awaiting_approval:ar?"بانتظار الاعتماد":"Freigabe ausstehend",not_started:ar?"لم يبدأ":"Nicht eröffnet",calendar_closed:ar?"يوم عطلة":"Unterrichtsfrei",future:ar?"مستقبلي":"Zukünftig",not_available:ar?"غير متاح":"Nicht bestätigt"};
  return <div data-legacy-attendance-review><p>{data.date}</p>
   {data.classes.length?<ul className="group-list">{data.classes.map(row=><li key={row.classId} className={styles.topic}><strong><bdi>{row.classCode} · {ar?row.classNameAr:row.classNameDe}</bdi></strong><p>{row.teacherName&&<bdi>{row.teacherName} · </bdi>}{row.attendanceFollowUp?labels[row.attendanceFollowUp]:labels.not_available}</p>{current&&officialUnmarkedCount(row)!==undefined&&<p>{ar?"غير مسجل":"Nicht erfasst"}: {officialUnmarkedCount(row)}</p>}{current&&<SchoolLink className="plain-button" href={`/${locale}/school/more/oversight?year=${row.yearId}&class=${row.classId}&date=${data.date}&panel=attendance&from=attendance-review`}>{ar?"عرض الحضور":"Anwesenheit ansehen"}</SchoolLink>}</li>)}</ul>:<AsyncSurface locale={locale} state={{kind:"empty"}}/>}
  </div>;
 }}</TimetableRead>;
}
