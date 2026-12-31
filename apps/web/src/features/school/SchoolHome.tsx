"use client";

import { AsyncRegion } from "@/ui/AsyncSurface";
import { useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import {
  childSummarySchema, schoolDateSchema, teachingViewSchema, timetableTodaySchema, homeworkGradingSummary, type Locale, type ChildHomeSummary,
} from "@madrasty/contracts";
import { useAccountScope, useGuardianSelection } from "@/ui/AccountScope";
import { SchoolRefreshRevision } from "@/ui/PullToRefresh";
import { AsyncSurface, type AsyncState } from "@/ui/AsyncSurface";
import { RoleHero } from "@/ui/RoleHero";
import { SchoolLink } from "@/ui/SchoolLink";
import { ApiResponseError, requestApi } from "@/api/client";
import { GuardianChildMenu } from "./GuardianChildMenu";
import { HomeUpdates } from "../comms/HomeUpdates";
import { NotificationOnboarding } from "../comms/NotificationCenter";
import { Icon } from "@/ui/Icon";
import { AdminWork } from "./WorkQueues";
import { collectChildPages } from "./child-list";
import { minutes, TimetableRead, timetableError, useTimetableRead } from "./timetable/shared";
import {prioritizeHomeLessons,homeTeachingContext} from "./home-lesson-priority";
import {HomeGuide} from "./HomeGuide";
import {ConfirmedAt,formatMoney,formatSchoolDate} from "@/ui/RecordValues";
import {guardianDueOrder} from "./guardian-home-due-order";

const copy={
  ar:{today:"دروس اليوم",schedule:"افتح الجدول",attendance:"افتح الحضور",assignments:"تكليفاتي الحالية",
    next:"الحصة التالية",currentLesson:"الآن",chooseLesson:"اختر الحصة التي تريد فتحها.",
    noAssignment:"لا توجد تكليفات سارية اليوم.",noLessons:"لا توجد دروس مواعيدها اليوم.",profile:"افتح بيانات الطفل",
    substitute:"مدرس بديل",children:"أبنائي",teacher:"مدرس"},
  de:{today:"Unterricht heute",schedule:"Wochenplan öffnen",attendance:"Anwesenheit öffnen",assignments:"Meine aktuellen Einsätze",
    next:"Als Nächstes",currentLesson:"Jetzt",chooseLesson:"Wählen Sie die Unterrichtsstunde aus, die Sie öffnen möchten.",
    noAssignment:"Heute gibt es keine laufenden Einsätze.",noLessons:"Für heute sind keine Stunden geplant.",profile:"Kind öffnen",
    substitute:"Vertretung",children:"Kinder",teacher:"Lehrkraft"},
} as const;
const myTeaching=teachingViewSchema.array(), myChildren=childSummarySchema.array();

export function SchoolHome({locale,asOf,canPost=false}:{locale:Locale;asOf?:string;canPost?:boolean}){
  const {persona}=useAccountScope();
  return <div style={{display:"grid",gap:24,minInlineSize:0}}>
    {persona!=="admin"&&<NotificationOnboarding locale={locale}/>}
    {persona==="admin"?<AdminWork locale={locale} initialDay={asOf} canPost={canPost}/>:
      persona==="teacher"?<TeacherHome locale={locale}/>:<GuardianHome locale={locale}/>}
    <HomeGuide locale={locale}/>
  </div>;
}

function useHomeRefresh(){
  const workspaceRefresh=useContext(SchoolRefreshRevision);
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    const reload=()=>setRefresh((count)=>count+1);
    window.addEventListener("focus",reload);
    return ()=>window.removeEventListener("focus",reload);
  },[]);
  return refresh + workspaceRefresh;
}

type TeacherAssignment=ReturnType<typeof teachingViewSchema.parse>;
type TodayProjection=ReturnType<typeof timetableTodaySchema.parse>;
type TeacherAssignments={rows:TeacherAssignment[];onSchoolDayChange:()=>void;onCurrentLesson?: (value:boolean|undefined)=>void};

function teacherMayOpenAttendance(row:TeacherAssignment,day?:string){
  return row.kind==="primary"&&!row.revoked
    &&row.capabilities.some(capability=>capability==="attendance.read"||capability==="attendance.mark"||capability==="attendance.approve")
    &&(!day||row.from<=day&&day<row.untilExclusive);
}

function validateHomeToday(projected:TodayProjection){
  if((projected.date===null&&projected.slots.length>0)
    ||projected.slots.some(row=>row.date!==projected.date)
    ||new Set(projected.slots.map(row=>row.id)).size!==projected.slots.length){
    throw new ApiResponseError(400,"unavailable","error.unavailable");
  }
  return projected;
}

function readSchoolHomeClock(timezone:string,now:number){
  try{
    const parts=new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit",
      hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(now);
    const take=(type:Intl.DateTimeFormatPartTypes)=>parts.find(part=>part.type===type)?.value;
    const day=`${take("year")}-${take("month")}-${take("day")}`;
    const hour=Number(take("hour")),minute=Number(take("minute"));
    if(schoolDateSchema.safeParse(day).success&&Number.isInteger(hour)&&hour>=0&&hour<24&&Number.isInteger(minute)&&minute>=0&&minute<60)
      return {day,minutes:hour*60+minute,timezone};
  }catch{/* A malformed zone cannot define a fake next lesson. */}
  return undefined;
}

function TeacherHome({locale}:{locale:Locale}){
  const text=copy[locale],scope=useAccountScope(),base=`/${locale}/school`;
  const [dayRevision,setDayRevision]=useState(0);
  const refresh=useHomeRefresh()+dayRevision;
  const onSchoolDayChange=useCallback(()=>setDayRevision(value=>value+1),[]);
  const load=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<TeacherAssignment[]>>)=>{
    const {data}=await read(path);
    if(data.some(row=>row.revoked||row.from>=row.untilExclusive)||new Set(data.map(row=>row.id)).size!==data.length)
      throw new ApiResponseError(400,"unavailable","error.unavailable");
    return data;
  },[]);
  const assignments=useTimetableRead(scope.persona==="teacher"?"/me/teaching":null,myTeaching,refresh,load,true);
  // One authoritative aggregate, never a count inferred from a paginated grade list.
  const grading=useTimetableRead(scope.persona==="teacher"?"/academics/grading/summary":null,homeworkGradingSummary,refresh,undefined,true);
  const gradingCurrent=grading.value?.readRevision===refresh&&!grading.pending&&!grading.value?.error&&scope.persona==="teacher";
  const current=assignments.value?.readRevision===refresh&&!assignments.pending&&!assignments.value?.error&&scope.persona==="teacher";
  if(scope.persona!=="teacher")return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
  return <TeacherHomeContent locale={locale} refresh={refresh} teacherAssignments={{rows:current?assignments.value?.data??[]:[],onSchoolDayChange}} grading={grading} gradingCurrent={gradingCurrent}>
    <AsyncRegion shape="directory"><TimetableRead locale={locale} result={assignments} showRefresh>{rows=><section className="teacher-home-section">
      <h2>{text.assignments}</h2>
      {rows.length===0&&current?<AsyncSurface locale={locale} state={{kind:"empty",message:text.noAssignment}}/>:null}
      {rows.length>0?<ul className="group-list">{rows.map(row=>{
        const reviewable=teacherMayOpenAttendance(row);
        const content=<><Icon name={reviewable?"attendance":"calendar"}/>
          <span dir="auto"><bdi>{locale==="ar"?row.classNameAr:row.classNameDe}</bdi>
            <small>{row.substitute?text.substitute:text.teacher}</small></span>{current?<Icon name="chevron"/>:null}</>;
        return <li key={row.id}>{current?<SchoolLink id={`teacher-home-assignment-${row.id}`} className="group-row teacher-home-assignment"
          href={reviewable?`${base}/attendance?class=${row.classId}`:`${base}/more/timetable`}>{content}</SchoolLink>
          :<div className="group-row teacher-home-assignment" aria-disabled="true">{content}</div>}</li>;
      })}</ul>:null}
    </section>}</TimetableRead></AsyncRegion>
    <HomeUpdates locale={locale} refresh={refresh} showReadStates/>
  </TeacherHomeContent>;
}

type GuardianHomeChild=ReturnType<typeof childSummarySchema.parse>;

function TeacherHomeContent({locale,refresh,teacherAssignments,grading,gradingCurrent,children}:{locale:Locale;refresh:number;teacherAssignments:TeacherAssignments;grading:ReturnType<typeof useTimetableRead<ReturnType<typeof homeworkGradingSummary.parse>>>;gradingCurrent:boolean;children:React.ReactNode}){
  const [active,setActive]=useState<boolean|undefined>(undefined);
  const onCurrentLesson=useCallback((value:boolean|undefined)=>setActive(value),[]);
  const base=`/${locale}/school`;
  const tasks=<section key="tasks" className="teacher-home-section teacher-home-tasks" aria-labelledby="teacher-home-corrections-heading">
    <h2 id="teacher-home-corrections-heading">{locale==="ar"?"مهام التدريس":"Unterrichtsaufgaben"}</h2>
    <AsyncRegion shape="list"><TimetableRead locale={locale} result={grading} showRefresh>{summary=>{
      const n=summary.correctionsNeeded,number=new Intl.NumberFormat(locale);
      return <div className="teacher-task-list" data-teacher-correction-summary>
        <p><bdi data-teacher-corrections-needed>{number.format(n)}</bdi> {locale==="ar"?(n===1?"تسليم بانتظار التصحيح":"تسليمات تنتظر التصحيح"):n===1?"Abgabe wartet auf Korrektur":"Abgaben warten auf Korrektur"}</p>
        {n>0&&gradingCurrent&&<SchoolLink className="plain-button teacher-task-primary" href={`${base}/more/grading`}>{locale==="ar"?"صحّح الآن":"Jetzt korrigieren"}</SchoolLink>}
        {summary.missingTeachingGroups>0&&<><p>{locale==="ar"?"تكليفات تدريس اليوم بلا سجل شرح":"Heutige Einsätze ohne Unterrichtsprotokoll"}: <bdi data-teacher-missing-groups>{number.format(summary.missingTeachingGroups)}</bdi></p>
          {gradingCurrent&&<SchoolLink className="teacher-home-assignment" href={`${base}/more/timetable`}>{locale==="ar"?"مراجعة جدول التدريس":"Unterrichtsplan ansehen"}<Icon name="chevron"/></SchoolLink>}</>}
      </div>;
    }}</TimetableRead></AsyncRegion>
  </section>;
  const lessons=<TodayLessons key="lessons" locale={locale} refresh={refresh} teacherAssignments={{...teacherAssignments,onCurrentLesson}}/>;
  const prioritize=active===false&&gradingCurrent&&(grading.value?.data?.correctionsNeeded??0)>0;
  return <>{prioritize?[tasks,lessons]:[lessons,tasks]}{children}</>;
}

function selectGuardianHomeChild(rows:GuardianHomeChild[]|undefined,requested:string|undefined,confirmed:string|undefined,current:boolean){
  if(!rows)return {status:"pending"} as const;
  if(current){
    const child=requested===undefined?rows[0]:rows.find(row=>row.id===requested);
    if(child)return {status:"ready",child} as const;
    return requested!==undefined?{status:"refused"} as const:{status:"empty"} as const;
  }
  const child=confirmed&&(requested===undefined||requested===confirmed)?rows.find(row=>row.id===confirmed):undefined;
  return child?{status:"readOnly",child} as const:{status:"pending"} as const;
}

const guardianSummaryCopy={
  ar:{attendance:"الحضور",present:"حاضر",late:"متأخر",absent_unexcused:"غائب دون عذر",absent_excused:"غائب بعذر",not_recorded:"غير مسجل",cancelled:"ملغى",unavailable:"غير متاح",summaryUnavailable:"تعذر التحقق من ملخص الطفل",noHomework:"لا يوجد واجب قادم",noExam:"لا يوجد اختبار قادم",noInvoice:"لا توجد فاتورة مفتوحة ضمن صلاحياتك"},
  de:{attendance:"Anwesenheit",present:"Anwesend",late:"Verspätet",absent_unexcused:"Unentschuldigt abwesend",absent_excused:"Entschuldigt abwesend",not_recorded:"Nicht erfasst",cancelled:"Ausgefallen",unavailable:"Nicht verfügbar",summaryUnavailable:"Kinderübersicht derzeit nicht verfügbar",noHomework:"Keine kommende Hausaufgabe",noExam:"Keine kommende Prüfung",noInvoice:"Keine sichtbare offene Rechnung"},
} as const;
function guardianHomeHints(summary:ChildHomeSummary|undefined,locale:Locale){
  if(summary?.state!=="ready")return undefined;
  const t=guardianSummaryCopy[locale];
  const date=(day:string)=>formatSchoolDate(day,locale);
  return {
    attendance:t[summary.attendance.state==="recorded"?summary.attendance.status:summary.attendance.state],
    homework:summary.homework.state==="upcoming"?<><bdi>{summary.homework.title}</bdi> · <bdi>{date(summary.homework.dueDate)}</bdi></>:t.noHomework,
    exam:summary.exam.state==="upcoming"?<><bdi>{summary.exam.title}</bdi> · <bdi>{date(summary.exam.date)}{summary.exam.time?` · ${summary.exam.time}`:""}</bdi></>:t.noExam,
    fee:summary.fee.state==="no_visible_open_invoice"?t.noInvoice:<><bdi>{formatMoney(summary.fee.balanceMinor,summary.fee.currency,locale)}</bdi> · <bdi>{date(summary.fee.dueDate)}</bdi></>,
  };
}
const childNoticeLabels={
  attendance_unexcused:{ar:"إشعار حضور",de:"Anwesenheitshinweis"},attendance_corrected:{ar:"تحديث الحضور",de:"Anwesenheit aktualisiert"},arrival_confirmed:{ar:"تم تأكيد الوصول",de:"Ankunft bestätigt"},exam_scheduled:{ar:"موعد اختبار",de:"Prüfungstermin"},homework_assigned:{ar:"واجب جديد",de:"Neue Hausaufgabe"},homework_updated:{ar:"تحديث واجب",de:"Hausaufgabe aktualisiert"},result_published:{ar:"نتيجة منشورة",de:"Veröffentlichtes Ergebnis"},result_corrected:{ar:"تحديث نتيجة",de:"Ergebnis aktualisiert"}
} as const;
function GuardianHome({locale}:{locale:Locale}){
  const text=copy[locale],base=`/${locale}/school`,actor=useAccountScope();
  const hintRoot=useId();
  const baseRefresh=useHomeRefresh();
  const [reload,setReload]=useState(0);
  const refresh=baseRefresh+reload;
  const retry=useCallback(()=>setReload(value=>value+1),[]);
  const {ready,childId,rememberChild}=useGuardianSelection();
  const children=useTimetableRead(actor.persona==="guardian"?"/me/children?limit=100&home=1":null,myChildren,refresh,collectChildPages,true);
  const rows=children.value?.data;
  const error=children.value?.error;
  const denied=actor.persona!=="guardian"||error instanceof ApiResponseError&&[401,403,404].includes(error.status);
  const pending=children.pending||!!children.value&&children.value.readRevision!==refresh;
  const current=ready&&!denied&&!error&&!pending&&children.value?.readRevision===refresh&&!!rows;
  const confirmedChild=useRef<string|undefined>(undefined);
  const shown=selectGuardianHomeChild(rows,childId,confirmedChild.current,current);
  const confirmedChoice=shown.status==="ready"?shown.child.id:undefined;
  useEffect(()=>{
    if(denied||current&&!confirmedChoice){confirmedChild.current=undefined;return;}
    if(confirmedChoice){
      confirmedChild.current=confirmedChoice;
      if(childId===undefined)rememberChild(confirmedChoice);
    }
  },[childId,confirmedChoice,current,denied,rememberChild]);
  function choose(id:string){
    if(current&&rows?.some(child=>child.id===id))rememberChild(id);
  }
  const countDetail=(item:typeof rows extends (infer R)[]|undefined?R:never)=>{
    const count=current&&item.homeSummary?.state==="ready"?item.homeSummary.visibleItemCount:undefined;
    return typeof count==="number"? (locale==="ar"?"واجبات واختبارات قادمة وفواتير مفتوحة: ":"Kommende Aufgaben, Prüfungen und offene Rechnungen: ")+new Intl.NumberFormat(locale).format(count):undefined;
  };
  const childChoices=(rows??[]).map(item=>({...item,detail:countDetail(item)}));
  function visibleSelected(){
    if(shown.status==="refused")return <section className="guardian-home-recovery">
      <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>
      {current&&rows?.length?<GuardianChildMenu locale={locale} choices={childChoices} onSelect={choose}/>:null}
    </section>;
    if(shown.status==="empty")return <AsyncSurface locale={locale} state={{kind:"empty"}}/>;
    if(shown.status!=="ready"&&shown.status!=="readOnly")return null;
    const child=shown.child;
    const readOnly=shown.status==="readOnly";
    const classroom=child.currentClass&&(locale==="ar"?child.currentClass.nameAr:child.currentClass.nameDe);
    const summary=readOnly?undefined:child.homeSummary;
    const hints=guardianHomeHints(summary,locale),t=guardianSummaryCopy[locale];
    const dueOrder=guardianDueOrder(summary);
    return <>
      <RoleHero persona="guardian" title={child.displayName} detail={classroom??text.children}
        titleContent={<GuardianChildMenu locale={locale} choices={childChoices} selected={child} onSelect={choose} enabled={!readOnly}/>}
        action={{href:`${base}/children?child=${encodeURIComponent(child.id)}`,label:text.profile,disabled:readOnly}}/>
      <section className="guardian-home-day auth-card" data-guardian-home-actions data-home-summary>
        <h2>{locale==="ar"?"إجراءات سريعة":"Schnellzugriff"}</h2>
        <div aria-live="polite">
          {summary?.state==="ready"&&hints?<><p data-home-summary-part="attendance">{t.attendance} · <bdi>{formatSchoolDate(summary.schoolDate,locale)}</bdi>: <strong>{hints.attendance}</strong></p><ConfirmedAt locale={locale} value={summary.checkedAt}/></>:<p role="status">{t.summaryUnavailable}</p>}
        </div>
        <ul className="group-list">{[...([
          [locale==="ar"?"تبرير الغياب":"Abwesenheit entschuldigen",`${base}/children/${child.id}/excuse?returnChild=${child.id}&from=home`,"file",undefined],
          [locale==="ar"?"الواجبات":"Hausaufgaben",`${base}/more/homework?returnChild=${child.id}&child=${child.id}&from=home`,"file","homework"],
          [locale==="ar"?"الاختبارات":"Prüfungen",`${base}/more/exams?returnChild=${child.id}&child=${child.id}&from=home`,"calendar","exam"],
          [locale==="ar"?"الرسوم والمدفوعات":"Finanzen",`${base}/more/finance-reports?returnChild=${child.id}&student=${child.id}&from=home`,"receipt","fee"],
        ] as const)].sort((a,b)=>(a[3]===undefined?3:dueOrder.indexOf(a[3]))-(b[3]===undefined?3:dueOrder.indexOf(b[3]))).map(([label,href,icon,part])=>{
          const hint=part?hints?.[part]:undefined,hintId=`${hintRoot}-${part}`;
          const content=<><Icon name={icon as "file"|"calendar"|"receipt"}/><span className="family-row-label"><span>{label}</span>{hint&&<small data-home-summary-part={part} id={hintId}>{hint}</small>}</span>{!readOnly&&<Icon name="chevron"/>}</>;
          return <li key={href}>{readOnly?<span className="group-row" aria-disabled="true">{content}</span>:<SchoolLink href={href} className="group-row" aria-label={label} aria-describedby={hint?hintId:undefined}>{content}</SchoolLink>}</li>;
        })}</ul>
        <div className="guardian-home-secondary-summary">{summary?.state==="ready"&&typeof summary.visibleItemCount==="number"&&<p data-home-summary-part="count">{summary.visibleItemCount===0?(locale==="ar"?"لا توجد مهام مطلوبة حاليًا":"Derzeit keine Aufgaben erforderlich"):countDetail(child)}</p>}{summary?.state==="ready"&&summary.recentChildNotice&&<p data-home-summary-part="notice">{locale==="ar"?"إشعار حديث لهذا الطفل":"Aktueller Hinweis zu diesem Kind"}: <strong>{childNoticeLabels[summary.recentChildNotice.template][locale]}</strong></p>}</div>
      </section>
      <section aria-label={`${text.today} · ${child.displayName}`}>
        <TodayLessons key={child.id} locale={locale} refresh={refresh} child={child.id} guardianFresh={!readOnly} guardianOnSchoolDayChange={retry}/>
      </section>
      <HomeUpdates locale={locale} refresh={refresh} readOnly={readOnly} showReadStates/>
    </>;
  }
  const content=visibleSelected();
  const offline=typeof navigator!=="undefined"&&navigator.onLine===false;
  const state:AsyncState=denied?{kind:"forbidden"}
    :!ready?{kind:"initialLoading",shape:"home"}
    :pending?content?{kind:"refreshing",content,lastConfirmed:children.value?.confirmedAt}:{kind:"initialLoading",shape:"home"}
    :error?content&&children.value?.confirmedAt?{kind:"stale",content,lastConfirmed:children.value.confirmedAt,retry}
      :{kind:offline?"offline":"error",retry,message:offline?undefined:timetableError(locale,error)}
    :rows?{kind:"ready",content}:{kind:"initialLoading",shape:"home"};
  return <AsyncRegion shape="home"><AsyncSurface locale={locale} state={state}/></AsyncRegion>;
}

function TodayLessons({locale,refresh,child,teacherAssignments,guardianFresh=true,guardianOnSchoolDayChange}:{
  locale:Locale;refresh:number;child?:string;teacherAssignments?:TeacherAssignments;guardianFresh?:boolean;guardianOnSchoolDayChange?:()=>void;
}){
  const text=copy[locale],suffix=child?`?child=${child}`:"",scope=useAccountScope();
  const teacher=teacherAssignments!==undefined;
  const invalidActor=teacher?scope.persona!=="teacher"||!!child:scope.persona!=="guardian"||!child;
  const path=invalidActor?null:`/school/timetable?view=today${child?`&childId=${encodeURIComponent(child)}`:""}` as const;
  const load=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<TodayProjection>>)=>{
    const {data}=await read(path);
    return validateHomeToday(data);
  },[]);
  const result=useTimetableRead(path,timetableTodaySchema,refresh,load,true,guardianFresh===false);
  const zone=result.value?.data?.timezone;
  const onSchoolDayChange=teacherAssignments?.onSchoolDayChange??guardianOnSchoolDayChange;
  const verifiedDay=result.value?.data?.date;
  const [clock,setClock]=useState<ReturnType<typeof readSchoolHomeClock>>();
  const lastDayRefresh=useRef<string|undefined>(undefined);
  useEffect(()=>{
    if(!zone)return;
    const update=()=>setClock(readSchoolHomeClock(zone,Date.now()));
    update();
    const interval=window.setInterval(update,30_000);
    window.addEventListener("focus",update);
    return ()=>{window.clearInterval(interval);window.removeEventListener("focus",update);};
  },[zone]);
  useEffect(()=>{
    if(!onSchoolDayChange||guardianFresh===false||!zone||!clock||clock.timezone!==zone||!verifiedDay||clock.day===verifiedDay)return;
    const key=JSON.stringify([scope.accountId,scope.sessionId,scope.persona,zone,clock.day]);
    if(lastDayRefresh.current===key)return;
    lastDayRefresh.current=key;
    onSchoolDayChange();
  },[onSchoolDayChange,guardianFresh,zone,clock,verifiedDay,scope.accountId,scope.sessionId,scope.persona]);
  const current=guardianFresh&&!invalidActor&&result.value?.readRevision===refresh&&!result.pending&&!result.value?.error;
  const onCurrentLesson=teacherAssignments?.onCurrentLesson;
  useEffect(()=>{
    const today=result.value?.data;
    onCurrentLesson?.(current&&today?.date&&clock?.day===today.date&&clock.timezone===today.timezone?today.slots.some(row=>row.teaching&&row.start<=clock.minutes&&clock.minutes<row.end):undefined);
  },[onCurrentLesson,current,result.value?.data,clock]);
  if(invalidActor)return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
  return <AsyncRegion shape="calendar"><TimetableRead locale={locale} result={result} showRefresh={teacher||!!child}>{week=>{
    const day=week.date;
    if(!day||!week.timezone)return <p>{locale==="ar"?"سيظهر الجدول بعد أن تكمل إدارة المدرسة الإعدادات.":"Der Stundenplan erscheint nach der Schuleinrichtung."}</p>;
    const lessons=week.slots.filter((row)=>row.date===day&&row.teaching).sort((a,b)=>a.start-b.start);
    const activeLessonChoice=teacher&&clock&&clock.timezone===week.timezone&&clock.day===day?prioritizeHomeLessons(lessons,clock.minutes):undefined;
    const next=activeLessonChoice?.lessons.length===1?activeLessonChoice.lessons[0]:undefined;
    const mayOpenAttendance=(classId:string)=>teacherAssignments?.rows.some(row=>row.classId===classId&&teacherMayOpenAttendance(row,day))===true;
    const attendanceRoute=next&&mayOpenAttendance(next.classId);
    const followUp=(row:typeof lessons[number])=>{
      if(!current||activeLessonChoice?.kind!=="current"||!activeLessonChoice.lessons.some(lesson=>lesson.id===row.id))return undefined;
      const target=homeTeachingContext(row,teacherAssignments?.rows??[],day);
      if(!target)return undefined;
      const query=new URLSearchParams({offering:target.offeringId,class:target.classId,assignment:target.assignmentId,date:target.date,from:"home"});
      return `/${locale}/school/more/academics?${query}`;
    };
    const followUpLabel=locale==="ar"?"متابعة إنهاء الحصة":"Unterricht nachbereiten";
    const schoolDate=new Intl.DateTimeFormat(locale,{dateStyle:"long",timeZone:"UTC"}).format(new Date(day+"T12:00:00Z"));
    const scheduleHref=`/${locale}/school/more/timetable${suffix}`;
    return <>
      {next?<RoleHero persona="teacher" title={activeLessonChoice?.kind==="current"?text.currentLesson:text.next}
        detail={`⁦${minutes(next.start)} – ${minutes(next.end)}⁩ · ${locale==="ar"?next.classNameAr:next.classNameDe} · ${locale==="ar"?next.subjectNameAr:next.subjectNameDe}`}
        action={attendanceRoute?{href:`/${locale}/school/attendance?class=${next.classId}&date=${day}`,label:text.attendance,disabled:!current}
          :{href:scheduleHref,label:text.schedule,disabled:!current}}/>:null}
      {next&&followUp(next)&&<SchoolLink className="plain-button native-button" href={followUp(next)!} data-home-lesson-follow-up={next.id}>{followUpLabel}</SchoolLink>}
      <section className={child?"auth-card guardian-home-day":"teacher-home-section"}>
        <h2>{text.today}</h2>
        {activeLessonChoice&&activeLessonChoice.lessons.length>1&&<p role="status">{text.chooseLesson}</p>}
        {teacher||child?<time className="home-lesson-date" dateTime={day}>{schoolDate}</time>:null}
        {teacher&&lessons.length>0&&current&&clock?.day===day&&clock.timezone===week.timezone&&<p data-teacher-lesson-count={lessons.length}>{locale==="ar"?"الحصص المجدولة":"Geplante Unterrichtsstunden"}: <bdi>{new Intl.NumberFormat(locale).format(lessons.length)}</bdi></p>}
        {lessons.length?<ul className="group-list">{lessons.map(row=>{
          if(child)return <li className="timetable-session" key={row.id}>
            <bdi dir="ltr">{minutes(row.start)} – {minutes(row.end)}</bdi>
            <bdi>{locale==="ar"?row.subjectNameAr:row.subjectNameDe}</bdi>
            <small><bdi>{[row.teacherName,locale==="ar"?row.roomNameAr:row.roomNameDe].filter(Boolean).join(" · ")}</bdi></small>
            {row.substitute&&<small>{text.substitute}</small>}
          </li>;
          const selected=activeLessonChoice?.lessons.some(lesson=>lesson.id===row.id);
          const knownClock=current&&clock?.day===day&&clock.timezone===week.timezone?clock:undefined;
          // Ending a time window is not evidence that the lesson was documented,
          // attendance approved, or assignments completed.
          const phase=selected&&knownClock?activeLessonChoice?.kind==="current"?text.currentLesson:text.next:
            knownClock&&row.end<=knownClock.minutes?(locale==="ar"?"انتهى الوقت المحدد":"Zeitfenster beendet"):
            knownClock&&row.start>knownClock.minutes?(locale==="ar"?"لاحقًا اليوم":"Später heute"):undefined;

          const content=<><span className="teacher-home-lesson-text"><bdi dir="ltr" className="confirmed-number">{minutes(row.start)} – {minutes(row.end)}</bdi>
            <span><bdi>{locale==="ar"?row.subjectNameAr:row.subjectNameDe}</bdi>
              <small><bdi>{[locale==="ar"?row.classNameAr:row.classNameDe,locale==="ar"?row.roomNameAr:row.roomNameDe,row.roomCode].filter(Boolean).join(" · ")}</bdi></small>
              {phase&&<small data-home-lesson-phase>{phase}</small>}
              {row.substitute?<small>{text.substitute}</small>:null}
            </span></span>{current&&<Icon name="chevron"/>}</>;
          return <li key={row.id}>
            {current?<SchoolLink className="teacher-home-lesson group-row" href={mayOpenAttendance(row.classId)?`/${locale}/school/attendance?class=${row.classId}&date=${day}`:scheduleHref}>{content}</SchoolLink>
              :<div className="teacher-home-lesson" aria-disabled="true">{content}</div>}
            {!next&&followUp(row)&&<SchoolLink className="plain-button native-button" href={followUp(row)!} data-home-lesson-follow-up={row.id}>{followUpLabel}</SchoolLink>}
          </li>;
        })}</ul>:current?(teacher?<p role="status">{text.noLessons}</p>:<AsyncSurface locale={locale} state={{kind:"empty",message:text.noLessons}}/>):null}
        {current?<SchoolLink className="plain-button" href={scheduleHref}>{text.schedule}</SchoolLink>
          :<span className="plain-button" aria-disabled="true">{text.schedule}</span>}
      </section></>;
  }}</TimetableRead></AsyncRegion>;
}
