"use client";

import { NativeButton, NativeScopeSelect } from "../../ui/NativeControls";
import { ActiveTask } from "../../ui/ScreenMode";
import Link from "next/link";
import {useSearchParams} from "next/navigation";
import { useEffect, useId, useState } from "react";
import {
  approvedAttendanceEntry, attendanceCancellationSchema, attendanceCorrectionSchema, attendanceRevisionHistory, attendanceStatus,
  childSummarySchema, familyAttendanceHistory, staffAttendanceQuery,
  type ApprovedAttendanceEntry, type AttendanceRevisionHistory, type AttendanceStatus, type Locale,
} from "@madrasty/contracts";
import { ApiResponseError,requestApi } from "@/api/client";
import { StartConversation } from "@/features/comms/StartConversation";
import { Icon } from "@/ui/Icon";
import { useAdminCommand } from "@/api/commands";
import { dictionary,localizedError } from "@/i18n";
import { useAccountScope } from "@/ui/AccountScope";
import { useAuthorizedGuardianChild } from "@/features/school/useAuthorizedGuardianChild";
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
    current:"الحالة المعتمدة الحالية",after:"الحالة المقترحة",reviewReason:"السبب المحفوظ مع التصحيح",updated:"اتحفظ التصحيح.",
    calendarDone:"اليوم اتلغى وسجل الاعتماد الأصلي محفوظ.",calendarExplain:"اليوم الملغى هيخرج من إجماليات الحضور.",
    original:"حالة قبل التغيير",date:"اليوم الدراسي"},
  de:{title:"Anwesenheitsverlauf",from:"Ab Datum",to:"Bis Datum",filter:"Verlauf anzeigen",status:"Anwesenheitsstatus",all:"Alle Status",child:"Kind",
    present:"Anwesend",late:"Verspätet",absent_unexcused:"Unentschuldigt abwesend",absent_excused:"Entschuldigt abwesend",cancelled:"Unterrichtstag abgesagt",
    preliminary:"Eingegangene Entschuldigungen vor Freigabe",seeExcuse:"Entschuldigungsbeleg anzeigen",empty:"Für diesen Zeitraum liegt keine bestätigte Anwesenheit vor.",
    more:"Weitere anzeigen",detail:"Bestätigung und Korrekturen",back:"Zurück zum Anwesenheitsverlauf",approval:"Ursprüngliche Bestätigung",correction:"Bestätigte Korrektur",
    calendar_cancellation:"Absage nach Bestätigung",correct:"Anwesenheitsstatus korrigieren",cancelDate:"Unterrichtstag für diese Klasse absagen",
    reason:"Begründung der Korrektur",preview:"Änderung prüfen",confirm:"Korrektur bestätigen",confirmCancel:"Absage des Tages bestätigen",
    current:"Aktuell bestätigter Status",after:"Vorgeschlagener Status",reviewReason:"Hinterlegte Begründung",updated:"Die Korrektur wurde gespeichert.",
    calendarDone:"Der Tag wurde abgesagt. Die ursprüngliche Bestätigung bleibt erhalten.",calendarExplain:"Der abgesagte Tag zählt nicht zur Anwesenheitsstatistik.",
    original:"Vorheriger Status",date:"Schultag"},
} as const;

type Filters={from:string;to:string;status:string};

// Keep native calendar interaction and ISO query values, while displaying the
// selected school date independently of the browser's own field locale.
function AttendanceDateField({locale,label,type,value,onChange}:{locale:Locale;label:string;type:"date"|"month";value:string;onChange:(value:string)=>void}){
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
      aria-label={label} aria-describedby={id} onChange={event=>onChange(monthFallback?event.target.value.slice(0,7):event.target.value)}/>
    <small id={id} className="date-format-hint"><bdi>{display}</bdi></small>
  </label>;
}

const childrenSchema=childSummarySchema.array();
const staffRows=approvedAttendanceEntry.array();
const affected=(error:unknown)=>error instanceof ApiResponseError&&[401,403,404].includes(error.status);

function message(locale:Locale,error:unknown){
  return error instanceof ApiResponseError?localizedError(locale,error.messageKey):dictionary(locale)["error.unavailable"];
}

export function AttendanceHistory({locale,childId,classId,rowId}:{
  locale:Locale;childId?:string;classId?:string;rowId?:string;
}){
  const text=copy[locale],{persona}=useAccountScope();
  const routeParams=useSearchParams();
  const [row,setRow]=useState(rowId);
  const [draft,setDraft]=useState(()=>readAttendanceHistoryFilters(routeParams));
  const [filter,setFilter]=useState(()=>readAttendanceHistoryFilters(routeParams));
  const [validation,setValidation]=useState("");
  const readPeriod=()=>{const p=routeParams.get("period");return p&&["all","month","custom","current_month"].includes(p)?p:routeParams.get("from")||routeParams.get("to")?"custom":"current_month";};
  const [period,setPeriod]=useState(readPeriod);
  const periodLabel=locale==="ar"?"الفترة":"Zeitraum";
  const periodOptions=[["current_month",locale==="ar"?"هذا الشهر":"Dieser Monat"],["month",locale==="ar"?"اختيار شهر":"Monat wählen"],["all",locale==="ar"?"الكل":"Alle"],["custom",locale==="ar"?"فترة مخصصة":"Benutzerdefiniert"]] as const;
  const guardian=persona==="guardian";
  const teacher=persona==="teacher";
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    const restored=readAttendanceHistoryFilters(routeParams);
    setDraft(restored);setFilter(restored);
    setPeriod(readPeriod());
  },[routeParams]);
  const childOptions=useTimetableRead(guardian?"/me/children?limit=100":null,childrenSchema,refresh);
  useEffect(()=>{
    const reload=()=>setRefresh((count)=>count+1);
    window.addEventListener("focus",reload);
    return()=>window.removeEventListener("focus",reload);
  },[]);
  const params=new URLSearchParams({limit:"30"});
  if(filter.from)params.set("from",filter.from);
  if(filter.to)params.set("to",filter.to);
  if(filter.status)params.set("status",filter.status);
  if(guardian&&(period==="current_month"||(period==="month"&&!filter.from&&!filter.to)))params.set("period","current_month");
  if(!guardian&&classId)params.set("classId",classId);
  const childScope=useAuthorizedGuardianChild(childOptions.value?.data,childId,guardian);
  const selectedChild=childScope.selected;
  const current=selectedChild?.id;
  function applyGuardian(next:Filters,mode=period){
    setDraft(next);setPeriod(mode);
    if(!staffAttendanceQuery.safeParse({from:next.from||undefined,to:next.to||undefined,status:next.status||undefined}).success){setValidation(dictionary(locale)["error.validation"]);return;}
    setValidation("");setFilter(next);
    const query=writeAttendanceHistoryFilters(new URLSearchParams(routeParams.toString()),next);
    query.set("period",mode);window.history.replaceState(null,"",window.location.pathname+"?"+query+window.location.hash);
  }

  return <>
    <h1>{text.title}</h1>
    {persona==="admin"&&<p>{locale==="de"?"Nur bestätigte Anwesenheit · Schreibgeschützt":"عرض الحضور المعتمد فقط · للقراءة فقط"}</p>}
    {row&&teacher?<><button className="plain-button" onClick={()=>setRow(undefined)}>{text.back}</button>
      <RecordHistory key={row} locale={locale} id={row} revision={refresh} />
    </>:<>
      <form className={guardian ? "auth-form guardian-attendance-filters" : "auth-card auth-form"} onSubmit={(event)=>{
        event.preventDefault();
        const query=staffAttendanceQuery.safeParse({from:draft.from||undefined,to:draft.to||undefined,status:draft.status||undefined});
        if(query.success){
          setFilter(draft);setValidation("");
          const next=writeAttendanceHistoryFilters(new URLSearchParams(routeParams.toString()),draft);
          window.history.replaceState(null,"",window.location.pathname+(next.size?`?${next}`:"")+window.location.hash);
        }
        else setValidation(dictionary(locale)["error.validation"]);
      }}>
        {guardian&&<TimetableRead locale={locale} result={childOptions}>{(values)=>values.length?<div className="guardian-inline-scope"><GuardianChildMenu locale={locale} choices={values} selected={selectedChild} onSelect={childScope.choose}/></div>:<AsyncSurface locale={locale} state={{kind:"empty"}}/>}</TimetableRead>}
        {guardian&&<label className="attendance-period-row"><Icon name="calendar"/><span>{periodLabel}</span>
          <bdi className="attendance-select-value" aria-hidden="true">{periodOptions.find(([value])=>value===period)?.[1]??periodOptions[0][1]}</bdi>
          <select aria-label={periodLabel} value={period} onChange={event=>{
            const mode=event.target.value;applyGuardian({...draft,from:"",to:""},mode);
          }}>{periodOptions.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><Icon name="chevron"/></label>}
        {guardian&&period==="month"&&<AttendanceDateField locale={locale} label={locale==="ar"?"الشهر":"Monat"} type="month" value={draft.from.slice(0,7)} onChange={month=>{
          if(!month){applyGuardian({...draft,from:"",to:""},"month");return;}
          if(!/^\d{4}-\d{2}$/.test(month))return;
          const [year,m]=month.split("-").map(Number);const last=new Date(Date.UTC(year,m,0)).getUTCDate();
          applyGuardian({...draft,from:month+"-01",to:month+"-"+String(last).padStart(2,"0")},"month");
        }}/>}
        {guardian&&period==="custom"&&<>
          <AttendanceDateField locale={locale} label={text.from} type="date" value={draft.from} onChange={from=>applyGuardian({...draft,from})}/>
          <AttendanceDateField locale={locale} label={text.to} type="date" value={draft.to} onChange={to=>applyGuardian({...draft,to})}/>
        </>}
        {!guardian&&<>
          <label>{text.from}<input type="date" value={draft.from} onChange={event=>setDraft({...draft,from:event.target.value})}/></label>
          <label>{text.to}<input type="date" value={draft.to} onChange={event=>setDraft({...draft,to:event.target.value})}/></label>
        </>}
        {!guardian&&<label>{text.status}<select value={draft.status} onChange={(event)=>setDraft({...draft,status:event.target.value})}>
          <option value="">{text.all}</option>
          {[...attendanceStatus.options,"cancelled" as const].map((option)=><option key={option} value={option}>{text[option]}</option>)}
        </select></label>}
        {!guardian&&<button className="plain-button" type="submit">{text.filter}</button>}
        {validation&&<p role="alert">{validation}</p>}
      </form>
      {(!guardian||current)&&<HistoryRows key={current??persona} locale={locale} child={current} params={params.toString()} refresh={refresh} open={teacher?setRow:undefined} selectedStatus={filter.status} changeStatus={guardian?(status)=>applyGuardian({...draft,status}):undefined}/>}
    </>}
  </>;
}

type HistoryPage={
  entries:ApprovedAttendanceEntry[];
  ownPreliminary: ReturnType<typeof familyAttendanceHistory.parse>["ownPreliminary"];
  cursor?:string;
  summary?:ReturnType<typeof familyAttendanceHistory.parse>["summary"];
};
function HistoryRows({locale,child,params,refresh,open,selectedStatus,changeStatus}:{locale:Locale;child?:string;params:string;refresh:number;open?:(id:string)=>void;selectedStatus:string;changeStatus?:(status:string)=>void}){
  const text=copy[locale],{persona}=useAccountScope();
  const path=child?`/children/${child}/attendance?${params}` as const:`/attendance/history?${params}` as const;
  const [result,setResult]=useState<{path:string;page?:HistoryPage;error?:unknown}>();
  const [attempt,setAttempt]=useState(0);
  const [loading,setLoading]=useState(false);
  const [failure,setFailure]=useState("");
  const known=result?.path===path?result:undefined;

  async function request(url:`/${string}`,signal?:AbortSignal){
    const headers={"X-School-Persona":persona};
    if(child){
      const {data,meta}=await requestApi(url,familyAttendanceHistory,{signal,headers});
      return {...data,cursor:meta?.nextCursor};
    }
    const {data,meta}=await requestApi(url,staffRows,{signal,headers});
    return {entries:data,ownPreliminary:[],cursor:meta?.nextCursor};
  }

  useEffect(()=>{
    const abort=new AbortController();
    void request(path,abort.signal).then((page)=>{if(!abort.signal.aborted)setResult({path,page});})
      .catch((error)=>{if(!abort.signal.aborted)setResult({path,error});});
    return()=>abort.abort();
  },[path,refresh,attempt,persona]);

  async function more(){
    const before=known?.page;
    if(!before?.cursor||loading)return;
    setLoading(true);setFailure("");
    try{
      const page=await request(`${path}&cursor=${encodeURIComponent(before.cursor)}`);
      setResult((old)=>old?.page===before?{path,page:{...page,summary:before.summary,entries:[...before.entries,...page.entries]}}:old);
    }catch(error){
      if(affected(error))setResult({path,error});
      else setFailure(message(locale,error));
    }finally{setLoading(false);}
  }
  const page=known?.page;
  return <AsyncSurface locale={locale} state={known?.error
    ? affected(known.error)?{kind:"forbidden"}:{kind:"error",message:message(locale,known.error),retry:()=>setAttempt((count)=>count+1)}
    : page?{kind:"ready",content:<>
      {child&&page.summary&&changeStatus&&<AttendanceSummary locale={locale} summary={page.summary} selected={selectedStatus} change={changeStatus}/>}
      {child&&page.ownPreliminary.length>0&&<section className="auth-card">
        <h2>{text.preliminary}</h2>
        <ul className="group-list">{page.ownPreliminary.map((entry)=><li className="group-row" key={entry.id}>
          <bdi>{new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:"UTC"}).format(new Date(entry.schoolDate+"T12:00:00Z"))}</bdi>
          <Link className="plain-button" href={`/${locale}/school/children/${child}/excuse?date=${entry.schoolDate}`}>{text.seeExcuse}</Link>
        </li>)}</ul>
      </section>}
      <section className={child ? "auth-card guardian-attendance-history" : "auth-card"}>
        {child&&<h2 className="attendance-history-heading">{locale==="ar"?"السجل":"Verlauf"}</h2>}
        {!page.entries.length&&<p>{text.empty}</p>}
        {page.entries.length > 0 && <ul className="group-list">{page.entries.map((entry)=><li className="timetable-day" key={entry.id}>
          {(entry.schoolDate.slice(0,7)!==page.entries[page.entries.indexOf(entry)-1]?.schoolDate.slice(0,7))&&child&&<h3>{new Intl.DateTimeFormat(locale,{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(entry.schoolDate+"T12:00:00Z"))}</h3>}
          <bdi>{new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:"UTC"}).format(new Date(entry.schoolDate+"T12:00:00Z"))}</bdi>{(!child||entry.classId!==page.entries[page.entries.indexOf(entry)-1]?.classId)&&<> · <bdi>{locale==="ar"?entry.classNameAr:entry.classNameDe}</bdi></>}
          {!child&&<p><bdi>{entry.studentName}</bdi> · <bdi dir="ltr">{entry.studentNumber}</bdi></p>}
          <p>{entry.status?text[entry.status]:text.cancelled}</p>
          {child&&entry.status==="absent_unexcused"&&<StartConversation locale={locale}
            target={{kind:"office",id:"student_affairs"}} context={{kind:"attendance",id:entry.id}}/>}
          {open&&<button className="plain-button" onClick={()=>open(entry.id)}>{text.detail}</button>}
        </li>)}</ul>}
        {page.cursor&&<button className="plain-button" onClick={()=>void more()} disabled={loading}>{text.more}</button>}
        {failure&&<p role="alert">{failure}</p>}
      </section>
    </>}: {kind:"initialLoading",shape:"records"}}/>;
}

function AttendanceSummary({locale,summary,selected,change}:{locale:Locale;summary:NonNullable<HistoryPage["summary"]>;selected:string;change:(status:string)=>void}){
  const statuses=["present","late","absent_excused","absent_unexcused"] as const;
  const total=statuses.reduce((sum,key)=>sum+summary[key],0);
  const ratio=total?(summary.present+summary.late)/total:0;
  const colors=["#25834a","#b7791f","#3475bb","#b84646"];
  const statusOptions=[["",copy[locale].all],...[...statuses,"cancelled" as const].map(status=>[status,copy[locale][status]] as const)] as const;
  return <>
    <section className="attendance-summary">
    <div className="attendance-ring">
      <small>{locale==="ar"?"الحضور":"Anwesenheit"}</small><strong>{total?new Intl.NumberFormat(locale,{style:"percent",maximumFractionDigits:0}).format(ratio):"—"}</strong><small>{new Intl.NumberFormat(locale).format(total)} {locale==="ar"?"أيام مؤكدة":"bestätigte Tage"}</small>
    </div>
    <div className="attendance-summary-counts">
      {statuses.map((status,i)=><button type="button" key={status} aria-pressed={selected===status} onClick={()=>change(selected===status?"":status)}><span className="attendance-dot" style={{background:colors[i]}} aria-hidden="true"/><span>{copy[locale][status]}</span><strong>{new Intl.NumberFormat(locale).format(summary[status])}</strong></button>)}
    </div>
    {!total&&<p>{copy[locale].empty}</p>}
    </section>
    <label className="attendance-period-row attendance-status-row"><span>{locale==="ar"?"الحالة":"Status"}</span>
      <bdi className="attendance-select-value" aria-hidden="true">{statusOptions.find(([value])=>value===selected)?.[1]??copy[locale].all}</bdi>
      <select aria-label={copy[locale].status} value={selected} onChange={event=>change(event.target.value)}>{statusOptions.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select><Icon name="chevron"/></label>
  </>;
}

export function RecordHistory({locale,id,revision=0}:{locale:Locale;id:string;revision?:number}){
  const text=copy[locale],command=useAdminCommand();
  const [refresh,setRefresh]=useState(0);
  const [mode,setMode]=useState<"correct"|"cancel">();
  const [status,setStatus]=useState<AttendanceStatus>();
  const [reason,setReason]=useState("");
  const [review,setReview]=useState<{rowRevision:number;approvalRevision:number;reason:string;status?:AttendanceStatus}>();
  const [pending,setPending]=useState(false);
  const [notice,setNotice]=useState<{text:string;error:boolean}>();
  const record=useTimetableRead(`/attendance/rows/${id}/history`,attendanceRevisionHistory,refresh+revision);

  function start(next:"correct"|"cancel"){
    setMode(next);setStatus(undefined);setReason("");setReview(undefined);setNotice(undefined);
  }
  async function commit(current:AttendanceRevisionHistory){
    if(!review)return;
    setPending(true);setNotice(undefined);
    try{
      if(mode==="correct"&&review.status){
        await command(`/attendance/rows/${id}/corrections`,"POST",{revision:review.rowRevision,status:review.status,reason:review.reason},attendanceCorrectionSchema);
        setNotice({text:text.updated,error:false});
      }else if(mode==="cancel"){
        await command(`/attendance/sheets/${current.sheetId}/cancel-for-calendar`,"POST",{
          approvalRevision:review.approvalRevision,reason:review.reason,
        },attendanceCancellationSchema);
        setNotice({text:text.calendarDone,error:false});
      }
      setMode(undefined);
    }catch(error){setNotice({text:message(locale,error),error:true});}
    finally{setPending(false);setReview(undefined);setRefresh((count)=>count+1);}
  }

  return <TimetableRead locale={locale} result={record} shape="detail">{(value)=><section className="auth-card auth-form">
    <h2><bdi>{value.row.displayName}</bdi></h2>
    <p>{text.date} · <bdi dir="ltr">{value.schoolDate}</bdi></p>
    {value.calendarCancelled&&<p>{text.cancelled}</p>}
    <p>{text.current} · {value.row.status?text[value.row.status]:text.cancelled}</p>
    <ul className="group-list">{value.revisions.map((entry)=><li key={entry.id} className="timetable-day">
      <strong>{text[entry.kind]}</strong>
      <p><bdi>{new Date(entry.occurredAt).toLocaleString(locale==="ar"?"ar":"de-DE")}</bdi>
        {entry.actorName&&<> · <bdi>{entry.actorName}</bdi></>}</p>
      {entry.priorStatus&&<p>{text.original} · {text[entry.priorStatus]}</p>}
      <p>{text[entry.status]}</p>
      {entry.reason&&<p><bdi>{entry.reason}</bdi></p>}
    </li>)}</ul>
    <div className="header-actions">
      {value.canCorrect&&<button className="plain-button" disabled={pending} onClick={()=>start("correct")}>{text.correct}</button>}
      {value.canCancel&&<button className="plain-button" disabled={pending} onClick={()=>start("cancel")}>{text.cancelDate}</button>}
    </div>
    {mode&&<form className="auth-form" onSubmit={(event)=>{
      event.preventDefault();
      if(reason.trim())setReview({rowRevision:value.row.revision,approvalRevision:value.approvalRevision,reason:reason.trim(),status});
    }}>
      <ActiveTask/>
      {mode==="correct"&&<label>{text.after}<NativeScopeSelect required value={status??""} disabled={pending} onChange={(event)=>{
        setStatus(attendanceStatus.safeParse(event.target.value).data);setReview(undefined);
      }}>
        <option value="">{dictionary(locale).choose}</option>
        {attendanceStatus.options.filter((option)=>option!==value.row.status&&(!value.calendarCancelled||option!=="absent_unexcused"))
          .map((option)=><option value={option} key={option}>{text[option]}</option>)}
      </NativeScopeSelect></label>}
      {mode==="cancel"&&<p>{text.calendarExplain}</p>}
      <label>{text.reason}<textarea required maxLength={500} value={reason} disabled={pending}
        onChange={(event)=>{setReason(event.target.value);setReview(undefined);}}/></label>
      <button type="submit" className="plain-button" disabled={pending||!reason.trim()||(mode==="correct"&&!status)}>{text.preview}</button>
      {review&&<div className="notice">
        <p>{text.reviewReason} · <bdi>{review.reason}</bdi></p>
        {review.status&&<p>{text.after} · {text[review.status]}</p>}
        <NativeButton variant="primary" busy={pending} busyLabel={dictionary(locale).pending} onClick={()=>void commit(value)}>
          {mode==="cancel"?text.confirmCancel:text.confirm}
        </NativeButton>
      </div>}
    </form>}
    {notice&&<p role={notice.error?"alert":"status"}>{notice.text}</p>}
  </section>}</TimetableRead>;
}
