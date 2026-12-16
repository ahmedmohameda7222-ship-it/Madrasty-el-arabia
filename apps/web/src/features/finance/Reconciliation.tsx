"use client";

import {AsyncRegion,AsyncSurface} from "../../ui/AsyncSurface";
import {NativeScopeSelect} from "../../ui/NativeControls";
import css from "./FinanceWorkspace.module.css";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {useSearchParams} from "next/navigation";
import {z} from "zod";
import {receiptState,receiptSummary,type Locale} from "@madrasty/contracts";
import {AcademicPageItems,useAcademicPage} from "@/features/academics/shared";
import {financeAmount} from "./invoice-ui";
import {financeDate} from "./FinanceDateField";
import {receiptCopy} from "./receipt-ui";

const receipts=receiptSummary.array();
type State=ReturnType<typeof receiptState.parse>;
type Summary=ReturnType<typeof receiptSummary.parse>;
function receiptListMatches(items:Summary[],filter:State|undefined){
  return new Set(items.map(item=>item.id)).size===items.length&&items.every(item=>!filter||item.state===filter);
}
function boundedReceiptRows(raw:string|null){
  return raw&&/^(?:[1-9][0-9]?|100)$/.test(raw)?Number(raw):0;
}
export function Reconciliation({locale,enabled,initialState}:{locale:Locale;enabled:boolean;initialState?:State}){
  const [state,setState]=useState<""|State>(initialState??""),text=receiptCopy[locale],ar=locale==="ar";
  const root=`/${locale}/school/more`,selected=receiptState.safeParse(state).data;
  const route=useSearchParams(),viewOnly=!enabled,heading=useRef<HTMLHeadingElement>(null);
  const restoreReceipt=useRef({id:z.uuid().safeParse(route.get("focusReceipt")).data,count:boundedReceiptRows(route.get("receiptRows")),state:state});
  const ownsRestore=restoreReceipt.current.state===state,usedRestore=useRef(false);
  const page=useAcademicPage(`/finance/receipts?limit=25${selected?"&state="+selected:""}`,receipts,0,true,true,undefined,ownsRestore?restoreReceipt.current.count:0);
  const items=page.visible?.items;
  const current=!!items&&receiptListMatches(items,selected);
  useEffect(()=>{
    if(!ownsRestore||usedRestore.current||!restoreReceipt.current.id||!current||page.refreshing)return;
    const frame=requestAnimationFrame(()=>{
      usedRestore.current=true;
      const node=document.getElementById("receipt-result-"+restoreReceipt.current.id);
      (node??heading.current)?.focus();
    });
    return()=>cancelAnimationFrame(frame);
  },[current,ownsRestore,page.refreshing,items]);
  function applyState(filter:string){
    const next=receiptState.safeParse(filter).data??"";
    setState(next);
    const params=new URLSearchParams(window.location.search);
    if(next)params.set("state",next);else params.delete("state");
    params.delete("focusReceipt");params.delete("receiptRows");
    window.history.replaceState(null,"",window.location.pathname+(params.size?"?"+params:"")+window.location.hash);
  }
  return <section className={`${css.workspace} auth-form`}>
    <h1 ref={heading} tabIndex={-1}>{ar?"المدفوعات":"Zahlungen"}</h1>
    <details className={css.disclosure}>
      <summary>{ar?"المزيد":"Weitere Optionen"}</summary>
      {enabled&&<Link className="plain-button" href={`${root}/record-payment?advanced=1`}>{ar?"تسجيل دفعة استثنائية":"Sonderzahlung erfassen"}</Link>}
      <Link className="plain-button" href={`${root}/stop-reviews`}>{ar?"تسويات التوقف":"Gebührenkorrekturen"}</Link>
    </details>
    {viewOnly&&<p className={css.secondary}>{ar?"عرض المدفوعات فقط.":"Zahlungen können nur angesehen werden."}</p>}
    <label>{ar?"الحالة":"Status"}<NativeScopeSelect value={state} onChange={event=>applyState(event.target.value)}>
      <option value="">{text.all}</option>
      {receiptState.options.map(one=><option key={one} value={one}>{text[one]}</option>)}
    </NativeScopeSelect></label>
    <AsyncRegion shape="records">
      {items&&!current?<AsyncSurface locale={locale} state={{kind:"error",retry:page.retry}}/>:
      <AcademicPageItems locale={locale} page={page} filteredEmpty={!!state} moreDisabled={page.refreshing}
        emptyMessage={state?(ar?"لا توجد مدفوعات في الاختيار الحالي.":"Keine Zahlungen für diese Auswahl."):(ar?"لم تُسجّل مدفوعات بعد.":"Es wurden noch keine Zahlungen erfasst.")}>
        {rows=><ul className={css.recordList}>{rows.map(item=>{
          const destination=new URLSearchParams({receipt:item.id,receiptRows:String(Math.min(rows.length,100))});
          if(state)destination.set("listState",state);
          return <li key={item.id}>
            <Link id={"receipt-result-"+item.id} className={css.recordRow} href={`${root}/receipts?${destination}`}>
              <span><strong><bdi>{item.receiptNumber}</bdi></strong><small><bdi>{financeDate(item.receivedDate,locale)}</bdi> · {text[item.method]}</small>
                {item.state!=="voided"&&item.remainderMinor>0&&<small>{text.remainder} · <bdi dir="ltr">{financeAmount(item.remainderMinor,item.currency,locale)}</bdi></small>}
                {item.state!=="voided"&&item.activeMinor!==item.amountMinor&&<small>{ar?"المبلغ الحالي":"Aktueller Betrag"} · <bdi dir="ltr">{financeAmount(item.activeMinor,item.currency,locale)}</bdi></small>}
              </span>
              <span className={css.recordValue}><strong><bdi dir="ltr">{financeAmount(item.amountMinor,item.currency,locale)}</bdi></strong><small data-state={item.state}>{text[item.state]}</small></span>
              <span className={css.chevron} aria-hidden="true"/>
            </Link>
          </li>;
        })}</ul>}
      </AcademicPageItems>}
    </AsyncRegion>
  </section>;
}
