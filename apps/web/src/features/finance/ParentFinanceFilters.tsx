"use client";

import {NativeOverlay} from "../../ui/NativeOverlays";
import {useRef,useState} from "react";
import {invoiceSummary,invoiceState,type Locale} from "@madrasty/contracts";
import {useAcademicPage,AcademicPageItems} from "@/features/academics/shared";
import {Icon} from "@/ui/Icon";
import {useAccountScope} from "@/ui/AccountScope";
import {financeDate} from "./FinanceDateField";
import {billingCopy} from "./invoice-ui";
import css from "./FinanceWorkspace.module.css";

const invoices=invoiceSummary.array();
type Filter="month"|"student"|"status";
type Props={locale:Locale;month?:string;student?:string;status?:string;allowStudent?:boolean;onMonth:(value?:string)=>void;onStudent:(value?:string)=>void;onStatus?:(value:string)=>void};

/** Options are derived exclusively from the payer-scoped invoice API, never the linked child directory.
 * The paginated list preserves historical invoice entitlements. All months and all children clear the filter.
 */
export function ParentFinanceFilters({locale,month,student,status,allowStudent=true,onMonth,onStudent,onStatus}:Props){
  const ar=locale==="ar",text=billingCopy[locale],{persona}=useAccountScope();
  const closeText=ar?"إغلاق":"Schließen";
  const labels={month:text.period,student:ar?"النطاق":"Geltungsbereich",status:text.status};
  const allMonths=ar?"كل الشهور":"Alle Monate",allChildren=ar?"كل أبنائي":"Alle meine Kinder",allStates=ar?"الكل":"Alle";
  const openLabel=ar?"مستحقة":"Offen";
  const statuses=[["",allStates],["open",openLabel],...invoiceState.options.map(key=>[key,key==="unpaid"?(ar?"غير مدفوعة":"Unbezahlt"):text[key]] as const)] as const;
  const [active,setActive]=useState<Filter>();
  const trigger=useRef<HTMLButtonElement|null>(null);
  const choices=useAcademicPage(persona==="guardian"?`/finance/invoices?limit=100${!allowStudent&&student?"&studentId="+encodeURIComponent(student):""}`:null,invoices,0);
  const authorizedOptions=persona==="guardian"&&!choices.visible?.error;
  const rows=authorizedOptions?choices.visible?.items??[]:[];
  const months=[...new Set(rows.map(row=>row.period))].sort().reverse();
  const children=[...new Map(rows.map(row=>[row.studentId,row.studentName])).entries()];
  const selectedName=children.find(([id])=>id===student)?.[1];
  function open(filter:Filter,button:HTMLButtonElement){trigger.current=button;setActive(filter);}
  function close(){setActive(undefined);}
  function select(value:string){
    if(persona!=="guardian")return;
    if(active==="month"&&value&&(!authorizedOptions||!months.includes(value)))return;
    if(active==="student"&&!allowStudent)return;
    if(active==="student"&&value&&(!authorizedOptions||!children.some(([id])=>id===value)))return;
    if(active==="month")onMonth(value||undefined);
    if(active==="student")onStudent(value||undefined);
    if(active==="status")onStatus?.(value);
    close();
  }
  function option(value:string,label:string,current:string|undefined,essential=false){
    const checked=(current??"")===value;
    return <li key={value} data-sheet-essential={essential||undefined}><button type="button" className={css.filterOption} aria-pressed={checked} onClick={()=>select(value)}><bdi>{label}</bdi>{checked&&<Icon name="check"/>}</button></li>;
  }
  return <div className={css.parentFilters}>
    <button className={css.filterRow} type="button" aria-haspopup="dialog" aria-expanded={active==="month"} onClick={event=>open("month",event.currentTarget)}><Icon name="calendar"/><span>{labels.month}</span><bdi>{month?financeDate(month,locale,"month"):allMonths}</bdi><Icon name="chevron"/></button>
    {onStatus&&<button className={css.filterRow} type="button" aria-haspopup="dialog" aria-expanded={active==="status"} onClick={event=>open("status",event.currentTarget)}><span>{labels.status}</span><bdi>{statuses.find(([key])=>key===status)?.[1]??allStates}</bdi><Icon name="chevron"/></button>}
    {allowStudent&&<button className={css.filterRow} type="button" aria-haspopup="dialog" aria-expanded={active==="student"} onClick={event=>open("student",event.currentTarget)}><span>{labels.student}</span><bdi>{student?selectedName??(ar?"الطالب المحدد":"Ausgewählter Schüler"):allChildren}</bdi><Icon name="chevron"/></button>}
    <NativeOverlay open={!!active} onDismiss={close} trigger={trigger} focusSelected dismissOutside restoreFallback sheet={{blocked:false,scrollChoices:true}} className={css.filterSheet}
      aria-label={active?labels[active]:labels.month}>
      {active&&<div className={css.filterSheetBody}>
        <header className="sheet-header" data-sheet-essential><h2>{labels[active]}</h2><button className="plain-button" type="button" data-sheet-close aria-keyshortcuts="ArrowUp ArrowDown" onClick={close}>{closeText}</button></header>
        {active==="status"?<ul className={css.filterOptions}>{statuses.map(([value,label],index)=>option(value,label,status,index===0))}</ul>:<>
          <ul className={css.filterOptions}>{active==="month"?option("",allMonths,month,true):option("",allChildren,student,true)}</ul>
          <AcademicPageItems locale={locale} page={choices} emptyMessage={ar?"لا توجد فواتير بعد":"Noch keine Rechnungen"}>{()=><ul className={css.filterOptions}>{active==="month"?months.map(value=>option(value,financeDate(value,locale,"month"),month)):children.map(([id,name])=>option(id,name,student))}</ul>}</AcademicPageItems>
        </>}
      </div>}
    </NativeOverlay>
  </div>;
}
