"use client";
import {useScreenMode} from "@/ui/ScreenMode";
import Link from "next/link";
import {Icon} from "@/ui/Icon";
import {useSearchParams} from "next/navigation";
import {billingMonth,type Locale} from "@madrasty/contracts";
import css from "./FinanceWorkspace.module.css";

export function FinanceNavigation({locale,section,read,post,issue,bank,subsection=false}:{locale:Locale;section:"overview"|"invoices"|"cash"|"settings";read:boolean;post:boolean;issue:boolean;bank:boolean;subsection?:boolean}){
  const ar=locale==="ar",root=`/${locale}/school/more`,params=useSearchParams();
  const mode=useScreenMode();
  if(mode!=="browse"&&mode!=="root")return null;
  const period=billingMonth.safeParse(params.get("period")??params.get("month")).data;
  const month=period?"?period="+period:"";
  return <nav className={css.financeNav} aria-label={ar?"الحسابات":"Buchhaltung"}>
    {(read||post)&&<Link aria-current={section==="overview"?"page":undefined} href={root+"/finance-reports"+month}>{section==="overview"&&<Icon name="check"/>}{ar?"نظرة عامة":"Übersicht"}</Link>}
    {(read||post||issue)&&<Link aria-current={section==="invoices"?"page":undefined} href={root+"/invoices"+month}>{section==="invoices"&&<Icon name="check"/>}{ar?"الفواتير":"Rechnungen"}</Link>}
    {(read||post)&&<Link aria-current={section==="cash"?(subsection?"location":"page"):undefined} href={root+"/receipts?view=cashbook"+(period?"&month="+period:"")}>{section==="cash"&&<Icon name="check"/>}{ar?"الخزنة والبنك":"Kasse & Bank"}</Link>}
    {(issue||bank)&&<Link className={css.settingsNav} style={section==="settings"?{boxShadow:"inset 0 -2px currentColor"}:undefined} aria-current={section==="settings"?"page":undefined} href={root+"/fee-settings"} aria-label={ar?"إعدادات الحسابات":"Buchhaltungseinstellungen"} title={ar?"إعدادات الحسابات":"Buchhaltungseinstellungen"}><Icon name="settings"/></Link>}
  </nav>;
}

/** Parent destinations share scope; the existing URLs remain usable. */
export function ParentFinanceTabs({locale,section,student,period}:{locale:Locale;section:"overview"|"invoices";student?:string;period?:string}){
  const ar=locale==="ar",root=`/${locale}/school/more`,current=useSearchParams();
  const mode=useScreenMode();
  if(mode!=="browse"&&mode!=="root")return null;
  const params=new URLSearchParams();
  if(student)params.set("student",student);
  if(period)params.set("period",period);
  const child=current.get("returnChild");if(child)params.set("returnChild",child);
  if(current.get("returnFamily")==="1")params.set("returnFamily","1");
  const suffix=params.size?"?"+params.toString():"";
  return <nav className={css.financeNav} aria-label={ar?"الرسوم والمدفوعات":"Finanzen"}>
    <Link aria-current={section==="overview"?"page":undefined} href={root+"/finance-reports"+suffix}>{section==="overview"&&<Icon name="check"/>}{ar?"نظرة عامة":"Übersicht"}</Link>
    <Link aria-current={section==="invoices"?"page":undefined} href={root+"/invoices"+suffix}>{section==="invoices"&&<Icon name="check"/>}{ar?"الفواتير":"Rechnungen"}</Link>
  </nav>;
}

export function CashBrowseTabs({locale,cash}:{locale:Locale;cash:boolean}){
  const mode=useScreenMode(),root=`/${locale}/school/more/receipts`,ar=locale==="ar",params=useSearchParams();
  const month=billingMonth.safeParse(params.get("month")).data;
  const cashMonthSuffix=month?"&month="+month:"";
  if(mode!=="browse"&&mode!=="root")return null;
  return <nav className={css.tabs} aria-label={ar?"الخزنة والبنك":"Kasse & Bank"}>
    <Link className="plain-button" aria-current={!cash?"page":undefined} href={root+(month?"?month="+month:"")}>{ar?"سجل المدفوعات":"Zahlungsverlauf"}</Link>
    <Link className="plain-button" aria-current={cash?"page":undefined} href={root+"?view=cashbook"+cashMonthSuffix}>{ar?"الخزنة":"Kasse"}</Link>
  </nav>;
}
