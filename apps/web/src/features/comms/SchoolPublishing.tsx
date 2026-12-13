"use client";

import calendarStyles from "../school/Calendar.module.css";
import { AsyncRegion } from "@/ui/AsyncSurface";
import { ActiveTask } from "../../ui/ScreenMode";
import { NativeActionGroup, NativeButton, NativeIconButton } from "../../ui/NativeControls";
import Link from "next/link";
import {z} from "zod";
import {useRouter,useSearchParams} from "next/navigation";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {NativeOverlay} from "@/ui/NativeOverlays";
import confirmationStyles from "./PublishingConfirmation.module.css";
import {guardHistoryExit} from "@/ui/history-exit";
import {
  eventDraft,newsDraft,publishingOptions,schoolPublishingEntry,communicationCalendarDay,schoolMonth,schoolDateSchema,calendarWorkspaceSchema,
  type Locale,type PublishingContent,type PublishingEntry,type PublishingOptions,type CalendarWorkspace,
} from "@madrasty/contracts";
import {useSchoolCommand} from "@/api/commands";
import {ApiResponseError} from "@/api/client";
import {resolveCalendarFilters} from "@/features/school/calendar-model";
import {AcademicPageItems,AcademicReadError,useAcademicPage} from "@/features/academics/shared";
import {TimetableRead,timetableError,useTimetableRead} from "@/features/school/timetable/shared";
import {useAccountScope} from "@/ui/AccountScope";
import {AsyncSurface} from "@/ui/AsyncSurface";
import {Icon} from "@/ui/Icon";
import {asExclusiveEnd,asInclusiveEnd,publicationCalendarLocation,calendarMonthCells} from "@/features/school/calendar-model";

const words={
  ar:{news:"أخبار المدرسة",event:"تقويم الأحداث",write:"منشور جديد",writeEvent:"حدث جديد",managed:"إدارة المنشورات",
    feed:"المنشورات المنشورة",draft:"مسودة",published:"منشور",withdrawn:"مسحوب",school:"المدرسة كلها",class:"الفصل",
    allClasses:"كل الفصول",audience:"الجمهور",original:"لغة النص الأصلي",ar:"العربية",de:"الألمانية",title:"العنوان",body:"النص",
    start:"البداية",end:"النهاية",allDay:"طوال اليوم",reminder:"تذكير قبل الحدث",endDate:"آخر يوم",endOptional:"إضافة نهاية",
    preview:"معاينة",edit:"تعديل",save:"حفظ",publish:"نشر",withdraw:"سحب من العرض",back:"عودة",open:"عرض التفاصيل",
    saved:"حُفظ التعديل.",publishedDone:"تم النشر.",withdrawnDone:"أُزيل من العرض.",busy:"جارٍ الحفظ",
    previous:"الشهر السابق",next:"الشهر التالي",month:"كل أحداث الشهر",today:"اليوم",emptyDay:"لا توجد أحداث في هذا اليوم.",
    discardQuestion:"تجاهل التعديلات غير المحفوظة؟",keepDraft:"متابعة التعديل",discardDraft:"تجاهل التعديلات",withdrawQuestion:"تحب تسحب المنشور من العرض؟",noAudience:"لا توجد صلاحية نشر حالية.",allDayLabel:"طوال اليوم"},
  de:{news:"Schulnachrichten",event:"Veranstaltungskalender",write:"Neuer Beitrag",writeEvent:"Neue Veranstaltung",managed:"Beiträge verwalten",
    feed:"Veröffentlichte Beiträge",draft:"Entwurf",published:"Veröffentlicht",withdrawn:"Zurückgezogen",school:"Ganze Schule",class:"Klasse",
    allClasses:"Alle Klassen",audience:"Zielgruppe",original:"Originalsprache",ar:"Arabisch",de:"Deutsch",title:"Titel",body:"Text",
    start:"Beginn",end:"Ende",allDay:"Ganztägig",reminder:"Vor dem Termin erinnern",endDate:"Letzter Tag",endOptional:"Ende hinzufügen",
    preview:"Vorschau",edit:"Bearbeiten",save:"Speichern",publish:"Veröffentlichen",withdraw:"Zurückziehen",back:"Zurück",open:"Details öffnen",
    saved:"Änderung gespeichert.",publishedDone:"Veröffentlicht.",withdrawnDone:"Zurückgezogen.",busy:"Wird gespeichert",
    previous:"Vorheriger Monat",next:"Nächster Monat",month:"Alle Veranstaltungen des Monats",today:"Heute",emptyDay:"An diesem Tag gibt es keine Veranstaltungen.",
    discardQuestion:"Nicht gespeicherte Änderungen verwerfen?",keepDraft:"Weiter bearbeiten",discardDraft:"Änderungen verwerfen",withdrawQuestion:"Soll der Beitrag zurückgezogen werden?",noAudience:"Derzeit fehlt die Berechtigung zum Veröffentlichen.",allDayLabel:"Ganztägig"},
} as const;
type Kind="news"|"event";
const records=schoolPublishingEntry.array();
const calendarDays=communicationCalendarDay.array();
const originalLocales=["ar","de"] as const;
const endpoint=(kind:Kind)=>kind==="news"?"/news" as const:"/events" as const;
const href=(locale:Locale,kind:Kind)=>kind==="event"?`/${locale}/school/calendar`:`/${locale}/school/more/news`;
const intl=(locale:Locale)=>locale==="de"?"de-DE":"ar";
const shortDate=(locale:Locale,day:string)=>new Intl.DateTimeFormat(intl(locale),{
  dateStyle:"medium",timeZone:"UTC",calendar:"gregory",
}).format(new Date(day+"T12:00:00Z"));
function monthStart(month:string){return new Date(month+"-01T12:00:00Z");}
function shiftMonth(month:string,value:number){
  const date=monthStart(month);
  date.setUTCMonth(date.getUTCMonth()+value);
  const text=date.toISOString().slice(0,7);
  return /^\d{4}-\d{2}$/.test(text)&&!text.startsWith("0000")?text:month;
}
function localized(entry:PublishingEntry,locale:Locale){return entry.copy[locale]??entry.copy[entry.sourceLocale]!;}
function activeOn(entry:PublishingEntry,day:string){
  if(entry.kind!=="event")return false;
  const {start,end,allDay}=entry.timing;
  if(start.date===day)return true;
  if(!end||day<start.date)return false;
  return day<end.date||day===end.date&&!allDay&&end.time!=="00:00";
}

type PublishingProps={locale:Locale;kind:Kind;selected?:string;create?:boolean;embedded?:boolean};
type WorkspaceRead={data?:CalendarWorkspace;error?:unknown;retry:()=>void;reload:()=>void};

function calendarFilters(params:Pick<URLSearchParams,"get">){
  return {
    month:schoolMonth.safeParse(params.get("month")).data,
    day:schoolDateSchema.safeParse(params.get("day")).data,
    classId:z.uuid().safeParse(params.get("classId")).data,
    view:params.get("view")==="managed"?"managed" as const:"feed" as const,
  };
}

export function SchoolPublishing(props:PublishingProps){
  return props.kind==="event"&&!props.selected&&!props.create
    ? <CalendarPublishing locale={props.locale} embedded={props.embedded}/>
    : <PublishingWithOptions {...props}/>;
}

function CalendarPublishing({locale,embedded}:{locale:Locale;embedded?:boolean}){
  const params=useSearchParams(),requested=calendarFilters(params);
  const query=new URLSearchParams({projection:"workspace"});
  for(const [key,value] of Object.entries(requested))if(value)query.set(key,value);
  const [refresh,setRefresh]=useState(0);
  const result=useTimetableRead(`/comms/calendar?${query}`,calendarWorkspaceSchema,refresh);
  const data=result.value?.error===undefined?result.value?.data:undefined;
  const [lastOptions,setLastOptions]=useState<PublishingOptions>();
  // The account-scoped provider remounts on account/session/persona changes.
  // Keep only controls while a different month/day is loading, never its records.
  useEffect(()=>{if(data)setLastOptions(data.options);},[data]);
  const options=data?.options??lastOptions;
  const error=result.value?.error;
  if(error instanceof ApiResponseError&&[401,403,404].includes(error.status))
    return <AcademicReadError locale={locale} error={error} retry={result.retry}/>;
  if(!options)return error!==undefined?<AcademicReadError locale={locale} error={error} retry={result.retry}/>:<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"settings"}}/>;
  return <PublishingPanel locale={locale} kind="event" embedded={embedded} options={options}
    workspace={{data,error,retry:result.retry,reload:()=>setRefresh(value=>value+1)}}/>;
}

function PublishingWithOptions({locale,kind,selected,create,embedded}:PublishingProps){
  const options=useTimetableRead("/school/publishing-options",publishingOptions);
  return <TimetableRead locale={locale} result={options}>{(value)=><PublishingPanel key={`${kind}:${selected}:${create}`}
    locale={locale} kind={kind} selected={selected} create={create} options={value} embedded={embedded}/>}</TimetableRead>;
}
function PublishingPanel({locale,kind,selected,create,options,embedded,workspace}:PublishingProps&{options:PublishingOptions;workspace?:WorkspaceRead}){
  const text=words[locale],url=endpoint(kind);
  const canWrite=options.schoolWide||options.classes.some((item)=>item.canWrite);
  const params=useSearchParams();
  const filters=resolveCalendarFilters(options,calendarFilters(params));
  const {view,month,day}=filters,classId=filters.classId??"";
  const [refresh,setRefresh]=useState(0);
  const [editor,setEditor]=useState<"new"|"edit"|undefined>(create&&!selected&&canWrite?"new":undefined);
  function patch(changes:Record<string,string|undefined>){
    const next=publicationCalendarLocation(window.location.href,changes);
    if(next)window.history.replaceState(null,"",next);
  }
  const setView=(value:"feed"|"managed")=>patch({view:value==="managed"?value:undefined});
  const setClass=(value:string)=>patch({classId:value||undefined});
  const setDay=(value?:string)=>patch({day:value});
  const query=`${url}?limit=60&view=${view}${classId?"&classId="+classId:""}${kind==="event"?"&month="+month+(day?"&day="+day:""):""}` as const;
  const days=useTimetableRead(kind==="event"&&!workspace&&!selected&&!editor?`/comms/calendar?month=${month}&view=${view}${classId?"&classId="+classId:""}`:null,calendarDays,refresh);
  const page=useAcademicPage(!selected&&!editor?query:null,records,refresh,false,false,workspace?workspace.data??null:undefined);
  const detail=useTimetableRead(selected?`${url}/${selected}`:null,schoolPublishingEntry,refresh);
  function goMonth(next:string){patch({month:next,day:undefined});}
  const selectToday=()=>patch({month:options.schoolDate.slice(0,7),day:options.schoolDate});
  const base=href(locale,kind);
  const context=new URLSearchParams();
  const returnChild=z.uuid().safeParse(params.get("returnChild")).data;
  if(kind==="news"&&returnChild)context.set("returnChild",returnChild);
  if(kind==="event"){context.set("month",month);if(day)context.set("day",day);}
  if(classId)context.set("classId",classId);
  if(view==="managed")context.set("view",view);
  const fromHub=kind==="news"&&params.get("from")==="hub";
  const returnParams=new URLSearchParams(context);
  if(fromHub)returnParams.set("from","hub");
  const returnBase=base;
  const returnHref=returnParams.size?`${returnBase}?${returnParams}`:returnBase;
  function detailHref(id:string){const next=new URLSearchParams(context);next.set("item",id);if(fromHub)next.set("from","hub");return `${base}?${next}`;}
  return <section className={`auth-card auth-form comms-publications${kind==="event"?" comms-calendar":""}`}>
    {!embedded&&<h1>{kind==="event"&&locale==="de"?"Kalender":text[kind]}</h1>}
    {editor==="new"&&<PublishingEditor locale={locale} kind={kind} options={options}
      dismiss={()=>{setEditor(undefined);patch({view:"managed",add:undefined,create:undefined});setRefresh((value)=>value+1);workspace?.reload();}}/>}
    {selected&&<><Link className="plain-button" href={returnHref}>{kind==="event"?(locale==="ar"?"العودة إلى التقويم":"Zurück zum Kalender"):text.back}</Link>
      <AsyncRegion shape="detail"><TimetableRead locale={locale} result={detail}>{(record)=>editor==="edit"?
        <PublishingEditor locale={locale} kind={kind} options={options} record={record} dismiss={()=>{setEditor(undefined);setRefresh((value)=>value+1);}}/>:
        <>
          <ContentCard locale={locale} record={record} detail/>
          {record.canEdit&&<button className="plain-button" type="button" onClick={()=>setEditor("edit")}>{text.edit}</button>}
        </>}
      </TimetableRead></AsyncRegion>
    </>}
    {!selected&&!editor&&<>
      {canWrite&&(kind==="event"?<div className="comms-calendar-actions">
        <div className="comms-segments" role="group" aria-label={text.managed}>
          <button type="button" aria-label={text.feed} aria-pressed={view==="feed"} onClick={()=>setView("feed")}>{locale==="ar"?"الأحداث":"Termine"}</button>
          <button type="button" aria-label={text.managed} aria-pressed={view==="managed"} onClick={()=>setView("managed")}>{locale==="ar"?"إدارة":"Verwalten"}</button>
        </div>
        <button className="comms-icon-button comms-calendar-add" type="button" aria-label={text.writeEvent} onClick={()=>setEditor("new")}><Icon name="plus"/></button>
      </div>:<><div className="comms-segments" role="group" aria-label={text.managed}>
        <button type="button" aria-label={text.feed} aria-pressed={view==="feed"} onClick={()=>setView("feed")}>{locale==="ar"?"المنشورة":"Beiträge"}</button>
        <button type="button" aria-label={text.managed} aria-pressed={view==="managed"} onClick={()=>setView("managed")}>{locale==="ar"?"إدارة":"Verwalten"}</button>
      </div><button className="primary-button" type="button" onClick={()=>setEditor("new")}>{text.write}</button></>)}
      {options.classes.length>0&&<label className={kind==="event"?"comms-calendar-class":undefined}>{text.class}<select value={classId} onChange={(event)=>setClass(event.target.value)}>
        <option value="">{text.allClasses}</option>
        {options.classes.map((choice)=><option key={choice.id} value={choice.id}>{choice.code} · {locale==="ar"?choice.nameAr:choice.nameDe}</option>)}
      </select></label>}
      {kind==="event"&&<MonthPicker locale={locale} month={month} go={goMonth} day={day} choose={setDay}
        today={options.schoolDate} selectToday={selectToday} loading={workspace?!workspace.data:days.value===undefined} summary={workspace?workspace.data?.days:days.value?.data}/>}
      {kind==="event"&&days.value?.error!==undefined&&<AcademicReadError locale={locale} error={days.value.error} retry={days.retry}/>}
      {workspace?.error!==undefined&&<AcademicReadError locale={locale} error={workspace.error} retry={workspace.retry}/>}
      {kind==="event"&&<h2 className="calendar-agenda-title">{day?shortDate(locale,day):text.month}</h2>}
      {workspace?.error===undefined&&<AsyncRegion shape="card"><AcademicPageItems locale={locale} page={page} emptyMessage={kind==="event"?(day?text.emptyDay:(locale==="ar"?"لا توجد أحداث في هذا الشهر.":"In diesem Monat gibt es keine Veranstaltungen.")):(locale==="ar"?"لا توجد أخبار منشورة.":"Keine Neuigkeiten.")}>{(entries)=>{
        const visible=kind==="event"&&day?entries.filter((entry)=>activeOn(entry,day)):entries;
        if(!visible.length)return <p>{kind==="event"?text.emptyDay:locale==="ar"?"لا توجد أخبار منشورة.":"Keine Neuigkeiten."}</p>;
        if(kind==="event"){
          const events=visible.flatMap(record=>record.kind==="event"?[record]:[]);
          const groups=new Map<string,typeof events>();
          for(const record of events){
            const date=day??(record.timing.start.date<month+"-01"?month+"-01":record.timing.start.date);
            groups.set(date,[...(groups.get(date)??[]),record]);
          }
          return <div className="auth-form calendar-agenda-groups">{[...groups.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([date,records])=><section key={date}><h3>{shortDate(locale,date)}</h3><ul className="group-list">{records.sort((a,b)=>(a.timing.start.time??"").localeCompare(b.timing.start.time??"")).map(record=>{
            const timing=record.timing,end=timing.end,final=end?(timing.allDay?asInclusiveEnd(end.date):end.date):timing.start.date;
            const range=timing.start.date!==final?shortDate(locale,timing.start.date)+" – "+shortDate(locale,final):"";
            const time=timing.allDay?text.allDayLabel:[timing.start.time,end?.time].filter(Boolean).join(" – ");
            return <li key={record.id}><Link className="group-row calendar-agenda-row" href={detailHref(record.id)}><span><strong dir="auto">{localized(record,locale).title}</strong><small>{record.audience.kind==="school"?text.school:<bdi>{locale==="ar"?record.classAr:record.classDe}</bdi>} · <bdi>{[range,time].filter(Boolean).join(" · ")}</bdi></small>{record.state!=="published"&&<small>{text[record.state]}</small>}</span><Icon name="chevron"/></Link></li>;
          })}</ul></section>)}</div>;
        }
        return <ul className="group-list">
          {visible.map((record)=><li key={record.id}>
            <ContentCard locale={locale} record={record}/>
            <Link className="plain-button" href={detailHref(record.id)}>{text.open}</Link>
          </li>)}
        </ul>;
      }}</AcademicPageItems></AsyncRegion>}
    </>}
  </section>;
}

function MonthPicker({locale,month,go,day,choose,today,selectToday,loading,summary}:{
  locale:Locale;month:string;go:(month:string)=>void;day?:string;choose:(day?:string)=>void;today:string;selectToday:()=>void;loading:boolean;summary?:ReturnType<typeof calendarDays.parse>;
}){
  const text=words[locale],first=monthStart(month);
  const cells=calendarMonthCells(first.getUTCFullYear(),first.getUTCMonth()+1);
  const weekday=new Intl.DateTimeFormat(intl(locale),{weekday:"long",timeZone:"UTC"});
  const compactWeekdays=locale==="ar"?["اثنين","ثلاثاء","أربعاء","خميس","جمعة","سبت","أحد"]:["Mo","Di","Mi","Do","Fr","Sa","So"];
  const number=new Intl.NumberFormat(locale);
  return <div className={`auth-form comms-month-picker ${calendarStyles.publicationMonth}`}>
    <div className="comms-month-heading">
      <NativeIconButton disabled={month==="0001-01"} aria-label={text.previous} onClick={()=>go(shiftMonth(month,-1))}><span aria-hidden="true">{locale==="ar"?"›":"‹"}</span></NativeIconButton>
      <h2>{new Intl.DateTimeFormat(intl(locale),{month:"long",year:"numeric",timeZone:"UTC",calendar:"gregory"}).format(first)}</h2>
      <NativeIconButton disabled={month==="9999-12"} aria-label={text.next} onClick={()=>go(shiftMonth(month,1))}><span aria-hidden="true">{locale==="ar"?"‹":"›"}</span></NativeIconButton>
    </div>
    <label className={calendarStyles.publicationDateFallback}>{locale==="ar"?"اختيار اليوم":"Tag auswählen"}
      <input type="date" dir="ltr" value={day??""} min={month+"-01"} max={cells.filter(Boolean).at(-1)??undefined}
        onChange={event=>{
          const date=schoolDateSchema.safeParse(event.target.value).data;
          if(date?.startsWith(month+"-"))choose(date);
        }}/>
    </label>
    <div className={`school-month-grid ${calendarStyles.publicationGrid}`} data-calendar-ready={summary!==undefined} aria-busy={loading} data-month={month} role="group" aria-label={text.event}>
      {compactWeekdays.map((name,index)=><small key={index} className="comms-weekday" aria-label={weekday.format(new Date(Date.UTC(2024,0,index+1,12)))}>{name}</small>)}
      {cells.map((dayId,index)=>{
        if(!dayId)return <span key={`blank-${index}`} aria-hidden="true"/>;
        const info=summary?.find(item=>item.date===dayId);
        const total=info?.events;
        const teaching=info?.teaching;
        return <button type="button" key={dayId} className="plain-button" aria-pressed={day===dayId} aria-current={dayId===today?"date":undefined}
          data-teaching={teaching===true?"yes":teaching===false?"no":undefined} aria-label={shortDate(locale,dayId)+(teaching===true?(locale==="ar"?" · يوم دراسي":" · Unterricht"):teaching===false?(locale==="ar"?" · عطلة":" · Unterrichtsfrei"):"")+(total?` · ${number.format(total)}`:"")} onClick={()=>choose(dayId)}>
          {number.format(Number(dayId.slice(-2)))}{(total??0)>0&&<span aria-hidden="true" className="school-month-dot">●</span>}
        </button>;
      })}
    </div>
    <div className="calendar-legend"><span><i data-teaching="yes"/>{locale==="ar"?"يوم دراسي":"Unterricht"}</span><span><i data-teaching="no"/>{locale==="ar"?"عطلة":"Unterrichtsfrei"}</span><span><i className="comms-event-indicator"/>{locale==="ar"?"حدث":"Termin"}</span></div>
    <div className="header-actions comms-calendar-day-actions">
      {day&&<button type="button" className="plain-button" onClick={()=>choose()}>{text.month}</button>}
      <button type="button" className="plain-button" onClick={selectToday}>{text.today}</button>
    </div>
  </div>;
}

function ContentCard({locale,record,detail=false}:{locale:Locale;record:PublishingEntry;detail?:boolean}){
  const text=words[locale],body=localized(record,locale);
  return <article className="timetable-day native-surface comms-publication-card" data-surface="content">
    <h2 dir="auto">{body.title}</h2>
    <p>{record.audience.kind==="school"?text.school:<bdi>{locale==="ar"?record.classAr:record.classDe}</bdi>}
      {record.state!=="published"&&<> · <span className="comms-publication-state" data-state={record.state}>{text[record.state]}</span></>}</p>
    {record.kind==="event"&&<EventDate locale={locale} timing={record.timing} zone={record.timezone}/>}
    {record.kind==="news"&&record.publishedAt&&<small><bdi>{new Date(record.publishedAt).toLocaleDateString(intl(locale))}</bdi></small>}
    {detail&&<p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{body.body}</p>}
  </article>;
}
function EventDate({locale,timing,zone}:{locale:Locale;timing:Extract<PublishingContent,{timing:unknown}>["timing"];zone:string}){
  const moment=(value:typeof timing.start)=>shortDate(locale,value.date)+(value.time?" · "+value.time:"");
  return <p><bdi>{moment(timing.start)}</bdi>{timing.end&&<> – <bdi>{moment(timing.allDay?{...timing.end,date:asInclusiveEnd(timing.end.date)}:timing.end)}</bdi></>}
    {" · "}{timing.allDay?words[locale].allDayLabel:<bdi>{zone}</bdi>}</p>;
}


function PublishingEditor({locale,kind,options,record,dismiss}:{
  locale:Locale;kind:Kind;options:PublishingOptions;record?:PublishingEntry;dismiss:()=>void;
}){
  const {persona}=useAccountScope(),command=useSchoolCommand(persona),text=words[locale],url=endpoint(kind);
  const router=useRouter();
  const backButton=useRef<HTMLButtonElement>(null);
  const discardTrigger=useRef<HTMLElement>(null);
  const [discardAction,setDiscardAction]=useState<"editor"|{href:string}>();
  const [selected,setSelected]=useState<PublishingEntry|undefined>(record);
  const [language,setLanguage]=useState<Locale>(record?.sourceLocale??locale);
  const [editingLanguage,setEditingLanguage]=useState<Locale>(locale);
  const classes=options.classes.filter((choice)=>choice.canWrite);
  const existingClass=record?.audience.kind==="class"?record.audience.classId:undefined;
  const [classId,setClassId]=useState(existingClass??(record?.audience.kind==="school"?"school":""));
  const [copy,setCopy]=useState({ar:record?.copy.ar??{title:"",body:""},de:record?.copy.de??{title:"",body:""}});
  const originalTiming=record?.kind==="event"?record.timing:undefined;
  const [startDate,setStartDate]=useState(originalTiming?.start.date??options.schoolDate);
  const [startTime,setStartTime]=useState(originalTiming?.start.time??"09:00");
  const [endDate,setEndDate]=useState(originalTiming?.end?(originalTiming.allDay?asInclusiveEnd(originalTiming.end.date):originalTiming.end.date):"");
  const [endTime,setEndTime]=useState(originalTiming?.end?.time??"10:00");
  const [allDay,setAllDay]=useState(originalTiming?.allDay??true);
  const [reminderEnabled,setReminderEnabled]=useState(originalTiming?.reminderEnabled??false);
  const [hasEnd,setHasEnd]=useState(!!originalTiming?.end);
  const [review,setReview]=useState<PublishingContent>(),[signed,setSigned]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const candidate={
    audience:classId==="school"?{kind:"school"}:{kind:"class",classId},sourceLocale:language,
    copy:Object.fromEntries(originalLocales.filter((key)=>copy[key].title.trim()||copy[key].body.trim()).map((key)=>[key,copy[key]])),
  };
  const timing=kind==="event"?{start:{date:startDate,time:allDay?null:startTime},
    end:hasEnd?{date:allDay&&/^\d{4}-\d{2}-\d{2}$/.test(endDate)?asExclusiveEnd(endDate):endDate,time:allDay?null:endTime}:null,
    allDay,reminderEnabled}:undefined;
  const draft=kind==="news"?newsDraft.safeParse(candidate):eventDraft.safeParse({...candidate,timing});
  const editorState=JSON.stringify([classId,language,copy,timing]);
  const savedState=useRef(editorState);
  const dirty=savedState.current!==editorState;

  function requestExit(){
    if(busy)return;
    if(!dirty){dismiss();return;}
    discardTrigger.current=backButton.current;
    setDiscardAction("editor");
  }
  useEffect(()=>{
    if(!dirty&&!busy)return;
    const unload=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    const link=(event:MouseEvent)=>{
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;
      const anchor=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download")||anchor.getAttribute("href")?.startsWith("#"))return;
      const target=new URL(anchor.href);
      if(target.origin!==window.location.origin)return;
      event.preventDefault();event.stopPropagation();
      if(busy)return;
      discardTrigger.current=anchor;
      setDiscardAction({href:target.pathname+target.search+target.hash});
    };
    const stopHistory=guardHistoryExit((window as Window&{navigation?:EventTarget}).navigation,()=>{
      if(busy)return;
      discardTrigger.current=backButton.current;
      setDiscardAction("editor");
    });
    window.addEventListener("beforeunload",unload);
    document.addEventListener("click",link,true);
    return()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",link,true);stopHistory();};
  },[dirty,busy]);
  function preview(event:FormEvent){
    event.preventDefault();
    if(!draft.success||busy)return;
    setReview(draft.data);setError("");setNotice("");setSigned(false);
  }
  async function save(){
    if(!review||busy)return;
    setBusy(true);setError("");
    try{
      const result=selected
        ?await command(`${url}/${selected.id}`,"PATCH",{...review,revision:selected.revision,action:"save"},schoolPublishingEntry)
        :await command(url,"POST",review,schoolPublishingEntry);
      savedState.current=editorState;
      setSelected(result);setSigned(true);setNotice(text.saved);
    }catch(problem){setError(timetableError(locale,problem));}
    finally{setBusy(false);}
  }
  async function lifecycle(action:"publish"|"withdraw"){
    if(!selected||busy||action==="publish"&&!signed)return;
    if(action==="withdraw"&&!window.confirm(text.withdrawQuestion))return;
    setBusy(true);setError("");
    try{
      const record=await command(`${url}/${selected.id}`,"PATCH",{revision:selected.revision,action},schoolPublishingEntry);
      setSelected(record);setNotice(action==="publish"?text.publishedDone:text.withdrawnDone);
    }catch(problem){setError(timetableError(locale,problem));}
    finally{setBusy(false);}
  }
  const choice=classes.find((item)=>item.id===classId);
  const reviewName=choice?(locale==="ar"?choice.nameAr:choice.nameDe):(locale==="ar"?record?.classAr:record?.classDe);
  return <div className="auth-form">
    {error&&<p role="alert">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    <ActiveTask/>
    {selected&&<p>{text[selected.state]}</p>}
    {review?<section className="notice auth-form">
      <h2>{text.preview}</h2>
      <p>{review.audience.kind==="school"?text.school:<bdi>{reviewName}</bdi>}</p>
      {"timing" in review&&<EventDate locale={locale} timing={review.timing} zone={options.timezone}/>}
      {originalLocales.map((key)=>{
        const value=review.copy[key];
        return value&&<article className="timetable-day" lang={key} dir={key==="ar"?"rtl":"ltr"} key={key}>
          <h3 dir="auto">{value.title}</h3>
          <p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{value.body}</p>
        </article>;
      })}
      <NativeActionGroup>
        {!signed&&<NativeButton variant="primary" busy={busy} busyLabel={text.busy} onClick={()=>void save()}>{text.save}</NativeButton>}
        {signed&&selected?.state!=="published"&&<NativeButton variant="primary" busy={busy} busyLabel={text.busy} onClick={()=>void lifecycle("publish")}>{text.publish}</NativeButton>}
        <NativeButton disabled={busy} onClick={()=>setReview(undefined)}>{text.edit}</NativeButton>
      </NativeActionGroup>
    </section>:<form className="auth-form" onSubmit={preview}>
      <label>{text.audience}<select value={classId} onChange={(event)=>setClassId(event.target.value)} disabled={busy}>
        <option value="">{locale==="ar"?"اختر المستلمين":"Empfänger auswählen"}</option>
        {options.schoolWide&&<option value="school">{text.school}</option>}
        {existingClass&&!classes.some((item)=>item.id===existingClass)&&<option value={existingClass}>{reviewName}</option>}
        {classes.map((item)=><option key={item.id} value={item.id}>{item.code} · {locale==="ar"?item.nameAr:item.nameDe}</option>)}
      </select></label>
      <label>{text.original}<select value={language} onChange={(event)=>setLanguage(event.target.value as Locale)} disabled={busy}>
        {originalLocales.map((key)=><option key={key} value={key}>{text[key]}</option>)}
      </select></label>
      <div className="comms-segments" role="group" aria-label={locale==="ar"?"لغة النص":"Textsprache"}>{originalLocales.map(key=><button type="button" key={key} aria-pressed={editingLanguage===key} disabled={busy} onClick={()=>setEditingLanguage(key)}>{text[key]}{copy[key].title.trim()&&copy[key].body.trim()?" ✓":""}</button>)}</div>
      {[editingLanguage].map((key)=><fieldset className="auth-form" key={key} disabled={busy}>
        <legend>{text[key]}</legend>
        <label>{text.title}<input dir={key==="ar"?"rtl":"ltr"} required={key===language} value={copy[key].title} maxLength={180}
          onChange={(event)=>setCopy({...copy,[key]:{...copy[key],title:event.target.value}})}/></label>
        <label>{text.body}<textarea dir={key==="ar"?"rtl":"ltr"} required={key===language} value={copy[key].body} maxLength={4000} rows={4}
          onChange={(event)=>setCopy({...copy,[key]:{...copy[key],body:event.target.value}})}/></label>
      </fieldset>)}
      {kind==="event"&&<fieldset className="auth-form" disabled={busy}>
        <legend>{options.timezone}</legend>
        <label><input type="checkbox" checked={allDay} onChange={(event)=>setAllDay(event.target.checked)}/>{text.allDay}</label>
        <label><input type="checkbox" checked={reminderEnabled} onChange={(event)=>setReminderEnabled(event.target.checked)}/>{text.reminder}</label>
        <label>{text.start}<input dir="ltr" type="date" required value={startDate} onChange={(event)=>setStartDate(event.target.value)}/></label>
        {!allDay&&<label>{text.start}<input dir="ltr" type="time" required value={startTime} onChange={(event)=>setStartTime(event.target.value)}/></label>}
        <label><input type="checkbox" checked={hasEnd} onChange={(event)=>{setHasEnd(event.target.checked);
          if(event.target.checked&&!endDate)setEndDate(startDate);}}/>{text.endOptional}</label>
        {hasEnd&&<label>{allDay?text.endDate:text.end}<input dir="ltr" type="date" required value={endDate}
          onChange={(event)=>setEndDate(event.target.value)}/></label>}
        {hasEnd&&!allDay&&<label>{text.end}<input dir="ltr" type="time" required value={endTime} onChange={(event)=>setEndTime(event.target.value)}/></label>}
      </fieldset>}
      <button type="submit" className="primary-button" disabled={!draft.success||busy}>{text.preview}</button>
    </form>}
    <div className="header-actions">
      {selected?.state==="published"&&<button type="button" className="plain-button" disabled={busy} onClick={()=>void lifecycle("withdraw")}>{text.withdraw}</button>}
      <button ref={backButton} type="button" className="plain-button" disabled={busy} onClick={requestExit}>{text.back}</button>
    </div>
    <NativeOverlay open={!!discardAction} trigger={discardTrigger} className={kind==="news"?confirmationStyles.discardConfirmation:"scope-sheet"} aria-label={text.discardQuestion} onDismiss={()=>setDiscardAction(undefined)}>
      <h2>{text.discardQuestion}</h2>
      <NativeActionGroup>
        <NativeButton autoFocus onClick={()=>setDiscardAction(undefined)}>{text.keepDraft}</NativeButton>
        <NativeButton variant="destructive" disabled={busy} onClick={()=>{
          if(!discardAction||busy)return;
          savedState.current=editorState;
          setDiscardAction(undefined);
          if(discardAction==="editor")dismiss();
          else router.push(discardAction.href);
        }}>{text.discardDraft}</NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
  </div>;
}
