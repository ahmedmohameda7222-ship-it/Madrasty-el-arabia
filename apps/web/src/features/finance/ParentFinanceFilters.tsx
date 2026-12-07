"use client";

import {useEffect,useRef,useState} from "react";
import {invoiceSummary,invoiceState,type Locale} from "@madrasty/contracts";
import {useAcademicPage,AcademicPageItems} from "@/features/academics/shared";
import {Icon} from "@/ui/Icon";
import {financeDate} from "./FinanceDateField";
import {billingCopy} from "./invoice-ui";
import css from "./FinanceWorkspace.module.css";

const invoices=invoiceSummary.array();
type Filter="month"|"student"|"status";
type Props={locale:Locale;month?:string;student?:string;status?:string;onMonth:(value?:string)=>void;onStudent:(value?:string)=>void;onStatus?:(value:string)=>void};

/** Options are derived exclusively from the payer-scoped invoice API, never the linked child directory.
 * The paginated list preserves historical invoice entitlements. All months and all children clear the filter.
 */
export function ParentFinanceFilters({locale,month,student,status,onMonth,onStudent,onStatus}:Props){
  const ar=locale==="ar",text=billingCopy[locale];
  const labels={month:text.period,student:ar?"النطاق":"Geltungsbereich",status:text.status};
  const allMonths=ar?"كل الشهور":"Alle Monate",allChildren=ar?"كل أبنائي":"Alle meine Kinder",allStates=ar?"الكل":"Alle";
  const openLabel=ar?"مستحقة":"Offen";
  const statuses=[["",allStates],["open",openLabel],...invoiceState.options.map(key=>[key,key==="unpaid"?(ar?"غير مدفوعة":"Unbezahlt"):text[key]] as const)] as const;
  const [active,setActive]=useState<Filter>();
  const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement|null>(null);
  const choices=useAcademicPage("/finance/invoices?limit=100",invoices,0);
  const rows=choices.visible?.items??[];
  const months=[...new Set(rows.map(row=>row.period))].sort().reverse();
  const children=[...new Map(rows.map(row=>[row.studentId,row.studentName])).entries()];
  const selectedName=children.find(([id])=>id===student)?.[1];
  function open(filter:Filter,button:HTMLButtonElement){trigger.current=button;setActive(filter);}
  useEffect(()=>{
    if(active&&!dialog.current?.open)dialog.current?.showModal();
  },[active]);
  function close(){dialog.current?.close();}
  function select(value:string){
    if(active==="month")onMonth(value||undefined);
    if(active==="student")onStudent(value||undefined);
    if(active==="status")onStatus?.(value);
    close();
  }
  function option(value:string,label:string,current:string|undefined){
    const checked=(current??"")===value;
    return <li key={value}><button type="button" className={css.filterOption} aria-pressed={checked} onClick={()=>select(value)}><bdi>{label}</bdi>{checked&&<Icon name="check"/>}</button></li>;
  }
  return <div className={css.parentFilters}>
    <button className={css.filterRow} type="button" aria-haspopup="dialog" onClick={event=>open("month",event.currentTarget)}><Icon name="calendar"/><span>{labels.month}</span><bdi>{month?financeDate(month,locale,"month"):allMonths}</bdi><Icon name="chevron"/></button>
    {onStatus&&<button className={css.filterRow} type="button" aria-haspopup="dialog" onClick={event=>open("status",event.currentTarget)}><span>{labels.status}</span><bdi>{statuses.find(([key])=>key===status)?.[1]??allStates}</bdi><Icon name="chevron"/></button>}
    <button className={css.filterRow} type="button" aria-haspopup="dialog" onClick={event=>open("student",event.currentTarget)}><span>{labels.student}</span><bdi>{student?selectedName??(ar?"الطالب المحدد":"Ausgewählter Schüler"):allChildren}</bdi><Icon name="chevron"/></button>
    <dialog ref={dialog} className={css.filterSheet} aria-label={active?labels[active]:labels.month} onClose={()=>{setActive(undefined);trigger.current?.focus();}} onClick={event=>{if(event.target===event.currentTarget)close();}}>
      {active&&<div className={css.filterSheetBody}>
        <header><h2>{labels[active]}</h2><button className="plain-button" type="button" onClick={close}>{ar?"إغلاق":"Schließen"}</button></header>
        {active==="status"?<ul className={css.filterOptions}>{statuses.map(([value,label])=>option(value,label,status))}</ul>:<>
          <ul className={css.filterOptions}>{active==="month"?option("",allMonths,month):option("",allChildren,student)}</ul>
          <AcademicPageItems locale={locale} page={choices} emptyMessage={ar?"لا توجد فواتير بعد":"Noch keine Rechnungen"}>{()=><ul className={css.filterOptions}>{active==="month"?months.map(value=>option(value,financeDate(value,locale,"month"),month)):children.map(([id,name])=>option(id,name,student))}</ul>}</AcademicPageItems>
        </>}
      </div>}
    </dialog>
  </div>;
}
