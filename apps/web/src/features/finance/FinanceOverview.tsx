"use client";
import { AsyncRegion } from "@/ui/AsyncSurface";
import Link from "next/link";
import {useLayoutEffect,useRef,type RefObject} from "react";
import { NativeSurface } from "@/ui/NativeControls";
import {z} from "zod";
import {automaticBillingSettings,cashbookMonth,type Locale} from "@madrasty/contracts";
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

export function FinanceOverview({locale,month,refresh,canPost=false,canIssue=false}:{locale:Locale;month?:string;refresh:number;canPost?:boolean;canIssue?:boolean}){
 const ar=locale==="ar",root=`/${locale}/school/more`;
 // The ready subtree may briefly unmount on a period change. Remember
 // only what was already seen on this scoped overview, not request data.
 const viewedChart=useRef<ViewedChart|null>(null);
 const result=useTimetableRead(`/finance/overview${month?"?month="+month:""}`,overviewSchema,refresh);
 const cash=useTimetableRead(`/finance/cashbook${month?"?month="+month:""}`,cashbookMonth,refresh);
 const billing=useTimetableRead(canIssue?"/finance/automatic-billing":null,automaticBillingSettings,refresh);
 return <div className={css.workspace}>
 <AsyncRegion shape="card"><TimetableRead locale={locale} result={cash}>{data=><NativeSurface variant="metric" className={css.balance}><small>{ar?"رصيد الخزنة الحالي":"Aktueller Kassenbestand"}</small><strong><bdi>{data.balanceMinor<0?"−":""}{financeAmount(Math.abs(data.balanceMinor),data.currency,locale)}</bdi></strong><div className={css.balanceRows}><span>{ar?"مصروفات الشهر":"Barausgaben im Monat"}</span><bdi>{financeAmount(data.expenseMinor,data.currency,locale)}</bdi><span>{ar?"الإيداعات البنكية":"Bankeinzahlungen"}</span><bdi>{financeAmount(data.depositsMinor,data.currency,locale)}</bdi></div></NativeSurface>}</TimetableRead></AsyncRegion>
 {canIssue&&<Link className="primary-button" href={root+"/issue-invoices"+(month?"?period="+month:"")}>{ar?"إنشاء فاتورة":"Rechnung erstellen"}</Link>}
 {canPost&&<Link className="plain-button" href={root+"/invoices?state=open"+(month?"&period="+month:"")}>{ar?"الفواتير غير المدفوعة":"Offene Rechnungen"}</Link>}
 {canIssue&&<TimetableRead locale={locale} result={billing}>{data=>data.payerIssues.length>0?<Link className={css.recordRow} href={root+"/fee-settings"}><span><strong>{ar?"متابعة بيانات مسؤولي السداد":"Zahlerdaten prüfen"}</strong><small>{data.payerIssues.filter(item=>item.reason==="payer_missing").length>0&&<>{ar?"مسؤول سداد غير جاهز":"Zahler fehlt"} · {data.payerIssues.filter(item=>item.reason==="payer_missing").length}<br/></>}{data.payerIssues.filter(item=>item.reason==="payer_unreachable").length>0&&<>{ar?"إشعارات غير جاهزة":"Benachrichtigungen nicht möglich"} · {data.payerIssues.filter(item=>item.reason==="payer_unreachable").length}<br/></>}{ar?"متابعة إدارية، وليست دينًا.":"Verwaltungsaufgabe, kein offener Geldbetrag."}</small></span><strong>{data.payerIssues.length}</strong><span className={css.chevron} aria-hidden="true"/></Link>:<p className={css.secondary}>{ar?"لا توجد مشاكل حالية في تعيين مسؤول السداد أو أهلية الإشعارات.":"Keine aktuellen Probleme bei Zahlerzuordnung oder Benachrichtigungsbereitschaft."}</p>}</TimetableRead>}

 <AsyncRegion shape="finance"><TimetableRead locale={locale} result={result}>{data=>{
 const m=(n:number)=>financeAmount(n,data.currency,locale),last=data.months.at(-1);
 return <><div className={`${css.metrics} confirmed-number`}><div><small>{ar?"طلاب نشطون":"Aktive Schüler"}</small><strong>{new Intl.NumberFormat(locale).format(data.active)}</strong></div><div><small>{ar?"طلاب متوقفون":"Pausierende Schüler"}</small><strong>{new Intl.NumberFormat(locale).format(data.paused)}</strong></div><div><small>{ar?"اشتراكات نقدية":"Barzahlungen"}</small><strong><bdi>{last?m(last.cash):"—"}</bdi></strong></div><div><small>{ar?"تحويلات بنكية":"Überweisungen"}</small><strong><bdi>{last?m(last.bank):"—"}</bdi></strong></div></div>
 <PaymentHistory data={data} locale={locale} viewed={viewedChart}/></>;
 }}</TimetableRead></AsyncRegion>
 </div>;
}
