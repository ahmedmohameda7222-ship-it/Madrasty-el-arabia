"use client";

import Link from "next/link";
import { useCallback,useEffect,useLayoutEffect,useRef,useState,type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { z } from "zod";
import { authorizedChild,guardianSelectionLocation } from "@/features/school/guardian-selection";
import { ApiResponseError,requestApi } from "@/api/client";
import { GuardianChildMenu } from "@/features/school/GuardianChildMenu";
import {
  academicReport,academicReportQuery,reportYear,chooseReportYear,childSummarySchema,curriculumOffering,reportPupil,timetableTodaySchema,
  type AcademicReport as Report,type Locale,type ReportSource,type ReportYear,
} from "@madrasty/contracts";
import { dictionary } from "@/i18n";
import { TimetableRead,useTimetableRead } from "@/features/school/timetable/shared";
import { useAccountScope,useGuardianSelection } from "@/ui/AccountScope";
import { NativeAvatar,NativeButton,NativeScopeSelect } from "@/ui/NativeControls";
import { ConfirmedAt } from "@/ui/RecordValues";
import { AsyncSurface } from "@/ui/AsyncSurface";
import { AcademicPageItems,AcademicReadError,offeringText,useAcademicPage,loadAcademicGuardianChildren } from "./shared";
import {currentTeacherReportPeriod} from "./report-period";

const copy={
  ar:{title:"التقرير الأكاديمي",from:"من تاريخ",to:"إلى تاريخ",show:"عرض التقرير",period:"عرض الفترة",
    pupil:"الطالب",search:"بحث بالاسم أو رقم الطالب",find:"البحث عن طالب",class:"الفصل",allClasses:"كل الفصول المسموح بها",
    subject:"المادة",allSubjects:"كل المواد",enrollment:"الفصول خلال الفترة",attendance:"الحضور المعتمد",
    teaching:"الدروس المشروحة",activity:"درجات الأنشطة",homework:"الواجبات",evaluation:"التقييمات الدورية",exam:"الامتحانات",
    present:"حاضر",late:"متأخر",absent_unexcused:"غائب بدون عذر",absent_excused:"غائب بعذر",cancelled:"يوم ملغى",
    oral:"شفهي",written:"تحريري",approved_day:"يوم معتمد داخل الإجمالي",cancelled_day:"يوم ملغى خارج الإجمالي",
    unmarked_day:"حالة غير مسجلة خارج الإجمالي",delivered_lesson:"شرح فعلي مسجّل",missing_score:"درجة فارغة خارج الحساب",
    recorded_score:"درجة مسجلة داخل الحساب",published_evaluation:"تقييم منشور",published_result:"نتيجة منشورة",
    sources:"السجلات المستخدمة في التقرير",open:"فتح السجل",version:"المراجعة",refresh:"تحديث التقرير",
    participation:"المشاركة",understanding:"الفهم",preparation:"التحضير",emptyMarks:"لا توجد درجات مسجلة",
    mean:"متوسط الواجبات من ٢٠",marked:"درجات مسجلة",assigned:"واجبات مكلّف بها",days:"أيام لها حالة معتمدة",date:"التاريخ"},
  de:{title:"Lernbericht",from:"Ab Datum",to:"Bis Datum",show:"Bericht anzeigen",period:"Zeitraum anzeigen",
    pupil:"Schülerin oder Schüler",search:"Name oder Schülernummer",find:"Schüler suchen",class:"Klasse",allClasses:"Alle berechtigten Klassen",
    subject:"Fach",allSubjects:"Alle Fächer",enrollment:"Klassen im gewählten Zeitraum",attendance:"Bestätigte Anwesenheit",
    teaching:"Erteilter Unterricht",activity:"Bewertete Aktivitäten",homework:"Hausaufgaben",evaluation:"Regelmäßige Beurteilungen",exam:"Prüfungen",
    present:"Anwesend",late:"Verspätet",absent_unexcused:"Unentschuldigt abwesend",absent_excused:"Entschuldigt abwesend",cancelled:"Unterrichtstag abgesagt",
    oral:"Mündlich",written:"Schriftlich",approved_day:"Bestätigter Tag in der Statistik",cancelled_day:"Abgesagter Tag außerhalb der Statistik",
    unmarked_day:"Unmarkierter Tag außerhalb der Statistik",delivered_lesson:"Tatsächlich erteilter Unterricht",missing_score:"Fehlende Punktzahl ohne Wertung",
    recorded_score:"Erfasste Punktzahl mit Wertung",published_evaluation:"Veröffentlichte Beurteilung",published_result:"Veröffentlichtes Ergebnis",
    sources:"Quellen des Berichts",open:"Quelle öffnen",version:"Version",refresh:"Bericht aktualisieren",
    participation:"Mitarbeit",understanding:"Verständnis",preparation:"Vorbereitung",emptyMarks:"Keine Punkte erfasst",
    mean:"Durchschnitt der Hausaufgaben von 20",marked:"Erfasste Wertungen",assigned:"Aufgegebene Hausaufgaben",days:"Tage mit bestätigtem Status",date:"Datum"},
} as const;
const children=childSummarySchema.array(),offerings=curriculumOffering.array(),pupils=reportPupil.array();
type Period={from:string;to:string};
const emptyPeriod:Period={from:"",to:""};
const reportDate=(value:string,locale:Locale)=>new Intl.DateTimeFormat(locale==="ar"?"ar-EG":"de-DE",{day:"2-digit",month:"2-digit",year:"numeric",timeZone:"UTC"}).format(new Date(value+"T12:00:00Z"));

const denied=(error:unknown)=>error instanceof ApiResponseError&&[401,403,404].includes(error.status);
const yearsSchema=reportYear.array();
function reportYearPeriod(year:ReportYear):Period{
  const end=new Date(year.endsExclusive+"T12:00:00Z");
  end.setUTCDate(end.getUTCDate()-1);
  return {from:year.startsOn,to:end.toISOString().slice(0,10)};
}
function matchingAcademicReport(report:Report,pupil:string,period:Period,subject:string,year?:string){
  return report.student.id===pupil&&report.from===period.from&&report.to===period.to&&report.subjectId===(subject||null)&&
    (!year||report.enrollments.every(entry=>entry.yearId===year)&&report.sources.every(entry=>entry.yearId===year));
}
function reportReadOffline(hasContent:boolean,error:unknown){
  return !hasContent&&!!error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(error);
}
function useVerifiedReport(path:`/${string}`|null,pupil:string,period:Period,subject:string,year:string|undefined,revision:number,ready:boolean){
  const {from,to}=period;
  const load=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<Report>>)=>{
    const {data}=await read(path);
    if(!matchingAcademicReport(data,pupil,{from,to},subject,year))throw new ApiResponseError(404,"not_found","error.notFound");
    return data;
  },[pupil,from,to,subject,year]);
  const value=useTimetableRead(path,academicReport,revision,load,false,!ready);
  return {value,reportSourceCurrent:ready&&!!value.value?.data&&value.value.readRevision===revision&&!value.pending&&!value.value.error};
}
function ReportRead({locale,read,children}:{locale:Locale;read:ReturnType<typeof useVerifiedReport>;children:(value:Report)=>ReactNode}){
  const {value,reportSourceCurrent}=read;
  if(reportReadOffline(!!value.value?.data,value.value?.error))return <AsyncSurface locale={locale} state={{kind:"offline",retry:value.retry}}/>;
  return <TimetableRead result={value} locale={locale} shape="detail" showRefresh>{report=><>
    {!reportSourceCurrent&&<p role="status">{dictionary(locale).readOnly}</p>}
    {children(report)}
  </>}</TimetableRead>;
}
export function AcademicReport({locale,initial,initialPeriod}:{locale:Locale;initial?:string;initialPeriod?:Period}){
  const {persona}=useAccountScope(),text=copy[locale],labels=dictionary(locale),guardian=persona==="guardian";
  const route=useSearchParams(),selection=useGuardianSelection();
  const [filter,setFilter]=useState(initialPeriod??emptyPeriod),[period,setPeriod]=useState<Period|undefined>(initialPeriod);
  const [pupil,setPupil]=useState(initial??""),[revision,setRevision]=useState(0),[dateError,setDateError]=useState(false);
  // Explicit deep-link ranges and a manual edit always win over late defaults.
  const editedPeriod=useRef(false);
  const defaultNeeded=persona==="teacher"&&!period&&!route.has("from")&&!route.has("to");
  const currentDay=useTimetableRead(defaultNeeded?"/school/timetable?view=today":null,timetableTodaySchema,revision);
  const currentOfferings=useTimetableRead(defaultNeeded?"/academics/offerings":null,offerings,revision);
  const defaultError=currentDay.value?.error??currentOfferings.value?.error;
  const defaultReady=defaultNeeded&&!currentDay.pending&&!currentOfferings.pending&&!defaultError&&
    currentDay.value?.readRevision===revision&&currentOfferings.value?.readRevision===revision&&
    !!currentDay.value?.data&&!!currentOfferings.value?.data;
  const suggestedPeriod=defaultReady?currentTeacherReportPeriod(currentDay.value!.data!.date,currentOfferings.value!.data!):undefined;
  useEffect(()=>{
    if(defaultReady&&suggestedPeriod&&!editedPeriod.current){setFilter(suggestedPeriod);setPeriod(suggestedPeriod);}
  },[defaultReady,suggestedPeriod?.from,suggestedPeriod?.to]);
  const lastTeacherReturn=useRef("");
  const reportFocus=useRef<HTMLDivElement>(null);
  const refresh=()=>setRevision(n=>n+1);
  useEffect(()=>{
    const reload=()=>setRevision(n=>n+1);
    window.addEventListener("focus",reload);window.addEventListener("online",reload);
    return ()=>{window.removeEventListener("focus",reload);window.removeEventListener("online",reload);};
  },[]);
  const rawChild=route.get("child"),explicitChild=z.uuid().safeParse(rawChild).data;
  const invalidChild=rawChild!==null&&!explicitChild;
  const links=useTimetableRead(guardian?"/me/children?limit=100":null,children,revision,loadAcademicGuardianChildren);
  const childrenCurrent=guardian&&selection.ready&&!!links.value?.data&&links.value?.readRevision===revision&&!links.value.error&&!links.pending;
  const linkedChild=guardian&&selection.ready&&!invalidChild?(explicitChild?links.value?.data?.find(child=>child.id===explicitChild):
    authorizedChild(links.value?.data,undefined,selection.childId)):undefined;
  const reportChildRefused=childrenCurrent&&(invalidChild||!!explicitChild&&!linkedChild);
  useLayoutEffect(()=>{if(childrenCurrent&&linkedChild?.id&&selection.childId!==linkedChild.id)selection.rememberChild(linkedChild.id);},
    [childrenCurrent,linkedChild?.id,selection.childId,selection.rememberChild]);
  useEffect(()=>{
    if(guardian)return;
    const id=z.uuid().safeParse(route.get("student")).data;
    const range=academicReportQuery.safeParse({from:route.get("from"),to:route.get("to")}).data;
    if(!id||!range)return;
    const key=`${id}/${range.from}/${range.to}`;
    if(key===lastTeacherReturn.current)return;
    lastTeacherReturn.current=key;editedPeriod.current=true;setPupil(id);setFilter(range);setPeriod(range);
  },[guardian,route]);
  const incomingYear=route.get("yearId"),explicitYear=z.uuid().safeParse(incomingYear).data??undefined;
  const chosenYear=explicitYear;
  const badYear=incomingYear!==null&&!explicitYear;
  const legacyRead=academicReportQuery.safeParse({from:route.get("from"),to:route.get("to")}).data;
  const legacy=(route.get("from")!==null||route.get("to")!==null)?legacyRead:undefined;
  function chooseChild(id:string){
    if(!childrenCurrent||id===linkedChild?.id||!links.value?.data?.some(child=>child.id===id))return;
    const here=window.location.pathname+window.location.search+window.location.hash;
    const next=guardianSelectionLocation(here,id);
    if(next&&next!==here){
      const url=new URL(next,window.location.origin);
      for(const key of ["yearId","from","to"])url.searchParams.delete(key);
      window.history.replaceState(null,"",url);
    }
  }
  function writeTeacherRoute(range:Period,student?:string){
    const url=new URL(window.location.href);
    url.searchParams.set("from",range.from);url.searchParams.set("to",range.to);
    if(student){url.searchParams.set("student",student);lastTeacherReturn.current=`${student}/${range.from}/${range.to}`;}
    else url.searchParams.delete("student");
    window.history.replaceState(null,"",url);
  }
  return <>
    <h1>{text.title}</h1>
    {guardian?<>
      {reportReadOffline(!!links.value?.data,links.value?.error)?<AsyncSurface locale={locale} state={{kind:"offline",retry:links.retry}}/>:
        <TimetableRead result={links} locale={locale} shape="roster" showRefresh>{options=>options.length?
          <div className="guardian-inline-scope"><GuardianChildMenu locale={locale} choices={options} selected={linkedChild} enabled={childrenCurrent} onSelect={chooseChild}/></div>:
          childrenCurrent&&!reportChildRefused?<AsyncSurface locale={locale} state={{kind:"empty"}}/>:null}</TimetableRead>}
      {reportChildRefused&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
      {linkedChild&&!reportChildRefused&&<GuardianYearReport key={linkedChild.id} locale={locale} pupil={linkedChild.id} initialYear={chosenYear}
        legacy={legacy} invalid={badYear||!chosenYear&&(route.get("from")!==null||route.get("to")!==null)&&!legacy}
        revision={revision} refresh={refresh} current={childrenCurrent}/>}
    </>:<>
      {defaultNeeded&&defaultError&&<AcademicReadError locale={locale} error={defaultError} retry={()=>{currentDay.retry();currentOfferings.retry();}}/>}
      {defaultNeeded&&!defaultError&&!defaultReady&&<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"detail"}}/>}
      {defaultReady&&!suggestedPeriod&&<p role="status">{locale==="ar"?"لا تتوفر فترة دراسية حالية مؤكدة؛ اختر التاريخين لعرض التقرير.":"Kein bestätigter aktueller Schulzeitraum. Wählen Sie beide Daten für den Bericht."}</p>}
      <form className="auth-card auth-form" noValidate onSubmit={event=>{
        event.preventDefault();editedPeriod.current=true;
        const parsed=academicReportQuery.safeParse(filter);
        if(!parsed.success){setDateError(true);return;}
        const range={from:parsed.data.from,to:parsed.data.to};
        setDateError(false);setPeriod(range);setPupil("");writeTeacherRoute(range);refresh();
      }}>
        <label>{text.from}<input type="date" aria-invalid={dateError||undefined} aria-describedby="date-format-academic-day" required value={filter.from}
          onChange={event=>{editedPeriod.current=true;setDateError(false);setFilter({...filter,from:event.target.value});}}/></label>
        <label>{text.to}<input type="date" aria-invalid={dateError||undefined} aria-describedby="date-format-academic-day" required min={filter.from||undefined}
          value={filter.to} onChange={event=>{editedPeriod.current=true;setDateError(false);setFilter({...filter,to:event.target.value});}}/></label>
        <small className="date-format-hint" id="date-format-academic-day">{locale==="ar"
          ?"تنسيق التاريخ المعروض يعتمد على المتصفح. مثال: ٣١/١٢/٢٠٢٦؛ يمكنك الاختيار من التقويم."
          :"Das angezeigte Datumsformat hängt vom Browser ab. Beispiel: 31.12.2026; Datum im Kalender wählen."}</small>
        {dateError&&<p role="alert">{labels["error.validation"]}</p>}
        <NativeButton type="submit" variant="primary">{text.period}</NativeButton>
      </form>
      {period&&<PupilSearch key={period.from+"/"+period.to} locale={locale} period={period} revision={revision} selected={pupil} choose={id=>{
        setPupil(id);writeTeacherRoute(period,id||undefined);
        if(id)requestAnimationFrame(()=>reportFocus.current?.focus({preventScroll:true}));
      }}/>}
      {period&&pupil&&<div ref={reportFocus} tabIndex={-1}><ReportPanel key={`${pupil}/${period.from}/${period.to}`} locale={locale}
        pupil={pupil} period={period} revision={revision} refresh={refresh}/></div>}
    </>}
  </>;
}
const yearLabel=(year:ReportYear,locale:Locale)=>new Intl.NumberFormat(locale,{useGrouping:false}).format(Number(year.startsOn.slice(0,4)))+"/"+new Intl.NumberFormat(locale,{useGrouping:false}).format(new Date(year.endsExclusive+"T00:00:00Z").getUTCFullYear());
function GuardianYearReport({locale,pupil,initialYear,legacy,invalid,revision,refresh,current}:{
  locale:Locale;pupil:string;initialYear?:string;legacy?:Period;invalid:boolean;revision:number;refresh:()=>void;current:boolean;
}){
  const years=useTimetableRead(`/academics/reports/students/${pupil}/years`,yearsSchema,revision,undefined,false,!current);
  const reportYearEvidence=current&&!!years.value?.data&&!years.pending&&!years.value.error&&years.value.readRevision===revision;
  if(reportReadOffline(!!years.value?.data,years.value?.error))return <AsyncSurface locale={locale} state={{kind:"offline",retry:years.retry}}/>;
  return <TimetableRead result={years} locale={locale} showRefresh>{options=><GuardianYearChoice key={pupil} locale={locale} pupil={pupil}
    options={options} initialYear={initialYear} legacy={legacy} invalid={invalid} revision={revision} refresh={refresh} current={reportYearEvidence}/>}</TimetableRead>;
}
function GuardianYearChoice({locale,pupil,options,initialYear,legacy,invalid,revision,refresh,current}:{
  locale:Locale;pupil:string;options:ReportYear[];initialYear?:string;legacy?:Period;invalid:boolean;revision:number;refresh:()=>void;current:boolean;
}){
  const ar=locale==="ar",choice=!invalid?chooseReportYear(options,initialYear,legacy):undefined,selected=options.find(year=>year.id===choice);
  function writeYear(id:string){
    const url=new URL(window.location.href),original=url.toString();
    url.searchParams.set("child",pupil);url.searchParams.set("yearId",id);url.searchParams.delete("from");url.searchParams.delete("to");
    if(url.toString()!==original)window.history.replaceState(null,"",url);
  }
  useEffect(()=>{if(current&&selected&&(!initialYear||legacy))writeYear(selected.id);},[current,selected?.id,initialYear,legacy?.from,legacy?.to]);
  const read=useVerifiedReport(selected?`/academics/reports/students/${pupil}?yearId=${selected.id}`:null,pupil,
    selected?reportYearPeriod(selected):emptyPeriod,"",selected?.id,revision,current&&!!selected);
  if(!options.length)return <p role="status">{ar?"لا توجد سنة دراسية مسجلة لهذا الطالب.":"Für dieses Kind ist kein Schuljahr eingetragen."}</p>;
  return <section className="reference-report-panel">
    <label className="reference-report-row">{ar?"السنة الدراسية":"Schuljahr"}<NativeScopeSelect className="report-year-select"
      value={selected?.id??""} disabled={!current} onChange={event=>{if(current&&options.some(year=>year.id===event.target.value))writeYear(event.target.value);}}>
      <option value="" disabled>{ar?"اختر السنة الدراسية":"Schuljahr auswählen"}</option>
      {options.map(year=><option key={year.id} value={year.id}>{yearLabel(year,locale)}</option>)}
    </NativeScopeSelect></label>
    {current&&!selected&&(invalid||initialYear||legacy)&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
    {selected&&<><h2>{ar?"السنة الدراسية":"Schuljahr"} {yearLabel(selected,locale)}</h2>
      <NativeButton onClick={refresh}>{copy[locale].refresh}</NativeButton>
      <ReportRead locale={locale} read={read}>{value=><ReportBody locale={locale} value={value} guardian yearId={selected.id} reportSourceCurrent={read.reportSourceCurrent}/>}</ReportRead>
    </>}
  </section>;
}
function PupilSearch({locale,period,revision,selected,choose}:{
  locale:Locale;period:Period;revision:number;selected:string;choose:(value:string)=>void;
}){
  const text=copy[locale],labels=dictionary(locale),options=useTimetableRead("/academics/offerings",offerings,revision);
  const [classId,setClass]=useState(""),[query,setQuery]=useState(""),[active,setActive]=useState("");
  const classes=[...new Map((options.value?.data??[]).map(item=>[item.classId,item])).values()];
  const classCurrent=!!options.value?.data&&options.value.readRevision===revision&&!options.value.error&&!options.pending;
  const classMissing=!!classId&&!classes.some(row=>row.classId===classId);
  const params=new URLSearchParams({from:period.from,to:period.to,limit:"30"});
  if(classId)params.set("classId",classId);
  if(active)params.set("query",active);
  const lease=useRef<{path:`/${string}`;revision:number}|undefined>(undefined),desired=`/academics/reports/students?${params}` as const;
  if(classCurrent&&!classMissing)lease.current={path:desired,revision};
  const path=lease.current?.path===desired&&!(classCurrent&&classMissing)?desired:null;
  const page=useAcademicPage(path,pupils,lease.current?.revision??revision,true,true);
  const raw=page.visible?.items,rows=raw&&[...new Map(raw.map(item=>[item.id,item])).values()];
  const reportPupilSearchCurrent=classCurrent&&!classMissing&&!!rows&&page.visible?.refresh===revision&&!page.visible.error&&!page.busy&&page.notice===undefined;
  return <section className="auth-card">
    <form className="auth-form" onSubmit={event=>{event.preventDefault();if(classCurrent&&!classMissing){setActive(query.trim());choose("");}}}>
      {reportReadOffline(!!options.value?.data,options.value?.error)?<AsyncSurface locale={locale} state={{kind:"offline",retry:options.retry}}/>:
        <TimetableRead locale={locale} result={options} showRefresh>{()=> <label>{text.class}<NativeScopeSelect value={classId} disabled={!classCurrent}
          onChange={event=>{const id=event.target.value;if(classCurrent&&(!id||classes.some(row=>row.classId===id))){setClass(id);choose("");}}}>
          <option value="">{text.allClasses}</option>{classMissing&&<option value={classId}>{labels.choose}</option>}
          {classes.map(item=><option value={item.classId} key={item.classId}>{offeringText(item,locale)}</option>)}
        </NativeScopeSelect></label>}</TimetableRead>}
      <label>{text.search}<input type="search" maxLength={120} value={query} onChange={event=>setQuery(event.target.value)}/></label>
      <NativeButton type="submit" disabled={!classCurrent||classMissing}>{text.find}</NativeButton>
    </form>
    {classCurrent&&classMissing&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
    {!!rows?.length&&!reportPupilSearchCurrent&&<p role="status">{labels.readOnly}</p>}
    {page.notice!==undefined&&page.visible?.confirmedAt&&<ConfirmedAt locale={locale} value={page.visible.confirmedAt}/>}
    {page.notice!==undefined&&!!rows?.length&&<NativeButton onClick={page.retry}>{labels.retry}</NativeButton>}
    {path&&(reportReadOffline(!!raw,page.visible?.error)?<AsyncSurface locale={locale} state={{kind:"offline",retry:page.retry}}/>:
      rows?.length===0&&!reportPupilSearchCurrent?page.notice!==undefined?<AcademicReadError locale={locale} error={page.notice} retry={page.retry}/>:null:
      <AcademicPageItems locale={locale} page={page} moreDisabled={!reportPupilSearchCurrent} filteredEmpty={!!active||!!classId}>{()=> <ul className="group-list">
        {(rows??[]).map(item=><li key={item.id}><button type="button" className="group-row" aria-pressed={item.id===selected}
          aria-disabled={!reportPupilSearchCurrent||undefined} onClick={()=>{if(reportPupilSearchCurrent)choose(item.id);}}>
          <bdi>{item.displayName}</bdi><bdi dir="ltr">{item.officialNumber??item.studentNumber}</bdi></button></li>)}
      </ul>}</AcademicPageItems>)}
  </section>;
}
function ReportPanel({locale,pupil,period,revision,refresh}:{
  locale:Locale;pupil:string;period:Period;revision:number;refresh:()=>void;
}){
  const text=copy[locale],[subject,setSubject]=useState("");
  const query=new URLSearchParams(period);
  if(subject)query.set("subjectId",subject);
  const read=useVerifiedReport(`/academics/reports/students/${pupil}?${query}`,pupil,period,subject,undefined,revision,true);
  return <section className="auth-card auth-form">
    <div className="header-actions">
      <NativeButton onClick={refresh}>{text.refresh}</NativeButton>
      {subject&&Boolean(read.value.value?.error)&&<NativeButton onClick={()=>setSubject("")}>{text.allSubjects}</NativeButton>}
    </div>
    <ReportRead locale={locale} read={read}>{value=><>
      <header className="guardian-child-identity" data-teacher-pupil-summary>
        <NativeAvatar size={48} name={value.student.displayName} locale={locale}/>
        <div className="guardian-child-identity-copy"><h2><bdi>{value.student.displayName}</bdi></h2>
        <p><bdi dir="ltr">{value.student.officialNumber??value.student.studentNumber}</bdi> · <bdi>{reportDate(value.from,locale)} – {reportDate(value.to,locale)}</bdi></p>
        {!!value.enrollments.length&&<p>{locale==="ar"?"الفصول في التقرير: ":"Klassen im Bericht: "}{[...new Map(value.enrollments.map(item=>[item.classId,item])).values()].map((item,index)=><span key={item.classId}>{index>0?" · ":""}<bdi>{item.classCode} · {locale==="ar"?item.classNameAr:item.classNameDe}</bdi></span>)}</p>}
        </div>
      </header>
      {value.subjects.length>0&&<label>{text.subject}<NativeScopeSelect value={subject} disabled={!read.reportSourceCurrent}
        onChange={event=>{const id=event.target.value;if(read.reportSourceCurrent&&(!id||value.subjects.some(row=>row.id===id)))setSubject(id);}}>
        <option value="">{text.allSubjects}</option>{value.subjects.map(item=><option key={item.id} value={item.id}>{locale==="ar"?item.nameAr:item.nameDe}</option>)}
      </NativeScopeSelect></label>}
      {value.enrollments.length>0&&<details><summary>{text.enrollment}</summary>
        <ul className="group-list">{value.enrollments.map(row=><li key={row.enrollmentId} className="group-row">
          <bdi>{row.classCode} · {locale==="ar"?row.classNameAr:row.classNameDe}</bdi>
          <bdi>{reportDate(row.enrolledFrom,locale)} – {reportDate(row.enrolledUntil,locale)}</bdi>
        </li>)}</ul>
      </details>}
      <ReportBody locale={locale} value={value} guardian={false} reportSourceCurrent={read.reportSourceCurrent}/>
    </>}</ReportRead>
  </section>;
}

function ReportBody({locale,value,guardian,yearId,reportSourceCurrent}:{locale:Locale;value:Report;guardian:boolean;yearId?:string;reportSourceCurrent:boolean}){
  const text=copy[locale],number=new Intl.NumberFormat(locale,{maximumFractionDigits:4});
  const accepted=(count:number)=>number.format(count);
  const formatPoints=(total:Report["groups"][number]["exams"])=>total.count
    ?`${accepted(total.earned)} / ${accepted(total.possible)} · ${text.marked} ${accepted(total.count)}`:text.emptyMarks;
  const attendance=value.attendance;
  if(guardian)return <>
    <h3 className="reference-report-heading">{text.attendance}</h3>
    {attendance.days===0?<p>{locale==="ar"?"لا توجد أيام بحضور معتمد خلال هذه السنة.":"Für dieses Schuljahr sind keine bestätigten Anwesenheitstage erfasst."}</p>:<p>{locale==="ar"?`تم تسجيل ${accepted(attendance.days)} يومًا معتمدًا: حضور ${accepted(attendance.present)}، تأخر ${accepted(attendance.late)}، غياب بعذر ${accepted(attendance.absent_excused)}، وغياب دون عذر ${accepted(attendance.absent_unexcused)}.`:`Es sind ${accepted(attendance.days)} bestätigte Tage erfasst: anwesend ${accepted(attendance.present)}, verspätet ${accepted(attendance.late)}, entschuldigt abwesend ${accepted(attendance.absent_excused)} und unentschuldigt abwesend ${accepted(attendance.absent_unexcused)}.`}</p>}
    <p>{locale==="ar"?`الأيام الملغاة خارج الإجمالي: ${accepted(attendance.cancelled)}.`:`Ausgefallene Tage außerhalb der Summe: ${accepted(attendance.cancelled)}.`}</p>
    <h3 className="reference-report-heading">{locale==="ar"?"المواد":"Fächer"}</h3>
    {reportSourceCurrent&&!value.sources.length&&<p role="status">{locale==="ar"?"لا توجد سجلات منشورة أو معتمدة لهذا العام.":"Für dieses Schuljahr liegen keine veröffentlichten oder bestätigten Einträge vor."}</p>}
    {value.groups.map(group=>{
      const subject=value.subjects.find(item=>item.id===group.subjectId);if(!subject)return null;
      const ar=locale==="ar",n=accepted;
      return <section className="reference-report-group" key={group.subjectId}>
        <h4>{ar?subject.nameAr:subject.nameDe}</h4>
        <p>{ar?`الدروس المسجلة: ${n(group.teachingCount)}. الواجبات المكلف بها: ${n(group.homework.assigned)}؛ المسجل لها درجات: ${n(group.homework.scored)}.`:`Dokumentierte Unterrichtsstunden: ${n(group.teachingCount)}. Aufgegebene Hausaufgaben: ${n(group.homework.assigned)}; davon bewertet: ${n(group.homework.scored)}.`}</p>
        <p>{text.mean}: {group.homework.mean===null?text.emptyMarks:n(group.homework.mean)+" / 20"}.</p>
        <p>{text.activity}: {formatPoints(group.activities)}. {text.exam}: {formatPoints(group.exams)}.</p>
        <p>{text.evaluation}: {(["participation","understanding","preparation"] as const).map(scale=>text[scale]+": "+(group.evaluations[scale].average===null?text.emptyMarks:n(group.evaluations[scale].average!)+" / 5 ("+n(group.evaluations[scale].count)+")")).join("; ")}.</p>
      </section>;
    })}
    {!!value.enrollments.length&&<details><summary>{text.enrollment}</summary>{value.enrollments.map(e=><p key={e.enrollmentId}>{locale==="ar"?e.classNameAr:e.classNameDe}: {reportDate(e.enrolledFrom,locale)} – {reportDate(e.enrolledUntil,locale)}</p>)}</details>}
    <details className="reference-report-group"><summary>{text.sources}</summary>{value.sources.length?<ul className="group-list">{value.sources.map(source=><li className="timetable-day" key={source.kind+"/"+source.sourceId}><SourceRow locale={locale} source={source} value={value} guardian yearId={yearId} current={reportSourceCurrent}/></li>)}</ul>:reportSourceCurrent?<AsyncSurface locale={locale} state={{kind:"empty"}}/>:null}</details>
  </>;
  return <>
    <section className="timetable-day">
      <h3>{text.attendance}</h3>
      <p>{text.days} · <bdi>{accepted(attendance.days)}</bdi></p>
      <ul className="group-list">{(["present","late","absent_unexcused","absent_excused","cancelled"] as const).map((status)=><li key={status}>
        {text[status]} · <bdi>{accepted(attendance[status])}</bdi>
      </li>)}</ul>
    </section>
    {value.groups.map((group)=>{
      const subject=value.subjects.find(({id})=>group.subjectId===id);
      if(!subject)return null;
      return <section key={group.subjectId} className="timetable-day">
        <h3><bdi>{locale==="ar"?subject.nameAr:subject.nameDe}</bdi></h3>
        <p>{text.teaching} · <bdi>{accepted(group.teachingCount)}</bdi></p>
        <p>{text.homework} · {accepted(group.homework.assigned)} {text.assigned} · {accepted(group.homework.scored)} {text.marked}</p>
        <p>{text.mean} · <bdi>{group.homework.mean===null?text.emptyMarks:accepted(group.homework.mean)}</bdi></p>
        <p>{text.activity} · <bdi>{formatPoints(group.activities)}</bdi></p>
        <p>{text.exam} · <bdi>{formatPoints(group.exams)}</bdi></p>
        <h4>{text.evaluation}</h4>
        {(["participation","understanding","preparation"] as const).map((scale)=><p key={scale}>
          {text[scale]} · <bdi>{group.evaluations[scale].average===null?text.emptyMarks:
            `${accepted(group.evaluations[scale].average)} / ${accepted(5)} · ${accepted(group.evaluations[scale].count)} ${text.marked}`}</bdi>
        </p>)}
      </section>;
    })}
    <h3>{text.sources}</h3>
    {value.sources.length?<ul className="group-list">{value.sources.map((source)=><li className="timetable-day" key={`${source.kind}/${source.sourceId}`}>
      <SourceRow locale={locale} source={source} value={value} guardian={guardian} current={reportSourceCurrent}/>
    </li>)}</ul>:reportSourceCurrent?<p role="status">{locale==="ar"?"لا توجد سجلات منشورة أو معتمدة خلال الفترة المحددة.":"Im gewählten Zeitraum liegen keine veröffentlichten oder bestätigten Einträge vor."}</p>:null}
  </>;
}
function sourceLink(locale:Locale,source:ReportSource,child?:string){
  if(!source.resourceId)return null;
  const id=source.resourceId,base=`/${locale}/school`,context=child?`&child=${child}`:"";
  switch(source.kind){
    case "attendance":return child?`${base}/children/${child}/attendance`:`${base}/more/attendance/history?row=${id}`;
    case "teaching":return `${base}/more/curriculum?lesson=${id}${context}`;
    case "activity":return `${base}/more/academics?activity=${id}${context}`;
    case "homework":return `${base}/more/homework?work=${id}${context}`;
    case "evaluation":return `${base}/more/evaluations?evaluation=${id}${context}`;
    case "exam":return `${base}/more/exams?exam=${id}${context}`;
  }
}
function SourceRow({locale,source,value,guardian,yearId,current}:{locale:Locale;source:ReportSource;value:Report;guardian:boolean;yearId?:string;current:boolean}){
  const text=copy[locale],number=new Intl.NumberFormat(locale,{maximumFractionDigits:4});
  const context=value.enrollments.find((item)=>item.enrollmentId===source.enrollmentId);
  const subject=value.subjects.find((item)=>item.id===source.subjectId);
  const title=locale==="ar"?(source.titleAr||source.titleDe):(source.titleDe||source.titleAr);
  const resource=sourceLink(locale,source,guardian?value.student.id:undefined);
  const link=resource&&guardian&&yearId?resource+(resource.includes("?")?"&":"?")+"returnReportYear="+yearId+"&returnReportChild="+value.student.id:resource;
  return <>
    <strong>{text[source.kind]}{title&&<> · <bdi>{title}</bdi></>}</strong>
    <p><bdi>{guardian?(source.periodFrom?reportDate(source.periodFrom,locale)+" – ":"")+reportDate(source.date,locale):source.periodFrom?`${source.periodFrom} – ${source.date}`:source.date}</bdi>
      {context&&<> · <bdi>{guardian?((locale==="ar"?context.classNameAr:context.classNameDe)||context.classCode):context.classCode}</bdi></>}{subject&&<> · <bdi>{locale==="ar"?subject.nameAr:subject.nameDe}</bdi></>}</p>
    <p>{source.status&&<>{text[source.status]} · </>}{text[source.inclusionReason]}</p>
    {source.numerator!==null&&source.maximum!==null&&<p><bdi>{number.format(source.numerator)} / {number.format(source.maximum)}</bdi></p>}
    {(["participation","understanding","preparation"] as const).map((key)=>source[key]!==null&&<p key={key}>
      {text[key]} · <bdi>{number.format(source[key])} / {number.format(5)}</bdi>
    </p>)}
    <p>{text.version} · <bdi>{number.format(source.revision)}</bdi></p>
    {link&&current&&<Link href={link} className="plain-button">{text.open}</Link>}
  </>;
}
