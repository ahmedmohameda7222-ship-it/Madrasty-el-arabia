"use client";
import type {Locale,TimetableWeek} from "@madrasty/contracts";
import {minutes,timetableWords} from "./shared";
import {parentWeekGroups} from "./parent-week";
import {AsyncSurface} from "@/ui/AsyncSurface";
import css from "./Timetable.module.css";

export function ParentWeekRows({locale,week}:{locale:Locale;week:TimetableWeek}){
  const text=timetableWords[locale],groups=parentWeekGroups(week);
  const label=new Intl.DateTimeFormat(locale==="de"?"de-DE":"ar-EG",{weekday:"long",day:"numeric",month:"short",timeZone:"UTC"});
  return <section className={css.compactWeek} aria-label={text.title} data-guardian-week-rows>
    {groups.length===0?<AsyncSurface locale={locale} state={{kind:"empty",message:text.noLessons}}/>:
      <div className={css.dayGroups} data-full-week="true">
        {groups.map(({date,slots})=><article className={css.day} key={date} data-week-date={date}>
          <div className={css.dayHead}><h3><time dateTime={date}>{label.format(new Date(date+"T12:00:00Z"))}</time></h3></div>
          <div className={css.dayBody}>{slots.map(slot=><div className={css.lesson} key={slot.id+":"+slot.date} data-calendar-event-kind="lesson">
            <time dir="ltr"><strong>{minutes(slot.start)}</strong><br/>{minutes(slot.end)}</time>
            <div className={css.lessonDetails}>
              <strong><bdi>{locale==="ar"?slot.subjectNameAr:slot.subjectNameDe}</bdi></strong>
              <small><bdi>{[slot.teacherName,(locale==="ar"?slot.roomNameAr:slot.roomNameDe)||slot.roomCode].filter(Boolean).join(" · ")}</bdi></small>
              {slot.substitute&&<span className={css.badge}>{text.substitute}</span>}
              {!slot.teaching&&<span className={css.badge}>{text.canceled}</span>}
            </div>
          </div>)}</div>
        </article>)}
      </div>}
  </section>;
}
