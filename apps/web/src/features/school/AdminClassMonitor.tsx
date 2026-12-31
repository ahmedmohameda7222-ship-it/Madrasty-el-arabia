"use client";

import { NativeButton, NativeScopeSelect, NativeSearchField } from "@/ui/NativeControls";
import { Icon } from "@/ui/Icon";
import {SchoolLink} from "@/ui/SchoolLink";
import {useCallback,useEffect,useMemo,useRef,useState,type KeyboardEvent,type ReactNode} from "react";
import {useSearchParams} from "next/navigation";
import {z} from "zod";
import {useAccountScope} from "@/ui/AccountScope";
import {AsyncSurface} from "@/ui/AsyncSurface";
import {ApiResponseError} from "@/api/client";
import {monitorNavigation,monitorAttendanceRows,monitorDefaultYear} from "./monitor-context";
import {
  yearSchema,schoolDateSchema,adminMonitorClass,adminMonitorDashboard,adminMonitorStudent,workQueuesSchema,adminClassOversight,
  type Locale,type AdminMonitorDashboard,type AdminMonitorStudent,type AdminClassOversight,
} from "@madrasty/contracts";
import {useTimetableRead,TimetableRead} from "@/features/school/timetable/shared";
import styles from "./AdminClassMonitor.module.css";

type Section="students"|"attendance"|"exams"|"homework"|"activities"|"evaluations"|"teaching";
const sections:Section[]=["students","attendance","exams","homework","activities","evaluations","teaching"];
function monitorClearAttendanceDate(current:URLSearchParams,panel?:string){
  const next=new URLSearchParams(current);
  next.delete("date");
  if(panel)next.set("panel",panel);
  return next;
}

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

const readMonitorPanel=(value:string|null)=>sections.find(panel=>panel===value);
const yearsSchema=yearSchema.array(),classesSchema=adminMonitorClass.array();
const monitorId=z.uuid();
const copy={
 ar:{
  classes:"الفصول",search:"ابحث عن فصل",year:"السنة الدراسية",classView:"عرض الفصل",
  noClasses:"لا توجد فصول لهذه السنة",noSearch:"لا توجد فصول مطابقة",
  teacher:"المدرس",notAssigned:"لم يُعين مدرس",students:"الطلبة",attendance:"الحضور",
  exams:"الامتحانات والدرجات",homework:"الواجبات",activities:"الأنشطة",
  evaluations:"التقييمات",teaching:"سجل الحصص",
  dashboard:"متابعة الفصل",readonly:"عرض فقط",backClasses:"العودة إلى الفصول",
  recentAttendance:"آخر حضور معتمد",published:"نتائج منشورة",upcoming:"امتحانات معلنة",
  noAttendance:"لا يوجد كشف حضور معتمد",allDates:"كل الأيام",attendanceHelp:"السجل المعتمد من المدرس فقط",
  present:"حاضر",late:"متأخر",absent_unexcused:"غائب",absent_excused:"غائب بعذر",
  unmarked:"غير مسجل",noData:"لا توجد بيانات رسمية لعرضها",
  noOfficial:"لم تُنشر النتيجة",noGrades:"لم تُنشر نتائج بعد",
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
  evaluations:"Beurteilungen",teaching:"Unterrichtsverlauf",
  dashboard:"Klassenübersicht",readonly:"Nur ansehen",backClasses:"Zurück zu Klassen",
  recentAttendance:"Letzte bestätigte Anwesenheit",published:"Veröffentlichte Ergebnisse",
  upcoming:"Angekündigte Prüfungen",noAttendance:"Noch keine bestätigte Anwesenheit",allDates:"Alle Tage",
  attendanceHelp:"Nur bestätigte Einträge der Lehrkraft",present:"Anwesend",late:"Verspätet",
  absent_unexcused:"Fehlt",absent_excused:"Entschuldigt",unmarked:"Nicht erfasst",
  noData:"Noch keine offiziellen Daten",noOfficial:"Noch kein veröffentlichtes Ergebnis",
  noGrades:"Noch kein veröffentlichtes Ergebnis",
  details:"Details",profile:"Schülerprofil",viewProfile:"Schülerprofil ansehen",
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
type DatedClass=AdminClassOversight["classes"][number];
function followUpLabel(status:DatedClass["attendanceFollowUp"],locale:Locale){
 const labels={approved:locale==="ar"?"معتمد":"Bestätigt",awaiting_approval:locale==="ar"?"بانتظار الاعتماد (كشف واحد)":"Freigabe ausstehend (1 Liste)",not_started:locale==="ar"?"لم يُفتح الكشف":"Liste nicht geöffnet",calendar_closed:locale==="ar"?"اليوم مغلق وفق التقويم":"Kein Unterrichtstag laut Kalender",future:locale==="ar"?"موعد مستقبلي":"Zukünftiger Termin",not_available:locale==="ar"?"غير متاح للتحقق":"Nicht zur Prüfung verfügbar"};
 return status?labels[status]:undefined;
}
function followUpReason(status:DatedClass["attendanceFollowUp"],locale:Locale){
 const ar=locale==="ar";
 switch(status){
  case "awaiting_approval":return ar?"فُتح كشف الحضور ولم يُعتمد بعد.":"Die Anwesenheitsliste ist geöffnet, aber noch nicht bestätigt.";
  case "not_started":return ar?"لم يُفتح كشف الحضور الرسمي حتى الآن.":"Die offizielle Anwesenheitsliste wurde noch nicht geöffnet.";
  case "approved":return ar?"الكشف الرسمي معتمد؛ الأعداد أدناه من الكشف المعتمد فقط.":"Die offizielle Liste ist bestätigt; die Zahlen stammen ausschließlich daraus.";
  case "calendar_closed":return ar?"لا يُتوقع كشف حضور وفق تقويم هذا اليوم.":"Laut Kalender ist für diesen Tag keine Anwesenheitsliste vorgesehen.";
  case "future":return ar?"لم يحِن هذا التاريخ بعد؛ لا توجد نتيجة حضور مؤكدة.":"Dieser Termin liegt in der Zukunft; es gibt noch kein bestätigtes Anwesenheitsergebnis.";
  default:return ar?"لا توجد حالة حضور مؤكدة يمكن اتخاذ قرار بناءً عليها.":"Es liegt kein bestätigter Anwesenheitsstatus für eine Entscheidung vor.";
 }
}
function queueEntryLabel(count:number,locale:Locale){return locale==="ar"?"كشف على مستوى المدرسة":count===1?"schulweiter Eintrag":"schulweite Einträge";}
function lessonStatusLabel(row:DatedClass|undefined,locale:Locale){
 if(row?.lessonSchedule==="scheduled"&&typeof row.lessonCount==="number"&&row.lessonCount>0)return `${locale==="ar"?"الحصص في الجدول اليوم":"Unterrichtsstunden laut Stundenplan"}: ${number(row.lessonCount,locale)}`;
 if(row?.lessonSchedule==="none_scheduled"&&row.lessonCount===0)return locale==="ar"?"لا توجد حصص مجدولة في جدول اليوم؛ راجع حالة الحضور بشكل مستقل.":"Keine Stunde im Stundenplan für diesen Tag; Anwesenheit separat prüfen.";
 if(row?.lessonSchedule==="calendar_closed")return locale==="ar"?"لا يوجد تدريس وفق التقويم.":"Laut Kalender unterrichtsfrei.";
 return locale==="ar"?"حالة جدول الحصص غير متاحة للتحقق.":"Stundenplanstatus nicht zur Prüfung verfügbar.";
}
// This count is valid only for a confirmed, approved official sheet. The
// underlying API deliberately suppresses open teacher drafts and unknown rows.
function officialUnmarkedCount(row:DatedClass|undefined){
 return row?.attendanceFollowUp==="approved"&&row.attendanceState==="approved"&&typeof row.unmarkedCount==="number"?row.unmarkedCount:undefined;
}
function followUpCounts(rows:readonly DatedClass[],classCount:number){
 const known=rows.filter(row=>row.attendanceFollowUp&&row.attendanceFollowUp!=="not_available");
 return {pending:known.filter(row=>row.attendanceFollowUp==="awaiting_approval").length,
  missing:known.filter(row=>row.attendanceFollowUp==="not_started").length,
  unknown:Math.max(0,classCount-known.length)};
}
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
function ClassDetails({locale,report,section,setSection,openStudent,attendanceDate,clearAttendanceDate,current,pupilQuery,setPupilQuery,focusClassTitle,datedAttendance,refreshDatedAttendance}:{
 locale:Locale;report:AdminMonitorDashboard;section:Section;setSection:(value:Section)=>void;
 openStudent:(id:string,anchor:string)=>void;attendanceDate?:string;clearAttendanceDate:()=>void;current:boolean;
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
 const resultCount=report.exams.reduce((sum,row)=>sum+row.publishedCount,0);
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
  <div className={styles.metrics}>
   <Count label={t.students} value={number(report.students.length,locale)}/>
   <Count label={t.recentAttendance} value={report.lastAttendance?dateLabel(report.lastAttendance.date,locale):"—"}/>
   <Count label={t.upcoming} value={number(report.exams.length,locale)}/>
   <Count label={t.published} value={number(resultCount,locale)}/>
  </div>
  {report.lastAttendance&&<div className={styles.attendanceSummary}>
   <strong>{t.recentAttendance} · {dateLabel(report.lastAttendance.date,locale)}</strong>
   <div className={styles.chips}>
    <span>{t.present} {number(report.lastAttendance.present,locale)}</span>
    <span>{t.late} {number(report.lastAttendance.late,locale)}</span>
    <span>{t.absent_unexcused} {number(report.lastAttendance.absentUnexcused,locale)}</span>
    <span>{t.absent_excused} {number(report.lastAttendance.absentExcused,locale)}</span>
   </div>
  </div>}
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
   {section==="attendance"&&<>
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
   </>}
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
   {section==="activities"&&(!report.activities.length?<Empty message={t.noContent}/>:<div className={styles.list}>
    {report.activities.map(row=><Topic key={row.id} title={row.title} meta={dateLabel(row.date,locale)}>
     <p>{t.subject}: {subject(row,locale)} · {t.publishedCount}: {number(row.publishedCount,locale)}</p>
     <PublishedResults locale={locale} rows={row.publishedResults} openStudent={openStudent} anchor={section+"-"+row.id} current={current}/>
    </Topic>)}
   </div>)}
   {section==="evaluations"&&(!report.evaluations.length?<Empty message={t.noContent}/>:<div className={styles.list}>
    {report.evaluations.map(row=><Topic key={row.id} title={row.title} meta={dateLabel(row.periodEnd,locale)}>
     <p><bdi>{row.studentName}</bdi> · <bdi>{subject(row,locale)}</bdi></p>
     <div className={styles.chips}><span>{t.participation} {number(row.participation,locale)}/5</span>
      <span>{t.understanding} {number(row.understanding,locale)}/5</span>
      <span>{t.preparation} {number(row.preparation,locale)}/5</span></div>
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
function StudentDetails({locale,report,focusTitle}:{locale:Locale;report:AdminMonitorStudent;focusTitle:(heading:HTMLHeadingElement|null)=>void}){
 const t=copy[locale],student=report.student;
 const totals={present:0,late:0,absent_unexcused:0,absent_excused:0};
 for(const row of report.attendance)if(row.status&&row.status in totals)totals[row.status]++;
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
   {report.attendance.length?<><div className={styles.metrics}>
    <Count label={t.present} value={number(totals.present,locale)}/>
    <Count label={t.late} value={number(totals.late,locale)}/>
    <Count label={t.absent_unexcused} value={number(totals.absent_unexcused,locale)}/>
    <Count label={t.absent_excused} value={number(totals.absent_excused,locale)}/>
   </div><div className={styles.list}>{report.attendance.map(a=><Topic key={a.date}
    title={dateLabel(a.date,locale)}><span className={styles.status}>{labelStatus(a.status,t)}</span></Topic>)}</div></>:
    <AsyncSurface locale={locale} state={{kind:"empty",message:t.noAttendance}}/>}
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
  <section className={styles.panel} aria-labelledby="monitor-pupil-activities"><h2 id="monitor-pupil-activities">{t.activities}</h2>
   {!report.activities.length?<AsyncSurface locale={locale} state={{kind:"empty",message:t.noData}}/>:report.activities.map(row=><Topic key={row.id}
    title={row.title} meta={dateLabel(row.date,locale)}>
    <p><bdi>{subject(row,locale)}</bdi> · {t.score}: <strong><bdi>{score(row.score,row.maxScore)}</bdi></strong></p>
   </Topic>)}
  </section>
  <section className={styles.panel} aria-labelledby="monitor-pupil-evaluations"><h2 id="monitor-pupil-evaluations">{t.evaluations}</h2>
   {!report.evaluations.length?<AsyncSurface locale={locale} state={{kind:"empty",message:t.noData}}/>:report.evaluations.map(row=><Topic key={row.id}
    title={row.title} meta={dateLabel(row.periodEnd,locale)}>
    <p><bdi>{subject(row,locale)}</bdi> · {t.period}: <bdi>{dateLabel(row.periodStart,locale)}</bdi> – <bdi>{dateLabel(row.periodEnd,locale)}</bdi></p>
    <div className={styles.chips}><span>{t.participation} <bdi>{number(row.participation,locale)}/{number(5,locale)}</bdi></span>
     <span>{t.understanding} <bdi>{number(row.understanding,locale)}/{number(5,locale)}</bdi></span>
     <span>{t.preparation} <bdi>{number(row.preparation,locale)}/{number(5,locale)}</bdi></span></div>
    {row.strengths&&<p className={styles.pre}><b>{t.strengths}:</b> <bdi>{row.strengths}</bdi></p>}
    {row.improvements&&<p className={styles.pre}><b>{t.improvements}:</b> <bdi>{row.improvements}</bdi></p>}
   </Topic>)}
  </section>
 </>;
}
// Browse search is presentation state; protected monitor navigation keeps its original contract.
function readMonitorSearch(params:Pick<URLSearchParams,"get">){
 return (params.get("q")??"").slice(0,120);
}
function monitorSearchPath(current:URLSearchParams,text:string){
 const params=new URLSearchParams(current);
 const value=text.slice(0,120);
 if(value)params.set("q",value);else params.delete("q");
 return params;
}

export function AdminClassMonitor({locale}:{locale:Locale}){
 const t=copy[locale],{accountId,sessionId,persona}=useAccountScope();
 const actorKey=JSON.stringify([accountId,sessionId,persona]);
 const routeParams=useSearchParams();
 const attendanceDate=schoolDateSchema.safeParse(routeParams.get("date")).data;
 const [yearId,setYearId]=useState(()=>monitorId.safeParse(routeParams.get("year")).data??"");
 const [classId,setClassId]=useState(()=>monitorId.safeParse(routeParams.get("class")).data??"");
 const [studentId,setStudentId]=useState(()=>monitorId.safeParse(routeParams.get("student")).data??"");
 const [query,setQuery]=useState(()=>readMonitorSearch(routeParams)),[section,setSection]=useState<Section>(readMonitorPanel(routeParams.get("panel"))??(attendanceDate?"attendance":"students"));
 const [pupilSearch,setPupilSearch]=useState<{scope:string;query:string}>();
 const [monitorClassRevision,setMonitorClassRevision]=useState(0);
 const [monitorPupilRevision,setMonitorPupilRevision]=useState(0);
 const [monitorReadRevision,setMonitorReadRevision]=useState(0);
 const [followUpFirst,setFollowUpFirst]=useState(false);
 const [classPreview,setClassPreview]=useState<{scope:string;id:string}>();
 const monitorClassListFocus=useRef<HTMLHeadingElement>(null);
 const monitorListReturn=useRef<{scope:string;id:string;offset:number}|null>(null);
 const monitorClassReturn=useRef<{scope:string;panel:Section;student:string;anchor:string;offset:number}|null>(null);
 const monitorClassHeading=useRef<HTMLHeadingElement|null>(null);
 const classBackFocus=useRef<HTMLSpanElement>(null);
 const classFocusOwner=useRef<string|undefined>(undefined);
 const pupilFocusOwner=useRef<string|undefined>(undefined);
 const monitorPupilHeading=useRef<HTMLHeadingElement|null>(null);
 const pupilBackFocus=useRef<HTMLSpanElement>(null);
 const loadYears=useCallback<NonNullable<Parameters<typeof useTimetableRead<z.infer<typeof yearsSchema>>>[3]>>(async(path,read)=>{
  const {data}=await read(path);return Object.assign(data,{monitorReadRevision});
 },[monitorReadRevision]);
 const years=useTimetableRead(persona==="admin"?"/school/years":null,yearsSchema,monitorReadRevision,loadYears);
 const queueRead=useTimetableRead(persona==="admin"&&!classId?`/school/work-queues${attendanceDate?`?asOf=${attendanceDate}`:""}`:null,workQueuesSchema,monitorReadRevision,undefined,true);
 const oversight=useTimetableRead(persona==="admin"&&!classId?`/school/oversight${attendanceDate?`?date=${attendanceDate}`:""}`:null,adminClassOversight,monitorReadRevision,undefined,true);
 const oversightData=oversight.value?.data;
 const oversightCurrent=!!oversightData&&!oversight.pending&&!oversight.value?.error&&oversight.value?.readRevision===monitorReadRevision&&(!attendanceDate||oversightData.date===attendanceDate)&&new Set(oversightData.classes.map(row=>row.classId)).size===oversightData.classes.length;
 const followUpByClass=useMemo(()=>new Map(oversightCurrent?oversightData!.classes.map(row=>[row.classId,row] as const):[]),[oversightCurrent,oversightData]);
 const queueSummary=queueRead.value?.data;
 const queue=queueSummary&&!queueSummary.setupRequired?queueSummary.queues.find(row=>row.key==="unapproved_attendance"):undefined;
 const queueCurrent=!!queueSummary&&!queueSummary.setupRequired&&!queueRead.pending&&!queueRead.value?.error&&queueRead.value?.readRevision===monitorReadRevision&&queueSummary.asOf===(attendanceDate??queueSummary.today)&&queueSummary.queues.filter(row=>row.key==="unapproved_attendance").length===1&&queue?.filters.asOf===queueSummary.asOf;
 const yearData=years.value?.data;
 const authorizedYear=yearData?.find(item=>item.id===yearId)??(yearData?monitorDefaultYear(yearData,attendanceDate):undefined);
 const yearsCurrent=!!yearData&&!years.pending&&!years.value?.error&&
   (yearData as typeof yearData&{monitorReadRevision?:number}).monitorReadRevision===monitorReadRevision;
 const loadClasses=useCallback<NonNullable<Parameters<typeof useTimetableRead<z.infer<typeof classesSchema>>>[3]>>(async(path,read)=>{
  const {data}=await read(path);
  if(!authorizedYear||data.some(item=>item.yearId!==authorizedYear.id))throw new ApiResponseError(404,"not_found","error.unavailable");
  return Object.assign(data,{monitorReadRevision});
 },[authorizedYear?.id,monitorReadRevision]);
 const classList=useTimetableRead(persona==="admin"&&authorizedYear&&!classId?`/school/monitor/classes?yearId=${encodeURIComponent(authorizedYear.id)}`:null,
  classesSchema,monitorReadRevision,loadClasses);
 const loadClass=useCallback<NonNullable<Parameters<typeof useTimetableRead<AdminMonitorDashboard>>[3]>>(async(path,read)=>{
  const {data}=await read(path);
  if(data.classroom.classId!==classId||yearId&&data.classroom.yearId!==yearId)
   throw new ApiResponseError(404,"not_found","error.unavailable");
  return {...data,monitorClassRevision};
 },[classId,yearId,monitorClassRevision]);
 const classRead=useTimetableRead(persona==="admin"&&classId&&!studentId?`/school/monitor/classes/${classId}`:null,adminMonitorDashboard,monitorClassRevision,loadClass);
 const classReport=classRead.value?.data;
 const classIsCurrent=!!classReport&&!classRead.pending&&!classRead.value?.error&&
  (classReport as AdminMonitorDashboard&{monitorClassRevision?:number}).monitorClassRevision===monitorClassRevision;
 const classScope=actorKey+JSON.stringify([classId,classReport?.classroom.yearId??yearId]);
 const classAttendanceScope=JSON.stringify([actorKey,classId,attendanceDate,yearId,monitorClassRevision]);
 const loadClassAttendance=useCallback<NonNullable<Parameters<typeof useTimetableRead<AdminClassOversight>>[3]>>(async(path,read)=>{
  const {data}=await read(path);
  if(data.date!==attendanceDate||new Set(data.classes.map(row=>row.classId)).size!==data.classes.length)
   throw new ApiResponseError(404,"not_found","error.unavailable");
  return {...data,classAttendanceScope};
 },[attendanceDate,classAttendanceScope]);
 const classAttendanceRead=useTimetableRead(persona==="admin"&&classId&&!studentId&&attendanceDate&&section==="attendance"
  ?`/school/oversight?date=${encodeURIComponent(attendanceDate)}`:null,adminClassOversight,monitorClassRevision,loadClassAttendance,true);
 const classAttendanceData=classAttendanceRead.value?.data;
 const classAttendanceCurrent=!!classAttendanceData&&!classAttendanceRead.pending&&!classAttendanceRead.value?.error&&
  classAttendanceRead.value?.readRevision===monitorClassRevision&&classAttendanceData.date===attendanceDate&&
  (classAttendanceData as AdminClassOversight&{classAttendanceScope?:string}).classAttendanceScope===classAttendanceScope;
 const classAttendanceRow=classAttendanceCurrent?classAttendanceData.classes.find(row=>row.classId===classId):undefined;
 function resolveDatedAttendance(report:AdminMonitorDashboard):DatedAttendanceState{
  if(classIsCurrent&&classAttendanceCurrent){
   return classAttendanceRow&&classAttendanceRow.yearId===report.classroom.yearId&&report.classroom.classId===classId
     ?classAttendanceRow.attendanceFollowUp??"unavailable":"unavailable";
  }
  return classAttendanceRead.value?.error||classRead.value?.error?"unavailable":"loading";
 }
 function refreshDatedAttendance(){setMonitorClassRevision(revision=>revision+1);}
 const pupilQuery=pupilSearch?.scope===classScope?pupilSearch.query:"";
 const classOffline=!!classRead.value?.error&&!classReport&&typeof navigator!=="undefined"&&!navigator.onLine;
 const loadStudent=useCallback<NonNullable<Parameters<typeof useTimetableRead<AdminMonitorStudent>>[3]>>(async(path,read)=>{
  const {data}=await read(path);
  if(data.student.studentId!==studentId||data.student.classId!==classId||yearId&&data.student.yearId!==yearId)
   throw new ApiResponseError(404,"not_found","error.unavailable");
  return {...data,monitorPupilRevision};
 },[classId,studentId,yearId,monitorPupilRevision]);
 const studentRead=useTimetableRead(persona==="admin"&&classId&&studentId?`/school/monitor/classes/${classId}/students/${studentId}`:null,
  adminMonitorStudent,monitorPupilRevision,loadStudent);
 const pupil=studentRead.value?.data;
 const pupilIsCurrent=!!pupil&&!studentRead.pending&&!studentRead.value?.error&&
  (pupil as AdminMonitorStudent&{monitorPupilRevision?:number}).monitorPupilRevision===monitorPupilRevision;
 const pupilOffline=!!studentRead.value?.error&&!pupil&&typeof navigator!=="undefined"&&!navigator.onLine;
 const pupilScope=actorKey+JSON.stringify([classId,studentId,pupil?.student.yearId??yearId]);
 const focusPupilTitle=useCallback((heading:HTMLHeadingElement|null)=>{monitorPupilHeading.current=heading;},[]);
 useEffect(()=>{
  if(!classId||!studentId){pupilFocusOwner.current=undefined;return;}
  const frame=requestAnimationFrame(()=>{
   if(pupilFocusOwner.current===pupilScope)return;
   if(pupilIsCurrent){monitorPupilHeading.current?.focus({preventScroll:true});pupilFocusOwner.current=pupilScope;}
   else if(!pupilFocusOwner.current)pupilBackFocus.current?.querySelector("button")?.focus({preventScroll:true});
  });
  return()=>cancelAnimationFrame(frame);
 },[pupilScope,classId,studentId,pupilIsCurrent]);
 const selectedClassList=classList.value?.data;
 const listIsCurrent=yearsCurrent&&!!selectedClassList&&!classList.pending&&!classList.value?.error&&
   (selectedClassList as typeof selectedClassList&{monitorReadRevision?:number}).monitorReadRevision===monitorReadRevision;
 const browseScope=authorizedYear?JSON.stringify([authorizedYear.id,attendanceDate??"",query.trim()]):undefined;
 const localBrowseScope=browseScope?actorKey+browseScope:undefined;
 const restoreMonitorRoute=useCallback((params:Pick<URLSearchParams,"get">)=>{
  setYearId(monitorId.safeParse(params.get("year")).data??"");
  setClassId(monitorId.safeParse(params.get("class")).data??"");
  setStudentId(monitorId.safeParse(params.get("student")).data??"");
  setQuery(readMonitorSearch(params));
  setSection(readMonitorPanel(params.get("panel"))??(schoolDateSchema.safeParse(params.get("date")).success?"attendance":"students"));
 },[]);
 useEffect(()=>{restoreMonitorRoute(routeParams);},[routeParams,restoreMonitorRoute]);
 useEffect(()=>{
  const restore=()=>restoreMonitorRoute(new URLSearchParams(window.location.search));
  const reconnect=()=>{setMonitorReadRevision(value=>value+1);setMonitorClassRevision(value=>value+1);setMonitorPupilRevision(value=>value+1);};
  window.addEventListener("popstate",restore);window.addEventListener("online",reconnect);
  return()=>{window.removeEventListener("popstate",restore);window.removeEventListener("online",reconnect);};
 },[restoreMonitorRoute]);
 function navigate(year:string,schoolClass="",student="",fromList=false,reviewDate?:string){
  setYearId(year);setClassId(schoolClass);setStudentId(student);
  const currentParams=new URLSearchParams(window.location.search);
  const params=monitorSearchPath(monitorNavigation(currentParams,year,schoolClass,student),query);
  if(reviewDate)params.set("date",reviewDate);else if(!attendanceDate)params.delete("date");
  if(schoolClass){
   const nextPanel=reviewDate?"attendance":schoolClass===classId?section:attendanceDate?"attendance":"students";
   setSection(nextPanel);params.set("panel",nextPanel);
   if(fromList||schoolClass===classId&&currentParams.get("monitorCaller")==="classes")params.set("monitorCaller","classes");
  }
  const state=fromList?{monitorListClass:schoolClass}:student?{monitorPupil:student}:null;
  window.history.pushState(state,"",window.location.pathname+(params.size?"?"+params:""));
 }
 function replaceMonitorQuery(params:URLSearchParams){
  const {pathname,hash}=window.location;
  window.history.replaceState(monitorUserHistoryState(window.history.state),"",pathname+(params.size?"?"+params:"")+hash);
 }
 function changeMonitorSection(value:Section){
  const params=new URLSearchParams(window.location.search);
  params.set("panel",value);setSection(value);
  replaceMonitorQuery(params);
 }
 function openMonitorStudent(id:string,anchor:string){
  if(!classIsCurrent||!classReport)return;
  const members=new Set([
   ...classReport.students.map(row=>row.studentId), ...classReport.evaluations.map(row=>row.studentId),
   ...[...classReport.exams,...classReport.homework,...classReport.activities].flatMap(row=>row.publishedResults.map(result=>result.studentId)),
  ]);
  if(!members.has(id))return;
  monitorClassReturn.current={scope:classScope,panel:section,student:id,anchor,offset:document.getElementById("school-content")?.scrollTop??0};
  navigate(classReport.classroom.yearId,classId,id);
 }
 function closeMonitorStudent(year:string){
  if(monitorClassReturn.current?.student===studentId&&window.history.state?.monitorPupil===studentId){window.history.back();return;}
  navigate(year,classId);
 }
 const focusClassTitle=useCallback((heading:HTMLHeadingElement|null)=>{monitorClassHeading.current=heading;},[]);
 useEffect(()=>{
  if(!classId||studentId||!classIsCurrent)return;
  const previous=monitorClassReturn.current;
  const frame=requestAnimationFrame(()=>{
   if(previous?.scope===classScope&&previous.panel===section){
    const target=document.getElementById(previous.anchor);
    const disclosure=target?.closest("details");
    if(disclosure)disclosure.open=true;
    const area=document.getElementById("school-content");if(area)area.scrollTop=previous.offset;
    (target??monitorClassHeading.current)?.focus({preventScroll:true});
    classFocusOwner.current=classScope;monitorClassReturn.current=null;
   }
  });
  return()=>cancelAnimationFrame(frame);
 },[classId,studentId,classIsCurrent,classScope,section]);
 useEffect(()=>{
  if(!classId||studentId){classFocusOwner.current=undefined;return;}
  const previous=monitorClassReturn.current;
  if(previous&&previous.scope!==classScope&&classIsCurrent)monitorClassReturn.current=null;
  const frame=requestAnimationFrame(()=>{
   if(monitorClassReturn.current||classFocusOwner.current===classScope)return;
   if(classIsCurrent){monitorClassHeading.current?.focus({preventScroll:true});classFocusOwner.current=classScope;}
   else if(!classFocusOwner.current)classBackFocus.current?.querySelector("button")?.focus({preventScroll:true});
  });
  return()=>cancelAnimationFrame(frame);
 },[classId,studentId,classIsCurrent,classScope]);
 function changeYear(value:string){
  if(!yearsCurrent||!yearData?.some(item=>item.id===value))return;
  monitorListReturn.current=null;
  navigate(value);
 }
 function setBrowseSearch(value:string){
  setQuery(value);
  const params=monitorSearchPath(new URLSearchParams(window.location.search),value);
  window.history.replaceState(null,"",window.location.pathname+(params.size?"?"+params:""));
 }
 function clearAttendanceDate(){
  replaceMonitorQuery(monitorClearAttendanceDate(new URLSearchParams(window.location.search),classId?section:undefined));
 }
 const visible=useMemo(()=>{
  const filtered=selectedClassList?.filter(row=>{
   const text=[row.code,row.nameAr,row.nameDe,row.teacherName??""].join(" ").toLocaleLowerCase(locale);
   return text.includes(query.trim().toLocaleLowerCase(locale));
  });
  const rank=(id:string)=>{const status=followUpByClass.get(id)?.attendanceFollowUp;return status==="awaiting_approval"?0:status==="not_started"?1:2;};
  return followUpFirst?filtered?.sort((a,b)=>rank(a.classId)-rank(b.classId)):filtered;
 },[selectedClassList,query,locale,followUpFirst,followUpByClass]);
 const dailyScope=JSON.stringify([actorKey,authorizedYear?.id,attendanceDate??(oversightCurrent?oversightData?.date:undefined)]);
 const joinedDaily=useMemo(()=>listIsCurrent&&oversightCurrent?(selectedClassList??[]).flatMap(room=>{
   const row=followUpByClass.get(room.classId);return row?.yearId===room.yearId?[row]:[];
 }):[],[listIsCurrent,oversightCurrent,selectedClassList,followUpByClass]);
 const dailyCounts=listIsCurrent&&oversightCurrent&&selectedClassList?followUpCounts(joinedDaily,selectedClassList.length):undefined;
 const previewRoom=listIsCurrent&&oversightCurrent&&classPreview?.scope===dailyScope?visible?.find(row=>row.classId===classPreview.id):undefined;
 const previewDaily=previewRoom?joinedDaily.find(row=>row.classId===previewRoom.classId):undefined;
 function openFromClassList(id:string,reviewDate?:string){
  if(!listIsCurrent||!localBrowseScope||!authorizedYear||!visible?.some(row=>row.classId===id))return;
  monitorListReturn.current={scope:localBrowseScope,id,offset:document.getElementById("school-content")?.scrollTop??0};
  navigate(authorizedYear.id,id,"",true,reviewDate);
 }
 function backToClassList(year:string){
  if(monitorListReturn.current?.id===classId&&window.history.state?.monitorListClass===classId){window.history.back();return;}
  navigate(year);
 }
 useEffect(()=>{
  if(classId||!listIsCurrent||!monitorListReturn.current)return;
  const previous=monitorListReturn.current;
  const frame=requestAnimationFrame(()=>{
   if(previous.scope===localBrowseScope){
    const area=document.getElementById("school-content");
    if(area)area.scrollTop=previous.offset;
    (document.getElementById("monitor-class-"+previous.id)??monitorClassListFocus.current)?.focus({preventScroll:true});
   }
   monitorListReturn.current=null;
  });
  return()=>cancelAnimationFrame(frame);
 },[classId,listIsCurrent,localBrowseScope]);
 const listError=classList.value?.error??years.value?.error;
 const listStatus=listError instanceof ApiResponseError&&[401,403,404].includes(listError.status)?"denied":
    listError?"error":listIsCurrent||yearsCurrent&&!authorizedYear?"ready":"loading";
 return <div className={classId?`${styles.root} ${styles.detailRoot}`:`${styles.root} ${styles.browseRoot}`} dir={locale==="ar"?"rtl":"ltr"}
  data-oversight-state={classId?undefined:listStatus} data-oversight-scope={classId?undefined:browseScope}>
  {!classId?<><header className={styles.header}><span className={styles.eyebrow}>{t.refresh}</span>
   <h1 id="monitor-classes-heading" ref={monitorClassListFocus} tabIndex={-1}>{t.classes}</h1></header>
   <div className={styles.toolbar}><form className={styles.monitorDateForm} key={JSON.stringify([actorKey,attendanceDate??"today"])} onSubmit={event=>{
     event.preventDefault();
     // Read the committed native date control, rather than routing from partial
     // change events while a mobile/browser date picker is still being edited.
     const next=schoolDateSchema.safeParse(new FormData(event.currentTarget).get("date"));if(!next.success)return;
     const params=new URLSearchParams(window.location.search);params.set("date",next.data);replaceMonitorQuery(params);monitorListReturn.current=null;
   }}><label className={styles.field}>{locale==="ar"?"تاريخ المتابعة":"Datum der Anwesenheitsübersicht"}<input type="date" name="date" required defaultValue={attendanceDate??(oversightCurrent?oversightData?.date:"")??""}/></label>
    <NativeButton type="submit">{locale==="ar"?"عرض اليوم":"Tag anzeigen"}</NativeButton></form>{attendanceDate&&<NativeButton onClick={clearAttendanceDate}>{locale==="ar"?"اليوم":"Heute"}</NativeButton>}
    <NativeButton aria-pressed={followUpFirst} onClick={()=>setFollowUpFirst(value=>!value)} disabled={!oversightCurrent}>{locale==="ar"?"النواقص أولًا":"Handlungsbedarf zuerst"}</NativeButton></div>
   {oversight.value?.error&&<p role="status">{locale==="ar"?"تعذّر تحميل حالة الحضور للفصول.":"Anwesenheitsstatus der Klassen konnte nicht geladen werden."} <NativeButton onClick={oversight.retry}>{locale==="ar"?"إعادة المحاولة":"Erneut versuchen"}</NativeButton></p>}
   {oversight.pending&&!oversightCurrent&&<p role="status">{locale==="ar"?"جارٍ تحميل حالة الحضور للفصول":"Anwesenheitsstatus der Klassen wird geladen"}</p>}
   {queueCurrent&&queue&&queue.state==="ready"&&<div className={styles.attendanceSummary}>
    <strong>{locale==="ar"?"كشوف حضور بانتظار الاعتماد":"Offene Anwesenheitsfreigaben"} · <bdi>{dateLabel(queue.filters.asOf,locale)}</bdi></strong>
    <p>{number(queue.count,locale)} {queueEntryLabel(queue.count,locale)}</p>
    {queue.count>0&&<SchoolLink href={`/${locale}${queue.route}?asOf=${queue.filters.asOf}`}>{locale==="ar"?"راجع الكشوف":"Anwesenheit prüfen"}</SchoolLink>}
   </div>}
   {(queueRead.value?.error||queueCurrent&&queue?.state==="unavailable")&&<p role="status">{locale==="ar"?"تعذّر تحميل مهام الحضور":"Anwesenheitsaufgaben konnten nicht geladen werden"}</p>}
   <TimetableRead locale={locale} result={years} shape="list" showRefresh>{items=>items.length?<label className={styles.field}>
    {t.year}<NativeScopeSelect value={authorizedYear?.id??""} onChange={e=>changeYear(e.target.value)} disabled={!yearsCurrent}>
     {items.map(y=><option key={y.id} value={y.id}>{dateLabel(y.startsOn,locale)} – {dateLabel(y.endsExclusive,locale)}</option>)}
    </NativeScopeSelect></label>:<AsyncSurface locale={locale} state={{kind:"empty",message:t.noClasses}}/>}</TimetableRead>
   {authorizedYear&&<><NativeSearchField locale={locale} label={t.search} placeholder={t.search} value={query}
    onValueChange={setBrowseSearch} clear={()=>setBrowseSearch("")} maxLength={120} disabled={!yearsCurrent}/>
   <TimetableRead locale={locale} result={classList} shape="list" showRefresh>{()=>{
    if(!visible?.length)return <AsyncSurface locale={locale} state={query.trim()
     ?{kind:"empty",filtered:true,message:t.noSearch}:{kind:"empty",message:t.noClasses}}/>;
    return <>{dailyCounts&&oversightData&&<section className={styles.attendanceSummary} data-monitor-follow-up-counts>
      <strong>{locale==="ar"?"متابعة كشوف هذه السنة":"Anwesenheitslisten dieses Schuljahres"} · <bdi>{dateLabel(oversightData.date,locale)}</bdi></strong>
      <div className={styles.followUpCounts}>
       <span>{locale==="ar"?"بانتظار الاعتماد":"Freigabe ausstehend"}: <bdi data-monitor-pending-count>{number(dailyCounts.pending,locale)}</bdi></span>
       <span>{locale==="ar"?"كشوف لم تُفتح":"Nicht geöffnete Listen"}: <bdi data-monitor-missing-count>{number(dailyCounts.missing,locale)}</bdi></span>
       {dailyCounts.unknown>0&&<span>{locale==="ar"?"فصول غير مؤكدة الحالة":"Klassen ohne bestätigten Status"}: <bdi>{number(dailyCounts.unknown,locale)}</bdi></span>}
      </div>
    </section>}
    <div className={styles.classOverviewGrid}>
    <ul className={styles.classList} aria-label={t.classes}>{visible.map(row=>{
     const dailyProof=followUpByClass.get(row.classId);const daily=dailyProof?.yearId===row.yearId?dailyProof:undefined;
     const status=daily?.attendanceFollowUp,lessonSchedule=daily?.lessonSchedule;
     const lessonLabel=lessonStatusLabel(daily,locale),statusLabel=followUpLabel(status,locale),unmarked=officialUnmarkedCount(daily);
     const datedAvailable=!!daily&&oversightCurrent;
     const differentTeacher=datedAvailable&&(daily!.teacherName??null)!==(row.teacherName??null);
     return <li key={row.classId} className={styles.classListEntry} data-preview-selected={previewRoom?.classId===row.classId?"true":undefined}>
     <button type="button" id={`monitor-class-${row.classId}`} disabled={!listIsCurrent} className={styles.classCard}
      onClick={()=>openFromClassList(row.classId)}>
       <span className={styles.classHeadline}><strong><bdi dir="ltr">{row.code}</bdi> · <bdi>{locale==="ar"?row.nameAr:row.nameDe}</bdi></strong>
        <span>{t.classView}</span></span>
       {statusLabel&&oversightData&&<span className={styles.classStatus}><span className={styles.mobileClassDetail}>{dateLabel(oversightData.date,locale)} · </span>{statusLabel}</span>}
       {!statusLabel&&<span className={styles.classStatus}>{locale==="ar"?"الحالة غير مؤكدة":"Status nicht bestätigt"}</span>}
       <span className={styles.mobileClassDetail}>{differentTeacher?(locale==="ar"?"المدرس المكلّف":"Zugeordnete Lehrkraft"):t.teacher}: <bdi>{row.teacherName??t.notAssigned}</bdi></span>
       {differentTeacher&&<span className={styles.mobileClassDetail}>{locale==="ar"?"المدرس في اليوم":"Lehrkraft am Tag"}: <bdi>{daily!.teacherName??t.notAssigned}</bdi></span>}
       <span className={styles.mobileClassDetail}>{t.students}: <bdi>{number(row.studentCount,locale)}</bdi> · {t.recentAttendance}: <bdi>{row.lastAttendanceDate?dateLabel(row.lastAttendanceDate,locale):"—"}</bdi></span>
       {unmarked!==undefined&&<span className={styles.mobileClassDetail} data-monitor-unmarked-count={unmarked}>{locale==="ar"?"غير مسجل في الكشف المعتمد":"Nicht erfasst (bestätigte Liste)"}: <bdi>{number(unmarked,locale)}</bdi></span>}
       {daily&&oversightCurrent&&oversightData&&<span className={styles.mobileClassDetail} data-lesson-schedule={lessonSchedule??"unavailable"}>{!status&&<>{dateLabel(oversightData.date,locale)} · </>}{lessonLabel}</span>}
     </button>
     <div className={styles.classRowActions}>
      {(status==="awaiting_approval"||status==="not_started")&&oversightData&&<NativeButton className={styles.classReviewAction} disabled={!listIsCurrent} onClick={()=>openFromClassList(row.classId,oversightData.date)}>{locale==="ar"?"راجع الحضور الرسمي":"Anwesenheit prüfen (Lesemodus)"}</NativeButton>}
      <NativeButton className={styles.classPreviewAction} disabled={!listIsCurrent||!oversightCurrent} aria-label={`${locale==="ar"?"معاينة":"Vorschau"} ${row.code} · ${locale==="ar"?row.nameAr:row.nameDe}`} aria-pressed={previewRoom?.classId===row.classId} aria-controls="monitor-class-preview" onClick={()=>setClassPreview({scope:dailyScope,id:row.classId})}>{locale==="ar"?"معاينة":"Vorschau"}</NativeButton>
     </div>
    </li>;})}</ul>
    <aside id="monitor-class-preview" className={styles.classPreview} aria-label={locale==="ar"?"معاينة الفصل":"Klassenvorschau"}>
     {previewRoom&&oversightCurrent&&oversightData?<><h2><bdi>{previewRoom.code} · {locale==="ar"?previewRoom.nameAr:previewRoom.nameDe}</bdi></h2>
      <p className={styles.previewStatus}>{dateLabel(oversightData.date,locale)} · {followUpLabel(previewDaily?.attendanceFollowUp,locale)??(locale==="ar"?"غير متاح للتحقق":"Nicht zur Prüfung verfügbar")}</p>
      <p data-monitor-decision>{followUpReason(previewDaily?.attendanceFollowUp,locale)}</p>
      {previewDaily&&(previewDaily.teacherName??null)!==(previewRoom.teacherName??null)?<>
       <p>{locale==="ar"?"المدرس المكلّف":"Zugeordnete Lehrkraft"}: <bdi>{previewRoom.teacherName??t.notAssigned}</bdi></p>
       <p>{locale==="ar"?"المدرس في اليوم":"Lehrkraft am Tag"}: <bdi>{previewDaily.teacherName??t.notAssigned}</bdi></p>
      </>:<p>{t.teacher}: <bdi>{previewRoom.teacherName??t.notAssigned}</bdi></p>}
      <p>{t.students}: <bdi>{number(previewRoom.studentCount,locale)}</bdi></p>
      {officialUnmarkedCount(previewDaily)!==undefined&&<p>{locale==="ar"?"غير مسجل في الكشف المعتمد":"Nicht erfasst (bestätigte Liste)"}: <bdi>{number(officialUnmarkedCount(previewDaily)!,locale)}</bdi></p>}
      <p>{lessonStatusLabel(previewDaily,locale)}</p>
      {previewRoom.lastAttendanceDate&&<p>{t.recentAttendance}: <bdi>{dateLabel(previewRoom.lastAttendanceDate,locale)}</bdi></p>}
      {oversight.value?.confirmedAt&&<p className={styles.previewConfirmed} data-monitor-confirmed-at>{locale==="ar"?"آخر قراءة مؤكدة":"Letzter bestätigter Abruf"}: <bdi>{new Intl.DateTimeFormat(locale==="ar"?"ar-EG":"de-DE",{dateStyle:"short",timeStyle:"short"}).format(new Date(oversight.value.confirmedAt))}</bdi></p>}
      {(previewDaily?.attendanceFollowUp==="awaiting_approval"||previewDaily?.attendanceFollowUp==="not_started")&&<NativeButton onClick={()=>openFromClassList(previewRoom.classId,oversightData.date)}>{locale==="ar"?"راجع الحضور الرسمي":"Anwesenheit prüfen (Lesemodus)"}</NativeButton>}
      {previewDaily?.attendanceFollowUp==="approved"&&<NativeButton onClick={()=>openFromClassList(previewRoom.classId,oversightData.date)}>{locale==="ar"?"عرض الحضور المعتمد (قراءة فقط)":"Bestätigte Anwesenheit ansehen (Lesemodus)"}</NativeButton>}
      <NativeButton onClick={()=>openFromClassList(previewRoom.classId)}>{t.classView}</NativeButton>
     </>:<p>{locale==="ar"?"اختر معاينة فصل من القائمة.":"Wählen Sie die Vorschau einer Klasse aus der Liste."}</p>}
    </aside></div></>;
   }}</TimetableRead></>}
  </>:studentId?<><div className={styles.toolbar}>
    <span ref={pupilBackFocus}>
     <NativeButton className={styles.back} onClick={()=>closeMonitorStudent(pupilIsCurrent&&pupil?pupil.student.yearId:"")}>
      <Icon name="back"/>{t.backClass}
     </NativeButton>
    </span>
    <span className={styles.readonly}>{t.readonly}</span>
   </div>
   {pupilOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:studentRead.retry}}/>:
    <TimetableRead locale={locale} result={studentRead} shape="detail" showRefresh>{profile=>
     <StudentDetails key={profile.student.studentId} locale={locale} report={profile} focusTitle={focusPupilTitle}/>}</TimetableRead>}
  </>
  :<><div className={styles.toolbar}>
    <span ref={classBackFocus} tabIndex={-1}>
     <NativeButton className={styles.back} onClick={()=>backToClassList(classIsCurrent&&classReport?classReport.classroom.yearId:yearId)}>
      <Icon name="back"/>{t.backClasses}
     </NativeButton>
    </span>
    <span className={styles.readonly}>{t.readonly}</span>
   </div>
   {classOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:classRead.retry}}/>:
    <TimetableRead locale={locale} result={classRead} shape="detail" showRefresh>{report=>
     <ClassDetails key={report.classroom.classId} locale={locale} report={report} section={section} setSection={changeMonitorSection}
      attendanceDate={attendanceDate} clearAttendanceDate={clearAttendanceDate} current={classIsCurrent}
      datedAttendance={resolveDatedAttendance(report)} refreshDatedAttendance={refreshDatedAttendance}
      pupilQuery={pupilQuery} setPupilQuery={query=>setPupilSearch({scope:classScope,query})} focusClassTitle={focusClassTitle}
      openStudent={openMonitorStudent}/>}</TimetableRead>}
  </>}
 </div>;
}
