"use client";

import { AsyncRegion, AsyncSurface } from "@/ui/AsyncSurface";
import { NativeActionGroup,NativeButton,NativeScopeSelect } from "@/ui/NativeControls";
import { dictionary } from "@/i18n";
import Link from "next/link";
import {NativeOverlay} from "@/ui/NativeOverlays";
import {useSearchParams} from "next/navigation";
import {useId,useLayoutEffect,useRef,useState,type FormEvent} from "react";
import {billingMonth,financeReportQuery,financeReportStatus,financeReportSummary,financeStatementEntry,invoiceSummary,type FinanceReportQuery,type FinanceStatementEntry,type Locale} from "@madrasty/contracts";
import {webHeaders} from "@/api/client-headers";
import {AcademicPageItems,useAcademicPage} from "@/features/academics/shared";
import {TimetableRead,useTimetableRead} from "@/features/school/timetable/shared";
import {useAccountScope} from "@/ui/AccountScope";
import {ConfirmedAt} from "@/ui/RecordValues";
import {billingCopy,financeAmount,InvoiceSummaryRow} from "./invoice-ui";
import {receiptCopy} from "./receipt-ui";
import css from "./FinanceWorkspace.module.css";
import {FinanceDateField,financeDate} from "./FinanceDateField";
import {FinanceOverview} from "./FinanceOverview";
import {ParentFinanceFilters} from "./ParentFinanceFilters";
import {readFinanceReportContext,writeFinanceReportContext} from "./report-context";

const copy={
  ar:{
    title:"نظرة مالية",period:"شهر إصدار الرسوم",asOf:"الأرصدة في تاريخ",from:"السداد المستلم من",through:"السداد المستلم حتى",
    apply:"عرض التقرير",classes:"الفصل في فترة الفاتورة",allClasses:"كل الفصول",allPupils:"كل الطلبة في الكشف",
    filteredPupil:"كشف الطالب المحدد",allStates:"كل الحالات",overdue:"متأخر",billed:"الرسوم الصادرة",collectible:"الرسوم المستحقة للتحصيل",
    applied:"المخصص على الفواتير",outstanding:"إجمالي المتبقي",late:"المتأخر",received:"المدفوعات المسجلة",net:"صافي المقبوض",
    matched:"المخصص من المقبوض للفواتير المعروضة",reversed:"تخصيصات تم عكسها",voided:"مدفوعات ملغاة",refunded:"مدفوعات مرتجعة",
    unmatched:"المبالغ المتاحة للمطابقة",invoiceCount:"عدد الفواتير",receiptCount:"عدد الإيصالات",lateQueue:"الفواتير المتأخرة",
    matchQueue:"قائمة المطابقة الحالية",matchingScope:"إجمالي المقبوض والمطابقة على مستوى المدرسة حسب تاريخ استلام السداد.",
    statement:"حركات كشف الحساب",invoice:"فاتورة",record:"إيصال",allocation:"تخصيص",reversal:"عكس تخصيص",void_receipt:"إلغاء إيصال",
    adjustment:"تسوية رسوم",refund:"رد مبلغ مسجل",balance:"الرصيد في تاريخ الكشف",export:"تنزيل CSV",exportFailed:"تعذّر تنزيل التقرير. راجع الصلاحية أو ضيّق نطاق التواريخ.",
  },
  de:{
    title:"Finanzübersicht",period:"Abrechnungsmonat",asOf:"Stand am",from:"Zahlungseingang ab",through:"Zahlungseingang bis",
    apply:"Bericht anzeigen",classes:"Klasse im Abrechnungsmonat",allClasses:"Alle Klassen",allPupils:"Alle Schüler im Bericht",
    filteredPupil:"Ausgewählter Schüler",allStates:"Alle Status",overdue:"Überfällig",billed:"In Rechnung gestellt",collectible:"Sollbetrag",
    applied:"Bezahlt",outstanding:"Offen",late:"Überfällig",received:"Erfasste Zahlungen",net:"Nettoeingang",
    matched:"Zahlungseingänge für angezeigte Rechnungen",reversed:"Aufgehobene Zuordnungen",voided:"Stornierte Zahlungen",refunded:"Erstattete Zahlungen",
    unmatched:"Für den Abgleich verfügbar",invoiceCount:"Anzahl Rechnungen",receiptCount:"Anzahl Belege",lateQueue:"Überfällige Rechnungen",
    matchQueue:"Aktueller Zahlungsabgleich",matchingScope:"Zahlungseingänge und verfügbare Beträge gelten schulweit nach Eingangsdatum.",
    statement:"Buchungsvorgänge",invoice:"Rechnung",record:"Beleg",allocation:"Zuordnung",reversal:"Aufhebung einer Zuordnung",
    void_receipt:"Belegstornierung",adjustment:"Gebührenkorrektur",refund:"Erfasste Erstattung",balance:"Saldo zum Berichtszeitpunkt",
    export:"CSV herunterladen",exportFailed:"Download fehlgeschlagen. Berechtigung oder Zeitraum prüfen.",
  },
};
const entries=financeStatementEntry.array(),openInvoices=invoiceSummary.array();
type Summary=ReturnType<typeof financeReportSummary.parse>;
type ParentInvoice=ReturnType<typeof invoiceSummary.parse>;
function enabledReportFilters(selected:FinanceReportQuery,staff:boolean){
  return staff?selected:{period:selected.period,studentId:selected.studentId};
}
function guardianInvoiceListMatches(items:ParentInvoice[],filters:FinanceReportQuery,history:boolean){
  return new Set(items.map(item=>item.id)).size===items.length&&items.every(item=>
    (history?(item.state==="paid"||item.state==="cancelled"):(item.state==="unpaid"||item.state==="partial")&&item.balanceMinor>0)&&
    (!filters.period||item.period===filters.period)&&(!filters.studentId||item.studentId===filters.studentId));
}
function guardianReportDocumentHref(root:string,params:URLSearchParams,kind:"invoice"|"receipt",id:string){
  const target=new URLSearchParams(params);
  target.set(kind,id);target.set("returnFinanceOverview","1");
  return `${root}/${kind==="invoice"?"invoices":"receipts"}?${target}`;
}
function reportFilterValid(input:FinanceReportQuery,schoolDate?:string){
  const parsed=financeReportQuery.safeParse({...input,cutoff:undefined});
  return parsed.success&&(!schoolDate||!parsed.data.asOf||parsed.data.asOf<=schoolDate)?parsed.data:null;
}
function shouldDeliverReport(job:AbortController,attemptScope:string,active:AbortController|null,latest:{scope:string;current:boolean}){
  return !job.signal.aborted&&job===active&&latest.scope===attemptScope&&latest.current;
}

function queryString(filters:FinanceReportQuery){
  const search=new URLSearchParams();
  for(const [key,value] of Object.entries(filters)){if(value)search.set(key,value);}
  return search.toString();
}

export function FinanceReports({locale,staff,initial,canPost=false,canIssue=false,canBank=false,schoolMonth}:{locale:Locale;staff:boolean;initial:FinanceReportQuery;canPost?:boolean;canIssue?:boolean;canBank?:boolean;schoolMonth?:string}){
  const text=copy[locale];
  const routeParams=useSearchParams();
  const [filters,setFilters]=useState(()=>enabledReportFilters({...initial,...readFinanceReportContext(routeParams)},staff));
  const [draft,edit]=useState(()=>enabledReportFilters({...initial,...readFinanceReportContext(routeParams)},staff));
  function persist(next:FinanceReportQuery){
    const params=writeFinanceReportContext(new URLSearchParams(routeParams.toString()),next);
    window.history.replaceState(null,"",window.location.pathname+(params.size?`?${params}`:"")+window.location.hash);
  }
  const [optionsOpen,setOptionsOpen]=useState(()=>staff&&!!(filters.studentId||filters.status||filters.asOf||filters.classId||filters.receivedFrom||filters.receivedThrough));
  const [reportOpen,setReportOpen]=useState(optionsOpen);
  const [overviewMonth,setOverviewMonth]=useState(initial.period??schoolMonth);
  const [refresh,update]=useState(0);
  const [filterOpen,setFilterOpen]=useState(false),[didTry,setDidTry]=useState(false),[applied,setApplied]=useState(false);
  const filtersOrigin=useRef<HTMLButtonElement>(null),filterId=useId();
  function openFilters(){edit(filters);setDidTry(false);setFilterOpen(true);setReportOpen(true);}
  function closeFilters(){setDidTry(false);setFilterOpen(false);}
  const ar=locale==="ar",close=ar?"إغلاق":"Schließen";
  const sameCohort=staff&&!!overviewMonth&&queryString(filters)===queryString({period:overviewMonth});
  const cohort=useTimetableRead(staff&&overviewMonth?`/finance/reports/summary?period=${overviewMonth}`:null,financeReportSummary,refresh);
  const otherSummary=useTimetableRead(!staff||optionsOpen&&(reportOpen||filterOpen)&&!sameCohort?`/finance/reports/summary?${queryString(filters)}`:null,financeReportSummary,refresh);
  const summary=sameCohort?cohort:otherSummary;
  function patch<Key extends keyof FinanceReportQuery>(field:Key,value:FinanceReportQuery[Key]){
    edit(old=>({...old,[field]:value,...(field==="period"&&value!==old.period?{classId:undefined}:{})}));
  }
  function apply(event:FormEvent){
    event.preventDefault();
    setDidTry(true);
    const checked=reportFilterValid(draft,summary.value?.data?.schoolDate);
    if(!checked){const form=event.currentTarget as HTMLFormElement;requestAnimationFrame(()=>form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());return;}
    setFilters(checked);if(staff&&checked.period&&(!schoolMonth||checked.period<=schoolMonth))setOverviewMonth(checked.period);persist(checked);update(n=>n+1);setApplied(true);closeFilters();
  }
  function focus(values:Partial<FinanceReportQuery>){
    const next=financeReportQuery.safeParse(enabledReportFilters({...filters,...values},staff));
    if(next.success){setFilters(next.data);edit(next.data);persist(next.data);update(n=>n+1);if(staff)setApplied(true);}
  }
  const draftPeriod=(!draft.period||billingMonth.safeParse(draft.period).success)&&draft.period;
  const useDraftClasses=staff&&filterOpen&&draft.period!==filters.period&&draftPeriod!==false;
  const filterClassRead=useTimetableRead(useDraftClasses?`/finance/reports/summary?${queryString({period:draftPeriod||undefined})}`:null,financeReportSummary);
  const classData=useDraftClasses?filterClassRead.value?.data:summary.value?.data;
  const classChoices=classData?.scope==="staff"?classData.classes:[];
  const invalidThrough=!!draft.receivedFrom&&!!draft.receivedThrough&&draft.receivedFrom>draft.receivedThrough;
  const invalidAsOf=!!draft.asOf&&!!summary.value?.data?.schoolDate&&draft.asOf>summary.value.data.schoolDate;
  const reportFiltered=!!(filters.period||filters.classId||filters.studentId||filters.status||filters.receivedFrom||filters.receivedThrough||filters.asOf);
  return <section className={`${css.workspace} auth-form`} data-finance-audience={staff ? undefined : "guardian"}>
    <h1>{staff?text.title:locale==="ar"?"الرسوم والمدفوعات":"Finanzen"}</h1>
    {staff&&<><FinanceOverview locale={locale} month={overviewMonth} schoolMonth={schoolMonth} refresh={refresh} canPost={canPost} canIssue={canIssue} canBank={canBank} optionsOpen={optionsOpen} cohort={cohort} onOptions={()=>setOptionsOpen(value=>!value)} onMonth={month=>{setOverviewMonth(month);const next={period:month};setFilters(next);edit(next);persist(next);update(n=>n+1);}}/></>}
    {staff&&optionsOpen&&<>
      <NativeButton onClick={()=>update(n=>n+1)}>{ar?"تحديث":"Aktualisieren"}</NativeButton>
      <button ref={filtersOrigin} className="plain-button" type="button" aria-haspopup="dialog" aria-expanded={filterOpen} onClick={openFilters}>{ar?"تصفية التقرير":"Bericht filtern"}</button>
      {applied&&!summary.pending&&summary.value?.readRevision===refresh&&!summary.value.error&&summary.value.data?.scope==="staff"&&
        <p role="status" className={css.secondary}>{ar?"تم تحديث التقرير.":"Der Bericht wurde aktualisiert."}</p>}
      {reportFiltered&&<p className={css.secondary}>{ar?"عوامل التصفية الحالية":"Aktive Filter"}:{" "}
        {filters.period&&<bdi>{financeDate(filters.period,locale,"month")}</bdi>}
        {filters.studentId&&<> · {text.filteredPupil}</>}
        {filters.classId&&<> · {text.classes}</>}
        {filters.status&&<> · {filters.status==="overdue"?text.overdue:billingCopy[locale][filters.status]}</>}
        {filters.asOf&&<> · {text.asOf} <bdi>{financeDate(filters.asOf,locale)}</bdi></>}
        {(filters.receivedFrom||filters.receivedThrough)&&<> · {[filters.receivedFrom,filters.receivedThrough].filter((value):value is string=>!!value)
          .map(value=>financeDate(value,locale)).join(" / ")}</>}
      </p>}
    </>}
    {staff&&optionsOpen&&<NativeOverlay open={filterOpen} trigger={filtersOrigin} onDismiss={closeFilters} restoreFallback
      dismissOutside sheet={{closeLabel:close,blocked:false}} className="scope-sheet auth-form" aria-labelledby={filterId}>
      <h2 id={filterId}>{ar?"تصفية التقرير":"Bericht filtern"}</h2>
      <form className="auth-form" onSubmit={apply} noValidate>
        <div className={css.fieldPair}>
          <FinanceDateField locale={locale} label={text.period} type="month" value={draft.period??""} onChange={event=>patch("period",event.target.value||undefined)} aria-invalid={didTry&&draftPeriod===false}/>
          {useDraftClasses&&!filterClassRead.value&&<p role="status">{dictionary(locale).loading}</p>}
          {useDraftClasses&&!!filterClassRead.value?.error&&<NativeButton onClick={filterClassRead.retry}>{dictionary(locale).retry}</NativeButton>}
          {classChoices.length>0&&<label>{text.classes}<NativeScopeSelect value={draft.classId??""} onChange={event=>patch("classId",event.target.value||undefined)}>
            <option value="">{text.allClasses}</option>
            {classChoices.map(item=><option key={item.id} value={item.id}>{item.code} · {ar?item.nameAr:item.nameDe} · {item.yearStart.slice(0,4)}</option>)}
          </NativeScopeSelect></label>}
          <label>{billingCopy[locale].status}<NativeScopeSelect value={draft.status??""} onChange={event=>patch("status",financeReportStatus.safeParse(event.target.value).data)}>
            <option value="">{text.allStates}</option>
            {financeReportStatus.options.map(key=><option key={key} value={key}>{key==="overdue"?text.overdue:billingCopy[locale][key]}</option>)}
          </NativeScopeSelect></label>
          <FinanceDateField locale={locale} label={text.asOf} type="date" value={draft.asOf??""} max={summary.value?.data?.schoolDate}
            onChange={event=>patch("asOf",event.target.value||undefined)} aria-invalid={invalidAsOf}/>
          {invalidAsOf&&<p role="alert">{ar?"اختار تاريخ النهارده في المدرسة أو تاريخ أقدم.":"Wähle das heutige Schuldatum oder ein früheres Datum."}</p>}
          <FinanceDateField locale={locale} label={text.from} type="date" value={draft.receivedFrom??""} max={draft.receivedThrough} onChange={event=>patch("receivedFrom",event.target.value||undefined)}/>
          <FinanceDateField locale={locale} label={text.through} type="date" min={draft.receivedFrom} value={draft.receivedThrough??""}
            onChange={event=>patch("receivedThrough",event.target.value||undefined)} aria-invalid={invalidThrough}/>
          {invalidThrough&&<p role="alert">{ar?"تاريخ النهاية لازم ييجي بعد تاريخ البداية أو يكون نفس اليوم.":"Das Enddatum darf nicht vor dem Anfangsdatum liegen."}</p>}
        </div>
        {didTry&&!reportFilterValid(draft,summary.value?.data?.schoolDate)&&!invalidAsOf&&!invalidThrough&&
          <p role="alert">{ar?"راجع التواريخ وعوامل التصفية.":"Prüfe Datum und Filter."}</p>}
        {draft.studentId&&<NativeButton onClick={()=>patch("studentId",undefined)}>{text.allPupils}</NativeButton>}
        <NativeActionGroup>
          <NativeButton onClick={closeFilters}>{ar?"إلغاء":"Abbrechen"}</NativeButton>
          <NativeButton type="submit" variant="primary">{text.apply}</NativeButton>
        </NativeActionGroup>
      </form>
    </NativeOverlay>}
    {(!staff||optionsOpen&&reportOpen)&&<AsyncRegion shape="finance"><TimetableRead locale={locale} result={summary} showRefresh>{data=>
      data.scope===(staff?"staff":"payer")?<ReportBody locale={locale} data={data} filters={filters} reportFiltered={reportFiltered}
        current={!summary.pending&&!summary.value?.error&&summary.value?.readRevision===refresh} refresh={refresh} focus={focus} childBound={!!routeParams.get("returnChild")}/>:
        <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}</TimetableRead></AsyncRegion>}

  </section>;
}

function ReportBody({locale,data,filters,refresh,focus,current,reportFiltered,childBound}:{
  locale:Locale;data:Summary;filters:FinanceReportQuery;refresh:number;focus:(updates:Partial<FinanceReportQuery>)=>void;current:boolean;reportFiltered:boolean;childBound:boolean;
}){
  const text=copy[locale],root=`/${locale}/school/more`,isSchool=data.scope==="staff"&&!filters.studentId&&!filters.classId;
  const query=queryString({...filters,asOf:data.asOf,cutoff:data.cutoff});
  const route=useSearchParams();
  const fromHome=route.get("from")==="home"||["finance-home","finance-home-history"].includes(route.get("view")??"");
  const [filtersExpanded,setFiltersExpanded]=useState(false);
  const [historyOpen,setHistoryOpen]=useState(()=>["finance-history","finance-home-history"].includes(route.get("view")??""));
  useLayoutEffect(()=>{if(data.scope==="payer"&&fromHome&&route.get("from")!=="home"){const params=new URLSearchParams(window.location.search);params.set("from","home");window.history.replaceState(null,"",window.location.pathname+"?"+params);}},[data.scope,fromHome,route]);
  function selectHistory(history:boolean){setHistoryOpen(history);const params=new URLSearchParams(window.location.search);if(history||fromHome)params.set("view",fromHome?(history?"finance-home-history":"finance-home"):"finance-history");else params.delete("view");window.history.replaceState(null,"",window.location.pathname+(params.size?"?"+params:"")+window.location.hash);}
  const [statementOpen,setStatementOpen]=useState(false);
  const page=useAcademicPage(data.scope==="staff"||historyOpen&&statementOpen?`/finance/reports/statement?limit=25&${query}`:null,entries,refresh,true,true);
  const {persona,accountId,sessionId}=useAccountScope();
  const [busy,setBusy]=useState(false),[failed,setFailed]=useState(false);
  const exportScope=JSON.stringify([accountId,sessionId,persona,data.scope,query]);
  const exportJob=useRef<AbortController|null>(null),liveExport=useRef({scope:exportScope,current});
  liveExport.current={scope:exportScope,current};
  useLayoutEffect(()=>{
    const scope=exportScope;
    liveExport.current={scope,current};
    return()=>{if(liveExport.current.scope===scope)liveExport.current.current=false;exportJob.current?.abort();exportJob.current=null;};
  },[exportScope]);
  useLayoutEffect(()=>{setBusy(false);setFailed(false);},[exportScope]);
  async function download(){
    if(!current||!data.canExport||exportJob.current)return;
    const job=new AbortController();exportJob.current=job;
    setBusy(true);setFailed(false);
    try{
      const response=await fetch(`/api/v1/finance/reports/export?${query}`,{headers:webHeaders(persona),cache:"no-store",signal:job.signal});
      if(!response.ok||!response.headers.get("content-type")?.startsWith("text/csv"))throw new Error("Report unavailable");
      const csv=await response.blob();
      if(!shouldDeliverReport(job,exportScope,exportJob.current,liveExport.current))return;
      const url=URL.createObjectURL(csv);
      const link=document.createElement("a");
      link.href=url;link.download=`madrasty-finance-${data.asOf}.csv`;
      document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch{if(shouldDeliverReport(job,exportScope,exportJob.current,liveExport.current))setFailed(true);}
    finally{if(exportJob.current===job){exportJob.current=null;setBusy(false);}}
  }
  const invoiceParams=new URLSearchParams();
  if(filters.studentId)invoiceParams.set("student",filters.studentId);
  if(filters.period)invoiceParams.set("period",filters.period);
  for(const key of ["returnChild","returnFamily","from"]){const value=route.get(key);if(value)invoiceParams.set(key,value);}
  if(historyOpen||fromHome)invoiceParams.set("view",fromHome?(historyOpen?"finance-home-history":"finance-home"):"finance-history");
  const openParams=new URLSearchParams({limit:"25",state:historyOpen?"history":"open"});
  if(filters.studentId)openParams.set("studentId",filters.studentId);
  if(filters.period)openParams.set("period",filters.period);
  const invoiceList=useAcademicPage(data.scope==="payer"?`/finance/invoices?${openParams}`:null,openInvoices,refresh,true,true);
  const payerRows=invoiceList.visible?.items;
  const documentHref=(kind:"invoice"|"receipt",id:string)=>guardianReportDocumentHref(root,invoiceParams,kind,id);
  if(data.scope==="payer")return <>
    {data.totals.length===0&&<div className={css.panel}><h2>{locale==="ar"?"لا توجد فواتير بعد":"Noch keine Rechnungen"}</h2><p className={css.secondary}>{locale==="ar"?"هنا هتلاقي رسوم أطفالك ومدفوعاتك بعد إصدار الفواتير.":"Hier sehen Sie die Gebühren und Zahlungen Ihrer Kinder, sobald Rechnungen ausgestellt wurden."}</p></div>}
    {data.totals.map(value=><div key={value.currency} className={css.summaryGroup}>
      <div className={css.balance}><small>{locale==="ar"?"المبلغ المتبقي":"Offener Betrag"}</small><strong><bdi dir="ltr">{financeAmount(value.outstandingMinor,value.currency,locale)}</bdi></strong></div>
      <dl className={`${css.parentSummaryRows} confirmed-number`}>{([[locale==="ar"?"الرسوم":"Gebühren",value.collectibleMinor],[locale==="ar"?"المدفوع":"Bezahlt",value.appliedMinor]] as const).map(([label,amount])=><div key={label}><dt>{label}</dt><dd><bdi dir="ltr">{financeAmount(amount,value.currency,locale)}</bdi></dd></div>)}</dl>
    </div>)}
    {filters.studentId&&payerRows?.length&&guardianInvoiceListMatches(payerRows,filters,historyOpen)?<p className={css.secondary}><bdi>{payerRows[0].studentName}</bdi></p>:null}
    <details className={css.disclosure} onToggle={event=>setFiltersExpanded(event.currentTarget.open)}><summary>{locale==="ar"?"تصفية (اختياري)":"Filter (optional)"}</summary>{filtersExpanded&&<ParentFinanceFilters locale={locale} month={filters.period} student={filters.studentId} allowStudent={!childBound} onMonth={period=>focus({period,cutoff:undefined})} onStudent={studentId=>focus({studentId,cutoff:undefined})}/>}</details>
    <div className={css.tabs} role="group" aria-label={locale==="ar"?"الفواتير":"Rechnungen"}>
      <button type="button" className="plain-button" aria-pressed={!historyOpen} onClick={()=>selectHistory(false)}>{locale==="ar"?"مستحقة":"Offen"}</button>
      <button type="button" className="plain-button" aria-pressed={historyOpen} onClick={()=>selectHistory(true)}>{locale==="ar"?"السجل":"Verlauf"}</button>
    </div>
    <section className="auth-form" data-parent-finance-history={historyOpen?true:undefined} data-parent-open-invoices={!historyOpen?true:undefined} aria-label={historyOpen?(locale==="ar"?"سجل الفواتير":"Rechnungsverlauf"):(locale==="ar"?"الفواتير المستحقة":"Offene Rechnungen")}>
      <AsyncRegion shape="records">{payerRows&&!guardianInvoiceListMatches(payerRows,filters,historyOpen)?<AsyncSurface locale={locale} state={{kind:"error",retry:invoiceList.retry}}/>:
        <AcademicPageItems locale={locale} page={invoiceList} emptyMessage={historyOpen?(locale==="ar"?"لا توجد فواتير مسددة أو ملغاة.":"Keine bezahlten oder stornierten Rechnungen."):(locale==="ar"?"لا توجد فواتير مستحقة.":"Keine offenen Rechnungen.")}>
          {items=><ul className={css.recordList}>{items.map(item=><li key={item.id}><InvoiceSummaryRow locale={locale} item={item} href={documentHref("invoice",item.id)} showStudent={!filters.studentId}/></li>)}</ul>}
        </AcademicPageItems>}
      </AsyncRegion>
    </section>
    {historyOpen&&<details className={css.disclosure} data-payer-movements onToggle={event=>setStatementOpen(event.currentTarget.open)}>
      <summary>{locale==="ar"?"حركات كشف الحساب":"Buchungsvorgänge"}</summary>
      {statementOpen&&<AcademicPageItems locale={locale} page={page} filteredEmpty={reportFiltered} emptyMessage={locale==="ar"?"لا توجد حركات مالية.":"Keine Buchungen."}>
        {rows=><ul className={css.recordList}>{rows.map(item=><StatementLine key={item.kind+":"+item.id} locale={locale} item={item} documentHref={documentHref}/>)}</ul>}
      </AcademicPageItems>}
    </details>}
    {data.canExport&&<NativeButton type="button" disabled={!current} busy={busy} busyLabel={dictionary(locale).loading} onClick={()=>void download()}>{text.export}</NativeButton>}
    {failed&&<p role="alert">{text.exportFailed}</p>}
    <p className={css.secondary}>{locale==="ar"?"حتى":"Stand"} · <bdi>{financeDate(data.asOf,locale)}</bdi></p>
    {current&&<ConfirmedAt locale={locale} value={data.cutoff}/>}
  </>;
  return <>
    <p>{text.asOf} · <bdi>{financeDate(data.asOf,locale)}</bdi>{filters.studentId&&" · "+text.filteredPupil}</p>
    <ConfirmedAt locale={locale} value={data.cutoff}/>
    {data.totals.length===0&&<AsyncSurface locale={locale} state={{kind:"empty",filtered:reportFiltered}}/>}
    {data.totals.map((value)=>{
      const money=(label:string,amount:number|null)=>amount===null?null:<div><dt>{label}</dt><dd><bdi dir="ltr">{financeAmount(amount,value.currency,locale)}</bdi></dd></div>;
      const rateLabel=locale==="ar"?"نسبة تحصيل الفواتير":"Zahlungsquote";
      const rate=value.collectibleMinor>0?value.appliedMinor/value.collectibleMinor*100:null;
      const formatPercent=(value:number)=>new Intl.NumberFormat(locale==="ar"?"ar-EG":"de-DE",{style:"percent",maximumFractionDigits:0}).format(value/100);
      return <div className={css.summaryGroup} key={value.currency}>
        <h2><bdi dir="ltr">{value.currency}</bdi></h2>
        <div className={`${css.balance} confirmed-number`}><small>{text.outstanding}</small><strong><bdi dir="ltr">{financeAmount(value.outstandingMinor,value.currency,locale)}</bdi></strong></div>
        <div className={`${css.metrics} confirmed-number`}>{([[text.collectible,value.collectibleMinor],[text.applied,value.appliedMinor],[text.late,value.overdueMinor]] as const).map(([label,amount])=><div key={label}><small>{label}</small><strong><bdi dir="ltr">{financeAmount(amount,value.currency,locale)}</bdi></strong></div>)}</div>
        <div className={css.panel}><small>{rateLabel}</small>{rate===null?<span>{locale==="ar"?"لا توجد مبالغ مستحقة للتحصيل":"Kein Betrag zur Einziehung"}</span>:<><strong><bdi dir="ltr">{formatPercent(rate)}</bdi></strong><progress max={100} value={Math.min(100,rate)} aria-label={rateLabel} aria-valuetext={formatPercent(rate)}/></>}</div>
        <details className={css.disclosure}><summary>{locale==="ar"?"تفاصيل الحساب":"Weitere Kennzahlen"}</summary><dl className={css.valueRows}>
          <div><dt>{text.invoiceCount}</dt><dd>{value.invoiceCount}</dd></div>
          {money(text.billed,value.billedMinor)}
          <div><dt>{text.receiptCount}</dt><dd>{value.receiptCount}</dd></div>
          {money(text.received,value.receivedMinor)}{money(text.net,value.netReceivedMinor)}{money(text.matched,value.matchedReceivedMinor)}
          {money(text.reversed,value.reversedMinor)}{money(text.voided,value.voidedMinor)}{money(text.refunded,value.refundedMinor)}
          {money(text.unmatched,value.unmatchedMinor)}
        </dl></details>
        <div className="header-actions">
          {value.overdueCount>0&&<button type="button" className="plain-button" disabled={!current} onClick={()=>focus({status:"overdue",asOf:data.asOf,cutoff:data.cutoff})}>{text.lateQueue} · {value.overdueCount}</button>}
          {value.matchingCount!==null&&value.matchingCount>0&&<p role="status">{text.matchQueue} · {value.matchingCount}</p>}
        </div>
      </div>;
    })}
    {isSchool&&data.totals.length>0&&<details className={css.disclosure}><summary>{locale==="ar"?"طريقة الحساب":"Berechnung"}</summary><p>{text.matchingScope}</p></details>}
    <div className={css.sectionHeading}>
      <h2>{text.statement}</h2>
      {data.canExport&&<NativeButton type="button" disabled={!current} busy={busy} busyLabel={dictionary(locale).loading} onClick={()=>void download()}>{text.export}</NativeButton>}
    </div>
    {failed&&<p role="alert">{text.exportFailed}</p>}
    <AcademicPageItems locale={locale} page={page} filteredEmpty={reportFiltered}>{(rows)=><ul className="group-list">{rows.map((item)=>
      <StatementLine key={item.kind+":"+item.id} locale={locale} item={item} focus={current&&!filters.studentId?(update)=>focus({...update,asOf:data.asOf,cutoff:data.cutoff}):undefined}/>)}</ul>}</AcademicPageItems>
  </>;
}

function StatementLine({locale,item,focus,documentHref}:{locale:Locale;item:FinanceStatementEntry;focus?:(values:Partial<FinanceReportQuery>)=>void;documentHref?:(kind:"invoice"|"receipt",id:string)=>string}){
  const text=copy[locale],root=`/${locale}/school/more`,number=(amount:number)=><bdi dir="ltr">{financeAmount(amount,item.currency,locale)}</bdi>;
  const status=item.state==="overdue"?text.overdue:item.state in receiptCopy[locale]
    ?receiptCopy[locale][item.state as "allocated"|"needs_matching"|"voided"]:billingCopy[locale][item.state as "unpaid"|"partial"|"paid"|"cancelled"];
  return <li className="timetable-day auth-form">
    <h3>{text[item.kind]} · {number(item.amountMinor)}</h3>
    {item.studentId&&<p>
      {focus?<button type="button" className="plain-button" onClick={()=>focus({studentId:item.studentId??undefined})}><bdi>{item.studentName}</bdi></button>:<bdi>{item.studentName}</bdi>}
      {" · "}<bdi>{item.studentNumber}</bdi>{item.classCode&&<> · <bdi>{item.classCode}</bdi></>}
    </p>}
    <p>{status} · {text.balance} {number(item.balanceMinor)}</p>
    <div className="header-actions">
      {item.invoiceId&&<Link href={documentHref?.("invoice",item.invoiceId)??`${root}/invoices?invoice=${item.invoiceId}`}><bdi>{item.invoiceNumber??text.invoice}</bdi></Link>}
      {item.receiptId&&<Link href={documentHref?.("receipt",item.receiptId)??`${root}/receipts?receipt=${item.receiptId}`}><bdi>{item.receiptNumber??text.record}</bdi></Link>}
      {item.period&&<bdi>{financeDate(item.period,locale,"month")}</bdi>}
    </div>
    <ConfirmedAt locale={locale} value={item.occurredAt}/>
    {item.receivedDate&&<p>{receiptCopy[locale].received} · <bdi>{financeDate(item.receivedDate,locale)}</bdi></p>}
  </li>;
}
