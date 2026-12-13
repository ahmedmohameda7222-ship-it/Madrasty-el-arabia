"use client";
import { AsyncRegion } from "@/ui/AsyncSurface";
import { NativeSearchField } from "@/ui/NativeControls";
import Link from "next/link";
import {useEffect,useState} from "react";
import {useSearchParams} from "next/navigation";
import {billingMonth,financeFamilyDetail,financeFamilySummary,invoiceSummary,type Locale} from "@madrasty/contracts";
import {AcademicPageItems,useAcademicPage} from "@/features/academics/shared";
import {TimetableRead,useTimetableRead} from "@/features/school/timetable/shared";
import {FinanceDateField,financeDate} from "./FinanceDateField";
import {financeAmount,InvoiceSummaryRow} from "./invoice-ui";
import css from "./FinanceWorkspace.module.css";

type Summary=ReturnType<typeof financeFamilySummary.parse>;
// Keep draft edits out of the committed family read: its schema identity
// participates in useAcademicPage’s fetch dependencies.
const familyRows=financeFamilySummary.array();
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
export function FamilyFinance({locale,family,period,schoolMonth,canIssue,canPost,initialQuery="",initialState}:{locale:Locale;family?:string;period?:string;schoolMonth:string;canIssue:boolean;canPost:boolean;initialQuery?:string;initialState?:string}){
 const ar=locale==="ar",root=`/${locale}/school/more`,route=useSearchParams();
 const searchLabel=ar?"بحث باسم العائلة أو الطالب أو ولي الأمر":"Familie, Schüler oder Erziehungsberechtigte suchen";
 const [month,setMonth]=useState(period??schoolMonth),[search,setSearch]=useState(initialQuery),[q,setQ]=useState(initialQuery);
 const [childCursor,setChildCursor]=useState<string>();
 const valid=billingMonth.safeParse(month);
 const params=new URLSearchParams({period:valid.data??schoolMonth,...(q?{q}:{}),...(initialState?{state:initialState}:{})});
 const suffix=params.toString();
 const familyParams=new URLSearchParams({period:valid.data??schoolMonth});
 const list=useAcademicPage(family||!valid.success?null:`/finance/families?limit=25&${new URLSearchParams({period:month,q})}`,familyRows,0);
 const invoices=useAcademicPage(family&&valid.success?`/finance/invoices?limit=25&familyId=${family}&period=${month}${initialState?"&state="+encodeURIComponent(initialState):""}`:null,invoiceSummary.array(),0);
 const detail=useTimetableRead(family&&valid.success?`/finance/families/${family}?period=${month}${childCursor?"&childCursor="+childCursor:""}`:null,financeFamilyDetail);
 useEffect(()=>{
  if(!valid.success)return;
  const next=new URLSearchParams(route.toString());next.set("period",valid.data);
  if(q)next.set("q",q);else next.delete("q");
  if(next.toString()!==route.toString())window.history.replaceState(null,"",window.location.pathname+"?"+next.toString());
 },[valid.data,q,route,valid.success]);
 const updatePeriod=(value:string)=>{setChildCursor(undefined);setMonth(value);};
 return <section className={`${css.workspace} auth-form`}>
  <h1>{ar?"فواتير العائلات":"Familienrechnungen"}</h1>
  <div className="header-actions">
   <Link className="plain-button" href={`${root}/invoices?view=all&${suffix}`}>{ar?"كل الفواتير":"Alle Rechnungen"}</Link>
   <Link className="plain-button" href={`${root}/invoices?view=all&state=open&period=${valid.data??schoolMonth}`}>{ar?"الفواتير المستحقة":"Offene Rechnungen"}</Link>
   {canIssue&&<Link className="plain-button" href={`${root}/fee-settings#automatic-invoices`}>{ar?"الفواتير الشهرية التلقائية":"Automatische Monatsrechnungen"}</Link>}
  </div>
  <FinanceDateField locale={locale} label={ar?"الشهر":"Monat"} type="month" value={month} onChange={e=>updatePeriod(e.target.value)}/>
  {family?<><Link className="plain-button" href={`${root}/invoices?${suffix}`}>{ar?"العودة إلى العائلات":"Zurück zu Familien"}</Link>
   <AsyncRegion shape="records"><TimetableRead locale={locale} result={detail}>{item=><>
    <div className={css.panel}>
     <h2>{title(locale,item.displayName)}</h2>
     <p>{item.childCount} {ar?"طلاب":"Schüler"} · <bdi>{financeDate(item.period,locale,"month")}</bdi></p>
     <Balances family={item} locale={locale} full/>
     {family!=="unassigned"&&<Link className="plain-button" href={`/${locale}/school/students?family=${family}`}>{ar?"بيانات العائلة":"Familiendaten"}</Link>}
    </div>
    <h2>{ar?"الطلاب ومسؤول الدفع":"Schüler und Zahlungspflichtige"}</h2>
    {item.children.map(child=>{
     const payer=child.approvedGuardians.find(g=>g.id===child.payerId&&g.activeAccount);
     const issueParams=new URLSearchParams({student:child.id,period:item.period,family,kind:"custom_monthly"});
     return <div key={child.id} className={css.panel}>
      <strong>{child.studentName}</strong> · <bdi>{child.studentNumber}</bdi>
      <p>{child.state==="inactive"?(ar?"غير نشط":"Inaktiv"):child.stopped?(ar?"الرسوم متوقفة":"Gebühren ausgesetzt"):child.enrolled?(ar?"مسجل":"Eingeschrieben"):(ar?"بدون تسجيل دراسي":"Ohne Einschreibung")}</p>
      <p>{ar?"مسؤول الدفع":"Zahlungspflichtig"}: {payer?.displayName??(ar?"غير محدد أو غير متاح":"Nicht festgelegt oder nicht verfügbar")}</p>
      <p>{ar?"أولياء الأمور المعتمدون":"Bestätigte Erziehungsberechtigte"}: {child.approvedGuardians.map(g=>g.displayName).join(", ")||"—"}</p>
      <div className="header-actions">
       {canIssue&&<Link className="plain-button" href={`${root}/fee-settings?student=${child.id}&family=${family}&period=${item.period}`}>{ar?"تحديد مسؤول الدفع":"Zahlungspflichtige festlegen"}</Link>}
       {canIssue&&child.state==="active"&&<Link className="primary-button" href={`${root}/issue-invoices?${issueParams}`}>{ar?"إنشاء فاتورة":"Rechnung erstellen"}</Link>}
       <Link className="plain-button" href={`${root}/invoices?view=all&family=${family}&student=${child.id}&${familyParams}`}>{ar?"فواتير الطالب":"Rechnungen des Schülers"}</Link>
      </div>
     </div>;
    })}
    {item.nextChildCursor&&<button type="button" className="plain-button" onClick={()=>setChildCursor(item.nextChildCursor??undefined)}>{ar?"المزيد من الطلاب":"Weitere Schüler"}</button>}
    {childCursor&&<button type="button" className="plain-button" onClick={()=>setChildCursor(undefined)}>{ar?"الصفحة الأولى":"Erste Seite"}</button>}
    <h2>{ar?"الفواتير":"Rechnungen"}</h2>
    <AcademicPageItems locale={locale} page={invoices}>{rows=><ul className={css.recordList}>{rows.map(row=><li key={row.id}><InvoiceSummaryRow locale={locale} item={row} staff href={`${root}/invoices?invoice=${row.id}&family=${family}&${suffix}`}/></li>)}</ul>}</AcademicPageItems>

   </>}</TimetableRead></AsyncRegion>
  </>:<>
   <form className={css.search} onSubmit={e=>{e.preventDefault();setQ(search.trim());}}>
    <div><span>{searchLabel}</span><NativeSearchField locale={locale} label={searchLabel} maxLength={100}
     value={search} onValueChange={setSearch} clear={()=>{setSearch("");setQ("");}}/></div>
    <button className="plain-button" type="submit">{ar?"بحث":"Suchen"}</button>
   </form>
   <AcademicPageItems locale={locale} page={list} filteredEmpty={q.length>0}>{families=><ul className={css.recordList}>{families.map(item=><li className={css.panel} key={item.id}>
    <Link href={`${root}/invoices?family=${item.id}&${suffix}`}><strong>{title(locale,item.displayName)}</strong></Link>
    <p>{item.childCount} {ar?"طلاب":"Schüler"}</p><Balances family={item} locale={locale}/>
   </li>)}</ul>}</AcademicPageItems>
  </>}
 </section>;
}
