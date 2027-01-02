"use client";

import {LessonAdminAttendance} from "@/features/attendance/LessonAttendance";
import { NativeButton, NativeSearchField } from "@/ui/NativeControls";
import { Icon } from "@/ui/Icon";
import {useCallback,useEffect,useRef,useState,type KeyboardEvent,type ReactNode} from "react";
import {useRouter,useSearchParams} from "next/navigation";
import {z} from "zod";
import {useAccountScope} from "@/ui/AccountScope";
import {AsyncSurface} from "@/ui/AsyncSurface";
import {ApiResponseError} from "@/api/client";
import {monitorAttendanceRows} from "./monitor-context";
import {
  schoolDateSchema,adminMonitorDashboard,adminMonitorStudent,adminClassOversight,
  type Locale,type AdminMonitorDashboard,type AdminMonitorStudent,type AdminClassOversight,
} from "@madrasty/contracts";
import {useTimetableRead,TimetableRead} from "@/features/school/timetable/shared";
import styles from "./AdminClassMonitor.module.css";

type Section="students"|"attendance"|"exams"|"homework"|"evaluations"|"teaching";
const sections:Section[]=["students","attendance","exams","homework","evaluations","teaching"];

function monitorUserHistoryState(current:unknown){
  if(!current||typeof current!=="object"||Array.isArray(current))return null;
  const state={...current} as Record<string,unknown>;
  // Passing the existing internal markers bypasses Next's user-history URL update.
  // Let the router reattach its own current tree without discarding app state.
  delete state.__NA;
  delete state._N;
  delete state.__PRIVATE_NEXTJS_INTERNALS_TREE;
  return state;
}

function monitorQueryReplacement(current:URLSearchParams,changes:Record<string,string|undefined>){
  const next=new URLSearchParams(current);for(const [key,value] of Object.entries(changes))if(value)next.set(key,value);else next.delete(key);return next;
}
const readMonitorPanel=(value:string|null)=>sections.find(panel=>panel===value);
const monitorId=z.uuid();
const copy={
 ar:{
  classes:"الفصول",search:"ابحث عن فصل",year:"السنة الدراسية",classView:"عرض الفصل",
  noClasses:"لا توجد فصول لهذه السنة",noSearch:"لا توجد فصول مطابقة",
  teacher:"المدرس",notAssigned:"لم يُعين مدرس",students:"الطلبة",attendance:"الحضور",
  exams:"الامتحانات والدرجات",homework:"الواجبات",activities:"الأنشطة",
  evaluations:"التقييمات",teaching:"سجل الحصص",
  dashboard:"التدريس والنتائج",readonly:"عرض فقط",backClasses:"العودة إلى الفصول",
  recentAttendance:"آخر حضور معتمد",published:"نتائج منشورة",upcoming:"امتحانات معلنة",
  noAttendance:"لا يوجد كشف حضور معتمد",allDates:"كل الأيام",attendanceHelp:"السجل المعتمد من المدرس فقط",
  present:"حاضر",late:"متأخر",absent_unexcused:"غائب",absent_excused:"غائب بعذر",
  unmarked:"غير مسجل",noData:"لا توجد بيانات رسمية لعرضها",
  noOfficial:"لم تُنشر النتيجة",unassessed:"لم يُقيّم",noGrades:"لم تُنشر نتائج بعد",
  details:"التفاصيل",profile:"ملف الطالب",viewProfile:"عرض ملف الطالب",
  backClass:"العودة إلى الفصل",score:"الدرجة",subject:"المادة",
  announced:"معلن",publishedCount:"نتائج منشورة",max:"الدرجة النهائية",
  period:"الفترة",date:"التاريخ",feedback:"ملاحظات المدرس",
  participation:"المشاركة",understanding:"الفهم",preparation:"التحضير",
  strengths:"نقاط القوة",improvements:"نقاط للتحسين",
  instructions:"تفاصيل الواجب",recordedBy:"سجله",refresh:"بيانات المدرسة الرسمية فقط",
  noContent:"لا توجد معلومات منشورة",name:"اسم الطالب",studentNumber:"رقم الطالب",
  pupilSearch:"البحث باسم الطالب أو رقمه",noPupilSearch:"لا يوجد طلاب مطابقون",
 },
 de:{
  classes:"Klassen",search:"Klasse suchen",year:"Schuljahr",classView:"Klasse ansehen",
  noClasses:"Keine Klassen in diesem Schuljahr",noSearch:"Keine passende Klasse",
  teacher:"Lehrkraft",notAssigned:"Keine Lehrkraft",students:"Schüler",attendance:"Anwesenheit",
  exams:"Prüfungen und Noten",homework:"Hausaufgaben",activities:"Aktivitäten",
  evaluations:"Beurteilungen",teaching:"Unterricht",
  dashboard:"Unterricht & Leistungen",readonly:"Nur ansehen",backClasses:"Zurück zu Klassen",
  recentAttendance:"Letzte bestätigte Anwesenheit",published:"Veröffentlichte Ergebnisse",
  upcoming:"Angekündigte Prüfungen",noAttendance:"Noch keine bestätigte Anwesenheit",allDates:"Alle Tage",
  attendanceHelp:"Nur bestätigte Einträge der Lehrkraft",present:"Anwesend",late:"Verspätet",
  absent_unexcused:"Fehlt",absent_excused:"Entschuldigt",unmarked:"Nicht erfasst",
  noData:"Noch keine offiziellen Daten",noOfficial:"Noch kein veröffentlichtes Ergebnis",unassessed:"Nicht bewertet",
  noGrades:"Noch kein veröffentlichtes Ergebnis",
  details:"Details",profile:"Schülerakte",viewProfile:"Schülerakte ansehen",
  backClass:"Zurück zur Klasse",score:"Punkte",subject:"Fach",announced:"Angekündigt",
  publishedCount:"Ergebnisse veröffentlicht",max:"Höchstpunktzahl",
  period:"Zeitraum",date:"Datum",feedback:"Rückmeldung",participation:"Mitarbeit",
  understanding:"Verständnis",preparation:"Vorbereitung",strengths:"Stärken",
  improvements:"Was besser werden kann",instructions:"Aufgabe",recordedBy:"Eingetragen von",
  refresh:"Nur offizielle Schulangaben",noContent:"Noch nichts veröffentlicht",
  name:"Name",studentNumber:"Schülernummer",
  pupilSearch:"Name oder Schülernummer suchen",noPupilSearch:"Keine passenden Schüler",
 }
} as const;

type Copy=typeof copy["ar"]|typeof copy["de"];
type Labelled={subjectAr:string;subjectDe:string};
function subject(row:Labelled,locale:Locale){return locale==="ar"?row.subjectAr:row.subjectDe;}
function dateLabel(value:string,locale:Locale){
 const date=new Date(value+"T12:00:00Z");
 return Number.isNaN(date.valueOf())?value:new Intl.DateTimeFormat(locale==="ar"?"ar-EG":"de-DE",{
  day:"2-digit",month:"short",year:"numeric",timeZone:"UTC",
 }).format(date);
}
function number(value:number,locale:Locale){return new Intl.NumberFormat(locale==="ar"?"ar-EG":"de-DE").format(value);}
function Empty({message}:{message:string}){return <p className={styles.empty}>{message}</p>;}
function labelStatus(status:string|null,t:Copy){
 switch(status){
  case "present":return t.present;case "late":return t.late;
  case "absent_unexcused":return t.absent_unexcused;
  case "absent_excused":return t.absent_excused;
  default:return t.unmarked;
 }
}
function Count({label,value}:{label:string;value:string|number}){
 return <div className={styles.metric}><span>{label}</span><strong>{value}</strong></div>;
}
function Topic({title,meta,children}:{title:string;meta?:string;children?:ReactNode}){
 return <article className={styles.topic}><div className={styles.topicTitle}><strong><bdi>{title}</bdi></strong>{meta&&<span><bdi>{meta}</bdi></span>}</div>{children}</article>;
}
type PublishedMark=AdminMonitorDashboard["exams"][number]["publishedResults"][number];
function PublishedResults({locale,rows,openStudent,anchor,current}:{
 locale:Locale;rows:PublishedMark[];openStudent:(id:string,anchor:string)=>void;anchor:string;current:boolean;
}){
 const t=copy[locale];
 return <details className={styles.results}>
  <summary>{t.details} · {t.publishedCount}: {number(rows.length,locale)}</summary>
  {rows.length?<div className={styles.list}>{rows.map(row=><div className={styles.resultRow} key={row.studentId}>
   <div><strong><bdi>{row.studentName}</bdi></strong><p>{t.score}: {row.score===null?t.noOfficial:
     `${number(row.score,locale)} / ${number(row.maxScore,locale)}`}</p>
    {row.feedback&&<p className={styles.pre}>{t.feedback}: <bdi>{row.feedback}</bdi></p>}
   </div>
   <NativeButton id={`monitor-pupil-${anchor}-${row.studentId}`} className={styles.action} disabled={!current}
      onClick={()=>openStudent(row.studentId,`monitor-pupil-${anchor}-${row.studentId}`)}>{t.viewProfile}</NativeButton>
  </div>)}</div>:<Empty message={t.noGrades}/>}
 </details>;
}

type AttendanceFollowUp=NonNullable<AdminClassOversight["classes"][number]["attendanceFollowUp"]>;
type DatedAttendanceState=AttendanceFollowUp|"loading"|"unavailable";
function ClassDetails({locale,report,section,setSection,openStudent,attendanceDate,clearAttendanceDate,setAttendanceDate,current,pupilQuery,setPupilQuery,focusClassTitle,datedAttendance,refreshDatedAttendance}:{
 locale:Locale;report:AdminMonitorDashboard;section:Section;setSection:(value:Section)=>void;
 openStudent:(id:string,anchor:string)=>void;attendanceDate?:string;clearAttendanceDate:()=>void;setAttendanceDate:(date:string)=>void;current:boolean;
 pupilQuery:string;setPupilQuery:(value:string)=>void;focusClassTitle:(heading:HTMLHeadingElement|null)=>void;datedAttendance:DatedAttendanceState;refreshDatedAttendance:()=>void;
}){
 const t=copy[locale],pupilNames=new Map(report.students.map(row=>[row.studentId,row.name]));
 const shownStudents=report.students.filter(row=>[row.name,row.number,row.officialNumber??""].join(" ").toLocaleLowerCase(locale).includes(pupilQuery.trim().toLocaleLowerCase(locale)));
 const tabList=useRef<HTMLDivElement>(null);
 function onTabKey(event:KeyboardEvent<HTMLButtonElement>,active:Section){
  const key=event.key;
  const index=sections.indexOf(active);
  const direction=locale==="ar"?-1:1;
  const next=key==="Home"?sections[0]:key==="End"?sections[sections.length-1]:key==="ArrowRight"?sections[(index+direction+sections.length)%sections.length]:key==="ArrowLeft"?sections[(index-direction+sections.length)%sections.length]:undefined;
  if(!next)return;
  event.preventDefault();setSection(next);
  tabList.current?.querySelector<HTMLButtonElement>(`#monitor-tab-${next}`)?.focus();
 }

 const attendance=monitorAttendanceRows(report.attendance,attendanceDate);
 // The history API contains only approved rows. If independent snapshots
 // disagree, ask for a new read rather than displaying a misleading pending label.
 const datedState=attendance.length>0&&datedAttendance!=="approved"&&datedAttendance!=="loading"&&datedAttendance!=="unavailable"?"unavailable":datedAttendance;
 const datedLabel={approved:locale==="ar"?"كشف الحضور معتمد.":"Anwesenheitsliste bestätigt.",
  awaiting_approval:locale==="ar"?"كشف الحضور بانتظار الاعتماد. لا تظهر بيانات الطلاب قبل الاعتماد.":"Anwesenheitsfreigabe ausstehend. Angaben einzelner Schüler werden erst nach Bestätigung angezeigt.",
  not_started:locale==="ar"?"لم يُفتح كشف الحضور لهذا اليوم.":"Für diesen Tag wurde keine Anwesenheitsliste geöffnet.",
  calendar_closed:locale==="ar"?"اليوم مغلق وفق التقويم.":"Kein Unterrichtstag laut Kalender.",
  future:locale==="ar"?"موعد مستقبلي.":"Zukünftiger Termin.",
  not_available:locale==="ar"?"حالة كشف الحضور غير متاحة للتحقق.":"Status der Anwesenheitsliste nicht zur Prüfung verfügbar.",
  loading:locale==="ar"?"جارٍ التحقق من حالة كشف الحضور.":"Status der Anwesenheitsliste wird geprüft.",
  unavailable:locale==="ar"?"تعذّر التحقق من الحالة الحالية لكشف الحضور.":"Der aktuelle Status der Anwesenheitsliste konnte nicht bestätigt werden."}[datedState];
 return <>
  <header className={styles.header}>
   <h1 id="monitor-class-dashboard" ref={focusClassTitle} tabIndex={-1}>{t.dashboard}</h1>
   <p className={styles.classIdentity}><strong><bdi dir="ltr">{report.classroom.code}</bdi> · <bdi>{locale==="ar"?report.classroom.nameAr:report.classroom.nameDe}</bdi></strong></p>
   <p>{t.teacher}: <bdi>{report.classroom.teacherName??t.notAssigned}</bdi></p>
  </header>
  <p className={styles.muted}>{t.students}: <bdi>{number(report.students.length,locale)}</bdi></p>
  <div ref={tabList} className={styles.sections} role="tablist" aria-label={t.dashboard}>
   {sections.map(key=><button key={key} id={`monitor-tab-${key}`} type="button" role="tab" className={section===key?styles.selected:styles.section}
     aria-controls={`monitor-panel-${key}`} aria-selected={section===key} tabIndex={section===key?0:-1} onKeyDown={event=>onTabKey(event,key)} onClick={()=>setSection(key)}>{t[key]}</button>)}
  </div>
  {sections.filter(key=>key!==section).map(key=><section key={key} id={`monitor-panel-${key}`} role="tabpanel" aria-labelledby={`monitor-tab-${key}`} hidden/>)}
  <section id={`monitor-panel-${section}`} className={styles.sectionBody} role="tabpanel" aria-labelledby={`monitor-tab-${section}`} tabIndex={0}>
   <h2>{t[section]}</h2>
   {section==="students"&&<>
    <div className={styles.field}><span>{t.pupilSearch}</span><NativeSearchField locale={locale} label={t.pupilSearch}
      value={pupilQuery} onValueChange={setPupilQuery} clear={()=>setPupilQuery("")} placeholder={t.name} maxLength={120}/></div>
    {!shownStudents.length?<AsyncSurface locale={locale} state={{kind:"empty",filtered:!!pupilQuery.trim()&&report.students.length>0,message:report.students.length?t.noPupilSearch:t.noData}}/>:<div className={styles.list}>
     {shownStudents.map(p=><div key={p.studentId} className={styles.pupilRow}>
      <div className={styles.pupilName}><strong><bdi>{p.name}</bdi></strong><small>{t.studentNumber}: <bdi dir="ltr">{p.officialNumber??p.number}</bdi></small></div>
      <NativeButton id={`monitor-pupil-roster-${p.studentId}`} className={styles.action} disabled={!current}
       onClick={()=>openStudent(p.studentId,`monitor-pupil-roster-${p.studentId}`)}>{t.viewProfile}</NativeButton>
     </div>)}
    </div>}
   </>}
   {section==="attendance"&&<LessonAdminAttendance locale={locale} date={attendanceDate} onDateChange={setAttendanceDate} classId={report.classroom.classId} legacy={<>
    <p className={styles.muted}>{t.attendanceHelp}</p>
    {attendanceDate&&<div className={styles.toolbar}><p>{t.date}: <bdi>{dateLabel(attendanceDate,locale)}</bdi></p><button className={styles.back} type="button" onClick={clearAttendanceDate}>{t.allDates}</button></div>}
    {attendanceDate&&<div className={styles.attendanceSummary} data-attendance-follow-up={datedState}>
     <p role="status">{datedLabel}</p>
     {datedState==="approved"&&!attendance.length&&<p>{locale==="ar"?"لا توجد بيانات حضور منشورة للطلاب في هذا التاريخ.":"Für dieses Datum sind keine veröffentlichten Anwesenheitseinträge vorhanden."}</p>}
     <NativeButton disabled={datedState==="loading"} onClick={refreshDatedAttendance}>{locale==="ar"?"تحديث حالة الحضور":"Anwesenheitsstatus aktualisieren"}</NativeButton>
    </div>}
    {attendance.length===0?(attendanceDate?null:<AsyncSurface locale={locale} state={{kind:"empty",message:t.noAttendance}}/>):<div className={styles.list}>
      {attendance.map((row,index)=><Topic key={row.studentId+"-"+row.date+"-"+index}
       title={pupilNames.get(row.studentId)??t.name} meta={dateLabel(row.date,locale)}>
       <span className={styles.status}>{labelStatus(row.status,t)}</span>
      </Topic>)}
    </div>}
   </>}/>}
   {section==="exams"&&(!report.exams.length?<Empty message={t.noContent}/>:<div className={styles.list}>
    {report.exams.map(row=><Topic key={row.id} title={row.title} meta={dateLabel(row.date,locale)}>
     <p>{t.subject}: <bdi>{subject(row,locale)}</bdi>{row.time&&<> · <bdi dir="ltr">{row.time}</bdi></>}</p>
     <p>{t.max}: {number(row.maxScore,locale)} · {t.publishedCount}: {number(row.publishedCount,locale)}</p>
     <PublishedResults locale={locale} rows={row.publishedResults} openStudent={openStudent} anchor={section+"-"+row.id} current={current}/>
    </Topic>)}
   </div>)}
   {section==="homework"&&(!report.homework.length?<Empty message={t.noContent}/>:<div className={styles.list}>
    {report.homework.map(row=><Topic key={row.id} title={row.title} meta={dateLabel(row.dueOn,locale)}>
     <p>{t.subject}: {subject(row,locale)} · {t.publishedCount}: {number(row.publishedCount,locale)}</p>
     <p className={styles.pre}>{row.instructions}</p>
     <PublishedResults locale={locale} rows={row.publishedResults} openStudent={openStudent} anchor={section+"-"+row.id} current={current}/>
    </Topic>)}
   </div>)}
   {section==="evaluations"&&(!report.evaluations.length?<Empty message={t.noContent}/>:<div className={styles.list}>
    {report.evaluations.map(row=><Topic key={row.id} title={row.title} meta={dateLabel(row.periodEnd,locale)}>
     <p><bdi>{row.studentName}</bdi> · <bdi>{subject(row,locale)}</bdi></p>
     <div className={styles.chips}><span>{t.participation} {row.participation===null?t.unassessed:number(row.participation,locale)+"/5"}</span>
      <span>{t.understanding} {row.understanding===null?t.unassessed:number(row.understanding,locale)+"/5"}</span>
      <span>{t.preparation} {row.preparation===null?t.unassessed:number(row.preparation,locale)+"/5"}</span></div>
     {row.strengths&&<p className={styles.pre}><b>{t.strengths}:</b> {row.strengths}</p>}
     {row.improvements&&<p className={styles.pre}><b>{t.improvements}:</b> {row.improvements}</p>}
     <NativeButton id={`monitor-pupil-evaluation-${row.id}-${row.studentId}`} className={styles.action} disabled={!current}
      onClick={()=>openStudent(row.studentId,`monitor-pupil-evaluation-${row.id}-${row.studentId}`)}>{t.viewProfile}</NativeButton>
    </Topic>)}
   </div>)}
   {section==="teaching"&&(!report.teaching.length?<Empty message={t.noContent}/>:<div className={styles.list}>
    {report.teaching.map(row=><Topic key={row.id} title={subject(row,locale)} meta={dateLabel(row.date,locale)}>
     <p className={styles.pre}>{row.notes}</p>
     {row.teacher&&<p>{t.recordedBy}: <bdi>{row.teacher}</bdi></p>}
    </Topic>)}
   </div>)}
  </section>
 </>;
}
function StudentDetails({locale,report,focusTitle,attendanceDate,setAttendanceDate}:{locale:Locale;report:AdminMonitorStudent;focusTitle:(heading:HTMLHeadingElement|null)=>void;attendanceDate?:string;setAttendanceDate:(date:string)=>void}){
 const t=copy[locale],student=report.student;
 const totals={present:0,late:0,absent_unexcused:0,absent_excused:0};
 const historicalRows=monitorAttendanceRows(report.attendance,attendanceDate);
 for(const row of historicalRows)if(row.status&&row.status in totals)totals[row.status]++;
 // The family report uses the same homework contract's official out-of-20 maximum.
 const homeworkMaximum=20;
 const score=(value:number|null,max:number)=>value===null?t.noOfficial:`${number(value,locale)} / ${number(max,locale)}`;
 return <>
  <header className={styles.header}>
   <span className={styles.eyebrow}><bdi dir="ltr">{student.classCode}</bdi> · <bdi>{locale==="ar"?student.classNameAr:student.classNameDe}</bdi></span>
   <h1 id="monitor-pupil-dashboard" ref={focusTitle} tabIndex={-1}>{t.profile}</h1>
   <p className={styles.classIdentity}><strong><bdi>{student.name}</bdi></strong> · {t.studentNumber}: <bdi dir="ltr">{student.officialNumber??student.number}</bdi></p>
  </header>
  <section className={styles.panel} aria-labelledby="monitor-pupil-attendance">
   <h2 id="monitor-pupil-attendance">{t.attendance}</h2>
   <LessonAdminAttendance locale={locale} date={attendanceDate} onDateChange={setAttendanceDate} classId={student.classId} studentId={student.studentId} legacy={historicalRows.length?<><div className={styles.metrics}>
    <Count label={t.present} value={number(totals.present,locale)}/>
    <Count label={t.late} value={number(totals.late,locale)}/>
    <Count label={t.absent_unexcused} value={number(totals.absent_unexcused,locale)}/>
    <Count label={t.absent_excused} value={number(totals.absent_excused,locale)}/>
   </div><div className={styles.list}>{historicalRows.map(a=><Topic key={a.date}
    title={dateLabel(a.date,locale)}><span className={styles.status}>{labelStatus(a.status,t)}</span></Topic>)}</div></>:
    <AsyncSurface locale={locale} state={{kind:"empty",message:t.noAttendance}}/>}/>
  </section>
  <section className={styles.panel} aria-labelledby="monitor-pupil-exams"><h2 id="monitor-pupil-exams">{t.exams}</h2>
   {!report.exams.length?<AsyncSurface locale={locale} state={{kind:"empty",message:t.noGrades}}/>:report.exams.map(row=><Topic key={row.id}
    title={row.title} meta={dateLabel(row.date,locale)}>
    <p><bdi>{subject(row,locale)}</bdi> · {t.score}: <strong><bdi>{score(row.score,row.maxScore)}</bdi></strong></p>
    {row.feedback&&<p className={styles.pre}>{t.feedback}: <bdi>{row.feedback}</bdi></p>}
   </Topic>)}
  </section>
  <section className={styles.panel} aria-labelledby="monitor-pupil-homework"><h2 id="monitor-pupil-homework">{t.homework}</h2>
   {!report.homework.length?<AsyncSurface locale={locale} state={{kind:"empty",message:t.noData}}/>:report.homework.map(row=><Topic key={row.id}
    title={row.title} meta={dateLabel(row.dueOn,locale)}>
    <p><bdi>{subject(row,locale)}</bdi> · {t.period}: <bdi>{dateLabel(row.issuedOn,locale)}</bdi> – <bdi>{dateLabel(row.dueOn,locale)}</bdi></p>
    <p>{t.score}: <strong><bdi>{score(row.score,homeworkMaximum)}</bdi></strong></p>
    {row.feedback&&<p className={styles.pre}>{t.feedback}: <bdi>{row.feedback}</bdi></p>}
   </Topic>)}
  </section>
  <section className={styles.panel} aria-labelledby="monitor-pupil-evaluations"><h2 id="monitor-pupil-evaluations">{t.evaluations}</h2>
   {!report.evaluations.length?<AsyncSurface locale={locale} state={{kind:"empty",message:t.noData}}/>:report.evaluations.map(row=><Topic key={row.id}
    title={row.title} meta={dateLabel(row.periodEnd,locale)}>
    <p><bdi>{subject(row,locale)}</bdi> · {t.period}: <bdi>{dateLabel(row.periodStart,locale)}</bdi> – <bdi>{dateLabel(row.periodEnd,locale)}</bdi></p>
    <div className={styles.chips}><span>{t.participation} <bdi>{row.participation===null?t.unassessed:number(row.participation,locale)+"/"+number(5,locale)}</bdi></span>
     <span>{t.understanding} <bdi>{row.understanding===null?t.unassessed:number(row.understanding,locale)+"/"+number(5,locale)}</bdi></span>
     <span>{t.preparation} <bdi>{row.preparation===null?t.unassessed:number(row.preparation,locale)+"/"+number(5,locale)}</bdi></span></div>
    {row.strengths&&<p className={styles.pre}><b>{t.strengths}:</b> <bdi>{row.strengths}</bdi></p>}
    {row.improvements&&<p className={styles.pre}><b>{t.improvements}:</b> <bdi>{row.improvements}</bdi></p>}
   </Topic>)}
  </section>
 </>;
}
/** There is no standalone monitor directory. Klassen owns browsing; this read-only
 * workspace opens only an exact class and optional exact student identity. */
export function AdminClassMonitor({locale}:{locale:Locale}){
 const t=copy[locale],actor=useAccountScope(),router=useRouter(),params=useSearchParams();
 const yearId=monitorId.safeParse(params.get("year")).data??"",classId=monitorId.safeParse(params.get("class")).data??"",studentId=monitorId.safeParse(params.get("student")).data??"";
 const attendanceDate=schoolDateSchema.safeParse(params.get("date")).data;
 const section=readMonitorPanel(params.get("panel"))??(attendanceDate?"attendance":"students");
 const scoped=actor.persona==="admin"&&!!classId&&(!params.has("year")||!!yearId)&&(!params.has("student")||!!studentId)&&(!params.has("date")||!!attendanceDate);
 const scope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,classId,yearId]);
 const [classVersion,setClassVersion]=useState(0),[studentVersion,setStudentVersion]=useState(0),[pupilSearch,setPupilSearch]=useState<{scope:string;query:string}>();
 const previous=useRef<{scope:string;anchor:string;offset:number;student:string;panel:Section}|undefined>(undefined);
 const heading=useRef<HTMLHeadingElement|null>(null),pupilHeading=useRef<HTMLHeadingElement|null>(null),focused=useRef<string|undefined>(undefined);
 const focusClassTitle=useCallback((h:HTMLHeadingElement|null)=>{heading.current=h},[]),focusPupilTitle=useCallback((h:HTMLHeadingElement|null)=>{pupilHeading.current=h},[]);
 const loadClass=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof import("@/api/client").requestApi<AdminMonitorDashboard>>)=>{const {data}=await read(path);
  if(data.classroom.classId!==classId||yearId&&data.classroom.yearId!==yearId)throw new ApiResponseError(404,"not_found","error.unavailable");return data;
 },[classId,yearId]);
 const classRead=useTimetableRead(scoped&&!studentId?`/school/monitor/classes/${classId}`:null,adminMonitorDashboard,classVersion,loadClass);
 const classReport=classRead.value?.data,classIsCurrent=!!classReport&&!classRead.pending&&!classRead.value?.error&&classRead.value?.readRevision===classVersion;
 const loadStudent=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof import("@/api/client").requestApi<AdminMonitorStudent>>)=>{const {data}=await read(path);
  if(data.student.studentId!==studentId||data.student.classId!==classId||yearId&&data.student.yearId!==yearId)throw new ApiResponseError(404,"not_found","error.unavailable");return data;
 },[classId,studentId,yearId]);
 const studentRead=useTimetableRead(scoped&&studentId?`/school/monitor/classes/${classId}/students/${studentId}`:null,adminMonitorStudent,studentVersion,loadStudent);
 const pupil=studentRead.value?.data,pupilIsCurrent=!!pupil&&!studentRead.pending&&!studentRead.value?.error&&studentRead.value?.readRevision===studentVersion;
 const dated=useTimetableRead(scoped&&!studentId&&attendanceDate&&section==="attendance"?`/school/oversight?date=${encodeURIComponent(attendanceDate)}`:null,adminClassOversight,classVersion,undefined,true);
 const datedData=dated.value?.data,datedCurrent=!!datedData&&!dated.pending&&!dated.value?.error&&dated.value?.readRevision===classVersion&&datedData.date===attendanceDate&&new Set(datedData.classes.map(row=>row.classId)).size===datedData.classes.length;
 const datedRow=datedCurrent?datedData.classes.find(row=>row.classId===classId&&row.yearId===classReport?.classroom.yearId):undefined;
 const datedState:DatedAttendanceState=datedCurrent?(datedRow?.attendanceFollowUp??"unavailable"):dated.value?.error?"unavailable":"loading";
 function changeQuery(changes:Record<string,string|undefined>,push=false){const url=new URL(location.href);url.search=monitorQueryReplacement(url.searchParams,changes).toString();
  if(push)window.history.pushState({monitorPupil:changes.student},"",url.pathname+url.search);else window.history.replaceState(monitorUserHistoryState(window.history.state),"",url.pathname+url.search);}
 function changeSection(value:Section){changeQuery({panel:value});}
 function setAttendanceDate(day:string){changeQuery({date:day,panel:"attendance"});}
 function openStudent(id:string,anchor:string){if(!classIsCurrent||!classReport)return;
  const known=new Set([...classReport.students.map(r=>r.studentId),...classReport.evaluations.map(r=>r.studentId),...[...classReport.exams,...classReport.homework].flatMap(r=>r.publishedResults.map(v=>v.studentId))]);
  if(!known.has(id))return;
  previous.current={scope,anchor,offset:document.getElementById("school-content")?.scrollTop??0,student:id,panel:section};changeQuery({student:id},true);
 }
 function closeStudent(){if(previous.current?.scope===scope&&previous.current.student===studentId&&window.history.state?.monitorPupil===studentId){window.history.back();return;}
  router.push(`/${locale}/school/students?view=students&student=${studentId}`);}
 function backToClass(){if(params.get("from")==="attendance-review"&&attendanceDate){router.push(`/${locale}/school/more/attendance-review?date=${attendanceDate}`);return;}const y=classReport?.classroom.yearId??yearId;const query=new URLSearchParams({class:classId});if(y)query.set("year",y);router.push(`/${locale}/school/more/classes?${query}`);}
 useEffect(()=>{const refresh=()=>{setClassVersion(n=>n+1);setStudentVersion(n=>n+1)};window.addEventListener("online",refresh);return()=>window.removeEventListener("online",refresh)},[]);
 useEffect(()=>{const key=scope+studentId;if(studentId?!pupilIsCurrent:!classIsCurrent)return;const frame=requestAnimationFrame(()=>{
  const old=previous.current;if(!studentId&&old?.scope===scope&&old.panel===section){const target=document.getElementById(old.anchor);const details=target?.closest("details");if(details)details.open=true;const area=document.getElementById("school-content");if(area)area.scrollTop=old.offset;(target??heading.current)?.focus({preventScroll:true});previous.current=undefined;}
  else if(focused.current!==key)(studentId?pupilHeading.current:heading.current)?.focus({preventScroll:true});focused.current=key;
 });return()=>cancelAnimationFrame(frame);},[scope,studentId,pupilIsCurrent,classIsCurrent,section]);
 if(!scoped)return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
 return <div className={`${styles.root} ${styles.detailRoot}`} dir={locale==="ar"?"rtl":"ltr"} data-scoped-class-monitor={classId} data-scoped-student-monitor={studentId||undefined}>
  <div className={styles.toolbar}><NativeButton className={styles.back} onClick={studentId?closeStudent:backToClass}><Icon name="back"/>{studentId?(previous.current?.scope===scope?t.backClass:locale==="ar"?"العودة إلى الطالب":"Zurück zum Schüler"):t.backClasses}</NativeButton><span className={styles.readonly}>{t.readonly}</span></div>
  {studentId?<TimetableRead locale={locale} result={studentRead} shape="detail" showRefresh>{profile=><StudentDetails key={profile.student.studentId} locale={locale} report={profile} focusTitle={focusPupilTitle} attendanceDate={attendanceDate} setAttendanceDate={setAttendanceDate}/>}</TimetableRead>:
  <TimetableRead locale={locale} result={classRead} shape="detail" showRefresh>{report=><ClassDetails key={report.classroom.classId} locale={locale} report={report} section={section} setSection={changeSection} openStudent={openStudent} attendanceDate={attendanceDate} clearAttendanceDate={()=>changeQuery({date:undefined,panel:"attendance"})} setAttendanceDate={setAttendanceDate} current={classIsCurrent} pupilQuery={pupilSearch?.scope===scope?pupilSearch.query:""} setPupilQuery={query=>setPupilSearch({scope,query})} focusClassTitle={focusClassTitle} datedAttendance={datedState} refreshDatedAttendance={()=>setClassVersion(n=>n+1)}/>}</TimetableRead>}
 </div>;
}
