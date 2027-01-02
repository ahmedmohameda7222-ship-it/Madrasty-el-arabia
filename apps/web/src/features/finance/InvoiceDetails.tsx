"use client";

import { ActiveTask } from "../../ui/ScreenMode";
import { NativeActionGroup, NativeButton,NativeSearchField,NativeScopeSelect } from "../../ui/NativeControls";
import { NativeOverlay } from "@/ui/NativeOverlays";
import { AsyncRegion,AsyncSurface } from "@/ui/AsyncSurface";
import css from "./FinanceWorkspace.module.css";
import {FinanceDateField,financeDate} from "./FinanceDateField";
import {ParentFinanceTabs} from "./FinanceNavigation";
import {ParentFinanceFilters} from "./ParentFinanceFilters";
import {useSearchParams} from "next/navigation";

import Link from "next/link";
import {z} from "zod";
import {useEffect,useId,useLayoutEffect,useRef,useState,type FormEvent,type MouseEvent} from "react";
import {useRouter} from "next/navigation";
import {useSchoolCommand} from "@/api/commands";
import {useAccountScope} from "@/ui/AccountScope";
import {webHeaders} from "@/api/client-headers";
import {ApiResponseError,requestApi} from "@/api/client";
import {billingMonth,invoiceDetail,invoiceState,invoiceSummary,invoiceCorrectionInput,invoiceCorrectionResult,type InvoiceDetail,type Locale} from "@madrasty/contracts";
import {AcademicPageItems,useAcademicPage,useAcademicDraftExit,type AcademicDraftExitGate} from "@/features/academics/shared";
import {StartConversation} from "@/features/comms/StartConversation";
import {TimetableRead,timetableError,useTimetableRead} from "@/features/school/timetable/shared";
import {ConfirmedAt} from "@/ui/RecordValues";
import {billingCopy,FeeLines,financeAmount,InvoiceSummaryRow} from "./invoice-ui";
import {TransferDetails} from "./TransferDetails";
import {receiptCopy} from "./receipt-ui";

const rows=invoiceSummary.array();
type InvoiceListRow=ReturnType<typeof invoiceSummary.parse>;
type InvoiceBrowseReturn={id:string;count:number;expires:number};
const invoiceBrowseReturn=new Map<string,InvoiceBrowseReturn>();
function rememberInvoiceBrowse(key:string,id:string,total:number){
  invoiceBrowseReturn.delete(key);
  for(const [existing,value] of invoiceBrowseReturn)if(value.expires<=Date.now())invoiceBrowseReturn.delete(existing);
  if(invoiceBrowseReturn.size>=12){const oldest=invoiceBrowseReturn.keys().next().value;if(oldest)invoiceBrowseReturn.delete(oldest);}
  invoiceBrowseReturn.set(key,{id,count:Math.min(total,100),expires:Date.now()+15*60_000});
}
function invoiceListMatches(items:InvoiceListRow[],period:string|undefined,student:string|undefined,requestedState:string,query=""){
  return new Set(items.map(item=>item.id)).size===items.length&&items.every(item=>
    (!period||item.period===period)&&(!student||item.studentId===student)&&
    (!query||[item.studentName,item.studentNumber,item.invoiceNumber,item.payerName,...(item.familyNames??[])].some(value=>value.toLowerCase().includes(query.toLowerCase())))&&
    (!requestedState||(requestedState==="open"?item.state==="unpaid"||item.state==="partial":requestedState==="applied"?item.allocatedMinor>0:item.state===requestedState)));
}
export function InvoiceDetails({locale,invoice,student:initialStudent,period,canPost,canIssue=false,staff=true,initialState,initialQuery="",family}:{locale:Locale;staff?:boolean;invoice?:string;student?:string;period?:string;canPost:boolean;canIssue?:boolean;initialState?:string;initialQuery?:string;family?:string}){
  const text=billingCopy[locale],root=`/${locale}/school/more/invoices`;
  const {accountId,sessionId,persona}=useAccountScope();
  const [month,setMonth]=useState(period??""),[state,setState]=useState<string>(initialState==="open"||staff&&initialState==="applied"||invoiceState.safeParse(initialState).success?initialState??"":""),[query,setQuery]=useState(staff?initialQuery.trim().slice(0,100):""),[search,setSearch]=useState(staff?initialQuery.slice(0,100):"");
  const [listFilterOpen,setListFilterOpen]=useState(false),[draftListMonth,setDraftListMonth]=useState(month),[draftListState,setDraftListState]=useState(state);
  const listFilterTrigger=useRef<HTMLButtonElement>(null),invoiceRoot=useRef<HTMLElement>(null),listHeading=useRef<HTMLHeadingElement>(null),filterTitle=useId();
  const [student,setStudent]=useState(initialStudent);
  const valid=billingMonth.safeParse(month),filter=invoiceState.safeParse(state);
  const route=useSearchParams();
  const params=new URLSearchParams();
  if(staff&&family){
    params.set("family",family);
    for(const field of ["childCursor","familyRows"] as const){
      const value=route.get(field);
      if(value&&(field==="childCursor"?z.uuid().safeParse(value).success:/^(?:[1-9][0-9]?|100)$/.test(value)))params.set(field,value);
    }
  }
  if(staff&&(route.get("view")==="all"||!family))params.set("view","all");
  const returnChild=route.get("returnChild");if(returnChild)params.set("returnChild",returnChild);
  if(route.get("returnFamily")==="1")params.set("returnFamily","1");
  if(invoice&&route.get("returnFinanceOverview")==="1")params.set("returnFinanceOverview","1");
  if(!staff&&["finance-history","finance-home-history","finance-home"].includes(route.get("view")??""))params.set("view",route.get("view")!);
  if(!staff&&route.get("from")==="home")params.set("from","home");
  if(valid.success)params.set("period",valid.data);
  if(state==="open"||staff&&state==="applied"||filter.success)params.set("state",state);
  if(student)params.set("student",student);
  if(staff&&query.trim())params.set("q",query.trim());
  else if(staff&&invoice&&family&&route.get("q"))params.set("q",route.get("q")!);
  const context=params.toString(),listHref=root+(context?"?"+context:""),suffix=context?"&"+context:"";
  useEffect(()=>{
    if(invoice||!staff)return;
    const timer=setTimeout(()=>setQuery(search.trim()),220);
    return ()=>clearTimeout(timer);
  },[search,invoice,staff]);
  useEffect(()=>{
    if(invoice)return;
    const current=new URLSearchParams(window.location.search);
    for(const key of ["period","state","student","q"]){const next=new URLSearchParams(context).get(key);if(next)current.set(key,next);else current.delete(key);}
    const next=window.location.pathname+(current.size?"?"+current.toString():"");
    if(next!==window.location.pathname+window.location.search)window.history.replaceState(null,"",next+window.location.hash);
  },[context,invoice]);

  const [revision,setRevision]=useState(0);
  // Billing can change in another role while the list is open. Refresh the
  // same authorized list on resume/reconnect; do not clear existing rows.
  useEffect(()=>{
    if(invoice)return;
    const refreshList=()=>setRevision(value=>value+1);
    window.addEventListener("focus",refreshList);window.addEventListener("online",refreshList);
    return()=>{window.removeEventListener("focus",refreshList);window.removeEventListener("online",refreshList)};
  },[invoice]);
  const [correctionTask,setCorrectionTask]=useState(false);
  const details=useTimetableRead(invoice?`/finance/invoices/${invoice}`:null,invoiceDetail,revision);
  const listScope=JSON.stringify([accountId,sessionId,persona,staff,staff?family:null,valid.data,student,state,staff?query:""]);
  const restoreInvoice=invoice?undefined:invoiceBrowseReturn.get(listScope);
  const restore=restoreInvoice&&restoreInvoice.expires>Date.now()?restoreInvoice:undefined;
  const restoreCount=restore?.count??0;
  const list=useAcademicPage(invoice?null:`/finance/invoices?limit=25${valid.success?"&period="+valid.data:""}${student?"&studentId="+encodeURIComponent(student):""}${staff&&family?"&familyId="+encodeURIComponent(family):""}${state==="open"||staff&&state==="applied"?"&state="+state:filter.success?"&state="+filter.data:""}${staff&&query?"&q="+encodeURIComponent(query):""}`,rows,revision,true,true,undefined,restoreCount);
  const listRows=list.visible?.items;
  const documentListCurrent=!!listRows&&invoiceListMatches(listRows,valid.data,student,state,staff?query:"");
  const invoiceListFresh=documentListCurrent&&!list.refreshing&&!list.visible?.error&&list.notice===undefined&&list.visible?.refresh===revision;
  const listFiltered=!!(valid.data||student||state||staff&&query);
  useLayoutEffect(()=>{
    if(!restore||!documentListCurrent||list.refreshing)return;
    const request=requestAnimationFrame(()=>{
      const target=invoiceRoot.current?.querySelector<HTMLElement>(`[data-invoice-id="${restore.id}"]`);
      (target??listHeading.current)?.focus();
      if(invoiceBrowseReturn.get(listScope)===restore)invoiceBrowseReturn.delete(listScope);
    });
    return()=>cancelAnimationFrame(request);
  },[listScope,restore,list.refreshing,documentListCurrent,listRows]);
  function recordInvoiceReturn(event:MouseEvent<HTMLAnchorElement>,id:string,total:number){
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!documentListCurrent)return;
    rememberInvoiceBrowse(listScope,id,total);
  }
  const invalidDraftMonth=(staff||!!draftListMonth)&&!billingMonth.safeParse(draftListMonth).success;
  function openListFilters(){setDraftListMonth(month);setDraftListState(state);setListFilterOpen(true);}
  return <section ref={invoiceRoot} className={`${css.workspace}${invoice?` ${css.invoiceDocumentWorkspace}`:""} auth-form`} data-finance-audience={staff ? undefined : "guardian"}>
    <h1 ref={listHeading} tabIndex={-1}>{!staff?(invoice?(locale==="ar"?"تفاصيل الفاتورة":"Rechnungsdetails"):(locale==="ar"?"الرسوم والمدفوعات":"Finanzen")):text.invoices}</h1>
    {!staff&&!invoice&&<ParentFinanceTabs locale={locale} section="invoices" student={student} period={valid.data}/>}
    {invoice?<>{staff&&<Link className="plain-button" href={listHref}>{text.back}</Link>}
      <AsyncRegion shape="detail"><TimetableRead locale={locale} result={details} showRefresh>{item=>{
        if(item.id!==invoice)return <AsyncSurface locale={locale} state={{kind:"error",retry:details.retry}}/>;
        const documentCurrent=!details.pending&&!details.value?.error&&details.value?.readRevision===revision;
        const documentActionsCurrent=documentCurrent&&!correctionTask;
        return <div className={css.invoiceDetail}>
        {!staff?<GuardianInvoiceDocument locale={locale} item={item} current={documentCurrent}/>:<>
        <p className={css.secondary}>{item.pricingSource==="custom_monthly"?(locale==="ar"?"رسوم شهرية بمبلغ مخصص":"Individuelle Monatsgebühr"):text[item.kind]} · <bdi>{financeDate(item.period,locale,"month")}</bdi></p>
        <div className={css.invoiceBalance}>
          <small>{text.balance}</small>
          <strong><bdi dir="ltr">{financeAmount(item.balanceMinor,item.currency,locale)}</bdi></strong>
          <span className={css.statePill} data-state={item.state}>{text[item.state]}</span>
          <small>{text.due} · <bdi>{financeDate(item.dueDate,locale)}</bdi></small>
        </div>
        <div className={css.invoiceActions}>
          {documentActionsCurrent&&canPost&&item.balanceMinor>0&&item.state!=="cancelled"&&<Link className="primary-button" href={`/${locale}/school/more/record-payment?invoice=${item.id}${suffix}`}>{receiptCopy[locale].record}</Link>}
          {documentActionsCurrent&&<a className="plain-button" href={`/api/v1/finance/invoices/${item.id}/pdf?locale=${locale}`} download>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/></svg>
            {locale==="ar"?"تحميل الفاتورة PDF":"Rechnung als PDF"}</a>}
        </div>
        <dl className={css.valueRows}>
          <div><dt>{locale==="ar"?"الطالب":"Schüler"}</dt><dd><bdi>{item.studentName}</bdi><small><bdi>{item.studentNumber}</bdi></small></dd></div>
          <div><dt>{locale==="ar"?"رقم الفاتورة":"Rechnungsnummer"}</dt><dd><bdi>{item.invoiceNumber}</bdi></dd></div>
          <div><dt>{text.payer}</dt><dd><bdi>{item.payerName}</bdi></dd></div>
        </dl>
        <FeeLines locale={locale} lines={item.lines} currency={item.currency}/>
        <dl className={css.valueRows}>
          <div><dt>{text.total}</dt><dd><bdi dir="ltr">{financeAmount(item.totalMinor,item.currency,locale)}</bdi></dd></div>
          <div><dt>{text.allocated}</dt><dd><bdi dir="ltr">{financeAmount(item.allocatedMinor,item.currency,locale)}</bdi></dd></div>
        </dl>
        {documentActionsCurrent&&item.paymentInstructions&&(staff||item.balanceMinor>0&&item.state!=="cancelled")&&(staff?<details className={css.disclosure}><summary>{locale==="ar"?"بيانات التحويل الحالية":"Aktuelle Überweisungsdaten"}</summary><TransferDetails locale={locale} details={item.paymentInstructions} showTitle={false} guidance={false}/></details>:<TransferDetails locale={locale} details={item.paymentInstructions}/>)}
        {staff&&item.issueInstructions&&<details className={css.disclosure}><summary>{text.issueSnapshot}</summary><TransferDetails locale={locale} details={item.issueInstructions} showTitle={false} guidance={false} copyAllowed={false}/></details>}
        {documentCurrent&&!item.paymentInstructions&&item.balanceMinor>0&&item.state!=="cancelled"&&<p className={css.secondary}>{locale==="ar"?"السداد نقدًا لدى المدرسة":"Barzahlung bei der Schule"}</p>}
        </>}
        {item.receiptIds.length>0&&<ul className={css.recordList}>{[...new Set(item.receiptIds)].map((id,index)=><li key={id}>
          <Link className={css.recordRow} href={`/${locale}/school/more/receipts?receipt=${id}&invoice=${item.id}${suffix}`}><span>{receiptCopy[locale].open} {index+1}</span><span className={css.chevron} aria-hidden="true"/></Link>
        </li>)}</ul>}
        {staff&&canIssue&&item.correction&&<InvoiceCorrection key={item.id} locale={locale} item={item} root={root} suffix={suffix} current={documentCurrent} onTaskChange={setCorrectionTask} refresh={()=>setRevision(n=>n+1)}/>}
        {documentActionsCurrent&&item.canInquire&&<StartConversation locale={locale} label={text.ask} target={{kind:"office",id:"accounts"}}
          context={{kind:"invoice",id:item.id}}/>}
        {staff&&<ConfirmedAt locale={locale} value={item.issuedAt}/>}
      </div>;}}</TimetableRead></AsyncRegion>
    </>:<>
      {staff&&canIssue&&<Link className="primary-button" href={`/${locale}/school/more/issue-invoices${valid.success?"?period="+valid.data:""}`}>{locale==="ar"?"+ إنشاء فاتورة":"+ Rechnung"}</Link>}

      {staff&&<form className={`${css.search} ${css.adminInvoiceSearch}`} onSubmit={e=>{e.preventDefault();setQuery(search.trim());}}>
        <NativeSearchField locale={locale} label={locale==="ar"?"بحث بالطالب أو العائلة أو رقم الفاتورة":"Schüler, Familie oder Rechnungsnummer suchen"} placeholder={locale==="ar"?"طالب، عائلة، فاتورة":"Schüler, Familie, Rechnung"} maxLength={100} value={search} onValueChange={setSearch}
          clear={()=>{setSearch("");setQuery("");}}/>
        <NativeButton type="submit">{text.find}</NativeButton>
      </form>}
      {staff?<div className={css.panel}>
        <div className={`${css.tabs} ${css.adminInvoiceTabs}`} role="group" aria-label={text.status}>{[["",locale==="ar"?"الكل":"Alle"],["open",locale==="ar"?"مستحقة":"Offen"],["paid",text.paid]].map(([key,label])=>
          <button type="button" className="plain-button" aria-pressed={state===key} key={key} onClick={()=>setState(key)}>{label}</button>)}</div>
        <button ref={listFilterTrigger} type="button" className="plain-button" aria-haspopup="dialog" aria-expanded={listFilterOpen} onClick={openListFilters}>
          {locale==="ar"?"تصفية":"Filter"}{valid.data&&<> · <bdi>{financeDate(valid.data,locale,"month")}</bdi></>}{state==="applied"?locale==="ar"?" · تم تخصيص دفعة":" · Mit Zahlungszuordnung":state==="cancelled"||state==="partial"||state==="unpaid"?" · "+text[state]:null}
        </button>
        <NativeOverlay open={listFilterOpen} trigger={listFilterTrigger} onDismiss={()=>setListFilterOpen(false)} dismissOutside restoreFallback
          sheet={{closeLabel:locale==="ar"?"إغلاق":"Schließen",blocked:false}} className={`scope-sheet auth-form ${css.filterSheet}`} aria-labelledby={filterTitle}>
          <div className={css.filterSheetBody}><h2 id={filterTitle}>{locale==="ar"?"تصفية الفواتير":"Rechnungen filtern"}</h2>
            <form className="auth-form" onSubmit={event=>{
              event.preventDefault();if(invalidDraftMonth)return;
              setMonth(draftListMonth);setState(draftListState);setListFilterOpen(false);
            }}>
              <FinanceDateField locale={locale} label={text.period} type="month" value={draftListMonth} onChange={event=>setDraftListMonth(event.target.value)} aria-invalid={invalidDraftMonth}/>
              {invalidDraftMonth&&<p role="alert">{locale==="ar"?"اختار شهر وسنة صحيحين.":"Wähle einen gültigen Monat und ein Jahr."}</p>}
              <label>{text.status}<NativeScopeSelect value={draftListState} onChange={event=>setDraftListState(event.target.value)}>
                <option value="">{text.allStates}</option><option value="open">{locale==="ar"?"غير مدفوعة بالكامل":"Offene Rechnungen"}</option>
                <option value="applied">{locale==="ar"?"تم تخصيص دفعة":"Mit Zahlungszuordnung"}</option>
                {invoiceState.options.map(key=><option value={key} key={key}>{text[key]}</option>)}
              </NativeScopeSelect></label>
              <Link className="plain-button" href={`${root}?view=families&period=${valid.data??period??""}`}>{locale==="ar"?"العائلات":"Familien"}</Link>
              {canIssue&&<Link className="plain-button" href={`/${locale}/school/more/fee-settings#automatic-invoices`}>{locale==="ar"?"الفواتير الشهرية التلقائية":"Automatische Monatsrechnungen"}</Link>}
              <NativeActionGroup><NativeButton onClick={()=>setListFilterOpen(false)}>{locale==="ar"?"إلغاء":"Abbrechen"}</NativeButton>
                <NativeButton type="submit" variant="primary" disabled={invalidDraftMonth}>{locale==="ar"?"عرض":"Anzeigen"}</NativeButton></NativeActionGroup>
            </form>
          </div>
        </NativeOverlay>
      </div>:<ParentFinanceFilters locale={locale} month={valid.data} student={student} status={state} onMonth={value=>setMonth(value??"")} onStudent={setStudent} onStatus={setState}/>}
      <AsyncRegion shape="records">
        {listRows&&!documentListCurrent?<AsyncSurface locale={locale} state={{kind:"error",retry:list.retry}}/>:
         <AcademicPageItems locale={locale} page={list} filteredEmpty={listFiltered} emptyMessage={!staff&&!listFiltered?
           (locale==="ar"?"ستظهر فواتير أطفالك هنا عند إصدارها.":"Hier erscheinen die Rechnungen Ihrer Kinder, sobald sie ausgestellt sind."):undefined}>{(invoices)=><ul className={css.recordList}>
          {invoices.map(item=><li key={item.id}>
            <InvoiceSummaryRow locale={locale} item={item} staff={staff} href={`${root}?invoice=${item.id}${suffix}`} onOpen={event=>recordInvoiceReturn(event,item.id,invoices.length)}/>
            {staff&&canPost&&item.balanceMinor>0&&item.state!=="cancelled"&&<Link className={`plain-button ${css.invoiceQuickAction}`}
              aria-disabled={!invoiceListFresh||undefined} tabIndex={invoiceListFresh?undefined:-1} onClick={event=>{if(!invoiceListFresh){event.preventDefault();return;}recordInvoiceReturn(event,item.id,invoices.length)}} href={invoiceListFresh?`/${locale}/school/more/record-payment?invoice=${item.id}&from=list${suffix}`:"#"}>{receiptCopy[locale].record}</Link>}
          </li>)}
         </ul>}</AcademicPageItems>}
      </AsyncRegion>

    </>}
  </section>;
}

function GuardianInvoiceDocument({locale,item,current}:{locale:Locale;item:InvoiceDetail;current:boolean}){
  const ar=locale==="ar",text=billingCopy[locale],amount=(minor:number)=>financeAmount(minor,item.currency,locale);
  const payable=item.balanceMinor>0&&item.state!=="cancelled";
  return <div className={css.guardianInvoice}>
    <section className={css.guardianInvoiceGroup} data-invoice-section="balance">
      <div className={css.guardianInvoiceBalance}>
        <small>{text.balance}</small>
        <strong><bdi dir="ltr">{amount(item.balanceMinor)}</bdi></strong>
        <p>{text[item.state]} · {ar?"استحقاق":"Fällig"} <bdi>{financeDate(item.dueDate,locale)}</bdi></p>
      </div>
      {current&&<a className={css.guardianPdfRow} href={`/api/v1/finance/invoices/${item.id}/pdf?locale=${locale}`} download>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/></svg>
        <span>{ar?"تحميل الفاتورة PDF":"Rechnung als PDF"}</span><span className={css.chevron} aria-hidden="true"/>
      </a>}
    </section>
    <section data-invoice-section="positions">
      <h2>{text.lineItems}</h2>
      <dl className={css.guardianInvoiceGroup+" "+css.guardianInvoiceValues}>
        {item.lines.map((line,index)=><div key={index}><dt><bdi>{ar?line.titleAr:line.titleDe}</bdi></dt><dd><bdi dir="ltr">{amount(line.amountMinor)}</bdi></dd></div>)}
        <div><dt>{text.total}</dt><dd><strong><bdi dir="ltr">{amount(item.totalMinor)}</bdi></strong></dd></div>
        <div><dt>{text.allocated}</dt><dd><bdi dir="ltr">{amount(item.allocatedMinor)}</bdi></dd></div>
      </dl>
    </section>
    {current&&payable&&item.paymentInstructions&&<section data-invoice-section="transfer">
      <h2>{ar?"بيانات التحويل":"Überweisungsdaten"}</h2>
      <div className={css.guardianInvoiceGroup+" "+css.guardianInvoiceTransfer}><TransferDetails locale={locale} details={item.paymentInstructions} showTitle={false}/></div>
    </section>}
    {current&&payable&&!item.paymentInstructions&&<p className={css.secondary}>{ar?"السداد نقدًا لدى المدرسة":"Barzahlung bei der Schule"}</p>}
    <section data-invoice-section="information">
      <h2>{ar?"معلومات الفاتورة":"Rechnungsinformationen"}</h2>
      <dl className={css.guardianInvoiceGroup+" "+css.guardianInvoiceIdentity}>
        <div><dt>{ar?"الطالب":"Schüler"}</dt><dd><bdi>{item.studentName}</bdi> · <bdi>{item.studentNumber}</bdi></dd></div>
        <div><dt>{ar?"رقم الفاتورة":"Rechnungsnummer"}</dt><dd><bdi>{item.invoiceNumber}</bdi></dd></div>
        <div><dt>{text.payer}</dt><dd><bdi>{item.payerName}</bdi></dd></div>
        <div><dt>{text.period}</dt><dd><bdi>{financeDate(item.period,locale,"month")}</bdi> · {text[item.kind]}</dd></div>
      </dl>
      <ConfirmedAt locale={locale} value={item.issuedAt}/>
    </section>
  </div>;
}

type CorrectionReceipt=ReturnType<typeof invoiceCorrectionResult.parse>;
function invoiceCorrectionMatches(changed:CorrectionReceipt,id:string,revision:number,kind:"cancel"|"reissue"){
  return kind==="cancel"?changed.id===id&&changed.revision===revision+1:changed.id!==id&&changed.revision===1;
}
function InvoiceCorrection({locale,item,root,suffix,current,refresh,onTaskChange}:{locale:Locale;item:InvoiceDetail;root:string;suffix:string;current:boolean;refresh:()=>void;onTaskChange:(active:boolean)=>void}){
  const actor=useAccountScope(),ar=locale==="ar",command=useSchoolCommand(actor.persona),router=useRouter(),lock=useRef(false);
  const gate=useRef<AcademicDraftExitGate|null>(null),invoiceCorrectionHeading=useRef<HTMLHeadingElement>(null);
  const opener=useRef<HTMLButtonElement>(null),errorFocus=useRef<HTMLParagraphElement>(null),feedbackFocus=useRef<HTMLParagraphElement>(null);
  const panelId=useId();
  const [open,setOpen]=useState(false),[baseline,setBaseline]=useState(item.revision);
  const [busyAction,setBusyAction]=useState<"cancel"|"reissue">();
  const [reason,setReason]=useState(""),[error,setError]=useState(""),[attempted,setAttempted]=useState(false);
  const [confirmed,setConfirmed]=useState(""),[waitExit,setWaitExit]=useState(false);
  const scope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,item.id]);
  const latest=useRef({scope,current,revision:item.revision});latest.current={scope,current,revision:item.revision};
  useLayoutEffect(()=>{latest.current={scope,current,revision:item.revision};return()=>{latest.current.current=false;};},[scope,current,item.revision]);
  const correction=item.correction;
  const dirty=reason.trim()!=="";
  const busy=!!busyAction,outdated=item.revision!==baseline;
  const editing=open&&!!(correction?.canCancel||correction?.canReissue||dirty||busy);
  useLayoutEffect(()=>{onTaskChange(editing);return()=>onTaskChange(false);},[editing,onTaskChange]);
  const guarded=useAcademicDraftExit({locale,gate,active:open,dirty,busy,flight:lock,pendingNote:()=>setWaitExit(true)});
  useLayoutEffect(()=>{if(open)invoiceCorrectionHeading.current?.focus({preventScroll:true});},[open]);
  function discardCorrection(close:boolean){
    setReason("");setError("");setAttempted(false);setConfirmed("");setBaseline(item.revision);
    if(close){setOpen(false);requestAnimationFrame(()=>opener.current?.focus({preventScroll:true}));}
    else requestAnimationFrame(()=>invoiceCorrectionHeading.current?.focus({preventScroll:true}));
  }
  function problem(message:string){
    setError(message);requestAnimationFrame(()=>errorFocus.current?.focus({preventScroll:true}));
  }
  async function submit(event:FormEvent<HTMLFormElement>,kind:"cancel"|"reissue"){
    event.preventDefault();
    if(lock.current||!current||outdated&&dirty||!(kind==="cancel"?correction?.canCancel:correction?.canReissue))return;
    setAttempted(true);setError("");setConfirmed("");setWaitExit(false);
    const revision=dirty?baseline:item.revision;
    const input=invoiceCorrectionInput.safeParse(kind==="cancel"?{kind,revision,reason}:{kind,revision});
    if(!input.success){const form=event.currentTarget;requestAnimationFrame(()=>form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());return;}
    lock.current=true;setBusyAction(kind);
    try{
      const changed=await command(`/finance/invoices/${item.id}/corrections`,"POST",input.data,invoiceCorrectionResult);
      if(latest.current.scope!==scope||!latest.current.current||latest.current.revision!==input.data.revision)return;
      if(!invoiceCorrectionMatches(changed,item.id,input.data.revision,kind))throw new Error("invoice correction receipt");
      if(kind==="reissue"){
        const {data:original}=await requestApi(`/finance/invoices/${item.id}`,invoiceDetail,{headers:webHeaders(actor.persona),cache:"no-store"});
        if(latest.current.scope!==scope||!latest.current.current)return;
        if(original.id!==item.id||original.revision!==input.data.revision+1||original.correction?.replacementId!==changed.id)throw new Error("replacement relationship");
        router.push(root+"?invoice="+changed.id+suffix);
      }else{
        setReason("");setAttempted(false);setBaseline(changed.revision);
        setConfirmed(ar?`تم إلغاء الفاتورة ${item.invoiceNumber}. لم يتم رد أي مبلغ.`:`Rechnung ${item.invoiceNumber} storniert. Es wurde kein Geld erstattet.`);
        refresh();
        requestAnimationFrame(()=>feedbackFocus.current?.focus({preventScroll:true}));
      }
    }catch(error){
      if(latest.current.scope!==scope||!latest.current.current)return;
      if(error instanceof ApiResponseError&&error.status===409){problem(ar?"اتغيرت الفاتورة. راجع النسخة الحالية قبل إعادة المحاولة.":"Die Rechnung wurde geändert. Prüfe den aktuellen Stand vor einem weiteren Versuch.");refresh();}
      else problem(timetableError(locale,error));
    }finally{lock.current=false;setBusyAction(undefined);setWaitExit(false);}
  }
  if(!correction)return null;
  const invalidReason=attempted&&!invoiceCorrectionInput.safeParse({kind:"cancel",revision:baseline,reason}).success;
  const effectiveOutdated=outdated&&dirty;
  const editable=current&&!effectiveOutdated&&!busy;
  return <section className={css.panel}>
    <button ref={opener} type="button" className="plain-button" aria-expanded={open} aria-controls={panelId}
      disabled={busy} onClick={event=>{
        if(open){guarded.requestExit(()=>discardCorrection(true),event.currentTarget,true);}
        else {setBaseline(item.revision);setOpen(true);}
      }}>{ar?"تصحيح الفاتورة":"Rechnung korrigieren"}</button>
    {open&&<div id={panelId} className="auth-form">
      {editing&&<ActiveTask/>}
      <h2 tabIndex={-1} ref={invoiceCorrectionHeading}>{ar?"تصحيح الفاتورة":"Rechnung korrigieren"}</h2>
      {outdated&&dirty&&<div className="notice"><p role="alert">{ar?"النسخة الحالية مختلفة. راجعها قبل الحفظ.":"Die aktuelle Revision ist anders. Prüfe sie vor dem Speichern."}</p>
        <NativeButton disabled={!current||busy} onClick={event=>guarded.requestExit(()=>discardCorrection(false),event.currentTarget,true)}>{ar?"تحميل النسخة الحالية":"Aktuelle Revision laden"}</NativeButton>
      </div>}
      {correction.reason&&<p>{ar?"سبب الإلغاء":"Stornogrund"} · <bdi>{correction.reason}</bdi></p>}
      {correction.replacementId&&<Link className="plain-button" href={root+"?invoice="+correction.replacementId+suffix}>{ar?"فتح الفاتورة البديلة":"Ersatzrechnung öffnen"}</Link>}
      {(correction.canCancel||dirty)&&<form className="auth-form" noValidate onSubmit={event=>void submit(event,"cancel")}>
        <p>{ar?"سيتم إلغاء المطالبة بالمبلغ مع الاحتفاظ بالفاتورة الأصلية. لا يتم رد أي مبلغ بهذه العملية.":"Die Forderung wird storniert. Die ursprüngliche Rechnung bleibt erhalten. Es wird kein Geld erstattet."}</p>
        <label>{ar?"سبب الإلغاء":"Stornogrund"}<textarea value={reason} disabled={!editable||!correction.canCancel} dir="auto" maxLength={500}
          aria-invalid={invalidReason} aria-describedby={invalidReason?panelId+"-error":undefined} onChange={event=>{if(!dirty)setBaseline(item.revision);setReason(event.target.value);}}/></label>
        {invalidReason&&<p id={panelId+"-error"} role="alert">{ar?"اكتب سببًا من ٣ إلى ٥٠٠ حرف.":"Gib einen Grund mit 3 bis 500 Zeichen ein."}</p>}
        <NativeButton type="submit" variant="destructive" disabled={!editable||!correction.canCancel} busy={busyAction==="cancel"} busyLabel={ar?"جارٍ الحفظ":"Wird gespeichert"}>{ar?"تأكيد إلغاء الفاتورة":"Rechnung stornieren"}</NativeButton>
      </form>}
      {correction.canReissue&&<form className="auth-form" onSubmit={event=>void submit(event,"reissue")}>
        <p>{ar?"إصدار فاتورة جديدة بنفس البنود والمبلغ والشهر، باستخدام مسؤول السداد المحدد الآن لذلك الشهر.":"Neue Rechnung mit denselben Positionen, demselben Betrag und Monat, aber mit dem aktuell für diesen Monat hinterlegten Zahler."}</p>
        <NativeButton type="submit" variant="primary" disabled={!editable||dirty} busy={busyAction==="reissue"} busyLabel={ar?"جارٍ الحفظ":"Wird gespeichert"}>{ar?"إصدار فاتورة بديلة":"Ersatzrechnung erstellen"}</NativeButton>
      </form>}
      {!correction.canCancel&&!correction.canReissue&&!correction.replacementId&&<p>{ar?"التصحيح غير متاح. راجع السداد أو تسويات الاشتراك أولًا.":"Korrektur nicht möglich. Prüfe zuerst Zahlungen oder Gebührenkorrekturen."}</p>}
      {confirmed&&<p ref={feedbackFocus} tabIndex={-1} role="status">{confirmed}</p>}
      {error&&<p ref={errorFocus} tabIndex={-1} role="alert">{error}</p>}
      {waitExit&&<p role="status">{ar?"انتظر انتهاء تصحيح الفاتورة قبل المغادرة.":"Warte auf den Abschluss der Rechnungskorrektur, bevor du die Seite verlässt."}</p>}
      {guarded.dialog}
    </div>}
  </section>;
}
