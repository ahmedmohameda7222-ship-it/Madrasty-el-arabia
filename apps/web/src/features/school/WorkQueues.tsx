"use client";

import {playReadyDashboard} from "../../ui/NativeMotion";
import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { queuePageSchema, queueSummarySchema, schoolDateSchema, workQueuesSchema, type Locale, type QueueItem, type WorkQueueKey } from "@madrasty/contracts";
import { ApiResponseError, requestApi } from "@/api/client";
import { dictionary } from "@/i18n";
import { useAccountScope } from "@/ui/AccountScope";
import { SchoolRefreshRevision } from "@/ui/PullToRefresh";
import { AsyncSurface, type AsyncState } from "@/ui/AsyncSurface";
import { NativeButton } from "@/ui/NativeControls";
import { SchoolLink } from "@/ui/SchoolLink";
import { RoleHero } from "@/ui/RoleHero";
import { HomeUpdates } from "../comms/HomeUpdates";
import { NotificationOnboarding } from "../comms/NotificationCenter";
import { Icon } from "@/ui/Icon";
import { timetableError, useTimetableRead } from "./timetable/shared";
import taskStyles from "./AdminTaskPreview.module.css";
import homeStyles from "./AdminHome.module.css";
import {AdminPauseNotice} from "../finance/AdminPauseNotice";

const queueLabels: Record<Locale,Record<WorkQueueKey,string>> = {
  ar:{guardian_links:"روابط الأسر للمراجعة",family_imports:"دفعات استيراد مفتوحة",class_assignments:"فصول ينقصها تكليف",
    bounced_invites:"دعوات تعذّر تسليمها",unapproved_attendance:"حضور بانتظار الاعتماد",noncontinuation_requests:"طلبات وقف القيد",
    settlement_review:"مدفوعات للمراجعة"},
  de:{guardian_links:"Familienverknüpfungen zur Prüfung",family_imports:"Offene Familienimporte",class_assignments:"Klassen mit fehlendem Einsatz",
    bounced_invites:"Nicht zugestellte Einladungen",unapproved_attendance:"Offene Anwesenheitsfreigaben",noncontinuation_requests:"Anträge zur Abmeldung",
    settlement_review:"Zahlungen zur Prüfung"},
};
const copy={
  ar:{work:"مهام المدرسة",date:"المهام حتى تاريخ",apply:"عرض المهام",open:"فتح المهام",unavailable:"تعذّر تحميل العدد",
    empty:"لا توجد مهام مفتوحة في هذا التاريخ.",back:"الصفحة الرئيسية",more:"عرض المزيد",directory:"دليل التواصل"},
  de:{work:"Aufgaben der Schule",date:"Aufgaben bis zum Datum",apply:"Aufgaben anzeigen",open:"Aufgaben öffnen",unavailable:"Anzahl nicht verfügbar",
    empty:"Für dieses Datum liegen keine offenen Aufgaben vor.",back:"Startseite",more:"Weitere anzeigen",directory:"Kontaktverzeichnis"},
} as const;
const query=(asOf?:string)=>asOf?`?asOf=${asOf}`:"";
const queueRoute=(locale:Locale,route:string,asOf:string)=>`/${locale}${route}${query(asOf)}`;
function taskRoute(locale:Locale,row:ReturnType<typeof queueSummarySchema.parse>){
  const target=row.state==="ready"&&row.count===1&&row.key==="unapproved_attendance"?row.singleAttendance:undefined;
  return target&&target.date<=row.filters.asOf?`/${locale}/school/more/attendance?class=${target.classId}&date=${target.date}`:queueRoute(locale,row.route,row.filters.asOf);
}
const overviewCopy={ar:{students:"الطلبة",classes:"الفصول",teachers:"المدرسون"},de:{students:"Schüler",classes:"Klassen",teachers:"Lehrkräfte"}} as const;
const dashboardCopy={
 de:{done:"Alles erledigt",partial:"Einige Aufgaben konnten nicht geladen werden.",all:"Alle Aufgaben",overview:"Schulübersicht",next:"Nächster Schultag",present:"Anwesend",late:"Verspätet",absent:"Abwesend",approved:"Bestätigte Klassen",finance:"Finanzen",openAttendance:"Anwesenheit ansehen",noNext:"Kein weiterer Schultag geplant.",unknown:"Nicht verfügbar"},
 ar:{done:"تم إنجاز جميع المهام",partial:"تعذّر تحميل بعض المهام.",all:"كل المهام",overview:"نظرة على المدرسة",next:"اليوم الدراسي القادم",present:"حاضر",late:"متأخر",absent:"غائب",approved:"فصول تم اعتمادها",finance:"الحسابات",openAttendance:"عرض الحضور",noNext:"لا يوجد يوم دراسي قادم محدد.",unknown:"غير متاح"},
} as const;
const dateLabel=(day:string,locale:Locale)=>new Intl.DateTimeFormat(locale,{dateStyle:"long",timeZone:"UTC"}).format(new Date(day+"T12:00:00Z"));
function HomeAction({allowed,href,className,children}:{allowed:boolean;href:string;className?:string;children:ReactNode}){
  return allowed?<SchoolLink href={href} className={className}>{children}</SchoolLink>:<span className={className} aria-disabled="true">{children}</span>;
}

type AdminTaskProjection=ReturnType<typeof workQueuesSchema.parse>;
let lastTaskDisclosure:{scope:string;open:boolean}|undefined;

function validateAdminTaskProjection(summary:AdminTaskProjection,requested?:string) {
  if(summary.setupRequired)return summary;
  if((requested!==undefined&&summary.asOf!==requested)
    ||(requested===undefined&&summary.asOf!==summary.today)
    ||new Set(summary.queues.map(row=>row.key)).size!==summary.queues.length
    ||summary.queues.some(row=>row.filters.asOf!==summary.asOf
      ||row.route!==`/school/home/queues/${row.key}`)){
    throw new ApiResponseError(400,"unavailable","error.unavailable");
  }
  return summary;
}

function AdminTaskList({locale,initialDay}:{locale:Locale;initialDay?:string}){
  const text=copy[locale],labels=dictionary(locale),task=dashboardCopy[locale],base=`/${locale}/school`;
  const {accountId,sessionId,persona}=useAccountScope();
  const [asOf,setAsOf]=useState(initialDay);
  const [dateDraft,setDateDraft]=useState<string>();
  const [versionCounter,setVersion]=useState(0);
  const version=versionCounter+useContext(SchoolRefreshRevision);
  const retry=()=>setVersion(value=>value+1);
  const dateId="admin-task-date";
  const load=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<AdminTaskProjection>>)=>{
    const {data}=await read(path);
    return validateAdminTaskProjection(data,asOf);
  },[asOf]);
  const result=useTimetableRead(persona==="admin"?`/school/work-queues${query(asOf)}`:null,workQueuesSchema,version,load,true);
  const settled=result.value?.data;
  const error=result.value?.error;
  const offline=typeof navigator!=="undefined"&&navigator.onLine===false;
  const denied=persona!=="admin"||error instanceof ApiResponseError&&[401,403,404].includes(error.status);
  const current=!result.pending&&result.value?.readRevision===version&&!error&&!!settled&&!denied;
  const refreshPending=!!settled&&!error&&!current&&!denied;
  const [allOpen,setAllOpen]=useState(false);
  const [sortCount,setSortCount]=useState(false);
  const [taskPreview,setTaskPreview]=useState<{scope:string;key:WorkQueueKey}>();
  const confirmedDay=settled?.asOf;
  const taskDisclosureScope=confirmedDay?JSON.stringify([accountId,sessionId,persona,confirmedDay]):undefined;
  const [readyDisclosure,setReadyDisclosure]=useState<string>();
  const disclosureReady=!taskDisclosureScope||readyDisclosure===taskDisclosureScope;
  useEffect(()=>{
    const setFromLocation=()=>{
      setAsOf(schoolDateSchema.safeParse(new URL(window.location.href).searchParams.get("asOf")).data);
      setDateDraft(undefined);
    };
    const focus=()=>setVersion(value=>value+1);
    window.addEventListener("popstate",setFromLocation);
    window.addEventListener("focus",focus);
    return ()=>{window.removeEventListener("popstate",setFromLocation);window.removeEventListener("focus",focus);};
  },[]);
  useEffect(()=>{setAsOf(initialDay);setDateDraft(undefined);},[initialDay]);
  useEffect(()=>{
    if(!current||!confirmedDay||!taskDisclosureScope)return;
    const saved=window.history.state?.adminTaskDisclosure;
    const prior=lastTaskDisclosure?.scope===taskDisclosureScope?lastTaskDisclosure.open:false;
    setAllOpen(saved?.day===confirmedDay?saved.open===true:prior);
    setReadyDisclosure(taskDisclosureScope);
  },[current,confirmedDay,taskDisclosureScope]);
  function update(){
    if(denied||refreshPending)return;
    const value=dateDraft??settled?.asOf??asOf??"";
    const parsed=schoolDateSchema.safeParse(value);
    if(value&&!parsed.success)return;
    const days=parsed.success?parsed.data:undefined;
    const url=new URL(window.location.href);
    if(days)url.searchParams.set("asOf",days);
    else url.searchParams.delete("asOf");
    window.history.replaceState(window.history.state,"",url);
    if(days===asOf)retry();
    else setAsOf(days);
    setDateDraft(undefined);
  }
  function toggleAll(open:boolean){
    setAllOpen(open);
    if(current&&confirmedDay&&taskDisclosureScope&&disclosureReady){
      lastTaskDisclosure={scope:taskDisclosureScope,open};
      window.history.replaceState({...window.history.state,adminTaskDisclosure:{day:confirmedDay,open}},"");
    }
  }
  function renderSummary(summary:AdminTaskProjection){
    if(summary.setupRequired)return <section className="admin-start-panel">
      <h2>{locale==="ar"?"إعدادات المدرسة مطلوبة قبل عرض المهام.":"Die Schule muss eingerichtet werden."}</h2>
      {current?<SchoolLink className="plain-button" href={summary.mayConfigure?`${base}/more/calendar`:`/${locale}/directory`}>
        {summary.mayConfigure?(locale==="ar"?"إعداد المدرسة":"Schule einrichten"):text.directory}
      </SchoolLink>:null}
    </section>;
    const queues=summary.queues.filter(row=>row.key!=="family_imports"&&row.key!=="noncontinuation_requests");
    const rows=queues.filter(row=>row.state==="unavailable"||row.count>0);
    const zeros=queues.filter(row=>row.state==="ready"&&row.count===0);
    const number=new Intl.NumberFormat(locale);
    const ordered=sortCount?[...rows].sort((a,b)=>(b.state==="ready"?b.count:-1)-(a.state==="ready"?a.count:-1)):rows;
    const preview=current&&taskDisclosureScope&&taskPreview?.scope===taskDisclosureScope?(allOpen?queues:ordered).find(row=>row.key===taskPreview.key&&row.state==="ready"):undefined;
    const rowView=(row:typeof queues[number])=>{
      const content=<><span dir="auto">{queueLabels[locale][row.key]}</span>
        {row.state==="ready"?<bdi className="confirmed-number">{number.format(row.count)}</bdi>:<small>{text.unavailable}</small>}</>;
      return <div key={row.key} className={taskStyles.row}>
        {current&&row.state==="ready"?<SchoolLink id={`admin-task-${row.key}`} className="admin-start-row admin-task-row group-row" href={taskRoute(locale,row)}
          onClick={event=>event.currentTarget.focus({preventScroll:true})}>{content}<Icon name="chevron"/></SchoolLink>:
          <div className="admin-start-row admin-task-row">{content}</div>}
        {current&&row.state==="ready"&&taskDisclosureScope&&<NativeButton className={taskStyles.previewAction}
          aria-label={`${locale==="ar"?"معاينة":"Vorschau"} ${queueLabels[locale][row.key]}`}
          aria-pressed={preview?.key===row.key} aria-controls="admin-task-preview"
          onClick={()=>setTaskPreview({scope:taskDisclosureScope,key:row.key})}>{locale==="ar"?"معاينة":"Vorschau"}</NativeButton>}
      </div>;
    };
    return <>
      <p className="admin-start-date"><span>{text.date}</span><time dateTime={summary.asOf}>{dateLabel(summary.asOf,locale)}</time></p>
      {rows.length>0&&<NativeButton className={taskStyles.sortAction} disabled={!current} aria-pressed={sortCount} onClick={()=>setSortCount(value=>!value)}>{locale==="ar"?"العدد الأكبر أولًا":"Größte Anzahl zuerst"}</NativeButton>}
      {rows.length>0||zeros.length>0?<div className={taskStyles.grid}><section className="admin-start-panel admin-start-list" aria-label={text.work}>
        {ordered.map(rowView)}
        {zeros.length>0&&<details className="admin-start-zero" open={allOpen} onToggle={event=>toggleAll(event.currentTarget.open)}>
          <summary id="admin-task-zero">{task.all}</summary>{zeros.map(rowView)}
        </details>}
      </section><aside id="admin-task-preview" className={taskStyles.preview} aria-label={locale==="ar"?"معاينة المهام":"Aufgabenvorschau"}>
         {preview&&preview.state==="ready"?<>
           <h2>{queueLabels[locale][preview.key]}</h2>
           <p>{text.date}: <time dateTime={preview.filters.asOf}>{dateLabel(preview.filters.asOf,locale)}</time></p>
           <p>{locale==="ar"?"العدد المؤكد":"Bestätigte Anzahl"}: <bdi>{number.format(preview.count)}</bdi></p>
           {preview.key==="unapproved_attendance"&&preview.count===1&&preview.singleAttendance&&<p>{locale==="ar"?"يتوفر كشف حضور واحد للفتح المباشر.":"Eine Anwesenheitsliste ist direkt verfügbar."}</p>}
           <SchoolLink className="plain-button native-button" href={taskRoute(locale,preview)}>{locale==="ar"?"فتح الفئة":"Aufgabe öffnen"}</SchoolLink>
         </>:<p>{locale==="ar"?"اختر معاينة مهمة من القائمة.":"Wählen Sie die Vorschau einer Aufgabe aus der Liste."}</p>}
       </aside></div>:null}
      {!rows.length&&current&&<AsyncSurface locale={locale} state={{kind:"empty",message:text.empty}}/>}
      {rows.some(row=>row.state==="unavailable")&&current?<section className="admin-start-panel">
        <p role="status">{task.partial}</p><NativeButton onClick={retry} busyLabel={labels.loading}>{labels.retry}</NativeButton>
      </section>:null}
    </>;
  }
  const state:AsyncState=denied?{kind:"forbidden"}
    :error?settled&&result.value?.confirmedAt
      ?{kind:"stale",content:renderSummary(settled),lastConfirmed:result.value.confirmedAt,retry}
      :{kind:offline?"offline":"error",retry,message:offline?undefined:timetableError(locale,error)}
    :settled?current?{kind:"ready",content:renderSummary(settled)}
      :{kind:"refreshing",content:renderSummary(settled),lastConfirmed:result.value?.confirmedAt}
      :{kind:"initialLoading",shape:"list"};
  return <div className={`admin-start admin-task-workspace ${taskStyles.workspace}`} data-task-state={denied?"denied":error?"error":current&&disclosureReady?"ready":"pending"}
    data-task-day={current?confirmedDay:undefined}>
    <SchoolLink id="admin-task-back" className="plain-button admin-task-back" href={`${base}/home`}><Icon name="back"/>{text.back}</SchoolLink>
    {!denied&&settled?.setupRequired!==true?<section className="admin-start-panel">
      <form className="admin-start-filter" onSubmit={event=>{event.preventDefault();update();}}>
        <label htmlFor={dateId}>{text.date}</label>
        <input id={dateId} type="date" lang={locale} value={dateDraft??settled?.asOf??asOf??""} onChange={event=>setDateDraft(event.target.value)}/>
        <NativeButton type="submit" busy={refreshPending} busyLabel={labels.loading} variant="primary">{text.apply}</NativeButton>
      </form>
    </section>:null}
    <AsyncSurface locale={locale} state={state}/>
  </div>;
}

export type AdminHomeAccess={students:boolean;classes:boolean;teachers:boolean;finance:boolean;invoices:boolean;attendance:boolean;schedule:boolean;pause:boolean};
const noHomeAccess:AdminHomeAccess={students:false,classes:false,teachers:false,finance:false,invoices:false,attendance:false,schedule:false,pause:false};
export function AdminWork({locale,initialDay,tasksOnly=false,adminAccess=noHomeAccess}:{locale:Locale;initialDay?:string;tasksOnly?:boolean;adminAccess?:AdminHomeAccess}){
  return tasksOnly?<AdminTaskList locale={locale} initialDay={initialDay}/>:<AdminHomeWork locale={locale} initialDay={initialDay} adminAccess={adminAccess}/>;
}

let lastAdminHomeMotion:string|undefined;

function AdminHomeWork({locale,initialDay,adminAccess}:{locale:Locale;initialDay?:string;adminAccess:AdminHomeAccess}){
  const text=copy[locale],t=dashboardCopy[locale],labels=overviewCopy[locale],d=dictionary(locale),base=`/${locale}/school`;
  const actor=useAccountScope();
  const motionKey=JSON.stringify([actor.accountId,actor.sessionId,actor.persona]);
  const [localVersion,setVersion]=useState(0);
  const version=localVersion+useContext(SchoolRefreshRevision);
  const retry=()=>setVersion(value=>value+1);
  const load=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<AdminTaskProjection>>)=>{
    const {data}=await read(path);
    return validateAdminTaskProjection(data,initialDay);
  },[initialDay]);
  const result=useTimetableRead(actor.persona==="admin"?`/school/work-queues${query(initialDay)}`:null,workQueuesSchema,version,load,true);
  const value=result.value?.data;
  const error=result.value?.error;
  const denied=actor.persona!=="admin"||error instanceof ApiResponseError&&[401,403,404].includes(error.status);
  const offline=typeof navigator!=="undefined"&&navigator.onLine===false;
  const pending=result.pending||!!result.value&&result.value.readRevision!==version;
  const ready=!!value&&!denied&&!error&&!pending&&result.value?.readRevision===version;
  const dashboard=useRef<HTMLDivElement>(null);
  const appeared=useRef<string|undefined>(undefined);
  useEffect(()=>{
    if(!ready||value?.setupRequired||appeared.current===motionKey||lastAdminHomeMotion===motionKey||!dashboard.current)return;
    appeared.current=motionKey;
    lastAdminHomeMotion=motionKey;
    return playReadyDashboard(dashboard.current);
  },[ready,value?.setupRequired,motionKey]);
  useEffect(()=>{
    const refresh=()=>setVersion(count=>count+1);
    window.addEventListener("focus",refresh);
    return ()=>window.removeEventListener("focus",refresh);
  },[]);
  function summaryContent(summary:AdminTaskProjection){
    if(summary.setupRequired===true)return <><RoleHero persona="admin" title={text.work}
      detail={locale==="ar"?"إعدادات المدرسة مطلوبة قبل عرض المهام.":"Die Schule muss eingerichtet werden."}
      action={summary.mayConfigure?{href:`${base}/more/calendar`,label:locale==="ar"?"إعداد المدرسة":"Schule einrichten",disabled:!ready}
        :{href:`/${locale}/directory`,label:text.directory,disabled:!ready}}/><NotificationOnboarding locale={locale}/></>;
    const overview=summary.overview,ar=locale==="ar";
    const lessons=overview?.lessonAttendance;
    // Do not mix the legacy class-day queue into occurrence-based attendance.
    const lessonMode=overview?.lessonAttendance!==undefined;
    const queues=summary.queues.filter(row=>row.key!=="family_imports"&&row.key!=="noncontinuation_requests"&&(!lessonMode||row.key!=="unapproved_attendance"));
    const active=queues.filter(row=>row.state==="ready"&&row.count>0);
    const finance=overview?.finance;
    const attendance=lessonMode?undefined:overview?.attendance;
    const slotDay=lessons?.date??attendance?.date;
    const pendingApproval=adminAccess.attendance&&lessons?lessons.pendingApprovals:undefined;
    const outstanding=adminAccess.finance?finance?.outstanding:undefined;
    const feesOpen=typeof outstanding==="number"&&outstanding>0&&adminAccess.invoices;
    const attendanceTaskKnown=!adminAccess.attendance||(lessonMode?!!lessons:queues.some(row=>row.key==="unapproved_attendance"&&row.state==="ready"));
    const unknown=queues.some(row=>row.state==="unavailable")||!attendanceTaskKnown||adminAccess.finance&&outstanding==null;
    const number=(value:number)=>new Intl.NumberFormat(locale).format(value);
    const currency=(minor:number)=>finance?new Intl.NumberFormat(locale,{style:"currency",currency:finance.currency}).format(minor/100):t.unknown;
    const tasksHref=`${base}/home/tasks${query(summary.asOf)}`;
    const cards=([
      {key:"students",icon:"students",label:labels.students,href:`${base}/students`,value:overview?.students,allowed:adminAccess.students},
      {key:"classes",icon:"school",label:labels.classes,href:`${base}/more/classes`,value:overview?.classes,allowed:adminAccess.classes},
      {key:"teachers",icon:"teacher",label:labels.teachers,href:`${base}/more/assignments`,value:overview?.teachers,allowed:adminAccess.teachers},
      {key:"finance",icon:"receipt",label:t.finance,href:`${base}/more/finance-reports${finance?`?period=${finance.month}`:""}`,value:finance?finance.cash+finance.bank:null,allowed:adminAccess.finance},
    ] as const).filter(card=>card.allowed);
    const hasTasks=active.length>0||(pendingApproval??0)>0||feesOpen;
    const attendanceHref=slotDay?`${base}/more/attendance-review?date=${slotDay}`:`${base}/more/attendance-review`;
    const next=overview?.schoolDays;
    const knownTasks=queues.length>0||pendingApproval!==undefined||typeof outstanding==="number";
    return <div className={`admin-start ${homeStyles.root}`} ref={dashboard} data-admin-home>
      <div className="admin-start-date"><time dateTime={summary.today}>{dateLabel(summary.today,locale)}</time></div>
      {cards.length>0&&<section data-ready-section className="admin-start-section"><h2>{t.overview}</h2>
        <div className={homeStyles.cards}>{cards.map(card=>{
          const detail=card.key==="finance"?(finance?currency(finance.cash+finance.bank):t.unknown):card.value==null?t.unknown:number(card.value);
          const contents=<><span className={homeStyles.cardTop}><span className={homeStyles.cardIcon}><Icon name={card.icon}/></span>{ready&&<Icon name="chevron"/>}</span><span className={homeStyles.cardLabel} data-admin-home-label>{card.label}</span><strong className={homeStyles.cardValue} data-admin-home-value><bdi>{detail}</bdi></strong>{card.key==="finance"&&<><small>{ar?"مدفوعات الشهر بعد الاسترداد":"Monatszahlungen nach Erstattungen"}</small><span className={homeStyles.cardOutstanding}><small>{ar?"رسوم غير مسددة":"Offene Gebühren"}</small><bdi>{outstanding==null?t.unknown:currency(outstanding)}</bdi></span></>}</>;
          return ready?<SchoolLink key={card.key} className={homeStyles.card} data-admin-home-card={card.key} href={card.href}>{contents}</SchoolLink>:<span key={card.key} className={homeStyles.card} data-admin-home-card={card.key} aria-disabled="true">{contents}</span>;
        })}</div></section>}
      {adminAccess.schedule&&<section data-ready-section className="admin-start-section"><h2>{t.next}</h2><div className={homeStyles.panel}>
        <div className={homeStyles.line}><span className={homeStyles.lineIcon}><Icon name="calendar"/></span><div><strong>{next?.next?<time dateTime={next.next}>{dateLabel(next.next,locale)}</time>:next?t.noNext:t.unknown}</strong>{next?.next&&<small>{next.nextSlotCount==null?t.unknown:`${number(next.nextSlotCount)} ${ar?"حصص مجدولة":"geplante Stunden"}`}</small>}</div></div>
        <HomeAction allowed={ready&&!!overview?.maySchedule} className="admin-start-inline" href={`${base}/more/timetable${next?.next?`?weekOf=${next.next}`:""}`}>{ar?"الجدول الأسبوعي":"Wochenplan"}<Icon name="chevron"/></HomeAction>
      </div></section>}
      <section data-ready-section className="admin-start-section"><h2>{ar?"المهام المفتوحة":"Offene Aufgaben"}</h2>
        {summary.asOf!==summary.today&&<p className="admin-start-muted">{text.date} <time dateTime={summary.asOf}>{dateLabel(summary.asOf,locale)}</time></p>}
        <div className={homeStyles.panel} data-admin-home-tasks>
          {hasTasks?<div className={homeStyles.taskList}>
            {(pendingApproval??0)>0&&<HomeAction allowed={ready} className={homeStyles.task} href={attendanceHref}><Icon name="attendance"/><span>{ar?"حصص بانتظار اعتماد المدرس":"Anwesenheit: Bestätigung durch Lehrkraft ausstehend"}</span><bdi>{number(pendingApproval!)}</bdi><Icon name="chevron"/></HomeAction>}
            {feesOpen&&<HomeAction allowed={ready} className={homeStyles.task} href={`${base}/more/invoices?view=all&state=open&period=${finance!.month}`}><Icon name="receipt"/><span>{ar?"رسوم غير مسددة هذا الشهر":"Offene Gebühren diesen Monat"}</span><bdi>{currency(outstanding!)}</bdi><Icon name="chevron"/></HomeAction>}
            {active.map(row=><HomeAction key={row.key} allowed={ready} className={homeStyles.task} href={taskRoute(locale,row)}><Icon name="file"/><span>{queueLabels[locale][row.key]}</span><bdi>{number(row.state==="ready"?row.count:0)}</bdi><Icon name="chevron"/></HomeAction>)}
          </div>:<p className={homeStyles.empty} data-admin-home-task-empty>{unknown?t.partial:knownTasks?t.done:d.empty}</p>}
          {unknown&&hasTasks&&<p role="status" className="admin-start-muted">{t.partial}</p>}
          {unknown&&ready&&<NativeButton onClick={retry} busyLabel={d.loading}>{d.retry}</NativeButton>}
          {ready?<SchoolLink id="admin-home-open-tasks" className="admin-start-inline" href={tasksHref}>{t.all}<Icon name="chevron"/></SchoolLink>:<span id="admin-home-open-tasks" className="admin-start-inline" aria-disabled="true">{t.all}</span>}
        </div></section>
      {adminAccess.pause&&<section data-ready-section className="admin-start-section"><h2>{ar?"المشاركة":"Teilnahme"}</h2><AdminPauseNotice locale={locale}/></section>}
      {adminAccess.attendance&&<section data-ready-section className="admin-start-section"><h2>{ar?"الحضور":"Anwesenheit"}</h2><div className={homeStyles.panel}>
        {slotDay?<><p className="admin-start-muted"><time dateTime={slotDay}>{dateLabel(slotDay,locale)}</time> · {lessonMode?(ar?"الحضور لكل حصة":"Pro Unterrichtsstunde"):(ar?"الحضور اليومي السابق":"Tägliche Klassenanwesenheit (bisher)" )}</p>
          <div className={homeStyles.line}><span className={homeStyles.lineIcon}><Icon name="check"/></span><div><strong className={homeStyles.progress}><bdi>{number(lessons?.approvedLessons??attendance!.approvedClasses)} / {number(lessons?.expectedLessons??attendance!.expectedClasses)}</bdi></strong><small>{lessonMode?(ar?"حصص معتمدة / مجدولة":"Bestätigte / geplante Stunden"):t.approved}</small></div></div>
          <dl className={homeStyles.attendance}>{(["present","late","absent"] as const).map(key=><div key={key}><dt>{t[key]}</dt><dd><bdi>{number(lessons?.[key]??attendance![key])}</bdi></dd></div>)}</dl>
          {lessonMode&&<small>{ar?"حالات حضور معتمدة لكل حصة، وليست عددًا فريدًا للطلاب.":"Bestätigte Anwesenheitseinträge je Stunde, keine eindeutige Schülerzahl."}</small>}
          {overview?.mayMonitor&&<HomeAction allowed={ready} className="admin-start-inline" href={attendanceHref}>{t.openAttendance}<Icon name="chevron"/></HomeAction>}
        </>:<p>{t.unknown}</p>}
      </div></section>}
      <NotificationOnboarding locale={locale}/>
      <HomeUpdates locale={locale} refresh={version} readOnly={!ready} showReadStates presentation="admin-home"/>
    </div>;
  }
  const readState:AsyncState=denied?{kind:"forbidden"}
    :pending&&value?{kind:"refreshing",content:summaryContent(value),lastConfirmed:result.value?.confirmedAt}
    :pending?{kind:"initialLoading",shape:"home"}
    :error?value&&result.value?.confirmedAt
      ?{kind:"stale",content:summaryContent(value),lastConfirmed:result.value.confirmedAt,retry}
      :{kind:offline?"offline":"error",retry,message:offline?undefined:timetableError(locale,error)}
    :value?ready?{kind:"ready",content:summaryContent(value)}
      :{kind:"refreshing",content:summaryContent(value),lastConfirmed:result.value?.confirmedAt}
      :{kind:"initialLoading",shape:"home"};
  return <>
    <AsyncSurface locale={locale} state={readState}/>
  </>;
}

function action(locale:Locale,entry:QueueItem) {
  const base=`/${locale}/school`;
  const target=entry.target;
  if(target.kind==="guardian_link")return `${base}/students?guardian=${target.guardianId}&link=${target.linkId}`;
  if(target.kind==="family_import")return `${base}/students`; // Legacy wire target never mounts import UI.
  if(target.kind==="enrollment_stop")return `${base}/more/enrollment-stops?request=${target.requestId}`;
  if(target.kind==="attendance_sheet")return `${base}/more/attendance?class=${target.classId}&date=${target.date}`;
  if(target.kind==="receipt_match")return `${base}/more/receipts?receipt=${target.receiptId}`;
  if(target.kind==="bounced_invite")return `/${locale}/school/students?invite=${target.invitationId}`;
  return `${base}/more/assignments?year=${target.yearId}&class=${target.classId}`;
}

const workQueueKinds:Record<WorkQueueKey,QueueItem["target"]["kind"]>={
  guardian_links:"guardian_link",family_imports:"family_import",class_assignments:"class_assignment",bounced_invites:"bounced_invite",
  unapproved_attendance:"attendance_sheet",noncontinuation_requests:"enrollment_stop",settlement_review:"receipt_match",
};
type WorkQueueProjection={items:QueueItem[];asOf:string;next?:string;depth:number};
type WorkQueueWire=Omit<WorkQueueProjection,"depth">;
let queueBrowseMemory:{partition:string;views:Map<string,{day:string;depth:number}>}|undefined;

function validateWorkQueuePage(queue:WorkQueueKey,page:{items:QueueItem[];asOf:string},requestedDay?:string,cursor?:string,next?:string):WorkQueueProjection{
  const fail=()=>{throw new ApiResponseError(400,"unavailable","error.unavailable");};
  if(requestedDay!==undefined&&page.asOf!==requestedDay)fail();
  let previous=cursor?.toLowerCase()??"";
  for(const row of page.items){
    if(row.target.kind!==workQueueKinds[queue]||row.id.toLowerCase()<=previous)fail();
    previous=row.id.toLowerCase();
  }
  if(next&&(!page.items.length||next.toLowerCase()!==previous))fail();
  return {...page,next,depth:1};
}
function mergeWorkQueuePage(original:WorkQueueProjection,following:WorkQueueProjection):WorkQueueProjection{
  if(original.asOf!==following.asOf||!original.next
    ||following.items.some(row=>row.id.toLowerCase()<=original.next!.toLowerCase()))
    throw new ApiResponseError(400,"unavailable","error.unavailable");
  return {...following,items:[...original.items,...following.items],depth:original.depth+1};
}
const workQueueTailPath=(queue:WorkQueueKey,day:string,cursor:string):`/${string}`=>
  `/school/work-queues/${queue}?${new URLSearchParams({asOf:day,cursor})}`;
function restoreQueueDepth(partition:string,scope:string,day:string){
  const stored=queueBrowseMemory?.partition===partition?queueBrowseMemory.views.get(scope):undefined;
  return stored?.day===day?stored.depth:1;
}
function rememberQueueDepth(partition:string,scope:string,day:string,depth:number){
  if(queueBrowseMemory?.partition!==partition)queueBrowseMemory={partition,views:new Map()};
  const views=queueBrowseMemory.views;
  views.delete(scope);
  views.set(scope,{day,depth});
  if(views.size>24){const oldest=views.keys().next().value;if(oldest)views.delete(oldest);}
}

export function WorkQueue({locale,queue,asOf}:{locale:Locale;queue:WorkQueueKey;asOf?:string}){
  const text=copy[locale],labels=dictionary(locale),actor=useAccountScope();
  const partition=JSON.stringify([actor.accountId,actor.sessionId,actor.persona]);
  const scope=JSON.stringify([partition,queue,asOf??""]);
  const [generation,setGeneration]=useState(0);
  const version=generation+useContext(SchoolRefreshRevision);
  const retry=()=>setGeneration(value=>value+1);
  const path=actor.persona==="admin"?`/school/work-queues/${queue}${query(asOf)}` as const:null;
  type ReadPage=(path:`/${string}`)=>ReturnType<typeof requestApi<WorkQueueWire>>;
  const load=useCallback(async(readPath:`/${string}`,read:ReadPage)=>{
    const first=await read(readPath);
    let projection=validateWorkQueuePage(queue,first.data,asOf,undefined,first.meta?.nextCursor);
    const depth=restoreQueueDepth(partition,scope,projection.asOf);
    while(projection.next&&projection.depth<depth){
      const cursor=projection.next;
      const following=await read(workQueueTailPath(queue,projection.asOf,cursor));
      projection=mergeWorkQueuePage(projection,validateWorkQueuePage(queue,following.data,projection.asOf,cursor,following.meta?.nextCursor));
    }
    return projection;
  },[asOf,partition,queue,scope]);
  const result=useTimetableRead<WorkQueueWire>(path,queuePageSchema,version,load,true);
  const base=result.value?.data as WorkQueueProjection|undefined;
  const [extension,setExtension]=useState<{base:WorkQueueProjection;payload:WorkQueueProjection;focus?:string}>();
  const [tailError,setTailError]=useState<{scope:string;version:number;error:unknown}>();
  const [busy,setBusy]=useState(false);
  const paginationRef=useRef<AbortController|null>(null);
  const focusedRow=useRef<string|undefined>(undefined);
  const payload=extension?.base===base?extension?.payload:base;
  const error=result.value?.error??(tailError?.scope===scope&&tailError.version===version?tailError.error:undefined);
  const denied=actor.persona!=="admin"||error instanceof ApiResponseError&&[401,403,404].includes(error.status);
  const offline=typeof navigator!=="undefined"&&navigator.onLine===false;
  const pendingRead=result.pending||!!result.value&&result.value.readRevision!==version;
  const current=!!payload&&!denied&&!result.value?.error&&!pendingRead&&result.value?.readRevision===version;
  const view=useRef({scope,version,payload,current});
  view.current={scope,version,payload,current};

  useEffect(()=>{
    setBusy(false);setTailError(undefined);
    const focus=()=>setGeneration(count=>count+1);
    window.addEventListener("focus",focus);
    return ()=>{
      paginationRef.current?.abort();paginationRef.current=null;
      window.removeEventListener("focus",focus);
    };
  },[scope,version]);
  useEffect(()=>{
    if(denied&&queueBrowseMemory?.partition===partition)queueBrowseMemory.views.delete(scope);
  },[denied,partition,scope]);
  useEffect(()=>{
    if(current&&payload)rememberQueueDepth(partition,scope,payload.asOf,payload.depth);
  },[partition,scope,current,payload]);
  useEffect(()=>{
    if(!current||extension?.base!==base||!extension?.focus||focusedRow.current===extension.focus)return;
    const id=extension.focus;
    const focusNewRow=()=>{
      document.getElementById(id)?.focus({preventScroll:false});
      focusedRow.current=id;
    };
    const frame=requestAnimationFrame(focusNewRow);
    return ()=>cancelAnimationFrame(frame);
  },[current,extension,base]);

  async function more(){
    const cursor=payload?.next;
    if(!base||!payload||!cursor||!current||paginationRef.current||view.current.payload!==payload||view.current.scope!==scope||
      view.current.version!==version||!view.current.current)return;
    const request=new AbortController();
    paginationRef.current=request;
    setBusy(true);setTailError(undefined);
    const stillActive=()=>!request.signal.aborted&&paginationRef.current===request&&
      !(view.current.scope!==scope||view.current.version!==version||view.current.payload!==payload||!view.current.current);
    try{
      const {data,meta}=await requestApi(workQueueTailPath(queue,payload.asOf,cursor),queuePageSchema,
        {signal:request.signal,headers:{"X-School-Persona":actor.persona}});
      const page=validateWorkQueuePage(queue,data,payload.asOf,cursor,meta?.nextCursor);
      const merged=mergeWorkQueuePage(payload,page);
      if(stillActive()){
        view.current={...view.current,payload:merged};
        rememberQueueDepth(partition,scope,merged.asOf,merged.depth);
        setExtension({base,payload:merged,focus:page.items[0]?`admin-queue-row-${page.items[0].id}`:"admin-queue-heading"});
      }
    }catch(error){
      if(stillActive())setTailError({scope,version,error});
    }finally{
      if(paginationRef.current===request){paginationRef.current=null;setBusy(false);}
    }
  }

  function renderQueue(payload:WorkQueueProjection){
    return <section className="admin-queue-list" aria-labelledby="admin-queue-heading">
      <p className="admin-start-date"><span>{text.date}</span><time dateTime={payload.asOf}>{dateLabel(payload.asOf,locale)}</time></p>
      {payload.items.length===0&&current?<AsyncSurface locale={locale} state={{kind:"empty",message:text.empty}}/>:null}
      {payload.items.length>0?<ul className="group-list">
        {payload.items.map(entry=>{
          const contents=<><strong dir="auto">{locale==="ar"?entry.titleAr:entry.titleDe}</strong>
            <small dir="auto">{locale==="ar"?entry.detailAr:entry.detailDe}</small></>;
          return <li key={entry.id}>{current?<SchoolLink id={`admin-queue-row-${entry.id}`} className="group-row admin-queue-row"
            href={action(locale,entry)} onClick={event=>event.currentTarget.focus({preventScroll:true})}>{contents}</SchoolLink>
            :<div className="group-row admin-queue-row">{contents}</div>}</li>;
        })}
      </ul>:null}
      {payload.next&&current?<NativeButton type="button" busy={busy} busyLabel={labels.loading} onClick={()=>void more()}>{text.more}</NativeButton>:null}
      {tailError?.scope===scope&&tailError.version===version&&tailError.error&&!denied
        ?<p role="alert">{offline?labels.offline:timetableError(locale,tailError.error)}</p>:null}
    </section>;
  }
  const state:AsyncState=denied?{kind:"forbidden"}
    :pendingRead&&payload?{kind:"refreshing",content:renderQueue(payload),lastConfirmed:result.value?.confirmedAt}
    :pendingRead?{kind:"initialLoading",shape:"queue"}
    :result.value?.error?payload&&result.value.confirmedAt
      ?{kind:"stale",content:renderQueue(payload),lastConfirmed:result.value.confirmedAt,retry}
      :{kind:offline?"offline":"error",retry,message:offline?undefined:timetableError(locale,result.value.error)}
    :payload?current?{kind:"ready",content:renderQueue(payload)}
      :{kind:"refreshing",content:renderQueue(payload),lastConfirmed:result.value?.confirmedAt}
      :{kind:"initialLoading",shape:"queue"};
  const returnDay=denied?asOf:payload?.asOf??asOf;
  return <div className="admin-start admin-task-workspace" data-work-queue-state={denied?"denied":result.value?.error?"error":current?"ready":"pending"}
    data-work-queue-day={current?payload?.asOf:undefined}>
    <h1 id="admin-queue-heading" tabIndex={-1}>{queueLabels[locale][queue]}</h1>
    <SchoolLink className="plain-button admin-task-back" id="admin-queue-back" href={`/${locale}/school/home/tasks${query(returnDay)}`}>
      <Icon name="back"/>{locale==="ar"?"الرجوع لمهام المدرسة":"Zurück zu den Schulaufgaben"}
    </SchoolLink>
    <AsyncSurface locale={locale} state={state}/>
  </div>;
}
