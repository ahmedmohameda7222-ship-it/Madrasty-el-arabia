"use client";
import { AsyncRegion } from "@/ui/AsyncSurface";
import Link from "next/link";
import {useLayoutEffect,useRef,type RefObject} from "react";
import { NativeButton } from "@/ui/NativeControls";
import {z} from "zod";
import {automaticBillingSettings,financeReportSummary,type Locale} from "@madrasty/contracts";
import {useTimetableRead,TimetableRead} from "@/features/school/timetable/shared";
import {financeDate} from "./FinanceDateField";
import {financeAmount} from "./invoice-ui";
import css from "./FinanceWorkspace.module.css";
const monthSchema=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const overviewSchema=z.object({month:monthSchema,schoolMonth:monthSchema,currency:z.string().regex(/^[A-Z]{3}$/),active:z.int().nonnegative(),paused:z.int().nonnegative(),months:z.array(z.object({month:monthSchema,cash:z.int().nonnegative(),bank:z.int().nonnegative()}))});
type Overview=z.infer<typeof overviewSchema>;
type ViewedChart={series:string;currency:string};

function PaymentHistory({data,locale,viewed}:{data:Overview;locale:Locale;viewed:RefObject<ViewedChart|null>}){
 const ar=locale==="ar",details=useRef<HTMLDetailsElement>(null),chart=useRef<HTMLUListElement>(null);
 const m=(n:number)=>financeAmount(n,data.currency,locale);
 const max=Math.max(1,...data.months.map(row=>row.cash+row.bank));
 const hasMagnitude=data.months.some(row=>row.cash>0||row.bank>0);
 const series=JSON.stringify([data.month,data.currency,data.months.map(row=>[row.month,row.cash,row.bank])]);
 useLayoutEffect(()=>{
   const detail=details.current,list=chart.current;
   if(!detail||!list)return;
   const motion=window.matchMedia?.("(prefers-reduced-motion: no-preference)");
   const stop=()=>list.removeAttribute("data-chart-reveal");
   const prepare=()=>{
     if(viewed.current?.series===series)return;
     // Draw decoration only from actual confirmed, nonzero data. Unit
     // changes and unknown motion support go directly to the final bars.
     const sameUnit=!viewed.current||viewed.current.currency===data.currency;
     list.toggleAttribute("data-chart-reveal",hasMagnitude&&sameUnit&&motion?.matches===true);
   };
   const visibility=()=>{
     if(!detail.open){
       if(viewed.current?.series===series)stop();
       return;
     }
     if(viewed.current?.series===series)return;
     prepare();
     viewed.current={series,currency:data.currency};
   }
   const mediaChanged=()=>{
     if(!motion?.matches)stop();
     else if(!detail.open)prepare();
   }
   // Arm before native disclosure paints. Hide the decoration on close
   // or reduce/cancel, without disturbing the current final values.
   prepare();
   visibility();
   detail.addEventListener("toggle",visibility);
   list.addEventListener("animationend",stop);
   list.addEventListener("animationcancel",stop);
   motion?.addEventListener?.("change",mediaChanged);
   return ()=>{
     detail.removeEventListener("toggle",visibility);
     list.removeEventListener("animationend",stop);
     list.removeEventListener("animationcancel",stop);
     motion?.removeEventListener?.("change",mediaChanged);
   };
 },[series,data.currency,hasMagnitude,viewed]);
 return <details ref={details} className={css.disclosure}><summary>{ar?"المدفوعات آخر ٦ شهور":"Zahlungen der letzten 6 Monate"}</summary><p><small>{ar?"صافي المقبوض حسب شهر الاستلام، بعد الإلغاءات والاستردادات.":"Nettoeingänge nach Eingangsmonat, abzüglich Stornos und Erstattungen."}</small></p>
 {data.months.length>0?<ul key={series} ref={chart} className={css.chart}>{data.months.map(row=><li key={row.month}><bdi>{financeDate(row.month,locale,"month")}</bdi>
   <div className={css.track} aria-hidden="true"><span style={{width:(row.cash/max*100)+"%"}}/><span style={{width:(row.bank/max*100)+"%"}}/></div>
   <strong><bdi dir="ltr">{m(row.cash+row.bank)}</bdi></strong>
   <small className={css.chartValues}>{ar?"نقدي":"Bar"}: <bdi dir="ltr">{m(row.cash)}</bdi> · {ar?"تحويل بنكي":"Überweisung"}: <bdi dir="ltr">{m(row.bank)}</bdi></small>
 </li>)}</ul>:<p className={css.secondary}>{ar?"لا توجد بيانات مدفوعات لهذه الفترة.":"Für diesen Zeitraum liegen keine Zahlungsdaten vor."}</p>}
 <small>{ar?"أخضر: نقدي · رمادي: تحويل بنكي":"Grün: Bar · Grau: Überweisung"}</small></details>;
}

export function overviewMonthStep(month:string,delta:number){
 const [year,m]=month.split("-").map(Number),next=year*12+m-1+delta;
 if(next<12||next>=120000)return month;
 return String(Math.floor(next/12)).padStart(4,"0")+"-"+String(next%12+1).padStart(2,"0");
}
export function FinanceOverview({locale,month,schoolMonth,refresh,canPost=false,canIssue=false,canBank=false,onMonth,onOptions,optionsOpen,cohort}:{locale:Locale;month?:string;schoolMonth?:string;refresh:number;canPost?:boolean;canIssue?:boolean;canBank?:boolean;onMonth:(month:string)=>void;onOptions:()=>void;optionsOpen:boolean;cohort:ReturnType<typeof useTimetableRead<z.infer<typeof financeReportSummary>>>}){
 const ar=locale==="ar",root=`/${locale}/school/more`;
 const viewedChart=useRef<ViewedChart|null>(null);
 const result=useTimetableRead(`/finance/overview${month?"?month="+month:""}`,overviewSchema,refresh);
 const selected=month??result.value?.data?.month??schoolMonth;
 const billing=useTimetableRead(optionsOpen&&canIssue?"/finance/automatic-billing":null,automaticBillingSettings,refresh);
 const invoiceHref=(state?:string)=>`${root}/invoices?view=all&period=${selected}${state?"&state="+state:""}`;
 return <div className={css.overviewCompact} data-admin-finance-overview>
  <AsyncRegion shape="card"><TimetableRead locale={locale} result={result} showRefresh>{data=>{
   if(selected!==data.month)return <p role="alert">{ar?"تعذر عرض الشهر المحدد":"Ausgewählter Monat nicht verfügbar"}</p>;
   const last=data.months.find(row=>row.month===data.month),maximum=data.schoolMonth;
   return <>
    <div className={css.monthStepper} aria-label={ar?"شهر الحسابات":"Abrechnungsmonat"}>
     <NativeButton onClick={()=>onMonth(overviewMonthStep(data.month,-1))} disabled={data.month==="0001-01"} aria-label={ar?"الشهر السابق":"Voriger Monat"}>{ar?"›":"‹"}</NativeButton>
     <strong><bdi>{financeDate(data.month,locale,"month")}</bdi></strong>
     <NativeButton onClick={()=>onMonth(overviewMonthStep(data.month,1))} disabled={data.month>=maximum} aria-label={ar?"الشهر التالي":"Nächster Monat"}>{ar?"‹":"›"}</NativeButton>
    </div>
    <section data-finance-cohort aria-label={ar?"فواتير الشهر":"Rechnungen des Monats"}>
     <TimetableRead locale={locale} result={cohort} showRefresh>{summary=>{
      if(summary.scope!=="staff")return <p role="alert">{ar?"غير مصرح":"Kein Zugriff"}</p>;
      const totals=summary.totals.length?summary.totals:[{currency:data.currency,billedMinor:0,appliedMinor:0,outstandingMinor:0}];
      const cards=[{field:"billedMinor",label:ar?"الفواتير الصادرة":"In Rechnung gestellt",state:undefined},{field:"appliedMinor",label:ar?"مدفوع (مخصص)":"Bezahlt (zugeordnet)",state:"applied"},{field:"outstandingMinor",label:ar?"المتبقي":"Offen",state:"open"}] as const;
      return <div className={css.overviewCards}>{cards.map(card=><Link className={css.overviewCard} data-finance-metric={card.field} key={card.field} href={invoiceHref(card.state)}><small>{card.label}</small>{totals.map(total=><strong key={total.currency}><bdi dir="ltr">{financeAmount(total[card.field],total.currency,locale)}</bdi></strong>)}<span className={css.chevron} aria-hidden="true"/></Link>)}</div>;
     }}</TimetableRead>
    </section>
    {last?<section className={css.overviewReceipts} aria-label={ar?"المقبوض في الشهر":"Zahlungseingänge im Monat"}>
      <h2>{ar?"المقبوض في الشهر":"Zahlungseingänge im Monat"}</h2>
      <dl className={css.valueRows}><div><dt>{ar?"نقدي":"Bar"}</dt><dd><bdi dir="ltr">{financeAmount(last.cash,data.currency,locale)}</bdi></dd></div><div><dt>{ar?"تحويل بنكي":"Bank"}</dt><dd><bdi dir="ltr">{financeAmount(last.bank,data.currency,locale)}</bdi></dd></div><div><dt><strong>{ar?"الصافي":"Nettoeingang"}</strong></dt><dd><strong><bdi dir="ltr">{financeAmount(last.cash+last.bank,data.currency,locale)}</bdi></strong></dd></div></dl>
      <small className={css.secondary}>{ar?"حسب شهر الاستلام، بعد الإلغاءات والاستردادات.":"Nach Eingangsmonat, abzüglich Stornos und Erstattungen."}</small>
    </section>:<p role="alert">{ar?"بيانات المدفوعات غير متاحة":"Zahlungseingänge nicht verfügbar"}</p>}
    <div className={css.overviewActions}>
     <Link className="plain-button" href={invoiceHref()}>{ar?"الفواتير":"Rechnungen"}</Link>
     {canPost&&<Link className="primary-button" href={`${root}/record-payment?advanced=1&period=${selected}`}>{ar?"تسجيل دفعة":"Zahlung erfassen"}</Link>}
     <Link className="plain-button" href={`${root}/receipts?view=cashbook&month=${selected}`}>{ar?"الخزنة والبنك":"Kasse & Bank"}</Link>
    </div>
    <NativeButton onClick={onOptions} aria-expanded={optionsOpen}>{ar?"خيارات إضافية":"Weitere Optionen"}</NativeButton>
    {optionsOpen&&<div className={css.workspace}>
      {canIssue&&<Link className="plain-button" href={`${root}/issue-invoices?period=${selected}`}>{ar?"إنشاء فاتورة":"Rechnung erstellen"}</Link>}
      <Link className="plain-button" href={`${root}/stop-reviews`}>{ar?"مراجعة الرسوم عند وقف الاشتراك":"Gebühren bei Teilnahmepausen"}</Link>
      {(canIssue||canBank)&&<Link className="plain-button" href={`${root}/fee-settings`}>{ar?"إعدادات الحسابات":"Buchhaltungseinstellungen"}</Link>}
      <PaymentHistory data={data} locale={locale} viewed={viewedChart}/>
      {canIssue&&<TimetableRead locale={locale} result={billing}>{settings=>settings.payerIssues.length>0?<Link className={css.recordRow} href={root+"/fee-settings"}>{ar?"متابعة بيانات مسؤولي السداد":"Zahlerdaten prüfen"} · {settings.payerIssues.length}</Link>:null}</TimetableRead>}
    </div>}
   </>;
  }}</TimetableRead></AsyncRegion>
 </div>;
}
