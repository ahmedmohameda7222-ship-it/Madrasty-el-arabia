"use client";
import { AsyncRegion, AsyncSurface } from "@/ui/AsyncSurface";
import { NativeActionGroup,NativeButton,NativeSearchField } from "@/ui/NativeControls";
import Link from "next/link";
import {NativeOverlay} from "@/ui/NativeOverlays";
import {useEffect,useId,useRef,useState} from "react";
import {useSearchParams} from "next/navigation";
import {billingMonth,financeFamilyKey,financeFamilyDetail,financeFamilySummary,invoiceState,invoiceSummary,type Locale} from "@madrasty/contracts";
import {AcademicPageItems,useAcademicPage} from "@/features/academics/shared";
import {TimetableRead,useTimetableRead} from "@/features/school/timetable/shared";
import {FinanceDateField,financeDate} from "./FinanceDateField";
import {financeAmount,InvoiceSummaryRow} from "./invoice-ui";
import css from "./FinanceWorkspace.module.css";

type Summary=ReturnType<typeof financeFamilySummary.parse>;
type Detail=ReturnType<typeof financeFamilyDetail.parse>;
type InvoiceRow=ReturnType<typeof invoiceSummary.parse>;
// Keep draft edits out of the committed family read: its schema identity
// participates in useAcademicPage’s fetch dependencies.
const familyRows=financeFamilySummary.array();
const familyInvoices=invoiceSummary.array();
function familyDetailMatches(item:Detail,family:string,period:string,cursor?:string){
 return item.id===family&&item.period===period&&item.children.length<=item.childCount&&
  new Set(item.children.map(child=>child.id)).size===item.children.length&&
  (!item.nextChildCursor||item.nextChildCursor!==cursor&&item.children.at(-1)?.id===item.nextChildCursor);
}
function invoicePageMatches(rows:InvoiceRow[],period:string,state?:string){
 return new Set(rows.map(row=>row.id)).size===rows.length&&rows.every(row=>row.period===period&&
  (!state||(state==="open"?row.state==="unpaid"||row.state==="partial":row.state===state)));
}
function familyBrowseMatches(rows:Summary[],period:string){
 return new Set(rows.map(row=>row.id)).size===rows.length&&rows.every(row=>row.period===period);
}
function familyReturnCount(raw:string|null){
 const count=Number(raw);
 return Number.isSafeInteger(count)&&count>=1?Math.min(count,100):0;
}
const familyRowId=(id:string)=>"family-finance-row-"+id;

const title=(locale:Locale,name:string|null)=>name??(locale==="ar"?"طلاب بدون مجموعة عائلية":"Nicht zugeordnete Schüler");
const amount=(n:number,currency:string,locale:Locale)=>financeAmount(n,currency,locale);
function Balances({family,locale,full=false}:{family:Summary;locale:Locale;full?:boolean}){
 const ar=locale==="ar";
 return <div className={css.secondary}>
  {family.totals.length===0?<span>{ar?"لا توجد فواتير لهذه الفترة":"Keine Rechnungen in diesem Zeitraum"}</span>:family.totals.map(t=><div key={t.currency}>
   {full&&<p>{ar?"إجمالي الفواتير":"Ausgestellt"}: <bdi>{amount(t.issuedMinor,t.currency,locale)}</bdi> · {ar?"المدفوع":"Bezahlt"}: <bdi>{amount(t.allocatedMinor,t.currency,locale)}</bdi></p>}
   <strong><bdi>{amount(t.balanceMinor,t.currency,locale)}</bdi></strong> · {t.openCount} {ar?"فاتورة مستحقة":"offen"}
  </div>)}
 </div>;
}
export function FamilyFinance({locale,family,period,schoolMonth,canIssue,initialQuery="",initialState,initialChildCursor}:{locale:Locale;family?:string;period?:string;schoolMonth:string;canIssue:boolean;initialQuery?:string;initialState?:string;initialChildCursor?:string}){
 const ar=locale==="ar",root=`/${locale}/school/more`,route=useSearchParams();
 const searchLabel=ar?"بحث باسم العائلة أو الطالب أو ولي الأمر":"Familie, Schüler oder Erziehungsberechtigte suchen";
 const familiesLabel=ar?"فواتير العائلات":"Familienrechnungen",monthLabel=ar?"الشهر":"Monat";
 const [month,setMonth]=useState(period??schoolMonth),[search,setSearch]=useState(initialQuery.slice(0,100)),[q,setQ]=useState(initialQuery.trim().slice(0,100));
 const [monthOpen,setMonthOpen]=useState(false),[draftMonth,setDraftMonth]=useState(month);
 const filterTrigger=useRef<HTMLButtonElement>(null),heading=useRef<HTMLHeadingElement>(null),monthHeading=useId();
 const returnRoute=useRef({expected:financeFamilyKey.safeParse(route.get("focusFamily")).data,
  count:familyReturnCount(route.get("familyRows")),month:period??schoolMonth,q:initialQuery.trim().slice(0,100)});
 const restored=useRef(false);
 const restoreScope=!family&&returnRoute.current.month===month&&returnRoute.current.q===q;
 const validatedDraft=billingMonth.safeParse(draftMonth);
 const [childCursor,setChildCursor]=useState(initialChildCursor);
 const detailHeading=useRef<HTMLHeadingElement>(null),pageFocus=useRef(false);
 const state=initialState==="open"?"open":invoiceState.safeParse(initialState).data;
 const valid=billingMonth.safeParse(month);
 const params=new URLSearchParams({period:valid.data??schoolMonth,...(q?{q}:{}),...(state?{state}:{})});
 const suffix=params.toString();
 const familyParams=new URLSearchParams({period:valid.data??schoolMonth});
 const list=useAcademicPage(family||!valid.success?null:`/finance/families?limit=25&${new URLSearchParams({period:month,q})}`,familyRows,0,
  true,true,undefined,restoreScope?returnRoute.current.count:0);
 const familyList=list.visible?.items;
 const listCurrent=!!familyList&&familyBrowseMatches(familyList,month);
 const groupReturnSuffix=new URLSearchParams(suffix);groupReturnSuffix.set("view","families");
 const restoredFamily=financeFamilyKey.safeParse(family).data;
 if(restoredFamily)groupReturnSuffix.set("focusFamily",restoredFamily);
 const restoredRows=familyReturnCount(route.get("familyRows"));
 if(restoredRows)groupReturnSuffix.set("familyRows",String(restoredRows));
 useEffect(()=>{
  if(restored.current||!restoreScope||!returnRoute.current.expected||!listCurrent||list.refreshing)return;
  restored.current=true;
  const id=returnRoute.current.expected;
  const frame=requestAnimationFrame(()=>{
   const target=familyList?.some(row=>row.id===id)?document.getElementById(familyRowId(id)):null;
   if(target)target.focus();
   else heading.current?.focus({preventScroll:true});
  });
  return()=>cancelAnimationFrame(frame);
 },[restoreScope,listCurrent,list.refreshing,familyList]);
 const invoices=useAcademicPage(family&&valid.success?`/finance/invoices?limit=25&familyId=${encodeURIComponent(family)}&period=${month}${state?"&state="+state:""}`:null,familyInvoices,0,true,true);
 const detail=useTimetableRead(family&&valid.success?`/finance/families/${encodeURIComponent(family)}?period=${month}${childCursor?"&childCursor="+encodeURIComponent(childCursor):""}`:null,financeFamilyDetail);
 const selectedDetail=detail.value?.data;
 const detailItems=selectedDetail&&family&&familyDetailMatches(selectedDetail,family,month,childCursor)?selectedDetail:undefined;
 const detailCurrent=!!detailItems&&!detail.pending&&!detail.value?.error;
 const documentRows=invoices.visible?.items;
 const documentRowsCurrent=!!documentRows&&invoicePageMatches(documentRows,month,state);
 const familyDocumentParams=new URLSearchParams(suffix);
 if(family)familyDocumentParams.set("family",family);
 if(childCursor)familyDocumentParams.set("childCursor",childCursor);
 if(restoredRows)familyDocumentParams.set("familyRows",String(restoredRows));
 function updateChildPage(cursor?:string){
  if(cursor===childCursor||!detailCurrent)return;
  pageFocus.current=true;setChildCursor(cursor);
 }
 useEffect(()=>{
  if(!pageFocus.current||!detailCurrent)return;
  const frame=requestAnimationFrame(()=>{pageFocus.current=false;detailHeading.current?.focus({preventScroll:true});});
  return()=>cancelAnimationFrame(frame);
 },[detailCurrent,childCursor]);
 useEffect(()=>{
  if(!valid.success)return;
  const next=new URLSearchParams(route.toString());next.set("period",valid.data);if(!family)next.set("view","families");
  if(!restoreScope&&!family){next.delete("focusFamily");next.delete("familyRows");}
  if(family&&childCursor)next.set("childCursor",childCursor);else next.delete("childCursor");
  if(q)next.set("q",q);else next.delete("q");
  if(next.toString()!==route.toString())window.history.replaceState(null,"",window.location.pathname+"?"+next.toString()+window.location.hash);
 },[valid.data,q,route,valid.success,restoreScope,family,childCursor]);
 const updatePeriod=(value:string)=>{setChildCursor(undefined);setMonth(value);};
 return <section className={`${css.workspace} auth-form`}>
  <h1 ref={heading} tabIndex={-1}>{familiesLabel}</h1>
  <div className="header-actions">
   <Link className="plain-button" href={`${root}/invoices?view=all&${suffix}`}>{ar?"كل الفواتير":"Alle Rechnungen"}</Link>
   <Link className="plain-button" href={`${root}/invoices?view=all&state=open&period=${valid.data??schoolMonth}`}>{ar?"الفواتير المستحقة":"Offene Rechnungen"}</Link>
   {canIssue&&<Link className="plain-button" href={`${root}/fee-settings#automatic-invoices`}>{ar?"الفواتير الشهرية التلقائية":"Automatische Monatsrechnungen"}</Link>}
  </div>
  {
   <>
    <div className={css.parentFilters}><button type="button" className={css.filterRow} ref={filterTrigger} aria-haspopup="dialog" aria-expanded={monthOpen}
      onClick={()=>{setDraftMonth(month);setMonthOpen(true);}}><span>{monthLabel}</span><bdi>{financeDate(month,locale,"month")}</bdi></button></div>
    <NativeOverlay open={monthOpen} onDismiss={()=>setMonthOpen(false)} trigger={filterTrigger} dismissOutside restoreFallback
      sheet={{closeLabel:ar?"إغلاق":"Schließen",blocked:false}} className={`scope-sheet auth-form ${css.filterSheet}`} aria-labelledby={monthHeading}>
     <div className={css.filterSheetBody}><h2 id={monthHeading}>{ar?"اختيار شهر الفواتير":"Abrechnungsmonat auswählen"}</h2>
      <form className="auth-form" onSubmit={event=>{event.preventDefault();if(!validatedDraft.success)return;updatePeriod(validatedDraft.data);setMonthOpen(false);}}>
       <FinanceDateField locale={locale} label={monthLabel} type="month" value={draftMonth} onChange={event=>setDraftMonth(event.target.value)} required aria-invalid={!!draftMonth&&!validatedDraft.success}/>
       {!!draftMonth&&!validatedDraft.success&&<p role="alert">{ar?"اختار شهر وسنة صحيحين.":"Wähle einen gültigen Monat und ein Jahr."}</p>}
       <NativeActionGroup><NativeButton onClick={()=>setMonthOpen(false)}>{ar?"إلغاء":"Abbrechen"}</NativeButton>
        <NativeButton type="submit" variant="primary" disabled={!validatedDraft.success}>{ar?"عرض":"Anzeigen"}</NativeButton></NativeActionGroup>
      </form>
     </div>
    </NativeOverlay>
   </>}
  {family?<><Link className="plain-button" href={`${root}/invoices?${groupReturnSuffix}`}>{ar?"العودة إلى العائلات":"Zurück zu Familien"}</Link>
   <AsyncRegion shape="records"><TimetableRead locale={locale} result={detail} showRefresh>{item=>
    !familyDetailMatches(item,family,month,childCursor)?<AsyncSurface locale={locale} state={{kind:"error",retry:detail.retry}}/>:<>
    <section className={css.panel} aria-label={ar?"ملخص العائلة":"Familienübersicht"}>
     <h2><bdi>{title(locale,item.displayName)}</bdi></h2>
     <p><bdi>{new Intl.NumberFormat(ar?"ar-EG":"de-DE").format(item.childCount)}</bdi> {ar?"طلاب":"Schüler"} · <bdi>{financeDate(item.period,locale,"month")}</bdi></p>
     <Balances family={item} locale={locale} full/>
     {family!=="unassigned"&&<Link className="plain-button" href={`/${locale}/school/students?family=${family}`}>{ar?"بيانات العائلة":"Familiendaten"}</Link>}
    </section>
    <h2 ref={detailHeading} tabIndex={-1}>{ar?"الطلاب ومسؤول الدفع":"Schüler und Zahlungspflichtige"}</h2>
    {item.children.length===0?<AsyncSurface locale={locale} state={{kind:"empty"}}/>:<ul className={css.recordList}>{item.children.map(child=>{
     const payer=child.approvedGuardians.find(g=>g.id===child.payerId);
     const issueParams=new URLSearchParams({student:child.id,period:item.period,family,kind:"custom_monthly"});
     return <li key={child.id} className={css.familyChildRecord}>
      <h3><bdi>{child.studentName}</bdi> · <bdi>{child.studentNumber}</bdi></h3>
      <p>{child.state==="inactive"?(ar?"غير نشط":"Inaktiv"):child.stopped?(ar?"الرسوم متوقفة":"Gebühren ausgesetzt"):child.enrolled?(ar?"مسجل":"Eingeschrieben"):(ar?"بدون تسجيل دراسي":"Ohne Einschreibung")}</p>
      <dl className={css.valueRows}>
       <div><dt>{ar?"مسؤول الدفع":"Zahlungspflichtig"}</dt><dd>{payer?<><bdi>{payer.displayName}</bdi>{!payer.activeAccount&&<small> · {ar?"الحساب غير مفعّل":"Konto nicht aktiv"}</small>}</>:(ar?"غير محدد أو غير متاح":"Nicht festgelegt oder nicht verfügbar")}</dd></div>
       <div><dt>{ar?"أولياء الأمور المعتمدون":"Bestätigte Erziehungsberechtigte"}</dt><dd>{child.approvedGuardians.length?
         child.approvedGuardians.map((item,index)=><span key={item.id}>{index>0?" · ":""}<bdi>{item.displayName}</bdi></span>):"—"}</dd></div>
      </dl>
      <div className="header-actions">
       {detailCurrent&&canIssue&&<Link className="plain-button" href={`${root}/fee-settings?student=${child.id}&family=${family}&period=${item.period}`}>{ar?"تحديد مسؤول الدفع":"Zahlungspflichtige festlegen"}</Link>}
       {detailCurrent&&canIssue&&child.state==="active"&&<Link className="primary-button" href={`${root}/issue-invoices?${issueParams}`}>{ar?"إنشاء فاتورة":"Rechnung erstellen"}</Link>}
       <Link className="plain-button" href={`${root}/invoices?view=all&family=${family}&student=${child.id}&${familyParams}`}>{ar?"فواتير الطالب":"Rechnungen des Schülers"}</Link>
      </div>
     </li>;
    })}</ul>}
    <NativeActionGroup>
     {item.nextChildCursor&&item.nextChildCursor!==childCursor&&<NativeButton disabled={!detailCurrent} onClick={()=>updateChildPage(item.nextChildCursor??undefined)}>{ar?"المزيد من الطلاب":"Weitere Schüler"}</NativeButton>}
     {childCursor&&<NativeButton disabled={!detailCurrent} onClick={()=>updateChildPage()}>{ar?"الصفحة الأولى":"Erste Seite"}</NativeButton>}
    </NativeActionGroup>
    </>}</TimetableRead></AsyncRegion>
   <h2>{ar?"الفواتير":"Rechnungen"}</h2>
   <AsyncRegion shape="records">
    {documentRows&&!documentRowsCurrent?<AsyncSurface locale={locale} state={{kind:"error",retry:invoices.retry}}/>:
      <AcademicPageItems locale={locale} page={invoices} filteredEmpty={!!state}>{rows=><ul className={css.recordList}>{rows.map(row=>{
       const target=new URLSearchParams(familyDocumentParams);target.set("invoice",row.id);
       return <li key={row.id}><InvoiceSummaryRow locale={locale} item={row} staff href={`${root}/invoices?${target}`}/></li>;
      })}</ul>}</AcademicPageItems>}
   </AsyncRegion>

  </>:<>
   <form className={css.search} onSubmit={e=>{e.preventDefault();setQ(search.trim());}}>
    <NativeSearchField locale={locale} label={searchLabel} placeholder={searchLabel} maxLength={100}
     value={search} onValueChange={setSearch} clear={()=>{setSearch("");setQ("");}}/>
    <NativeButton type="submit">{ar?"بحث":"Suchen"}</NativeButton>
   </form>
   <AsyncRegion shape="records">
    {familyList&&!listCurrent?<AsyncSurface locale={locale} state={{kind:"error",retry:list.retry}}/>:
     <AcademicPageItems locale={locale} page={list} filteredEmpty={q.length>0} moreDisabled={list.refreshing}>{families=><ul className={css.recordList}>{families.map(item=>{
      const detailParams=new URLSearchParams(suffix);
      detailParams.set("family",item.id);detailParams.set("familyRows",String(Math.min(families.length,100)));
      return <li key={item.id}><Link id={familyRowId(item.id)} className={css.recordRow} href={`${root}/invoices?${detailParams}`}>
       <span><strong><bdi>{title(locale,item.displayName)}</bdi></strong>
        <small>{new Intl.NumberFormat(ar?"ar-EG":"de-DE").format(item.childCount)} {ar?"طلاب":"Schüler"}</small>
        {item.totals.length?item.totals.map(total=><span key={total.currency}>
         <strong><bdi dir="ltr">{amount(total.balanceMinor,total.currency,locale)}</bdi></strong>
         <small><bdi>{new Intl.NumberFormat(ar?"ar-EG":"de-DE").format(total.openCount)}</bdi> {ar?"فاتورة مستحقة":"offen"}</small>
        </span>):<small>{ar?"لا توجد فواتير لهذه الفترة":"Keine Rechnungen in diesem Zeitraum"}</small>}
       </span><span className={css.chevron} aria-hidden="true"/>
      </Link></li>;
     })}</ul>}</AcademicPageItems>}
   </AsyncRegion>

  </>}
 </section>;
}
