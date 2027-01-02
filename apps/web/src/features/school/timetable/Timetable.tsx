"use client";

import { NativeOverlay } from "../../../ui/NativeOverlays";
import { NativeButton, NativeIconButton, NativeScopeSelect } from "../../../ui/NativeControls";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { z } from "zod";
import {
  childSummarySchema, schoolClassSchema, schoolDateSchema, timetableSlot, timetableWeekSchema, yearSchema,
  type Locale, type TimetableSlot, type TimetableWeek,
} from "@madrasty/contracts";
import { ApiResponseError } from "@/api/client";
import { useAccountScope } from "@/ui/AccountScope";
import { useAuthorizedGuardianChild } from "@/features/school/useAuthorizedGuardianChild";
import { GuardianChildMenu } from "@/features/school/GuardianChildMenu";
import { AsyncSurface } from "@/ui/AsyncSurface";
import { Icon } from "@/ui/Icon";
import { TimetableEditor } from "./TimetableEditor";
import {TeacherWeekRows} from "./TeacherWeekRows";
import {ParentWeekRows} from "./ParentWeekRows";
import {parentWeekGroups,parentWeekRange} from "./parent-week";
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
function mondayOf(date:string){
  const value=new Date(date+"T12:00:00Z");
  return offsetDay(date,-((value.getUTCDay()+6)%7));
}
function dayLabel(date:string,locale:Locale,compact=false) {
  return new Intl.DateTimeFormat(locale==="de"?"de-DE":"ar-EG",{
    weekday:compact?"short":"long",day:"numeric",month:"short",timeZone:"UTC",
  }).format(new Date(date+"T12:00:00Z"));
}

function replaceTimetableLocation(url:URL){
  if(url.href===window.location.href)return;
  // Let Next reconcile search parameters; copy only the app's contextual Back marker.
  const pickerClass=window.history.state?.timetablePickerClass;
  window.history.replaceState(pickerClass&&pickerClass===url.searchParams.get("class")?{timetablePickerClass:pickerClass}:null,"",url);
}

export function Timetable({locale,child,initialClass,initialYear}:{
  locale:Locale;child?:string;initialClass?:string;initialYear?:string;
}){
  const text=timetableWords[locale],{accountId,sessionId,persona}=useAccountScope();
  const admin=persona==="admin";
  const guardian=persona==="guardian";
  const teacher=persona==="teacher";
  const search=useSearchParams();
  const [staffDate,setStaffDate]=useState(()=>schoolDateSchema.safeParse(search.get("weekOf")).data??"");
  const date=guardian?(schoolDateSchema.safeParse(search.get("weekOf")).data??""):staffDate;
  const [datePickerOpen,setDatePickerOpen]=useState(false);
  const pickerTrigger=useRef<HTMLButtonElement>(null);
  function setDate(next:string){
    if(!guardian){
      const validated=schoolDateSchema.safeParse(next).data??"";
      setStaffDate(validated);
      if(admin||teacher){
        const url=new URL(window.location.href);
        if(validated)url.searchParams.set("weekOf",validated);else url.searchParams.delete("weekOf");
        url.searchParams.delete("weekDay");
        replaceTimetableLocation(url);
      }
      return;
    }
    const url=new URL(window.location.href);
    if(next)url.searchParams.set("weekOf",next);else url.searchParams.delete("weekOf");
    url.searchParams.delete("weekDay");
    replaceTimetableLocation(url);
  }
  const [classId,setClassId]=useState(initialClass??"");
  const [yearId,setYearId]=useState(initialYear??"");
  const [reload,setReload]=useState(0);
  const [edit,setEdit]=useState<{id:string;date:string}>();
  const [editor,setEditor]=useState(false);
  const [savedBuildCount,setSavedBuildCount]=useState<number>();
  const [savedOccurrence,setSavedOccurrence]=useState<"modified"|"cancelled">();
  const buildReceiptFocus=useRef<HTMLParagraphElement>(null);
  useEffect(()=>{if(savedBuildCount!==undefined||savedOccurrence)buildReceiptFocus.current?.focus({preventScroll:true});},[savedBuildCount,savedOccurrence]);
  const loadLinkedChildren=useCallback<NonNullable<Parameters<typeof useTimetableRead<Array<ReturnType<typeof childSummarySchema.parse>>>>[3]>>(async(path,read)=>{
    const {data}=await read(path);return Object.assign(data,{linkedRevision:reload});
  },[reload]);
  const own=useTimetableRead(guardian?"/me/children?limit=100":null,children,reload,guardian?loadLinkedChildren:undefined);
  const linkedChildren=own.value?.data as (Array<ReturnType<typeof childSummarySchema.parse>>&{linkedRevision?:number})|undefined;
  const confirmedLinkedChildren=linkedChildren?.linkedRevision===reload&&!own.pending&&!own.value?.error?linkedChildren:undefined;
  const requestedChild=z.uuid().safeParse(search.get("child")).data??child;
  const childScope=useAuthorizedGuardianChild(confirmedLinkedChildren,requestedChild,guardian,true);
  const chosen=childScope.selected?.id;
  useEffect(()=>{if(guardian)setDatePickerOpen(false);},[guardian,chosen]);
  function chooseTimetableChild(id:string){
    if(!confirmedLinkedChildren?.some(item=>item.id===id)||chosen===id)return;
    childScope.choose(id);
    const url=new URL(window.location.href);url.searchParams.delete("weekDay");
    if(!date&&currentGuardianWeek&&weekOf)url.searchParams.set("weekOf",weekOf);
    replaceTimetableLocation(url);
  }

  const loadPickerYears=useCallback<NonNullable<Parameters<typeof useTimetableRead<Array<ReturnType<typeof yearSchema.parse>>>>[3]>>(async(path,read)=>{
    const {data}=await read(path);return Object.assign(data,{pickerRevision:reload});
  },[reload]);
  const yearList=useTimetableRead(admin?"/school/years":null,years,reload,loadPickerYears);
  const activeYear=yearList.value?.data?.find(y=>y.state==="active")??
    yearList.value?.data?.find(y=>y.state!=="closed")??yearList.value?.data?.[0];
  const confirmedPickerYear=yearList.value?.data?.find(item=>item.id===yearId)??activeYear;
  const selectedYear=classId?(yearId||activeYear?.id||""):(confirmedPickerYear?.id??"");
  const loadPickerClasses=useCallback<NonNullable<Parameters<typeof useTimetableRead<Array<ReturnType<typeof schoolClassSchema.parse>>>>[3]>>(async(path,read)=>{
    const {data}=await read(path);
    if(data.some(record=>record.yearId!==selectedYear))throw new ApiResponseError(404,"not_found","error.unavailable");
    return Object.assign(data,{pickerRevision:reload});
  },[selectedYear,reload]);
  const classList=useTimetableRead(admin&&selectedYear?`/school/classes?yearId=${encodeURIComponent(selectedYear)}&limit=100`:null,classes,reload,loadPickerClasses);
  const yearData=yearList.value?.data as (Array<ReturnType<typeof yearSchema.parse>>&{pickerRevision?:number})|undefined;
  const classData=classList.value?.data as (Array<ReturnType<typeof schoolClassSchema.parse>>&{pickerRevision?:number})|undefined;
  const currentYears=yearData?.pickerRevision===reload&&!yearList.pending&&!yearList.value?.error;
  const currentPicker=currentYears&&classData?.pickerRevision===reload&&!classList.pending&&!classList.value?.error;
  const pickerReturn=useRef<{id:string;year:string;offset:number}|null>(null);
  const pickerHeading=useRef<HTMLHeadingElement>(null);
  const dateLabel=(value:string)=>new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:"UTC"}).format(new Date(value+"T12:00:00Z"));
  useEffect(()=>{
    const anchor=pickerReturn.current;
    if(classId||!anchor||!currentPicker)return;
    const frame=requestAnimationFrame(()=>{
      if(anchor.year===selectedYear){
        const viewport=document.getElementById("school-content");
        if(viewport)viewport.scrollTop=anchor.offset;
        (document.getElementById("timetable-picker-class-"+anchor.id)??pickerHeading.current)?.focus({preventScroll:true});
      }
      pickerReturn.current=null;
    });
    return()=>cancelAnimationFrame(frame);
  },[classId,currentPicker,selectedYear]);
  const classroom=classList.value?.data?.find(c=>c.id===classId);
  const params=new URLSearchParams();
  if(date)params.set("weekOf",date);
  if(persona==="guardian"&&chosen)params.set("childId",chosen);
  if(admin&&classId)params.set("classId",classId);
  const canRead=guardian?Boolean(chosen):teacher?true:admin&&Boolean(classId);
  const loadWeek=useCallback<NonNullable<Parameters<typeof useTimetableRead<TimetableWeek>>[3]>>(async(path,read)=>{
    const {data}=await read(path);
    if(admin||teacher||guardian){
      const requestedMonday=date?mondayOf(date):data.weekOf;
      if(data.weekOf!==requestedMonday||data.days.some((entry,index)=>entry.date!==offsetDay(data.weekOf,index))||
         data.slots.some(slot=>admin&&slot.classId!==classId||!data.days.some(day=>day.date===slot.date)))
        throw new ApiResponseError(404,"not_found","error.unavailable");
    }
    return {...data,confirmedWeekRevision:reload,guardianChildId:guardian?chosen:undefined};
  },[admin,teacher,guardian,date,classId,chosen,reload]);
  const view=useTimetableRead(canRead?`/school/timetable?${params}`:null,timetableWeekSchema,reload,admin||teacher||guardian?loadWeek:undefined);
  const weekConfirmed=!!view.value?.data&&!view.pending&&!view.value?.error&&
    (view.value.data as TimetableWeek&{confirmedWeekRevision?:number}).confirmedWeekRevision===reload;
  const currentAdminWeek=admin&&weekConfirmed;
  const currentTeacherWeek=teacher&&weekConfirmed;
  const currentGuardianWeek=guardian&&weekConfirmed&&!!chosen&&(view.value?.data as (TimetableWeek&{guardianChildId?:string})|undefined)?.guardianChildId===chosen;
  const guardianWeekReady=!guardian||currentGuardianWeek;
  // A verified linked child may select a different civil week after an error.
  // Never reuse an old child's data, nor enable paging against an unverified week.
  const guardianDateRecovery=guardian&&!!chosen&&!!confirmedLinkedChildren&&!!view.value?.error&&!view.pending;
  const guardianDateAvailable=guardianWeekReady||guardianDateRecovery;
  const teacherDateAvailable=currentTeacherWeek||teacher&&!!view.value?.error&&!view.pending;
  const compactDateAvailable=guardian?guardianDateAvailable:admin?currentAdminWeek||!!view.value?.error&&!view.pending:teacherDateAvailable;
  const teacherWeekReady=!teacher||currentTeacherWeek;
  const weekOffline=(admin||teacher||guardian)&&!view.value?.data&&!!view.value?.error&&typeof navigator!=="undefined"&&!navigator.onLine;
  const adminWeekHeading=useRef<HTMLHeadingElement>(null);
  const focusedClass=useRef<string|undefined>(undefined);
  useEffect(()=>{
    if(!admin||!classId){focusedClass.current=undefined;return;}
    if(currentAdminWeek&&focusedClass.current!==classId){
      adminWeekHeading.current?.focus({preventScroll:true});focusedClass.current=classId;
    }
  },[admin,classId,currentAdminWeek]);
  const loadOccurrence=useCallback<NonNullable<Parameters<typeof useTimetableRead<TimetableSlot>>[3]>>(async(path,read)=>{
    const {data}=await read(path);
    if(!edit||data.id!==edit.id||data.classId!==classId||classroom&&data.yearId!==classroom.yearId||edit.date<data.from||edit.date>=data.untilExclusive||
      ((new Date(edit.date+"T12:00:00Z").getUTCDay()+6)%7)+1!==data.weekday)
      throw new ApiResponseError(404,"not_found","error.unavailable");
    return {...data,occurrenceRevision:reload};
  },[edit,classId,classroom?.yearId,reload]);
  const editRecord=useTimetableRead(admin&&edit?`/school/timetable/${encodeURIComponent(edit.id)}?date=${encodeURIComponent(edit.date)}`:null,timetableSlot,reload,loadOccurrence);
  const occurrenceCurrent=!!editRecord.value?.data&&!editRecord.pending&&!editRecord.value?.error&&
    (editRecord.value.data as TimetableSlot&{occurrenceRevision?:number}).occurrenceRevision===reload;
  const weekOf=view.value?.data?.weekOf;
  const schoolToday=view.value?.data?.timezone?new Intl.DateTimeFormat("sv-SE",{timeZone:view.value.data.timezone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()):"";

  const occurrenceReturnKey=JSON.stringify([accountId,sessionId,persona,classId,selectedYear,weekOf]);
  const occurrenceReturn=useRef<{returnKey:string;href:string;scrollTop:number;openerId:string;keyboard:boolean}|null>(null);
  function closeOccurrence(){
    setEdit(undefined);setEditor(false);
  }
  useLayoutEffect(()=>{
    const caller=occurrenceReturn.current;
    if(editor||!caller)return;
    if(deferredAdminHistory.current||caller.href!==window.location.href||caller.returnKey!==occurrenceReturnKey){
      occurrenceReturn.current=null;return;
    }
    if(!currentAdminWeek)return;
    const owner=document.getElementById("school-content");
    const opener=document.getElementById(caller.openerId);
    occurrenceReturn.current=null;
    if(!owner||!opener||!owner.contains(opener))return;
    owner.scrollTop=caller.scrollTop;
    if(caller.keyboard&&opener instanceof HTMLButtonElement&&!opener.disabled)opener.focus({preventScroll:true});
  },[editor,currentAdminWeek,occurrenceReturnKey]);

  useEffect(()=>{
    const onFocus=()=>setReload(version=>version+1);
    window.addEventListener("focus",onFocus);window.addEventListener("online",onFocus);
    return()=>{window.removeEventListener("focus",onFocus);window.removeEventListener("online",onFocus);};
  },[]);
  const deferredAdminHistory=useRef(false);
  useEffect(()=>{
    if(!admin)return;
    function synchronizeAdminWeek(){
      if(editor){deferredAdminHistory.current=true;return;}
      deferredAdminHistory.current=false;occurrenceReturn.current=null;
      const url=new URL(window.location.href);
      setClassId(z.uuid().safeParse(url.searchParams.get("class")).data??"");
      setYearId(z.uuid().safeParse(url.searchParams.get("year")).data??"");
      setStaffDate(schoolDateSchema.safeParse(url.searchParams.get("weekOf")).data??"");
      setEditor(false);setEdit(undefined);
    }
    if(!editor&&deferredAdminHistory.current)synchronizeAdminWeek();
    window.addEventListener("popstate",synchronizeAdminWeek);
    return()=>window.removeEventListener("popstate",synchronizeAdminWeek);
  },[admin,editor]);
  useEffect(()=>{
    if(!teacher)return;
    function teacherTimetableHistory(){
      const url=new URL(window.location.href);
      setStaffDate(schoolDateSchema.safeParse(url.searchParams.get("weekOf")).data??"");
    }
    window.addEventListener("popstate",teacherTimetableHistory);
    return()=>window.removeEventListener("popstate",teacherTimetableHistory);
  },[teacher]);
  function saved(slot?:TimetableSlot,starts?:string,verifiedCount?:number,outcome?:"modified"|"cancelled") {
    occurrenceReturn.current=null;
    setSavedBuildCount(verifiedCount);setSavedOccurrence(outcome);
    if(starts)setDate(starts);
    if(slot){
      setClassId(slot.classId);
      if(admin){const url=new URL(window.location.href);url.searchParams.set("class",slot.classId);
        url.searchParams.set("year",slot.yearId);replaceTimetableLocation(url);}
    }
    setEditor(false);setEdit(undefined);
    setReload(version=>version+1);
  }
  function setPickerYear(id:string){
    if(!currentYears||!yearData?.some(item=>item.id===id))return;
    setYearId(id);pickerReturn.current=null;
    const url=new URL(window.location.href);url.searchParams.set("year",id);url.searchParams.delete("class");
    replaceTimetableLocation(url);
  }
  function chooseClass(id:string) {
    if(admin&&id){
      const url=new URL(window.location.href);url.searchParams.set("class",id);
      if(selectedYear)url.searchParams.set("year",selectedYear);
      url.searchParams.delete("weekOf");url.searchParams.delete("weekDay");
      window.history.pushState({timetablePickerClass:id},"",url);
    }
    occurrenceReturn.current=null;
    setClassId(id);setEditor(false);setEdit(undefined);setDate("");
  }
  function moveToPicker(){
    if(pickerReturn.current?.id===classId&&window.history.state?.timetablePickerClass===classId){window.history.back();return;}
    const url=new URL(window.location.href);
    url.searchParams.delete("class");url.searchParams.delete("weekOf");url.searchParams.delete("weekDay");
    replaceTimetableLocation(url);
    chooseClass("");
  }
  const pickerOffline=typeof navigator!=="undefined"&&!navigator.onLine&&(!yearData&&!!yearList.value?.error||!classData&&!!classList.value?.error);
  return <div className={css.page} data-guardian-view={persona === "guardian" ? "true" : undefined} data-teacher-view={teacher?"true":undefined} data-admin-view={admin?"true":undefined}>
    <header className={css.compactHeader}>
      <div><h1 ref={adminWeekHeading} tabIndex={admin&&classId?-1:undefined}>{text.title}</h1>
</div>
      {admin&&classId&&!editor&&<div className={css.toolbarActions}>
        <button type="button" className="plain-button" onClick={moveToPicker}>
          {locale==="ar"?"كل الفصول":"Alle Klassen"}</button>
        <button type="button" className="primary-button" disabled={!currentAdminWeek||confirmedPickerYear?.state==="closed"} onClick={()=>{occurrenceReturn.current=null;setSavedBuildCount(undefined);setSavedOccurrence(undefined);setEdit(undefined);setEditor(x=>!x);}}>
          {locale==="ar"?"+ حصة":"+ Unterricht"}</button>
      </div>}
    </header>

    {admin&&classId&&savedOccurrence&&<p ref={buildReceiptFocus} tabIndex={-1} role="status">
      {savedOccurrence==="cancelled"?(locale==="ar"?"اتأكد إلغاء الحصة حسب النطاق المختار.":"Absage für den gewählten Umfang bestätigt."):
        (locale==="ar"?"تم حفظ تعديل الحصة.":"Änderung des Termins gespeichert.")}
    </p>}
    {admin&&classId&&savedBuildCount!==undefined&&<p ref={buildReceiptFocus} tabIndex={-1} role="status">
      {locale==="ar"?`تم حفظ الحصص: ${new Intl.NumberFormat(locale).format(savedBuildCount)}`:
        `Gespeicherte Stunden: ${new Intl.NumberFormat(locale).format(savedBuildCount)}`}
    </p>}

    {admin&&!classId&&(pickerOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:()=>{yearList.retry();classList.retry();}}}/>:<TimetableRead locale={locale} result={yearList} shape="list" showRefresh>{catalog=>
      <section className={css.pickerPanel} data-picker-state={currentPicker?"ready":"unavailable"} aria-labelledby="timetable-picker-heading">
        <div className={css.pickerTop}>
          <h2 ref={pickerHeading} id="timetable-picker-heading" tabIndex={-1}>{locale==="ar"?"اختار الفصل":"Klasse auswählen"}</h2>
          <div className={css.toolbar}>
            <label>{text.year}<NativeScopeSelect value={selectedYear} disabled={!currentYears||!catalog.length} onChange={e=>setPickerYear(e.target.value)}>
              {catalog.map(y=><option key={y.id} value={y.id}>{dateLabel(y.startsOn)} – {dateLabel(y.endsExclusive)}</option>)}
            </NativeScopeSelect></label>
          </div>
        </div>
        {!catalog.length?<AsyncSurface locale={locale} state={{kind:"empty"}}/>:selectedYear&&<TimetableRead locale={locale} result={classList} shape="list" showRefresh>{records=>
          records.length===0?<AsyncSurface locale={locale} state={{kind:"empty",message:locale==="ar"?"لا توجد فصول لهذه السنة بعد.":"Für dieses Schuljahr gibt es noch keine Klassen."}}/>
            :<ul className={css.classGrid}>{records.map(record=><li key={record.id}><button type="button" id={`timetable-picker-class-${record.id}`}
              className={css.classCard} disabled={!currentPicker} onClick={()=>{
                if(!currentPicker||!classData?.some(item=>item.id===record.id))return;
                pickerReturn.current={id:record.id,year:selectedYear,offset:document.getElementById("school-content")?.scrollTop??0};
                chooseClass(record.id);
              }}>
              <bdi dir="ltr" className={css.classCode}>{record.code}</bdi>
              <strong><bdi>{locale==="ar"?record.nameAr:record.nameDe}</bdi></strong>
              <small>{locale==="ar"?"افتح الجدول الأسبوعي ←":"Wochenplan öffnen →"}</small>
            </button></li>)}</ul>
        }</TimetableRead>}
      </section>
    }</TimetableRead>)}

    {guardian&&(childScope.foreign?<AsyncSurface locale={locale} state={{kind:"forbidden",action:confirmedLinkedChildren?.length?
      <GuardianChildMenu locale={locale} choices={confirmedLinkedChildren} onSelect={chooseTimetableChild}/>:undefined}}/>:
      !linkedChildren&&!!own.value?.error&&typeof navigator!=="undefined"&&!navigator.onLine
        ?<AsyncSurface locale={locale} state={{kind:"offline",retry:own.retry}}/>
        :<TimetableRead locale={locale} result={own} showRefresh>{records=>
          records.length===0?<AsyncSurface locale={locale} state={{kind:"empty"}}/>:
          confirmedLinkedChildren?<div className="guardian-inline-scope"><GuardianChildMenu locale={locale} choices={confirmedLinkedChildren}
            selected={childScope.selected} onSelect={chooseTimetableChild}/></div>:null
    }</TimetableRead>)}

    {canRead&&(!admin||!editor)&&<section className={css.weekHeader} data-admin-week={admin?currentAdminWeek?"ready":"unavailable":undefined}>
      {admin&&classroom&&<strong>{locale==="ar"?classroom.nameAr:classroom.nameDe}</strong>}
      <div className={css.weekControls}>
        <NativeIconButton aria-label={text.previous} disabled={!weekOf||admin&&!currentAdminWeek||!teacherWeekReady||!guardianWeekReady} onClick={()=>weekOf&&setDate(offsetDay(weekOf,-7))}><span aria-hidden="true" className={css.previousArrow}>‹</span></NativeIconButton>
        <button ref={pickerTrigger} type="button" className={css.guardianWeekRange} data-guardian-week-range={guardian?true:undefined} data-teacher-week-range={teacher?true:undefined} data-admin-week-range={admin?true:undefined} aria-label={weekOf?text.date+": "+parentWeekRange(weekOf,locale):text.date} aria-haspopup="dialog" disabled={!compactDateAvailable} aria-expanded={datePickerOpen} onClick={()=>setDatePickerOpen(true)}>
          <Icon name="calendar"/><span>{weekOf?parentWeekRange(weekOf,locale):date?parentWeekRange(mondayOf(date),locale):text.date}</span>
        </button>
        <NativeIconButton aria-label={text.next} disabled={!weekOf||admin&&!currentAdminWeek||!teacherWeekReady||!guardianWeekReady} onClick={()=>weekOf&&setDate(offsetDay(weekOf,7))}><span aria-hidden="true" className={css.nextArrow}>›</span></NativeIconButton>
      </div>
      <NativeOverlay open={datePickerOpen&&compactDateAvailable} trigger={pickerTrigger} className="scope-sheet" aria-label={text.date} onDismiss={()=>setDatePickerOpen(false)}>
        <div className="sheet-header"><h2>{locale==="ar"?"اختيار الأسبوع":"Woche wählen"}</h2><button type="button" className="plain-button" onClick={()=>setDatePickerOpen(false)}>{locale==="ar"?"إغلاق":"Schließen"}</button></div>
        <input className={css.guardianDateInput} aria-label={text.date} type="date" value={date||weekOf||""} onChange={e=>{const selected=schoolDateSchema.safeParse(e.target.value).data;if(selected){setDate(selected);setDatePickerOpen(false);}}}/>
        {date&&<button type="button" className="plain-button" onClick={()=>{setDate("");setDatePickerOpen(false);}}>{text.today}</button>}
      </NativeOverlay>

    </section>}

    {admin&&classId&&editor&&edit&&!editRecord.value?.data&&<NativeButton className={css.back} onClick={closeOccurrence}>
      <Icon name="back"/><span id="occurrenceUnavailableBack">{locale==="ar"?"العودة للجدول":"Zurück zum Wochenplan"}</span>
    </NativeButton>}
    {admin&&classId&&editor&&(edit
      ? <TimetableRead locale={locale} result={editRecord} shape="detail" showRefresh>{slot=><TimetableEditor
          key={slot.id+"/"+edit.date} locale={locale} initial={slot} occurrenceDate={edit.date}
          initialClass={classId} initialYear={slot.yearId} confirmedOccurrence={occurrenceCurrent&&confirmedPickerYear?.state==="active"&&!!edit.date&&edit.date>=schoolToday} refreshOccurrence={()=>setReload(revision=>revision+1)} pickClass={setClassId} saved={saved}
          close={closeOccurrence}/>}</TimetableRead>
      :<TimetableEditor locale={locale} initialClass={classId} initialYear={selectedYear}
        pickClass={setClassId} saved={saved} close={()=>setEditor(false)}/>)}

    {canRead&&(!admin||!editor)&&(weekOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:view.retry}}/>:
     <TimetableRead locale={locale} result={view} shape="calendar" showRefresh>{week=>
      guardian?<ParentWeekRows locale={locale} week={week}/>:teacher?<TeacherWeekRows locale={locale} week={week} current={currentTeacherWeek}/>:<WeekRows locale={locale} week={week} editableFrom={confirmedPickerYear?.state==="active"?schoolToday:undefined} edit={admin&&currentAdminWeek?(id,schoolDate,opener,keyboard)=>{
        if(!week.slots.some(slot=>slot.id===id&&slot.classId===classId&&slot.date===schoolDate)||!schoolToday||schoolDate<schoolToday||confirmedPickerYear?.state!=="active")return;
        const owner=opener.closest<HTMLElement>("#school-content");
        occurrenceReturn.current=owner?{returnKey:occurrenceReturnKey,href:window.location.href,
          scrollTop:owner.scrollTop,openerId:opener.id,keyboard}:null;
        setSavedOccurrence(undefined);setSavedBuildCount(undefined);setEdit({id,date:schoolDate});setEditor(true);
      }:undefined}/>
    }</TimetableRead>)}
  </div>;
}

export function WeekRows({locale,week,edit,editableFrom}:{locale:Locale;week:TimetableWeek;editableFrom?:string;edit?:(id:string,date:string,opener:HTMLButtonElement,keyboard:boolean)=>void}){
  const text=timetableWords[locale],groups=parentWeekGroups(week);
  return <section className={css.compactWeek} aria-label={text.title} data-admin-week-rows>
    {groups.length===0?<AsyncSurface locale={locale} state={{kind:"empty",message:text.noLessons}}/>:
      <div className={css.dayGroups} data-full-week="true">{groups.map(({date,slots})=><article className={css.day} key={date} data-week-date={date}>
        <div className={css.dayHead}><h3><time dateTime={date}>{dayLabel(date,locale)}</time></h3></div>
        <div className={css.dayBody}>{slots.map(slot=><div className={css.lesson} key={slot.id+":"+slot.date} data-calendar-event-kind="lesson">
          <time dir="ltr"><strong>{minutes(slot.start)}</strong><br/>{minutes(slot.end)}</time>
          <div className={css.lessonDetails}>
            <strong><bdi>{locale==="ar"?slot.subjectNameAr:slot.subjectNameDe}</bdi></strong>
            <small><bdi>{[slot.teacherName,(locale==="ar"?slot.roomNameAr:slot.roomNameDe)||slot.roomCode].filter(Boolean).join(" · ")}</bdi></small>
            {slot.substitute&&<span className={css.badge}>{text.substitute}</span>}
            {!slot.teaching&&<span className={css.badge}>{text.canceled}</span>}
            {edit&&editableFrom&&date>=editableFrom&&<button id={`timetable-occurrence-edit-${slot.id}-${slot.date}`} type="button" className="plain-button"
              onClick={event=>edit(slot.id,slot.date,event.currentTarget,event.detail===0)}>{text.edit}</button>}
          </div>
        </div>)}</div>
      </article>)}</div>}
  </section>;
}
