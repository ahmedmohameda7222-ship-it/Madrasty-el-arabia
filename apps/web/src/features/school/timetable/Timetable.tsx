"use client";

import { useEffect, useState } from "react";
import {
  childSummarySchema, schoolClassSchema, timetableSlot, timetableWeekSchema, yearSchema,
  type Locale, type TimetableSlot, type TimetableWeek,
} from "@madrasty/contracts";
import { useAccountScope } from "@/ui/AccountScope";
import { useAuthorizedGuardianChild } from "@/features/school/useAuthorizedGuardianChild";
import { GuardianChildMenu } from "@/features/school/GuardianChildMenu";
import { AsyncSurface } from "@/ui/AsyncSurface";
import { TimetableEditor } from "./TimetableEditor";
import { minutes, timetableWords, TimetableRead, useTimetableRead } from "./shared";
import css from "./Timetable.module.css";

const children=childSummarySchema.array();
const classes=schoolClassSchema.array();
const years=yearSchema.array();

function offsetDay(date:string,days:number) {
  const stamp=new Date(date+"T12:00:00Z");
  stamp.setUTCDate(stamp.getUTCDate()+days);
  return stamp.toISOString().slice(0,10);
}
function dayLabel(date:string,locale:Locale) {
  return new Intl.DateTimeFormat(locale==="de"?"de-DE":"ar-EG",{
    weekday:"long",day:"numeric",month:"short",timeZone:"UTC",
  }).format(new Date(date+"T12:00:00Z"));
}

export function Timetable({locale,child,initialClass,initialYear}:{
  locale:Locale;child?:string;initialClass?:string;initialYear?:string;
}){
  const text=timetableWords[locale],{persona}=useAccountScope();
  const admin=persona==="admin";
  const [date,setDate]=useState("");
  const [classId,setClassId]=useState(initialClass??"");
  const [yearId,setYearId]=useState(initialYear??"");
  const [reload,setReload]=useState(0);
  const [edit,setEdit]=useState<{id:string;date:string}>();
  const [editor,setEditor]=useState(false);
  const own=useTimetableRead(persona==="guardian"?"/me/children?limit=100":null,children,reload);
  const childScope=useAuthorizedGuardianChild(own.value?.data,child,persona==="guardian");
  const chosen=childScope.selected?.id;

  const yearList=useTimetableRead(admin?"/school/years":null,years);
  const activeYear=yearList.value?.data?.find(y=>y.state==="active")??
    yearList.value?.data?.find(y=>y.state!=="closed")??yearList.value?.data?.[0];
  const selectedYear=yearId||activeYear?.id||"";
  const classList=useTimetableRead(admin&&selectedYear?`/school/classes?yearId=${selectedYear}&limit=100`:null,classes,reload);
  const classroom=classList.value?.data?.find(c=>c.id===classId);
  const params=new URLSearchParams();
  if(date)params.set("weekOf",date);
  if(persona==="guardian"&&chosen)params.set("childId",chosen);
  if(admin&&classId)params.set("classId",classId);
  const canRead=persona==="guardian"?Boolean(chosen):!admin||Boolean(classId);
  const view=useTimetableRead(canRead?`/school/timetable?${params}`:null,timetableWeekSchema,reload);
  const editRecord=useTimetableRead(edit?`/school/timetable/${edit.id}?date=${edit.date}`:null,timetableSlot,reload);
  const weekOf=view.value?.data?.weekOf;

  useEffect(()=>{
    const onFocus=()=>setReload(version=>version+1);
    window.addEventListener("focus",onFocus);
    return()=>window.removeEventListener("focus",onFocus);
  },[]);
  function saved(slot?:TimetableSlot,starts?:string) {
    if(starts)setDate(starts);
    if(slot)setClassId(slot.classId);
    setEditor(false);setEdit(undefined);
    setReload(version=>version+1);
  }
  function chooseClass(id:string) {
    setClassId(id);setEditor(false);setEdit(undefined);setDate("");
  }
  return <div className={css.page} data-guardian-view={persona === "guardian" ? "true" : undefined}>
    <header className={css.compactHeader}>
      <h1>{text.title}</h1>
      {admin&&classId&&<div className={css.toolbarActions}>
        <button type="button" className="plain-button" onClick={()=>chooseClass("")}>
          {locale==="ar"?"كل الفصول":"Alle Klassen"}</button>
        <button type="button" className="primary-button" onClick={()=>{setEdit(undefined);setEditor(x=>!x);}}>
          {locale==="ar"?"+ إضافة حصة":"+ Stunde hinzufügen"}</button>
      </div>}
    </header>

    {admin&&!classId&&<TimetableRead locale={locale} result={yearList}>{catalog=>
      <section className={css.pickerPanel}>
        <div className={css.pickerTop}>
          <h2>{locale==="ar"?"اختار الفصل":"Klasse auswählen"}</h2>
          <div className={css.toolbar}>
            <label>{text.year}<select value={selectedYear} onChange={e=>setYearId(e.target.value)}>
              {catalog.map(y=><option key={y.id} value={y.id}>{y.startsOn} – {y.endsExclusive}</option>)}
            </select></label>
          </div>
        </div>
        {selectedYear&&<TimetableRead locale={locale} result={classList}>{records=>
          records.length===0?<p className={css.muted}>{locale==="ar"?"لسه مفيش فصول للسنة دي.":"Für dieses Schuljahr gibt es noch keine Klassen."}</p>
            :<div className={css.classGrid}>{records.map(record=><button type="button" key={record.id}
              className={css.classCard} onClick={()=>chooseClass(record.id)}>
              <span className={css.classCode}>{record.code}</span>
              <strong>{locale==="ar"?record.nameAr:record.nameDe}</strong>
              <small>{locale==="ar"?"افتح الجدول الأسبوعي ←":"Wochenplan öffnen →"}</small>
            </button>)}</div>
        }</TimetableRead>}
      </section>
    }</TimetableRead>}

    {persona==="guardian"&&<TimetableRead locale={locale} result={own}>{records=>
      records.length>0?<div className="guardian-inline-scope"><GuardianChildMenu locale={locale} choices={records} selected={childScope.selected} onSelect={childScope.choose}/></div>:<AsyncSurface locale={locale} state={{kind:"empty"}}/>
    }</TimetableRead>}

    {canRead&&<section className={css.weekHeader}>
      {admin&&classroom&&<strong>{locale==="ar"?classroom.nameAr:classroom.nameDe}</strong>}
      <div className={css.weekControls}>
        <button type="button" className="plain-button" aria-label={text.previous} disabled={!weekOf} onClick={()=>weekOf&&setDate(offsetDay(weekOf,-7))}><span aria-hidden="true" className={css.previousArrow}>‹</span></button>
        <span className={css.weekInterval}>{weekOf?dayLabel(weekOf,locale)+" – "+dayLabel(offsetDay(weekOf,6),locale):"…"}</span>
        <button type="button" className="plain-button" aria-label={text.next} disabled={!weekOf} onClick={()=>weekOf&&setDate(offsetDay(weekOf,7))}><span aria-hidden="true" className={css.nextArrow}>›</span></button>
      </div>
      <div className={css.weekDates}>
        <button type="button" className="plain-button" disabled={!date} onClick={()=>setDate("")}>{text.today}</button>
        <input aria-label={text.date} type="date" value={date||weekOf||""} onChange={e=>setDate(e.target.value)}/>
      </div>
    </section>}

    {admin&&classId&&editor&&(edit
      ? <TimetableRead locale={locale} result={editRecord}>{slot=><TimetableEditor
          key={slot.id+"/"+slot.revision+"/"+edit.date} locale={locale} initial={slot} occurrenceDate={edit.date}
          initialClass={classId} initialYear={slot.yearId} pickClass={setClassId} saved={saved}
          close={()=>{setEdit(undefined);setEditor(false);}}/>}</TimetableRead>
      :<TimetableEditor locale={locale} initialClass={classId} initialYear={selectedYear}
        pickClass={setClassId} saved={saved} close={()=>setEditor(false)}/>)}

    {canRead&&<TimetableRead locale={locale} result={view}>{week=>
      <WeekRows locale={locale} week={week} edit={admin?(id,schoolDate)=>{setEdit({id,date:schoolDate});setEditor(true);}:undefined}/>
    }</TimetableRead>}
  </div>;
}

export function WeekRows({locale,week,edit}:{
  locale:Locale;week:TimetableWeek;edit?:(id:string,date:string)=>void;
}){
  const text=timetableWords[locale];
  const [picked,setPicked]=useState<string>();
  const day=week.days.some(entry=>entry.date===picked)?picked:undefined;
  const lang=locale==="ar"?"ar-EG":"de-DE";
  return <section className={css.compactWeek} aria-label={text.title}>
    <div className={css.dayStrip} role="group" aria-label={locale==="ar"?"أيام الأسبوع":"Wochentage"}>
      {week.days.map(entry=><button type="button" key={entry.date} aria-label={dayLabel(entry.date,locale)} aria-pressed={day===entry.date}
        onClick={()=>setPicked(day===entry.date?undefined:entry.date)}>
        <small>{new Intl.DateTimeFormat(lang,{weekday:"short",timeZone:"UTC"}).format(new Date(entry.date+"T12:00:00Z"))}</small>
        <strong>{new Intl.DateTimeFormat(lang,{day:"numeric",timeZone:"UTC"}).format(new Date(entry.date+"T12:00:00Z"))}</strong>
        <span className={css.lessonIndicator} data-teaching={week.slots.some(slot=>slot.date===entry.date&&slot.teaching)} aria-hidden="true"/>
      </button>)}
    </div>
    <div className={css.dayGroups}>
    {week.days.filter(entry=>!day||entry.date===day).map(({date,teaching})=>{
      const lessons=week.slots.filter(slot=>slot.date===date).sort((a,b)=>a.start-b.start);
      const hasTeaching=lessons.some(slot=>slot.teaching);
      return <article className={`${css.day} ${hasTeaching?"":css.dayOff}`} key={date}>
        <div className={css.dayHead}><h3>{dayLabel(date,locale)}</h3>
          <span>{hasTeaching?(locale==="ar"?"حصص":"Unterricht"):lessons.length?text.canceled:teaching?(locale==="ar"?"لا توجد حصص":"Keine Stunden"):(locale==="ar"?"إجازة":"Unterrichtsfrei")}</span></div>
        <div className={css.dayBody}>
          {lessons.length===0&&<p className={css.emptyDay}>{teaching
            ?(locale==="ar"?"مفيش حصص":"Keine Stunden"):text.canceled}</p>}
          {lessons.map(slot=><div className={css.lesson} key={slot.id}>
            <time dir="ltr"><strong>{minutes(slot.start)}</strong><br/>{minutes(slot.end)}</time>
            <div className={css.lessonDetails}>
              <strong>{locale==="ar"?slot.subjectNameAr:slot.subjectNameDe}</strong>
              <small>{(locale==="ar"?slot.roomNameAr:slot.roomNameDe)||slot.roomCode}{slot.teacherName&&<> · <bdi>{slot.teacherName}</bdi></>}</small>
              {edit&&<small>{locale==="ar"?slot.classNameAr:slot.classNameDe}</small>}
              {slot.substitute&&<span className={css.badge}>{text.substitute}</span>}
              {!slot.teaching&&<span className={css.badge}>{text.canceled}</span>}
              {edit&&<button type="button" className="plain-button" onClick={()=>edit(slot.id,slot.date)}>{text.edit}</button>}
            </div>
          </div>)}
        </div>
      </article>;
    })}
    </div>
  </section>;
}
