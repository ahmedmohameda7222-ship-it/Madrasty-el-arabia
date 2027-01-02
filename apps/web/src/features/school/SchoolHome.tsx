"use client";

import { AsyncRegion } from "@/ui/AsyncSurface";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  childSummarySchema, schoolDateSchema, timetableTodaySchema, homeworkGradingSummary, type Locale,
} from "@madrasty/contracts";
import { useAccountScope, useGuardianSelection } from "@/ui/AccountScope";
import { SchoolRefreshRevision } from "@/ui/PullToRefresh";
import { AsyncSurface, type AsyncState } from "@/ui/AsyncSurface";
import {useLessonDay} from "@/features/attendance/LessonAttendance";
import { RoleHero } from "@/ui/RoleHero";
import { SchoolLink } from "@/ui/SchoolLink";
import { ApiResponseError, requestApi } from "@/api/client";
import { GuardianChildMenu } from "./GuardianChildMenu";
import { HomeUpdates } from "../comms/HomeUpdates";
import { NotificationOnboarding } from "../comms/NotificationCenter";
import { Icon } from "@/ui/Icon";
import { AdminWork, type AdminHomeAccess } from "./WorkQueues";
import { collectChildPages } from "./child-list";
import { minutes, TimetableRead, timetableError, useTimetableRead } from "./timetable/shared";
import {prioritizeHomeLessons,homeTeachingContext,teacherHomeTaskRows,teacherHomeAttendanceHref} from "./home-lesson-priority";
import {HomeGuide} from "./HomeGuide";

const copy={
  ar:{today:"دروس اليوم",schedule:"افتح الجدول",attendance:"افتح الحضور",assignments:"تكليفاتي الحالية",
    next:"الحصة التالية",currentLesson:"الآن",chooseLesson:"اختر الحصة التي تريد فتحها.",
    noAssignment:"لا توجد تكليفات سارية اليوم.",noLessons:"لا توجد دروس مواعيدها اليوم.",
    substitute:"مدرس بديل",teacher:"مدرس"},
  de:{today:"Unterricht heute",schedule:"Wochenplan öffnen",attendance:"Anwesenheit öffnen",assignments:"Meine aktuellen Einsätze",
    next:"Als Nächstes",currentLesson:"Jetzt",chooseLesson:"Wählen Sie die Unterrichtsstunde aus, die Sie öffnen möchten.",
    noAssignment:"Heute gibt es keine laufenden Einsätze.",noLessons:"Für heute sind keine Stunden geplant.",
    substitute:"Vertretung",teacher:"Lehrkraft"},
} as const;
const myChildren=childSummarySchema.array();

export function SchoolHome({locale,asOf,adminAccess}:{locale:Locale;asOf?:string;adminAccess?:AdminHomeAccess}){
  const {persona}=useAccountScope();
  return <div data-parent-home={persona==="guardian"||undefined} style={{display:"grid",gap:persona==="guardian"?16:24,minInlineSize:0}}>
    {persona!=="admin"&&<NotificationOnboarding locale={locale}/>}
    {persona==="admin"?<AdminWork locale={locale} initialDay={asOf} adminAccess={adminAccess}/>:
      persona==="teacher"?<TeacherHome locale={locale}/>:<GuardianHome locale={locale}/>}
    {persona==="teacher"&&<HomeGuide locale={locale}/>}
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

type TodayProjection=ReturnType<typeof timetableTodaySchema.parse>;
type TeacherHomeOptions={onSchoolDayChange:()=>void};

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
  const scope=useAccountScope(),base=`/${locale}/school`;
  const [dayRevision,setDayRevision]=useState(0);
  const refresh=useHomeRefresh()+dayRevision;
  const onSchoolDayChange=useCallback(()=>setDayRevision(value=>value+1),[]);
  const grading=useTimetableRead(scope.persona==="teacher"?"/academics/grading/summary":null,homeworkGradingSummary,refresh,undefined,true);
  const gradingCurrent=grading.value?.readRevision===refresh&&!grading.pending&&!grading.value?.error&&scope.persona==="teacher";
  const tasks=teacherHomeTaskRows(grading.value?.data,gradingCurrent);
  const number=new Intl.NumberFormat(locale);
  if(scope.persona!=="teacher")return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
  return <>
    <TodayLessons locale={locale} refresh={refresh} teacherOptions={{onSchoolDayChange}}/>
    {tasks.length>0&&<section className="teacher-home-section teacher-open-tasks" aria-labelledby="teacher-open-tasks-heading"><h2 id="teacher-open-tasks-heading">{locale==="ar"?"المهام المفتوحة":"Offene Aufgaben"}</h2><ul className="group-list">
      {tasks.map(task=><li key={task.kind}><SchoolLink className="group-row teacher-task-row" href={`${base}/more/${task.kind==="correction"?"homework?mode=corrections":task.kind==="missing-occurrence"?"unterricht":"timetable"}`}><span>{task.kind==="correction"?(locale==="ar"?"تسليمات تنتظر التصحيح":"Abgaben warten auf Korrektur"):(task.kind==="missing-occurrence"?(locale==="ar"?"حصص اليوم التي لم تُوثّق بعد":"Heute noch nicht dokumentierte Unterrichtsstunden"):(locale==="ar"?"تكليفات تدريس اليوم بلا سجل شرح":"Heutige Einsätze ohne Unterrichtsprotokoll"))}</span><bdi data-teacher-corrections-needed={task.kind==="correction"?"":undefined} data-teacher-missing-groups={task.kind==="missing-log"?"":undefined} data-teacher-missing-occurrences={task.kind==="missing-occurrence"?"":undefined}>{number.format(task.count)}</bdi><Icon name="chevron"/></SchoolLink></li>)}
    </ul></section>}
    {!gradingCurrent&&!grading.pending&&grading.value?.error&&<AsyncRegion shape="list"><TimetableRead locale={locale} result={grading} showRefresh>{()=>null}</TimetableRead></AsyncRegion>}
    <HomeUpdates locale={locale} refresh={refresh} showReadStates publicationOnly/>
  </>;
}

type GuardianHomeChild=ReturnType<typeof childSummarySchema.parse>;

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

function GuardianHome({locale}:{locale:Locale}){
  const text=copy[locale],actor=useAccountScope();
  const baseRefresh=useHomeRefresh();
  const [reload,setReload]=useState(0);
  const refresh=baseRefresh+reload;
  const retry=useCallback(()=>setReload(value=>value+1),[]);
  const {ready,childId,rememberChild}=useGuardianSelection();
  const children=useTimetableRead(actor.persona==="guardian"?"/me/children?limit=100":null,myChildren,refresh,collectChildPages,true);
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
  const className=(item:GuardianHomeChild)=>item.currentClass?(locale==="ar"?item.currentClass.nameAr:item.currentClass.nameDe):undefined;
  const childChoices=(rows??[]).map(item=>({id:item.id,displayName:item.displayName,detail:className(item)}));
  function visibleSelected(){
    if(shown.status==="refused")return <section className="guardian-home-recovery">
      <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>
      {current&&rows?.length?<GuardianChildMenu locale={locale} choices={childChoices} onSelect={choose} homePresentation/>:null}
    </section>;
    if(shown.status==="empty")return <AsyncSurface locale={locale} state={{kind:"empty"}}/>;
    if(shown.status!=="ready"&&shown.status!=="readOnly")return null;
    const child=shown.child;
    const readOnly=shown.status==="readOnly";
    const selectedChoice={id:child.id,displayName:child.displayName,detail:className(child)};
    return <>
      <RoleHero persona="guardian" title={child.displayName} detail="" compactHome
        titleContent={<GuardianChildMenu locale={locale} choices={childChoices} selected={selectedChoice} onSelect={choose} enabled={!readOnly} homePresentation/>}/>
      <section aria-label={`${text.today} · ${child.displayName}`}>
        <TodayLessons key={child.id} locale={locale} refresh={refresh} child={child.id} guardianFresh={!readOnly} guardianOnSchoolDayChange={retry}/>
      </section>
      <HomeUpdates key={child.id} childId={child.id} locale={locale} refresh={refresh} readOnly={readOnly} showReadStates presentation="parent-home"/>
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

function TodayLessons({locale,refresh,child,teacherOptions,guardianFresh=true,guardianOnSchoolDayChange}:{
  locale:Locale;refresh:number;child?:string;teacherOptions?:TeacherHomeOptions;guardianFresh?:boolean;guardianOnSchoolDayChange?:()=>void;
}){
  const text=copy[locale],suffix=child?`?child=${child}`:"",scope=useAccountScope();
  const teacher=teacherOptions!==undefined;
  const invalidActor=teacher?scope.persona!=="teacher"||!!child:scope.persona!=="guardian"||!child;
  const path=invalidActor?null:`/school/timetable?view=today${child?`&childId=${encodeURIComponent(child)}`:""}` as const;
  const load=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<TodayProjection>>)=>{
    const {data}=await read(path);
    return validateHomeToday(data);
  },[]);
  const result=useTimetableRead(path,timetableTodaySchema,refresh,load,true,guardianFresh===false);
  const zone=result.value?.data?.timezone;
  const onSchoolDayChange=teacherOptions?.onSchoolDayChange??guardianOnSchoolDayChange;
  const verifiedDay=result.value?.data?.date;
  const lessonDay=useLessonDay(verifiedDay??undefined,teacher&&!invalidActor&&!!verifiedDay,refresh);
  const lessonMode=lessonDay.value?.data&&!lessonDay.pending&&!lessonDay.value.error&&lessonDay.value.readRevision===refresh?lessonDay.value.data:undefined;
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
  if(invalidActor)return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
  return <AsyncRegion shape="calendar"><TimetableRead locale={locale} result={result} showRefresh={teacher||!!child}>{week=>{
    const day=week.date;
    if(!day||!week.timezone)return <p>{locale==="ar"?"سيظهر الجدول بعد أن تكمل إدارة المدرسة الإعدادات.":"Der Stundenplan erscheint nach der Schuleinrichtung."}</p>;
    const lessons=week.slots.filter((row)=>row.date===day&&row.teaching).sort((a,b)=>a.start-b.start||a.end-b.end||a.id.localeCompare(b.id));
    const activeLessonChoice=teacher&&clock&&clock.timezone===week.timezone&&clock.day===day?prioritizeHomeLessons(lessons,clock.minutes):undefined;
    const knownClock=current&&clock?.day===day&&clock.timezone===week.timezone?clock:undefined;
    const actionCurrent=current&&!!knownClock;
    const attendanceFor=(slot:typeof lessons[number])=>teacherHomeAttendanceHref(locale,slot,lessonMode,actionCurrent);
    const followUp=(row:typeof lessons[number])=>{
      if(!actionCurrent)return undefined;
      const target=homeTeachingContext(row,day);
      if(!target)return undefined;
      const query=new URLSearchParams({slot:row.id,date:target.date,from:"home"});
      return `/${locale}/school/more/unterricht?${query}`;
    };
    const schoolDate=new Intl.DateTimeFormat(locale,{dateStyle:"long",timeZone:"UTC"}).format(new Date(day+"T12:00:00Z"));
    const scheduleHref=`/${locale}/school/more/timetable${suffix}`;
    return <>
      <section className={child?"auth-card guardian-home-day":"teacher-home-section"}>
        <h2>{text.today}</h2>
        {activeLessonChoice&&activeLessonChoice.lessons.length>1&&<p role="status">{text.chooseLesson}</p>}
        {teacher||child?<time className="home-lesson-date" dateTime={day}>{schoolDate}</time>:null}
        {lessons.length?<ul className="group-list">{lessons.map(row=>{
          if(child)return <li className="timetable-session" key={row.id}>
            <bdi dir="ltr">{minutes(row.start)} – {minutes(row.end)}</bdi>
            <bdi>{locale==="ar"?row.subjectNameAr:row.subjectNameDe}</bdi>
            <small><bdi>{[row.teacherName,locale==="ar"?row.roomNameAr:row.roomNameDe].filter(Boolean).join(" · ")}</bdi></small>
            {row.substitute&&<small>{text.substitute}</small>}
          </li>;
          const selected=activeLessonChoice?.lessons.some(lesson=>lesson.id===row.id);
          // Ending a time window is not evidence that the lesson was documented,
          // attendance approved, or assignments completed.
          const phase=selected&&knownClock?activeLessonChoice?.kind==="current"?text.currentLesson:text.next:
            knownClock&&row.end<=knownClock.minutes?(locale==="ar"?"انتهى الوقت المحدد":"Zeitfenster beendet"):
            knownClock&&row.start>knownClock.minutes?(locale==="ar"?"لاحقًا اليوم":"Später heute"):undefined;

          const attendance=attendanceFor(row),teaching=followUp(row);
          return <li key={row.id} className="teacher-home-lesson teacher-occurrence" data-teacher-lesson-id={row.id}>
            <div className="teacher-occurrence-heading"><bdi dir="ltr" className="confirmed-number">{minutes(row.start)} – {minutes(row.end)}</bdi>{phase&&<small data-home-lesson-phase>{phase}</small>}</div>
            <div className="teacher-occurrence-description"><strong><bdi>{locale==="ar"?row.subjectNameAr:row.subjectNameDe}</bdi></strong><span><bdi>{locale==="ar"?row.classNameAr:row.classNameDe}</bdi>{row.substitute&&<> · {text.substitute}</>}</span></div>
            {(attendance||teaching)&&<div className="teacher-occurrence-actions">
              {attendance&&<SchoolLink className="plain-button native-button" href={attendance} data-home-lesson-attendance={row.id}>{locale==="ar"?"الحضور":"Anwesenheit"}</SchoolLink>}
              {teaching&&<SchoolLink className="plain-button native-button" href={teaching} data-home-lesson-follow-up={row.id}>{locale==="ar"?"الدرس":"Unterricht"}</SchoolLink>}
            </div>}
          </li>;
        })}</ul>:current?(teacher?<p role="status">{text.noLessons}</p>:<AsyncSurface locale={locale} state={{kind:"empty",message:text.noLessons}}/>):null}
        {current?<SchoolLink className="plain-button" href={scheduleHref}>{text.schedule}</SchoolLink>
          :<span className="plain-button" aria-disabled="true">{text.schedule}</span>}
      </section></>;
  }}</TimetableRead></AsyncRegion>;
}
