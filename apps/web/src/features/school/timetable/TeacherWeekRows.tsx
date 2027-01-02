"use client";
import type {Locale,TimetableWeek} from "@madrasty/contracts";
import Link from "next/link";
import {minutes,timetableWords} from "./shared";
import {parentWeekGroups} from "./parent-week";
import {AsyncSurface} from "@/ui/AsyncSurface";
import css from "./Timetable.module.css";

// A weekly projection is scoped to the current signed teacher. An occurrence
// entry may open only while that same read is current; canceled rows are history,
// never attendance actions. The Unterricht workspace revalidates the dated slot.
export function TeacherWeekRows({locale,week,current}:{locale:Locale;week:TimetableWeek;current:boolean}){
 const text=timetableWords[locale],groups=parentWeekGroups(week);
 const label=new Intl.DateTimeFormat(locale==="de"?"de-DE":"ar-EG",{weekday:"long",day:"numeric",month:"short",timeZone:"UTC"});
 return <section className={css.compactWeek} aria-label={text.title} data-teacher-week-rows>
  {groups.length===0?<AsyncSurface locale={locale} state={{kind:"empty",message:text.noLessons}}/>:
   <div className={css.dayGroups} data-full-week="true">{groups.map(({date,slots})=><article className={css.day} key={date} data-week-date={date}>
    <div className={css.dayHead}><h3><time dateTime={date}>{label.format(new Date(date+"T12:00:00Z"))}</time></h3></div>
    <div className={css.dayBody}>{slots.map(slot=>{
     const content=<><time dir="ltr"><strong>{minutes(slot.start)}</strong><br/>{minutes(slot.end)}</time><div className={css.lessonDetails}>
       <strong><bdi>{locale==="ar"?slot.subjectNameAr:slot.subjectNameDe}</bdi></strong>
       <small><bdi>{[locale==="ar"?slot.classNameAr:slot.classNameDe,(locale==="ar"?slot.roomNameAr:slot.roomNameDe)||slot.roomCode].filter(Boolean).join(" · ")}</bdi></small>
       {slot.substitute&&<span className={css.badge}>{text.substitute}</span>}{!slot.teaching&&<span className={css.badge}>{text.canceled}</span>}
      </div></>;
     const key=slot.id+":"+slot.date;
     return current&&slot.teaching?<Link key={key} className={`${css.lesson} ${css.teacherLesson}`} data-calendar-event-kind="lesson" data-occurrence-id={slot.id} href={`/${locale}/school/more/unterricht?slot=${encodeURIComponent(slot.id)}&date=${encodeURIComponent(slot.date)}&from=timetable`}>
       {content}<span aria-hidden="true" className={css.teacherLessonArrow}>{locale==="ar"?"‹":"›"}</span></Link>:
      <div key={key} className={css.lesson} data-calendar-event-kind="lesson" data-occurrence-id={slot.id}>{content}</div>;
    })}</div></article>)}</div>}
 </section>;
}
