"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  childSummarySchema, teachingViewSchema, timetableWeekSchema, workQueuesSchema, type Locale, type TimetableWeek,
} from "@madrasty/contracts";
import { useAccountScope, useGuardianSelection } from "@/ui/AccountScope";
import { AsyncSurface } from "@/ui/AsyncSurface";
import { RoleHero } from "@/ui/RoleHero";
import { GuardianChildMenu } from "./GuardianChildMenu";
import { HomeUpdates } from "../comms/HomeUpdates";
import { NotificationOnboarding } from "../comms/NotificationCenter";
import { Icon } from "@/ui/Icon";
import { AdminWork } from "./WorkQueues";
import { minutes, TimetableRead, useTimetableRead } from "./timetable/shared";

const copy={
  ar:{today:"دروس اليوم",schedule:"افتح الجدول",attendance:"افتح الحضور",assignments:"تكليفاتي الحالية",
    next:"الحصة التالية",
    noAssignment:"ما فيش تكليفات سارية اليوم.",noLessons:"ما فيش دروس مواعيدها النهارده.",profile:"افتح بيانات الطفل",
    substitute:"مدرس بديل",children:"أبنائي",teacher:"مدرس"},
  de:{today:"Unterricht heute",schedule:"Wochenplan öffnen",attendance:"Anwesenheit öffnen",assignments:"Meine aktuellen Einsätze",
    next:"Nächste Unterrichtsstunde",
    noAssignment:"Heute gibt es keine laufenden Einsätze.",noLessons:"Für heute sind keine Stunden geplant.",profile:"Kind öffnen",
    substitute:"Vertretung",children:"Kinder",teacher:"Lehrkraft"},
} as const;
const myTeaching=teachingViewSchema.array(), myChildren=childSummarySchema.array();

export function SchoolHome({locale,asOf,showTeacherTools=false}:{locale:Locale;asOf?:string;showTeacherTools?:boolean}){
  const {persona}=useAccountScope();
  return <><NotificationOnboarding locale={locale}/>{persona==="admin"?<AdminWork locale={locale} initialDay={asOf}/>:
    persona==="teacher"?<TeacherHome locale={locale} showTeacherTools={showTeacherTools}/>:<GuardianHome locale={locale}/>}</>;
}

function useHomeRefresh(){
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    const reload=()=>setRefresh((count)=>count+1);
    window.addEventListener("focus",reload);
    return ()=>window.removeEventListener("focus",reload);
  },[]);
  return refresh;
}

function TeacherHome({locale,showTeacherTools}:{locale:Locale;showTeacherTools:boolean}){
  const text=copy[locale], refresh=useHomeRefresh(), base=`/${locale}/school`;
  const assignments=useTimetableRead("/me/teaching",myTeaching,refresh);

  return <>
    {showTeacherTools&&<Link className="plain-button" href={base+"/more"}>{locale==="ar"?"أدوات المعلم":"Lehrkraft-Werkzeuge"}</Link>}
    <TodayLessons locale={locale} refresh={refresh} attendanceClasses={assignments.value?.data
      ?.filter(item=>item.kind==="primary").map(item=>item.classId) ?? []} />
    <TimetableRead locale={locale} result={assignments}>{(rows)=><section className="auth-card teacher-home-section">
      <h2>{text.assignments}</h2>
      {rows.length===0&&<p>{text.noAssignment}</p>}
      <ul className="group-list">{rows.map((row)=><li key={row.id}>
        <Link className="group-row teacher-home-assignment" href={row.kind==="primary"?`${base}/attendance?class=${row.classId}`:`${base}/more/timetable`}>
          <Icon name={row.kind === "primary" ? "attendance" : "calendar"} />
          <span><bdi>{locale==="ar"?row.classNameAr:row.classNameDe}</bdi>
            <small>{row.substitute?text.substitute:text.teacher}</small></span>
          <Icon name="chevron" />
        </Link>
      </li>)}</ul>
    </section>}</TimetableRead>
    <HomeUpdates locale={locale} refresh={refresh}/>
  </>;
}

function GuardianHome({locale}:{locale:Locale}){
  const text=copy[locale],refresh=useHomeRefresh(),base=`/${locale}/school`;
  const { ready, childId, rememberChild } = useGuardianSelection();
  const children=useTimetableRead("/me/children?limit=100",myChildren,refresh);
  const authorized = children.value?.error ? undefined : children.value?.data;
  const selected = authorized?.find(row => row.id === childId) ?? authorized?.[0];
  useEffect(() => {
    if (ready && authorized && childId !== selected?.id) rememberChild(selected?.id);
  }, [ready, authorized, childId, selected?.id, rememberChild]);
  if (!ready) return <AsyncSurface locale={locale} state={{kind:"initialLoading"}}/>;
  return <TimetableRead locale={locale} result={children}>{(rows)=>{
    const child=rows.find(row=>row.id===childId)??rows[0];
    if(!child)return <AsyncSurface locale={locale} state={{kind:"empty"}}/>;
    const classroom=child.currentClass&&(locale==="ar"?child.currentClass.nameAr:child.currentClass.nameDe);
    return <>
      <RoleHero persona="guardian" title={child.displayName} detail={classroom??text.children}
        titleContent={<GuardianChildMenu locale={locale} choices={rows} selected={child} onSelect={rememberChild}/>}
        action={{href:`${base}/children?child=${child.id}`,label:text.profile}} />
      <HomeUpdates locale={locale} refresh={refresh}/>
      <section aria-label={`${text.today} · ${child.displayName}`}>
        <TodayLessons key={child.id} locale={locale} refresh={refresh} child={child.id}/>
      </section>
    </>;
  }}</TimetableRead>;
}

function TodayLessons({locale,refresh,child,attendanceClasses}:{locale:Locale;refresh:number;child?:string;attendanceClasses?:string[]}){
  const date=useTimetableRead("/school/work-queues",workQueuesSchema,refresh);
  const today=date.value?.data?.today;
  return <TimetableRead locale={locale} result={date}>{()=>{
    if(!today)return <p>{locale==="ar"?"هيظهر الجدول بعد ما إدارة المدرسة تكمّل الإعدادات.":"Der Stundenplan erscheint nach der Schuleinrichtung."}</p>;
    return <DaySchedule locale={locale} day={today} child={child} refresh={refresh} attendanceClasses={attendanceClasses}/>;
  }}</TimetableRead>;
}

function DaySchedule({locale,day,child,refresh,attendanceClasses}:{locale:Locale;day:string;child?:string;refresh:number;attendanceClasses?:string[]}){
  const text=copy[locale], suffix=child?`?child=${child}`:"";
  const result=useTimetableRead(`/school/timetable?weekOf=${day}${child?`&childId=${child}`:""}`,timetableWeekSchema,refresh);
  return <TimetableRead locale={locale} result={result}>{(week:TimetableWeek)=>{
    const lessons=week.slots.filter((row)=>row.date===day&&row.teaching).sort((a,b)=>a.start-b.start);
    const time = new Intl.DateTimeFormat("en-GB",{timeZone:week.timezone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date());
    const [hours, minute] = time.split(":").map(Number);
    const next = attendanceClasses && lessons.find(row => row.start >= hours * 60 + minute);
    return <>
    {next && <RoleHero persona="teacher" title={text.next}
      detail={`${minutes(next.start)} · ${locale==="ar"?next.classNameAr:next.classNameDe} · ${locale==="ar"?next.subjectNameAr:next.subjectNameDe}`}
      action={attendanceClasses?.includes(next.classId)
        ? {href:`/${locale}/school/attendance?class=${next.classId}&date=${day}`,label:text.attendance}
        : {href:`/${locale}/school/more/timetable`,label:text.schedule}} />}
    <section className={child ? "auth-card guardian-home-day" : "auth-card teacher-home-section"}>
      <h2>{text.today}</h2>
      {lessons.length ? <ul className="group-list">{lessons.map((row)=><li className="timetable-session" key={row.id}>
        <bdi dir="ltr">{minutes(row.start)} – {minutes(row.end)}</bdi>
        <bdi>{locale==="ar"?row.subjectNameAr:row.subjectNameDe}</bdi>
        <small><bdi>{child?[row.teacherName,locale==="ar"?row.roomNameAr:row.roomNameDe].filter(Boolean).join(" · "):`${row.classCode} · ${row.roomCode}`}</bdi></small>
        {row.substitute&&<small>{text.substitute}</small>}
      </li>)}</ul> : <p>{text.noLessons}</p>}
      <Link className="plain-button" href={`/${locale}/school/more/timetable${suffix}`}>{text.schedule}</Link>
    </section></>;
  }}</TimetableRead>;
}
