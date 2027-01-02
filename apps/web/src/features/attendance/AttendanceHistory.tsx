"use client";

import { NativeButton, NativeScopeSelect } from "../../ui/NativeControls";
import {TeacherLegacyAttendanceGate} from "./LessonAttendance";
import { ActiveTask } from "../../ui/ScreenMode";
import Link from "next/link";
import {useSearchParams} from "next/navigation";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { z } from "zod";
import {
  approvedAttendanceEntry, attendanceCancellationSchema, attendanceCorrectionSchema, attendanceRevisionHistory, attendanceStatus,
  childAttendanceQuery, childSummarySchema, familyAttendanceHistory, schoolDateSchema, staffAttendanceQuery,
  type ApprovedAttendanceEntry, type AttendanceRevisionHistory, type AttendanceStatus, type Locale,
} from "@madrasty/contracts";
import { ApiResponseError,requestApi,requestScopedRead } from "@/api/client";
import { NativeOverlay } from "@/ui/NativeOverlays";
import { guardHistoryExit } from "@/ui/history-exit";
import { StartConversation } from "@/features/comms/StartConversation";
import { Icon } from "@/ui/Icon";
import { useSchoolCommand } from "@/api/commands";
import { dictionary,localizedError } from "@/i18n";
import { useAccountScope, useGuardianSelection } from "@/ui/AccountScope";
import { guardianSelectionLocation } from "@/features/school/guardian-selection";
import { GuardianChildMenu } from "@/features/school/GuardianChildMenu";
import { AsyncSurface } from "@/ui/AsyncSurface";
import { TimetableRead,useTimetableRead } from "@/features/school/timetable/shared";
import {readAttendanceHistoryFilters,writeAttendanceHistoryFilters} from "./history-context";

const copy={
  ar:{title:"تاريخ الحضور",from:"من تاريخ",to:"إلى تاريخ",filter:"عرض السجل",status:"حالة الحضور",all:"كل الحالات",child:"الطفل",
    present:"حاضر",late:"متأخر",absent_unexcused:"غائب بدون عذر",absent_excused:"غائب بعذر",cancelled:"يوم دراسي ملغى",
    preliminary:"أعذار استلمتها المدرسة وفي انتظار الاعتماد",seeExcuse:"عرض إيصال العذر",empty:"لا يوجد حضور معتمد في هذه الفترة.",
    more:"عرض المزيد",detail:"تفاصيل الاعتماد والتصحيحات",back:"العودة إلى سجل الحضور",approval:"الاعتماد الأصلي",correction:"تصحيح معتمد",
    calendar_cancellation:"إلغاء اليوم بعد الاعتماد",correct:"تصحيح الحالة",cancelDate:"إلغاء اليوم الدراسي لهذا الفصل",
    reason:"سبب التصحيح",preview:"مراجعة التغيير",confirm:"اعتماد التصحيح",confirmCancel:"تأكيد إلغاء اليوم",
    current:"الحالة المعتمدة الحالية",after:"الحالة المقترحة",reviewReason:"السبب المحفوظ مع التصحيح",updated:"حُفظ التصحيح.",
    calendarDone:"أُلغي اليوم مع الاحتفاظ بسجل الاعتماد الأصلي.",calendarExplain:"لن يُحتسب اليوم الملغى ضمن إجماليات الحضور.",
    original:"حالة قبل التغيير",date:"اليوم الدراسي",records:"سجل الحضور المعتمد",discard:"هل تريد تجاهل التغييرات غير المحفوظة؟",keep:"متابعة التعديل",leave:"تجاهل التغييرات",conflict:"تغيّر السجل. راجع أحدث نسخة قبل الاعتماد."},
  de:{title:"Anwesenheitsverlauf",from:"Ab Datum",to:"Bis Datum",filter:"Verlauf anzeigen",status:"Anwesenheitsstatus",all:"Alle Status",child:"Kind",
    present:"Anwesend",late:"Verspätet",absent_unexcused:"Unentschuldigt abwesend",absent_excused:"Entschuldigt abwesend",cancelled:"Unterrichtstag abgesagt",
    preliminary:"Eingegangene Entschuldigungen vor Freigabe",seeExcuse:"Entschuldigungsbeleg anzeigen",empty:"Für diesen Zeitraum liegt keine bestätigte Anwesenheit vor.",
    more:"Weitere anzeigen",detail:"Bestätigung und Korrekturen",back:"Zurück zum Anwesenheitsverlauf",approval:"Ursprüngliche Bestätigung",correction:"Bestätigte Korrektur",
    calendar_cancellation:"Absage nach Bestätigung",correct:"Anwesenheitsstatus korrigieren",cancelDate:"Unterrichtstag für diese Klasse absagen",
    reason:"Begründung der Korrektur",preview:"Änderung prüfen",confirm:"Korrektur bestätigen",confirmCancel:"Absage des Tages bestätigen",
    current:"Aktuell bestätigter Status",after:"Vorgeschlagener Status",reviewReason:"Hinterlegte Begründung",updated:"Die Korrektur wurde gespeichert.",
    calendarDone:"Der Tag wurde abgesagt. Die ursprüngliche Bestätigung bleibt erhalten.",calendarExplain:"Der abgesagte Tag zählt nicht zur Anwesenheitsstatistik.",
    original:"Vorheriger Status",date:"Schultag",records:"Bestätigte Anwesenheit",discard:"Ungespeicherte Änderungen verwerfen?",keep:"Weiter bearbeiten",leave:"Änderungen verwerfen",conflict:"Der Datensatz hat sich geändert. Prüfe vor der Bestätigung die aktuelle Fassung."},
} as const;

type Filters={from:string;to:string;status:string};
const guardianPeriods=["all","month","custom","current_month"] as const;
type GuardianPeriod=typeof guardianPeriods[number];
function guardianHistoryLocationKey(query:Pick<URLSearchParams,"get">){
  return JSON.stringify([query.get("from"),query.get("to"),query.get("status"),query.get("period")]);
}
function attendanceMonthBounds(value:string):Pick<Filters,"from"|"to">|undefined {
  if(!/^\d{4}-\d{2}$/.test(value))return;
  const from=value+"-01";
  if(!schoolDateSchema.safeParse(from).success)return;
  const next=new Date(from+"T12:00:00Z");
  next.setUTCMonth(next.getUTCMonth()+1,0);
  const to=next.toISOString().slice(0,10);
  if(schoolDateSchema.safeParse(to).success)return {from,to};
}
function attendancePeriod(raw:string|null,filters:Filters):GuardianPeriod {
  const mode=guardianPeriods.find(period=>period===raw);
  const bounded=!!(filters.from||filters.to);
  if(mode==="month"&&bounded){
    const exactMonth=attendanceMonthBounds(filters.from.slice(0,7));
    return exactMonth?.from===filters.from&&exactMonth.to===filters.to?"month":"custom";
  }
  if(bounded&&(mode==="current_month"||mode==="all"))return "custom";
  return mode??(bounded?"custom":"current_month");
}
function guardianAttendanceQuery(filters:Filters,mode:GuardianPeriod){
  const period=mode==="current_month"||mode==="month"&&!filters.from&&!filters.to?"current_month":undefined;
  return childAttendanceQuery.safeParse({limit:30,from:filters.from||undefined,to:filters.to||undefined,status:filters.status||undefined,period});
}
function guardianAttendanceChild<T extends {id:string}>(items:readonly T[],requested?:string):
  {kind:"allowed";child:T}|{kind:"empty"|"removed"} {
  const child=requested?items.find(item=>item.id===requested):items[0];
  return child?{kind:"allowed",child}:{kind:requested?"removed":"empty"};
}
function guardianHistoryPage(data:ReturnType<typeof familyAttendanceHistory.parse>,child:string,query:URLSearchParams){
  const bounds=query.get("period")==="current_month"&&data.summary?attendanceMonthBounds(data.summary.schoolDate.slice(0,7)):undefined;
  const from=query.get("from")??bounds?.from,to=query.get("to")??bounds?.to;
  const within=(day:string)=>(!from||from<=day)&&(!to||day<=to);
  if(data.entries.some(entry=>entry.studentId!==child||!within(entry.schoolDate))
    ||new Set(data.entries.map(entry=>entry.id)).size!==data.entries.length
    ||data.ownPreliminary.some(entry=>!within(entry.schoolDate))
    ||new Set(data.ownPreliminary.map(entry=>entry.id)).size!==data.ownPreliminary.length)
    throw new ApiResponseError(404,"not_found","error.notFound");
  return data;
}

// Keep native calendar interaction and ISO query values, while displaying the
// selected school date independently of the browser's own field locale.
function AttendanceDateField({locale,label,type,value,onChange,disabled=false}:{locale:Locale;label:string;type:"date"|"month";value:string;onChange:(value:string)=>void;disabled?:boolean}){
  const id="attendance-date-"+useId().replace(/[^a-zA-Z0-9_-]/g,"");
  const language=locale==="ar"?"ar-EG":"de-DE";
  const [nativeMonth,setNativeMonth]=useState(true);
  useEffect(()=>{
    if(type==="month"){const probe=document.createElement("input");probe.type="month";setNativeMonth(probe.type==="month");}
  },[type]);
  const monthFallback=type==="month"&&!nativeMonth;
  const iso=type==="month"?value+"-01":value;
  const day=new Date(iso+"T12:00:00Z");
  const valid=!!value&&!Number.isNaN(day.getTime())&&day.toISOString().slice(0,10)===iso;
  const prompt=type==="month"?(locale==="ar"?"اختيار شهر":"Monat wählen"):(locale==="ar"?"اختيار التاريخ":"Datum wählen");
  const display=valid?new Intl.DateTimeFormat(language,type==="month"
    ?{month:"long",year:"numeric",timeZone:"UTC"}
    :{day:"2-digit",month:"2-digit",year:"numeric",timeZone:"UTC"}).format(day):prompt;
  return <label>{label}
    <input type={monthFallback?"date":type} value={valid?(monthFallback?iso:value):""} lang={language} dir="ltr"
      aria-label={label} aria-describedby={id} disabled={disabled} onChange={event=>onChange(monthFallback?event.target.value.slice(0,7):event.target.value)}/>
    <small id={id} className="date-format-hint"><bdi>{display}</bdi></small>
  </label>;
}

const childrenSchema=childSummarySchema.array();
const staffRows=approvedAttendanceEntry.array();
const affected=(error:unknown)=>error instanceof ApiResponseError&&[401,403,404].includes(error.status);

function message(locale:Locale,error:unknown){
  return error instanceof ApiResponseError?localizedError(locale,error.messageKey):dictionary(locale)["error.unavailable"];
}

type AttendanceHistoryProps={locale:Locale;childId?:string;classId?:string;rowId?:string};
export function AttendanceHistory(props:AttendanceHistoryProps){
  const {persona}=useAccountScope();
  return persona==="teacher"?<TeacherLegacyAttendanceGate locale={props.locale}>{archive=><AttendanceHistoryContent {...props} archive={archive}/>}</TeacherLegacyAttendanceGate>:<AttendanceHistoryContent {...props}/>;
}
function AttendanceHistoryContent({locale,childId,classId,rowId,archive=false}:AttendanceHistoryProps&{archive?:boolean}){
  const text=copy[locale],{persona,accountId,sessionId}=useAccountScope();
  const guardianSelection=useGuardianSelection();
  const routeParams=useSearchParams();
  const [row,setRow]=useState(rowId);
  const [staffBrowseMounted,setStaffBrowseMounted]=useState(!rowId||persona!=="teacher");
  const staffHistoryReturnFocus=useRef<{id:string;top:number}|null>(null);
  const staffHistoryViewport=()=>document.getElementById("school-content");
  const staffHeading=useRef<HTMLHeadingElement>(null);
  const [draft,setDraft]=useState(()=>readAttendanceHistoryFilters(routeParams));
  const [filter,setFilter]=useState(()=>readAttendanceHistoryFilters(routeParams));
  const [validation,setValidation]=useState("");
  const readPeriod=()=>attendancePeriod(routeParams.get("period"),readAttendanceHistoryFilters(routeParams));
  const [period,setPeriod]=useState(readPeriod);
  const [appliedPeriod,setAppliedPeriod]=useState(readPeriod);
  const [guardianValid,setGuardianValid]=useState(()=>guardianAttendanceQuery(readAttendanceHistoryFilters(routeParams),readPeriod()).success);
  const periodLabel=locale==="ar"?"الفترة":"Zeitraum";
  const periodOptions=[["current_month",locale==="ar"?"هذا الشهر":"Dieser Monat"],["month",locale==="ar"?"اختيار شهر":"Monat wählen"],["all",locale==="ar"?"الكل":"Alle"],["custom",locale==="ar"?"فترة مخصصة":"Benutzerdefiniert"]] as const;
  const guardian=persona==="guardian";
  const teacher=persona==="teacher";
  const staffHistorySelection=teacher?row:undefined;
  function showStaffRow(id:string){
    staffHistoryReturnFocus.current={id,top:staffHistoryViewport()?.scrollTop??0};
    const query=new URLSearchParams(window.location.search);query.set("row",id);
    window.history.pushState({staffHistoryRow:id},"",window.location.pathname+"?"+query+window.location.hash);
    setRow(id);
  }
  function closeStaffRow(){
    if(staffHistoryReturnFocus.current?.id===staffHistorySelection&&window.history.state?.staffHistoryRow===staffHistorySelection){
      window.history.back();return;
    }
    const query=new URLSearchParams(window.location.search);query.delete("row");
    window.history.replaceState(null,"",window.location.pathname+(query.size?"?"+query:"")+window.location.hash);
    setStaffBrowseMounted(true);setRow(undefined);
  }
  useEffect(()=>{
    if(!teacher)return;
    const selected=z.uuid().safeParse(routeParams.get("row")).data;
    setRow(selected);
    if(!selected)setStaffBrowseMounted(true);
  },[routeParams,teacher]);
  useEffect(()=>{
    if(!teacher)return;
    const frame=requestAnimationFrame(()=>{
      const area=staffHistoryViewport();
      if(staffHistorySelection){if(area)area.scrollTop=0;return;}
      const position=staffHistoryReturnFocus.current;
      if(position){
        if(area)area.scrollTop=position.top;
        const rowButton=document.getElementById("staff-history-row-"+position.id);
        (rowButton instanceof HTMLButtonElement&&!rowButton.disabled?rowButton:staffHeading.current)?.focus({preventScroll:true});
        staffHistoryReturnFocus.current=null;
      }else if(rowId&&staffBrowseMounted)staffHeading.current?.focus({preventScroll:true});
    });
    return()=>cancelAnimationFrame(frame);
  },[staffHistorySelection,staffBrowseMounted,teacher,rowId]);
  const [refresh,setRefresh]=useState(0);
  const [guardianAction,setGuardianAction]=useState(false);
  const guardianActionRef=useRef(false);
  const reportGuardianAction=useCallback((active:boolean)=>{guardianActionRef.current=active;setGuardianAction(active);},[]);
  const filterLocation=guardianHistoryLocationKey(routeParams);
  const guardianFilterEcho=useRef<string|null>(null);
  useEffect(()=>{
    if(guardian){
      if(filterLocation!==guardianHistoryLocationKey(new URLSearchParams(window.location.search)))return;
      if(guardianFilterEcho.current===filterLocation){guardianFilterEcho.current=null;return;}
    }
    const restored=readAttendanceHistoryFilters(routeParams),mode=readPeriod();
    setDraft(restored);setFilter(restored);setPeriod(mode);setAppliedPeriod(mode);
    if(guardian){
      const valid=guardianAttendanceQuery(restored,mode).success;
      setGuardianValid(valid);setValidation(valid?"":dictionary(locale)["error.validation"]);
    }
  },[filterLocation,guardian,locale]);
  type Children=ReturnType<typeof childrenSchema.parse>;
  const loadChildren=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<Children>>)=>{
    const seen=new Set<string>(),ids=new Set<string>(),children:Children=[];
    let next:`/${string}`|undefined=path;
    while(next){
      const {data,meta}=await read(next);
      for(const child of data){
        if(ids.has(child.id))throw new ApiResponseError(422,"unavailable","error.unavailable");
        ids.add(child.id);children.push(child);
      }
      const cursor=meta?.nextCursor;
      if(cursor&&seen.has(cursor))throw new ApiResponseError(422,"unavailable","error.unavailable");
      next=cursor?`/me/children?limit=100&cursor=${encodeURIComponent(cursor)}`:undefined;
      if(cursor)seen.add(cursor);
    }
    return children;
  },[]);
  const childOptions=useTimetableRead(guardian?"/me/children?limit=100":null,childrenSchema,refresh,loadChildren);
  const previousChild=useRef<{lease:string;child:Children[number]}|undefined>(undefined);
  const [choice,setChoice]=useState<{route?:string;id:string}>();
  const preferred=choice?.route===childId&&choice?choice.id:childId??guardianSelection.childId;
  const childLease=JSON.stringify([accountId,sessionId,persona]);
  const childCatalogReady=guardian&&guardianSelection.ready&&!!childOptions.value?.data&&!childOptions.value.error
    &&!childOptions.pending&&childOptions.value.readRevision===refresh;
  const resolved=childCatalogReady?guardianAttendanceChild(childOptions.value?.data??[],preferred):undefined;
  const selectedChild=resolved?.kind==="allowed"?resolved.child:
    !childCatalogReady&&!affected(childOptions.value?.error)&&previousChild.current?.lease===childLease
      &&previousChild.current?.child.id===preferred?previousChild.current.child:undefined;
  useLayoutEffect(()=>{
    if(resolved?.kind==="allowed"){
      previousChild.current={lease:childLease,child:resolved.child};
      if(guardianSelection.childId!==resolved.child.id)guardianSelection.rememberChild(resolved.child.id);
    }else if(resolved){previousChild.current=undefined;}
  },[childLease,resolved?.kind,selectedChild?.id,guardianSelection.childId,guardianSelection.rememberChild]);
  function chooseGuardian(id:string){
    if(guardianActionRef.current||!childCatalogReady||id===selectedChild?.id||!childOptions.value?.data?.some(child=>child.id===id))return;
    setChoice({route:childId,id});guardianSelection.rememberChild(id);
    const current=window.location.pathname+window.location.search+window.location.hash;
    const destination=guardianSelectionLocation(current,id);
    if(destination&&destination!==current)window.history.replaceState(null,"",destination);
  }
  useEffect(()=>{
    const reload=()=>{if(!guardianActionRef.current)setRefresh((count)=>count+1);};
    window.addEventListener("focus",reload);
    if(guardian)window.addEventListener("online",reload);
    return()=>{
      window.removeEventListener("focus",reload);
      if(guardian)window.removeEventListener("online",reload);
    };
  },[guardian]);
  const params=new URLSearchParams({limit:"30"});
  if(filter.from)params.set("from",filter.from);
  if(filter.to)params.set("to",filter.to);
  if(filter.status)params.set("status",filter.status);
  if(guardian&&(appliedPeriod==="current_month"||(appliedPeriod==="month"&&!filter.from&&!filter.to)))params.set("period","current_month");
  if(!guardian&&classId)params.set("classId",classId);
  const current=selectedChild?.id;
  function applyGuardian(next:Filters,mode=period){
    if(guardianActionRef.current)return;
    setDraft(next);setPeriod(mode);
    if(!guardianAttendanceQuery(next,mode).success){setValidation(dictionary(locale)["error.validation"]);return;}
    setValidation("");setFilter(next);setAppliedPeriod(mode);setGuardianValid(true);
    const query=writeAttendanceHistoryFilters(new URLSearchParams(window.location.search),next);
    query.set("period",mode);
    const destination=window.location.pathname+"?"+query+window.location.hash;
    if(destination!==window.location.pathname+window.location.search+window.location.hash){
      guardianFilterEcho.current=guardianHistoryLocationKey(query);
      window.history.replaceState(null,"",destination);
    }
  }

  const historyBrowse=<>
      <form className={guardian ? "auth-form guardian-attendance-filters" : "staff-history-filters auth-form"} onSubmit={(event)=>{
        event.preventDefault();
        if(guardian){applyGuardian(draft);return;}
        const query=staffAttendanceQuery.safeParse({from:draft.from||undefined,to:draft.to||undefined,status:draft.status||undefined});
        if(query.success){
          setFilter(draft);setValidation("");
          const next=writeAttendanceHistoryFilters(new URLSearchParams(routeParams.toString()),draft);
          staffHistoryReturnFocus.current=null;
          window.history.replaceState(null,"",window.location.pathname+(next.size?`?${next}`:"")+window.location.hash);
        }
        else setValidation(dictionary(locale)["error.validation"]);
      }}>
        {guardian&&<TimetableRead locale={locale} result={childOptions} showRefresh shape="roster">{(values)=>values.length?
          <div className="guardian-inline-scope"><GuardianChildMenu locale={locale} choices={values} selected={selectedChild}
            enabled={childCatalogReady&&!guardianAction} onSelect={chooseGuardian}/></div>
          :resolved?.kind==="empty"?<AsyncSurface locale={locale} state={{kind:"empty"}}/>:null}</TimetableRead>}
        {guardian&&resolved?.kind==="removed"&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
        {guardian&&<label className="attendance-period-row"><Icon name="calendar"/><span>{periodLabel}</span>
          <bdi className="attendance-select-value" aria-hidden="true">{periodOptions.find(([value])=>value===period)?.[1]??periodOptions[0][1]}</bdi>
          <select aria-label={periodLabel} value={period} disabled={!current||!childCatalogReady||guardianAction} onChange={event=>{
            const mode=guardianPeriods.find(option=>option===event.target.value);if(mode)applyGuardian({...draft,from:"",to:""},mode);
          }}>{periodOptions.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><Icon name="chevron"/></label>}
        {guardian&&period==="month"&&<AttendanceDateField locale={locale} label={locale==="ar"?"الشهر":"Monat"} type="month" value={draft.from.slice(0,7)} disabled={!current||!childCatalogReady||guardianAction} onChange={month=>{
          if(!month){applyGuardian({...draft,from:"",to:""},"month");return;}
          const bounds=attendanceMonthBounds(month);
          if(bounds)applyGuardian({...draft,...bounds},"month");
        }}/>}
        {guardian&&period==="custom"&&<>
          <AttendanceDateField locale={locale} label={text.from} type="date" value={draft.from} disabled={!current||!childCatalogReady||guardianAction} onChange={from=>applyGuardian({...draft,from})}/>
          <AttendanceDateField locale={locale} label={text.to} type="date" value={draft.to} disabled={!current||!childCatalogReady||guardianAction} onChange={to=>applyGuardian({...draft,to})}/>
        </>}
        {!guardian&&<>
          <AttendanceDateField locale={locale} label={text.from} type="date" value={draft.from} onChange={from=>setDraft({...draft,from})}/>
          <AttendanceDateField locale={locale} label={text.to} type="date" value={draft.to} onChange={to=>setDraft({...draft,to})}/>
        </>}
        {!guardian&&<label>{text.status}<NativeScopeSelect value={draft.status} onChange={(event)=>setDraft({...draft,status:event.target.value})}>
          <option value="">{text.all}</option>
          {[...attendanceStatus.options,"cancelled" as const].map((option)=><option key={option} value={option}>{text[option]}</option>)}
        </NativeScopeSelect></label>}
        {!guardian&&<NativeButton type="submit" variant="primary">{text.filter}</NativeButton>}
        {validation&&<p role="alert">{validation}</p>}
        {guardian&&validation&&<NativeButton disabled={guardianAction} onClick={()=>applyGuardian({from:"",to:"",status:""},"current_month")}>
          {dictionary(locale).clearFilter}
        </NativeButton>}
      </form>
      {(!guardian||current&&guardianValid)&&<HistoryRows key={current??persona} locale={locale} child={current}
        paused={guardian&&!childCatalogReady} params={params.toString()} refresh={refresh} open={teacher?showStaffRow:undefined}
        onGuardianAction={guardian?reportGuardianAction:undefined}
        filtered={!!(filter.from||filter.to||filter.status||classId)} selectedStatus={filter.status}
        changeStatus={guardian?(status)=>applyGuardian({...filter,status},appliedPeriod):undefined}/>}
  </>;
  const historyContent=<>
    <h1 ref={staffHeading} tabIndex={-1}>{archive?(locale==="de"?"Frühere tägliche Anwesenheit":"سجل الحضور اليومي السابق"):text.title}</h1>
    {archive&&<p>{locale==="de"?"Archiv · Nur zur Ansicht":"الأرشيف · للعرض فقط"}</p>}
    {!teacher&&!guardian&&<p>{locale==="de"?"Nur bestätigte Anwesenheit · Schreibgeschützt":"عرض الحضور المعتمد فقط · للقراءة فقط"}</p>}
    {staffHistorySelection&&<RecordHistory key={staffHistorySelection} locale={locale} id={staffHistorySelection} classId={classId} revision={refresh} close={closeStaffRow} archive={archive}/>}
    {guardian?historyBrowse:staffBrowseMounted?<div hidden={!!staffHistorySelection}>{historyBrowse}</div>:null}
  </>;
  return guardian?historyContent:<div className="staff-history">{historyContent}</div>;
}

type HistoryPage={
  entries:ApprovedAttendanceEntry[];
  ownPreliminary: ReturnType<typeof familyAttendanceHistory.parse>["ownPreliminary"];
  cursor?:string;
  summary?:ReturnType<typeof familyAttendanceHistory.parse>["summary"];
};
function HistoryRows({locale,child,params,refresh,open,selectedStatus,changeStatus,filtered,paused=false,onGuardianAction}:{
  locale:Locale;child?:string;params:string;refresh:number;open?:(id:string)=>void;selectedStatus:string;changeStatus?:(status:string)=>void;filtered:boolean;paused?:boolean;onGuardianAction?:(active:boolean)=>void;
}){
  const text=copy[locale],{accountId,sessionId,persona}=useAccountScope();
  const scopedChild=persona==="guardian"?child:undefined;
  const path=scopedChild?`/children/${scopedChild}/attendance?${params}` as const:`/attendance/history?${params}` as const;
  const scope=JSON.stringify([accountId,sessionId,persona,path]);
  const [result,setResult]=useState<{scope:string;page?:HistoryPage;error?:unknown;confirmedAt?:string}>();
  const [attempt,setAttempt]=useState(0);
  const [pending,setPending]=useState<string>();
  const [loading,setLoading]=useState<string>();
  const [actionId,setActionId]=useState<string>();
  const [failure,setFailure]=useState<{scope:string;text:string}>();
  const moreFlight=useRef<AbortController|null>(null);
  const known=result?.scope===scope?result:undefined;
  const latestPageRef=useRef(known?.page);latestPageRef.current=known?.page;
  const retry=()=>setAttempt((count)=>count+1);
  const request=useCallback(async (url:`/${string}`,signal:AbortSignal,initial=false):Promise<HistoryPage>=>{
    if(scopedChild){
      const {data,meta}=await requestScopedRead(scope,url,familyAttendanceHistory,persona,signal,initial);
      const verified=guardianHistoryPage(data,scopedChild,new URLSearchParams(params));
      return {...verified,cursor:meta?.nextCursor};
    }
    if(persona==="guardian")throw new ApiResponseError(404,"not_found","error.notFound");
    const {data,meta}=await requestScopedRead(scope,url,staffRows,persona,signal,initial);
    return {entries:data,ownPreliminary:[],cursor:meta?.nextCursor};
  },[scopedChild,scope,persona,params]);
  useEffect(()=>{
    const controller=new AbortController();
    moreFlight.current?.abort();moreFlight.current=null;
    if(paused){
      setPending(undefined);setLoading(undefined);
      return ()=>controller.abort();
    }
    setPending(scope);setLoading(undefined);setFailure(undefined);
    const count=scopedChild?latestPageRef.current?.entries.length??0:0;
    async function reread(){
      const first=await request(path,controller.signal,refresh===0&&attempt===0);
      if(!scopedChild||!first.cursor||first.entries.length>=count)return first;
      const requested=new Set<string>(),entries=new Map(first.entries.map(entry=>[entry.id,entry]));
      let cursor=first.cursor;
      while(!controller.signal.aborted&&cursor&&entries.size<count){
        if(requested.has(cursor))throw new Error("Guardian attendance cursor did not advance");
        requested.add(cursor);
        const next=await request(`${path}&cursor=${encodeURIComponent(cursor)}`,controller.signal);
        for(const row of next.entries)if(!entries.has(row.id))entries.set(row.id,row);
        if(!next.cursor)return {...first,entries:[...entries.values()],cursor:undefined};
        cursor=next.cursor;
      }
      return {...first,entries:[...entries.values()],cursor};
    }
    void reread().then((page)=>{
      if(!controller.signal.aborted)setResult({scope,page,confirmedAt:new Date().toISOString()});
    }).catch((error)=>{
      if(!controller.signal.aborted)setResult((old)=>affected(error)||old?.scope!==scope?{scope,error}:{...old,error});
    }).finally(()=>{if(!controller.signal.aborted)setPending(undefined);});
    return()=>{controller.abort();moreFlight.current?.abort();moreFlight.current=null;};
  },[path,refresh,attempt,scope,request,paused,scopedChild]);

  async function more(){
    const before=known?.page;
    if(paused||actionId||!before?.cursor||moreFlight.current||pending===scope||known?.error)return;
    const controller=new AbortController();moreFlight.current=controller;
    setLoading(scope);setFailure(undefined);
    try{
      const page=await request(`${path}&cursor=${encodeURIComponent(before.cursor)}`,controller.signal);
      if(controller.signal.aborted)return;
      if(page.cursor===before.cursor)throw new Error("Attendance cursor did not advance");
      const seen=new Set(before.entries.map(entry=>entry.id));
      setResult((old)=>old?.scope===scope&&old.page===before?{scope,confirmedAt:new Date().toISOString(),
        page:{...page,summary:before.summary,ownPreliminary:before.ownPreliminary,entries:[...before.entries,...page.entries.filter(entry=>!seen.has(entry.id))]}}:old);
    }catch(error){
      if(controller.signal.aborted)return;
      if(affected(error))setResult({scope,error});
      else setFailure({scope,text:message(locale,error)});
    }finally{
      if(moreFlight.current===controller){moreFlight.current=null;setLoading(undefined);}
    }
  }
  const page=known?.page;
  const currentList=!!page&&!known?.error&&pending!==scope&&!paused;
  const content=page?<>
      {child&&page.summary&&changeStatus&&<AttendanceSummary locale={locale} summary={page.summary} selected={selectedStatus} change={changeStatus} enabled={currentList&&!actionId}/>}
      {child&&page.ownPreliminary.length>0&&<section className="auth-card">
        <h2>{text.preliminary}</h2>
        <ul className="group-list">{page.ownPreliminary.map((entry)=><li className="group-row" key={entry.id}>
          <bdi>{new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:"UTC"}).format(new Date(entry.schoolDate+"T12:00:00Z"))}</bdi>
          {currentList&&!actionId&&<Link className="plain-button" href={`/${locale}/school/children/${child}/excuse?date=${entry.schoolDate}`}>{text.seeExcuse}</Link>}
        </li>)}</ul>
      </section>}
      <section className={child ? "auth-card guardian-attendance-history" : "staff-history-records"} aria-label={text.records}
        data-history-state={child?(currentList?"current":"retained"):undefined}>
        {child&&<h2 className="attendance-history-heading">{locale==="ar"?"السجل":"Verlauf"}</h2>}
        {child&&!page.entries.length&&<AsyncSurface locale={locale} state={{kind:"empty",filtered:filtered,message:filtered?undefined:text.empty}}/>}
        {page.entries.length > 0 && <ul className="group-list">{page.entries.map((entry,index)=><li className={child?"timetable-day":"staff-history-record"} key={entry.id}>
          {(entry.schoolDate.slice(0,7)!==page.entries[index-1]?.schoolDate.slice(0,7))&&child&&<h3>{new Intl.DateTimeFormat(locale,{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(entry.schoolDate+"T12:00:00Z"))}</h3>}
          <bdi>{new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:"UTC"}).format(new Date(entry.schoolDate+"T12:00:00Z"))}</bdi>{(!child||entry.classId!==page.entries[index-1]?.classId)&&<> · <bdi>{locale==="ar"?entry.classNameAr:entry.classNameDe}</bdi></>}
          {!child&&<p><bdi>{entry.studentName}</bdi> · <bdi dir="ltr">{entry.studentNumber}</bdi></p>}
          <p>{entry.status?text[entry.status]:text.cancelled}</p>
          {child&&currentList&&entry.status==="absent_unexcused"&&(!actionId||actionId===entry.id)&&<StartConversation locale={locale}
            target={{kind:"office",id:"student_affairs"}} context={{kind:"attendance",id:entry.id}}
            onPending={active=>{setActionId(active?entry.id:undefined);onGuardianAction?.(active);}}/>}
          {open&&<NativeButton id={`staff-history-row-${entry.id}`} variant="secondary" disabled={!currentList} aria-label={`${text.detail}: ${entry.studentName}`} onClick={()=>open(entry.id)}>{text.detail}</NativeButton>}
        </li>)}</ul>}
        {page.cursor&&<NativeButton variant="secondary" onClick={()=>void more()} disabled={!currentList||!!actionId} busy={loading===scope} busyLabel={dictionary(locale).pending}>{text.more}</NativeButton>}
        {failure?.scope===scope&&<p role="alert">{failure.text}</p>}
      </section>
    </>:undefined;
  if(known?.error&&affected(known.error))return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
  if(known?.error&&!page)return <AsyncSurface locale={locale} state={{kind:typeof navigator!=="undefined"&&!navigator.onLine?"offline":"error",message:message(locale,known.error),retry}}/>;
  const emptyStaff=page&&!child&&!page.entries.length&&!page.cursor;
  const displayed=emptyStaff?<AsyncSurface locale={locale} state={{kind:"empty",filtered,message:text.empty}}/>:content;
  return <AsyncSurface locale={locale} state={known?.error&&known.confirmedAt?
    {kind:"stale",content:displayed,lastConfirmed:known.confirmedAt,retry}:
    page?(pending===scope||paused)?{kind:"refreshing",content:displayed,lastConfirmed:known?.confirmedAt}:{kind:"ready",content:displayed}:
      {kind:"initialLoading",shape:"records"}}/>;
}

function AttendanceSummary({locale,summary,selected,change,enabled}:{locale:Locale;summary:NonNullable<HistoryPage["summary"]>;
  selected:string;change:(status:string)=>void;enabled:boolean;
}){
  const statuses=["present","late","absent_excused","absent_unexcused"] as const;
  const total=statuses.reduce((sum,key)=>sum+summary[key],0);
  const ratio=total?(summary.present+summary.late)/total:0;
  const statusOptions=[["",copy[locale].all],...attendanceStatus.options.map(status=>[status,copy[locale][status]] as const)] as const;
  return <>
    <section className="attendance-summary">
    <div className="attendance-ring">
      <small>{locale==="ar"?"الحضور":"Anwesenheit"}</small><strong className="confirmed-number">{total?new Intl.NumberFormat(locale,{style:"percent",maximumFractionDigits:0}).format(ratio):"—"}</strong><small className="confirmed-number">{new Intl.NumberFormat(locale).format(total)} {locale==="ar"?"أيام مؤكدة":"bestätigte Tage"}</small>
    </div>
    <div className="attendance-summary-counts">
      {statuses.map(status=><button type="button" key={status} aria-pressed={selected===status} disabled={!enabled}
        onClick={()=>change(selected===status?"":status)}><span className="attendance-dot" data-status={status} aria-hidden="true"/>
        <span>{copy[locale][status]}</span><strong className="confirmed-number">{new Intl.NumberFormat(locale).format(summary[status])}</strong></button>)}
    </div>
    {!total&&<p>{copy[locale].empty}</p>}
    </section>
    <label className="attendance-period-row attendance-status-row"><span>{locale==="ar"?"الحالة":"Status"}</span>
      <bdi className="attendance-select-value" aria-hidden="true">{statusOptions.find(([value])=>value===selected)?.[1]??copy[locale].all}</bdi>
      <select aria-label={copy[locale].status} value={selected} disabled={!enabled} onChange={event=>change(event.target.value)}>{statusOptions.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><Icon name="chevron"/></label>
  </>;
}

type AttendanceReview={mode:"correct"|"cancel";rowRevision:number;approvalRevision:number;sheetId:string;reason:string;status?:AttendanceStatus};

export function RecordHistory({locale,id,classId,revision=0,close,archive=false}:{locale:Locale;id:string;classId?:string;revision?:number;close:()=>void;archive?:boolean}){
  const text=copy[locale],{persona}=useAccountScope(),command=useSchoolCommand(persona);
  const [refresh,setRefresh]=useState(0);
  const [mode,setMode]=useState<"correct"|"cancel">();
  const [status,setStatus]=useState<AttendanceStatus>();
  const [reason,setReason]=useState("");
  const [review,setReview]=useState<AttendanceReview>();
  const [pending,setPending]=useState(false);
  const [invalidated,setInvalidated]=useState(false);
  const [denied,setDenied]=useState(false);
  const [notice,setNotice]=useState<{text:string;error:boolean}>();
  const [discard,setDiscard]=useState<(()=>void)>();
  const version=refresh+revision;
  const flight=useRef(false);
  const active=useRef(true);
  const heading=useRef<HTMLHeadingElement>(null);
  const taskHeading=useRef<HTMLHeadingElement>(null);
  const reviewFocus=useRef<HTMLHeadingElement>(null);
  const statusNotice=useRef<HTMLParagraphElement>(null);
  const launcher=useRef<HTMLButtonElement|null>(null);
  const localBack=useRef<HTMLButtonElement>(null);
  const exitTrigger=useRef<HTMLElement|null>(null);
  const correctionDiscardFocus=useRef<HTMLButtonElement>(null);
  const releaseHistory=useRef<(()=>void)|null>(null);
  const load=useCallback<NonNullable<Parameters<typeof useTimetableRead<AttendanceRevisionHistory>>[3]>>(
    async (path,read)=>{
      const {data}=await read(path);
      if(data.row.id!==id||(classId&&data.classId!==classId))throw new ApiResponseError(404,"not_found","error.unavailable");
      return {...data,readVersion:version};
    },[id,classId,version]);
  // Keep the original wire schema; attach local freshness metadata only after the exact owner read.
  const record=useTimetableRead(`/attendance/rows/${id}/history`,attendanceRevisionHistory,version,load);
  const value=record.value?.data as (AttendanceRevisionHistory&{readVersion:number})|undefined;
  const currentAuthority=persona==="teacher"&&!archive&&!denied&&!invalidated&&!record.pending&&!record.value?.error&&value?.readVersion===version;
  const dirty=!!mode&&(reason.trim()!==""||status!==undefined);
  const showEditor=!!mode;
  const canUse=(kind:"correct"|"cancel",entry:AttendanceRevisionHistory)=>kind==="correct"?entry.canCorrect:entry.canCancel;
  const canSubmitStatus=(selected:AttendanceStatus|undefined,entry:AttendanceRevisionHistory)=>!!selected&&selected!==entry.row.status&&
    (!entry.calendarCancelled||selected!=="absent_unexcused");

  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  useEffect(()=>{heading.current?.focus({preventScroll:true});},[]);
  useEffect(()=>{if(showEditor)taskHeading.current?.focus();},[showEditor]);
  useEffect(()=>{if(review)reviewFocus.current?.focus();},[review]);
  useEffect(()=>{if(notice)statusNotice.current?.focus();},[notice]);
  useEffect(()=>{
    if(!discard)return;
    const frame=requestAnimationFrame(()=>correctionDiscardFocus.current?.focus({preventScroll:true}));
    return()=>cancelAnimationFrame(frame);
  },[discard]);
  function leaveTask(){
    setMode(undefined);setReview(undefined);setReason("");setStatus(undefined);
    setInvalidated(false);
    requestAnimationFrame(()=>{(launcher.current?.isConnected&&!launcher.current.disabled?launcher.current:heading.current)?.focus();});
  }
  function requestExit(action:()=>void,trigger?:HTMLElement|null){
    if(flight.current)return;
    if(dirty){exitTrigger.current=trigger??null;setDiscard(()=>action);}
    else action();
  }
  useEffect(()=>{
    if(!dirty&&!pending)return;
    const beforeunload=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    window.addEventListener("beforeunload",beforeunload);
    const remove=guardHistoryExit((window as Window&{navigation?:EventTarget}).navigation,()=>{
      if(flight.current)return;
      exitTrigger.current=localBack.current;
      setDiscard(()=>()=>{releaseHistory.current?.();leaveTask();window.history.back();});
    });
    releaseHistory.current=remove;
    return()=>{remove();releaseHistory.current=null;window.removeEventListener("beforeunload",beforeunload);};
  },[dirty,pending]);
  function start(next:"correct"|"cancel",trigger:HTMLButtonElement){
    if(!value||!currentAuthority||!canUse(next,value)||flight.current)return;
    launcher.current=trigger;setMode(next);setStatus(undefined);setReason("");setReview(undefined);setNotice(undefined);
  }
  function expectedReview():AttendanceReview|undefined {
    if(!mode||!value||!currentAuthority||!canUse(mode,value)||!reason.trim()||
      mode==="correct"&&!canSubmitStatus(status,value))return;
    return {mode,rowRevision:value.row.revision,approvalRevision:value.approvalRevision,sheetId:value.sheetId,
      reason:reason.trim(),status:mode==="correct"?status:undefined};
  }
  const checkedReview=expectedReview();
  const exactReview=!!review&&!!checkedReview&&review.mode===checkedReview.mode&&review.sheetId===checkedReview.sheetId&&
    review.rowRevision===checkedReview.rowRevision&&review.approvalRevision===checkedReview.approvalRevision&&
    review.reason===checkedReview.reason&&review.status===checkedReview.status;
  async function commit(){
    if(flight.current||!currentAuthority||!review||!exactReview||!value)return;
    const expectedReview=review;
    flight.current=true;setPending(true);setNotice(undefined);
    try{
      if(expectedReview.mode==="correct"&&expectedReview.status){
        const result=await command(`/attendance/rows/${id}/corrections`,"POST",
          {revision:expectedReview.rowRevision,status:expectedReview.status,reason:expectedReview.reason},attendanceCorrectionSchema);
        if(result.rowId!==id||result.classId!==value.classId||result.schoolDate!==value.schoolDate||
          result.status!==expectedReview.status||result.revision<=expectedReview.rowRevision)throw new Error("Unexpected attendance correction receipt");
      }else{
        const result=await command(`/attendance/sheets/${expectedReview.sheetId}/cancel-for-calendar`,"POST",
          {approvalRevision:expectedReview.approvalRevision,reason:expectedReview.reason},attendanceCancellationSchema);
        if(result.classId!==value.classId||result.schoolDate!==value.schoolDate||!result.calendarCancelled)throw new Error("Unexpected attendance cancellation receipt");
      }
      if(!active.current)return;
      leaveTask();setNotice({text:expectedReview.mode==="correct"?text.updated:text.calendarDone,error:false});
    }catch(error){
      if(!active.current)return;
      if(error instanceof ApiResponseError&&error.status===409)setInvalidated(true);
      if(affected(error))setDenied(true);
      setNotice({text:error instanceof ApiResponseError&&error.status===409?text.conflict:message(locale,error),error:true});
    }finally{
      flight.current=false;
      if(active.current){setPending(false);setReview(undefined);setRefresh((count)=>count+1);}
    }
  }
  return <section className="staff-history-detail" aria-labelledby="staff-attendance-detail">
    <button ref={localBack} type="button" className="plain-button staff-history-back" disabled={pending} onClick={event=>requestExit(mode?leaveTask:close,event.currentTarget)}>
      <Icon name="back"/>{mode?dictionary(locale).back:text.back}
    </button>
    <h2 id="staff-attendance-detail" tabIndex={-1} ref={heading}>{text.detail}</h2>
    {notice&&<p ref={statusNotice} tabIndex={-1} role={notice.error?"alert":"status"}>{notice.text}</p>}
    {mode&&<ActiveTask/>}
    <TimetableRead locale={locale} result={record} shape="detail" showRefresh>{(entry)=><>
      <div className="staff-history-facts">
        <h3><bdi>{entry.row.displayName}</bdi></h3>
        <p>{text.date} · <bdi>{new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:"UTC"}).format(new Date(entry.schoolDate+"T12:00:00Z"))}</bdi></p>
        {entry.calendarCancelled&&<p>{text.cancelled}</p>}
        <p>{text.current} · {entry.row.status?text[entry.row.status]:text.cancelled}</p>
      </div>
      {!mode&&<ul className="group-list staff-history-trace">{entry.revisions.map((item)=><li key={item.id} className="staff-history-record">
        <strong>{text[item.kind]}</strong>
        <p><bdi>{new Date(item.occurredAt).toLocaleString(locale==="ar"?"ar":"de-DE")}</bdi>
          {item.actorName&&<> · <bdi>{item.actorName}</bdi></>}</p>
        {item.priorStatus&&<p>{text.original} · {text[item.priorStatus]}</p>}
        <p>{text[item.status]}</p>
        {item.reason&&<p><bdi>{item.reason}</bdi></p>}
      </li>)}</ul>}
      {!mode&&<div className="header-actions">
        {value?.canCorrect&&currentAuthority&&<NativeButton onClick={event=>start("correct",event.currentTarget)}>{text.correct}</NativeButton>}
        {entry.canCancel&&currentAuthority&&<NativeButton variant="destructive" onClick={event=>start("cancel",event.currentTarget)}>{text.cancelDate}</NativeButton>}
      </div>}
      {mode&&<form className="auth-form staff-history-editor" onSubmit={event=>{event.preventDefault();if(checkedReview&&!flight.current)setReview(checkedReview);}}>
        <h3 ref={taskHeading} tabIndex={-1}>{mode==="correct"?text.correct:text.cancelDate}</h3>
        {invalidated&&<NativeButton disabled={pending||record.pending||!!record.value?.error} onClick={()=>{setReview(undefined);setInvalidated(false);setNotice(undefined);}}>
          {locale==="ar"?"راجع السجل الحالي":"Aktuellen Stand prüfen"}
        </NativeButton>}
        {mode==="correct"&&<label>{text.after}<NativeScopeSelect required value={status??""} disabled={pending||!currentAuthority} onChange={event=>{
          setStatus(attendanceStatus.safeParse(event.target.value).data);setReview(undefined);
        }}>
          <option value="">{dictionary(locale).choose}</option>
          {attendanceStatus.options.filter(option=>canSubmitStatus(option,entry)).map(option=><option value={option} key={option}>{text[option]}</option>)}
        </NativeScopeSelect></label>}
        {mode==="cancel"&&<p>{text.calendarExplain}</p>}
        <label>{text.reason}<textarea required maxLength={500} value={reason} disabled={pending||denied}
          onChange={event=>{setReason(event.target.value);setReview(undefined);}}/></label>
        <NativeButton type="submit" disabled={pending||!checkedReview}>{text.preview}</NativeButton>
        {review&&<div className="staff-history-facts">
          <h4 ref={reviewFocus} tabIndex={-1}>{text.preview}</h4>
          <p>{text.reviewReason} · <bdi>{review.reason}</bdi></p>
          {review.status&&<p>{text.after} · {text[review.status]}</p>}
          <NativeButton variant={mode==="cancel"?"destructive":"primary"} disabled={!exactReview} busy={pending}
            busyLabel={dictionary(locale).pending} onClick={()=>void commit()}>{mode==="cancel"?text.confirmCancel:text.confirm}</NativeButton>
        </div>}
      </form>}
    </>}</TimetableRead>
    <NativeOverlay open={!!discard} aria-label={text.discard} trigger={exitTrigger} restoreFallback onDismiss={()=>setDiscard(undefined)}>
      <h3>{text.discard}</h3>
      <div className="header-actions">
        <button ref={correctionDiscardFocus} type="button" className="plain-button" onClick={()=>setDiscard(undefined)}>{text.keep}</button>
        <NativeButton variant="destructive" onClick={()=>{const action=discard;setDiscard(undefined);action?.();}}>{text.leave}</NativeButton>
      </div>
    </NativeOverlay>
  </section>;
}
