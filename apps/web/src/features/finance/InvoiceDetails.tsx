"use client";

import { ActiveTask } from "../../ui/ScreenMode";
import { NativeActionGroup, NativeButton } from "../../ui/NativeControls";
import { NativeOverlay } from "@/ui/NativeOverlays";
import { AsyncRegion } from "@/ui/AsyncSurface";
import css from "./FinanceWorkspace.module.css";
import {FinanceDateField,financeDate} from "./FinanceDateField";
import {ParentFinanceTabs} from "./FinanceNavigation";
import {ParentFinanceFilters} from "./ParentFinanceFilters";
import {useSearchParams} from "next/navigation";

import Link from "next/link";
import {useEffect,useLayoutEffect,useRef,useState,type FormEvent,type RefObject} from "react";
import {useRouter} from "next/navigation";
import {useSchoolCommand} from "@/api/commands";
import {useAccountScope} from "@/ui/AccountScope";
import {ApiResponseError} from "@/api/client";
import {billingMonth,invoiceDetail,invoiceState,invoiceSummary,invoiceCorrectionInput,invoiceCorrectionResult,type InvoiceDetail,type Locale} from "@madrasty/contracts";
import {AcademicPageItems,useAcademicPage} from "@/features/academics/shared";
import {StartConversation} from "@/features/comms/StartConversation";
import {TimetableRead,timetableError,useTimetableRead} from "@/features/school/timetable/shared";
import {ConfirmedAt} from "@/ui/RecordValues";
import {billingCopy,FeeLines,financeAmount,InvoiceSummaryRow} from "./invoice-ui";
import {TransferDetails} from "./TransferDetails";
import {receiptCopy} from "./receipt-ui";

const rows=invoiceSummary.array();
type InvoiceCorrectionExit=RefObject<((anchor:HTMLAnchorElement)=>void)|null>;
export function InvoiceDetails({locale,invoice,student:initialStudent,period,canPost,canIssue=false,staff=true,initialState,initialQuery="",family}:{locale:Locale;staff?:boolean;invoice?:string;student?:string;period?:string;canPost:boolean;canIssue?:boolean;initialState?:string;initialQuery?:string;family?:string}){
  const text=billingCopy[locale],root=`/${locale}/school/more/invoices`;
  const [month,setMonth]=useState(period??""),[state,setState]=useState<string>(initialState==="open"||invoiceState.safeParse(initialState).success?initialState??"":""),[query,setQuery]=useState(initialQuery.slice(0,100)),[search,setSearch]=useState(initialQuery.slice(0,100));
  const [student,setStudent]=useState(initialStudent);
  const valid=billingMonth.safeParse(month),filter=invoiceState.safeParse(state);
  const route=useSearchParams();
  const params=new URLSearchParams();
  if(staff&&family)params.set("family",family);
  if(staff&&route.get("view")==="all")params.set("view","all");
  const returnChild=route.get("returnChild");if(returnChild)params.set("returnChild",returnChild);
  if(route.get("returnFamily")==="1")params.set("returnFamily","1");
  if(invoice&&route.get("returnFinanceOverview")==="1")params.set("returnFinanceOverview","1");
  if(valid.success)params.set("period",valid.data);
  if(state==="open"||filter.success)params.set("state",state);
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
    if(next!==window.location.pathname+window.location.search)window.history.replaceState(null,"",next);
  },[context,invoice]);

  const [revision,setRevision]=useState(0);
  const correctionExit=useRef<((anchor:HTMLAnchorElement)=>void)|null>(null);
  const details=useTimetableRead(invoice?`/finance/invoices/${invoice}`:null,invoiceDetail,revision);
  const list=useAcademicPage(invoice?null:`/finance/invoices?limit=25${valid.success?"&period="+valid.data:""}${student?"&studentId="+student:""}${staff&&family?"&familyId="+family:""}${state==="open"?"&state=open":filter.success?"&state="+filter.data:""}${query?"&q="+encodeURIComponent(query):""}`,rows,0);
  return <section className={`${css.workspace}${invoice?` ${css.invoiceDocumentWorkspace}`:""} auth-form`} data-finance-audience={staff ? undefined : "guardian"}>
    <h1>{!staff?(invoice?(locale==="ar"?"تفاصيل الفاتورة":"Rechnungsdetails"):(locale==="ar"?"الرسوم والمدفوعات":"Finanzen")):text.invoices}</h1>
    {!staff&&!invoice&&<ParentFinanceTabs locale={locale} section="invoices" student={student} period={valid.data}/>}
    {invoice?<>{staff&&<Link className="plain-button" href={listHref} onClick={event=>{
      if(!correctionExit.current||event.defaultPrevented||event.button!==0||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
      event.preventDefault();
      correctionExit.current(event.currentTarget);
    }}>{text.back}</Link>}
      <AsyncRegion shape="detail"><TimetableRead locale={locale} result={details}>{(item)=><div className={css.invoiceDetail}>
        {!staff?<GuardianInvoiceDocument locale={locale} item={item}/>:<>
        <p className={css.secondary}>{item.pricingSource==="custom_monthly"?(locale==="ar"?"رسوم شهرية بمبلغ مخصص":"Individuelle Monatsgebühr"):text[item.kind]} · <bdi>{financeDate(item.period,locale,"month")}</bdi></p>
        <div className={css.invoiceBalance}>
          <small>{text.balance}</small>
          <strong><bdi dir="ltr">{financeAmount(item.balanceMinor,item.currency,locale)}</bdi></strong>
          <span className={css.statePill} data-state={item.state}>{text[item.state]}</span>
          <small>{text.due} · <bdi>{financeDate(item.dueDate,locale)}</bdi></small>
        </div>
        <div className={css.invoiceActions}>
          {canPost&&item.balanceMinor>0&&item.state!=="cancelled"&&<Link className="primary-button" href={`/${locale}/school/more/record-payment?invoice=${item.id}${suffix}`}>{receiptCopy[locale].record}</Link>}
          <a className="plain-button" href={`/api/v1/finance/invoices/${item.id}/pdf?locale=${locale}`} download>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/></svg>
            {locale==="ar"?"تحميل الفاتورة PDF":"Rechnung als PDF"}</a>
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
        {item.paymentInstructions&&(staff||item.balanceMinor>0&&item.state!=="cancelled")&&(staff?<details className={css.disclosure}><summary>{locale==="ar"?"بيانات التحويل الحالية":"Aktuelle Überweisungsdaten"}</summary><TransferDetails locale={locale} details={item.paymentInstructions} showTitle={false} guidance={false}/></details>:<TransferDetails locale={locale} details={item.paymentInstructions}/>)}
        {staff&&item.issueInstructions&&<details className={css.disclosure}><summary>{text.issueSnapshot}</summary><TransferDetails locale={locale} details={item.issueInstructions} showTitle={false} guidance={false}/></details>}
        {!item.paymentInstructions&&item.balanceMinor>0&&item.state!=="cancelled"&&<p className={css.secondary}>{locale==="ar"?"السداد نقدًا لدى المدرسة":"Barzahlung bei der Schule"}</p>}
        </>}
        {item.receiptIds.length>0&&<ul className={css.recordList}>{item.receiptIds.map((id,index)=><li key={id}>
          <Link className={css.recordRow} href={`/${locale}/school/more/receipts?receipt=${id}&invoice=${item.id}${suffix}`}><span>{receiptCopy[locale].open} {index+1}</span><span className={css.chevron} aria-hidden="true"/></Link>
        </li>)}</ul>}
        {staff&&canIssue&&item.correction&&<InvoiceCorrection key={item.id+":"+item.revision} locale={locale} item={item} root={root} suffix={suffix} exit={correctionExit} refresh={()=>setRevision(n=>n+1)}/>}
        {item.canInquire&&<StartConversation locale={locale} label={text.ask} target={{kind:"office",id:"accounts"}}
          context={{kind:"invoice",id:item.id}}/>}
        {staff&&<ConfirmedAt locale={locale} value={item.issuedAt}/>}
      </div>}</TimetableRead></AsyncRegion>
    </>:<>
      {canIssue&&<Link className="primary-button" href={`/${locale}/school/more/issue-invoices${valid.success?"?period="+valid.data:""}`}>{locale==="ar"?"+ إنشاء فاتورة":"+ Rechnung erstellen"}</Link>}
      {canIssue&&<Link className="plain-button" href={`/${locale}/school/more/fee-settings#automatic-invoices`}>{locale==="ar"?"الفواتير الشهرية التلقائية":"Automatische Monatsrechnungen"}</Link>}
      {staff&&<form className={css.search} onSubmit={e=>{e.preventDefault();setQuery(search.trim());}}>
        <label><span className={css.searchLabel}>{text.search}</span><input type="search" value={search} maxLength={100} onChange={e=>setSearch(e.target.value)}/></label>
        <button className="plain-button" type="submit">{text.find}</button>
      </form>}
      {staff?<div className={css.panel}><div className={css.tabs} aria-label={text.status}>{[["",locale==="ar"?"الكل":"Alle"],["open",locale==="ar"?"مستحقة":"Offen"],["paid",text.paid],["cancelled",text.cancelled]].map(([key,label])=><button type="button" className="plain-button" aria-pressed={state===key} key={key} onClick={()=>setState(key)}>{label}</button>)}</div><details className={css.disclosure} open={initialState==="open"?true:undefined}><summary>{locale==="ar"?"تصفية":"Filter"}</summary><div className="header-actions">
        <FinanceDateField locale={locale} label={text.period} type="month" value={month} onChange={(event)=>setMonth(event.target.value)}/>
        <label>{text.status}<select value={state} onChange={(event)=>setState(event.target.value)}>
          <option value="">{text.allStates}</option><option value="open">{locale==="ar"?"غير مدفوعة بالكامل":"Offene Rechnungen"}</option>{invoiceState.options.map((key)=><option value={key} key={key}>{text[key]}</option>)}
        </select></label>
      </div></details></div>:<ParentFinanceFilters locale={locale} month={valid.data} student={student} status={state} onMonth={value=>setMonth(value??"")} onStudent={setStudent} onStatus={setState}/>}
      <AsyncRegion shape="records"><AcademicPageItems locale={locale} page={list} emptyMessage={locale==="ar"?(staff?"لا توجد فواتير تطابق الاختيار.":"لا توجد فواتير لأطفالك في الفترة المختارة. ستظهر هنا عند إصدارها."):(staff?"Keine Rechnungen für diese Auswahl.":"Hier erscheinen die Rechnungen Ihrer Kinder, sobald sie ausgestellt sind.")}>{(invoices)=><ul className={css.recordList}>
        {invoices.map((item)=><li key={item.id}>
          <InvoiceSummaryRow locale={locale} item={item} staff={staff} href={`${root}?invoice=${item.id}${suffix}`}/>
          {canPost&&item.balanceMinor>0&&item.state!=="cancelled"&&<Link className={`plain-button ${css.invoiceQuickAction}`} href={`/${locale}/school/more/record-payment?invoice=${item.id}&from=list${suffix}`}>{receiptCopy[locale].record}</Link>}
        </li>)}
      </ul>}</AcademicPageItems></AsyncRegion>
    </>}
  </section>;
}

function GuardianInvoiceDocument({locale,item}:{locale:Locale;item:InvoiceDetail}){
  const ar=locale==="ar",text=billingCopy[locale],amount=(minor:number)=>financeAmount(minor,item.currency,locale);
  const payable=item.balanceMinor>0&&item.state!=="cancelled";
  return <div className={css.guardianInvoice}>
    <section className={css.guardianInvoiceGroup} data-invoice-section="balance">
      <div className={css.guardianInvoiceBalance}>
        <small>{text.balance}</small>
        <strong><bdi dir="ltr">{amount(item.balanceMinor)}</bdi></strong>
        <p>{text[item.state]} · {ar?"استحقاق":"Fällig"} <bdi>{financeDate(item.dueDate,locale)}</bdi></p>
      </div>
      <a className={css.guardianPdfRow} href={`/api/v1/finance/invoices/${item.id}/pdf?locale=${locale}`} download>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/></svg>
        <span>{ar?"تحميل الفاتورة PDF":"Rechnung als PDF"}</span><span className={css.chevron} aria-hidden="true"/>
      </a>
    </section>
    <section data-invoice-section="positions">
      <h2>{text.lineItems}</h2>
      <dl className={css.guardianInvoiceGroup+" "+css.guardianInvoiceValues}>
        {item.lines.map((line,index)=><div key={index}><dt><bdi>{ar?line.titleAr:line.titleDe}</bdi></dt><dd><bdi dir="ltr">{amount(line.amountMinor)}</bdi></dd></div>)}
        <div><dt>{text.total}</dt><dd><strong><bdi dir="ltr">{amount(item.totalMinor)}</bdi></strong></dd></div>
        <div><dt>{text.allocated}</dt><dd><bdi dir="ltr">{amount(item.allocatedMinor)}</bdi></dd></div>
      </dl>
    </section>
    {payable&&item.paymentInstructions&&<section data-invoice-section="transfer">
      <h2>{ar?"بيانات التحويل":"Überweisungsdaten"}</h2>
      <div className={css.guardianInvoiceGroup+" "+css.guardianInvoiceTransfer}><TransferDetails locale={locale} details={item.paymentInstructions} showTitle={false}/></div>
    </section>}
    {payable&&!item.paymentInstructions&&<p className={css.secondary}>{ar?"السداد نقدًا لدى المدرسة":"Barzahlung bei der Schule"}</p>}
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

function InvoiceCorrection({locale,item,root,suffix,exit,refresh}:{locale:Locale;item:InvoiceDetail;root:string;suffix:string;exit:InvoiceCorrectionExit;refresh:()=>void}){
  const ar=locale==="ar",command=useSchoolCommand(useAccountScope().persona),router=useRouter(),lock=useRef(false);
  const [open,setOpen]=useState(false);
  const [busyAction,setBusyAction]=useState<"cancel"|"reissue">();
  const [reason,setReason]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[attempted,setAttempted]=useState(false);
  const correction=item.correction;
  const [discardHref,setDiscardHref]=useState<string>();
  const [waitExit,setWaitExit]=useState(false);
  const exitTrigger=useRef<HTMLAnchorElement|null>(null);
  const dirty=!!correction?.canCancel&&reason!=="";
  const confirmText=ar?"تجاهل التعديلات غير المحفوظة؟":"Nicht gespeicherte Änderungen verwerfen?";
  useLayoutEffect(()=>{
    if(!dirty&&!busy)return;
    const intercept=(anchor:HTMLAnchorElement)=>{
      if(lock.current){setWaitExit(true);return;}
      if(!dirty)return;
      exitTrigger.current=anchor;
      setDiscardHref(anchor.pathname+anchor.search+anchor.hash);
    };
    exit.current=intercept;
    return ()=>{if(exit.current===intercept)exit.current=null;};
  },[dirty,busy,exit]);
  function discard(){
    if(!discardHref||lock.current)return;
    setReason("");setError("");setAttempted(false);
    setDiscardHref(undefined);
    router.push(discardHref);
  }
  if(!correction)return null;
  async function submit(event:FormEvent,kind:"cancel"|"reissue"){
    event.preventDefault();setAttempted(true);setError("");setWaitExit(false);
    if(lock.current)return;
    const input=invoiceCorrectionInput.safeParse(kind==="cancel"?{kind,revision:item.revision,reason}:{kind,revision:item.revision});
    if(!input.success)return;
    lock.current=true;setBusyAction(kind);setBusy(true);
    try{
      const changed=await command(`/finance/invoices/${item.id}/corrections`,"POST",input.data,invoiceCorrectionResult);
      if(kind==="reissue")router.push(root+"?invoice="+changed.id+suffix);
      else refresh();
    }catch(problem){
      if(problem instanceof ApiResponseError&&problem.status===409)setError(ar?"تغيّرت الفاتورة. حدّث الصفحة قبل إعادة المحاولة.":"Die Rechnung wurde geändert. Bitte aktualisieren.");
      else setError(timetableError(locale,problem));
    }finally{lock.current=false;setBusyAction(undefined);setBusy(false);setWaitExit(false);}
  }
  return <><details className={css.disclosure} onToggle={event=>setOpen(event.currentTarget.open)}>
    {open&&(correction.canCancel||correction.canReissue)&&<ActiveTask/>}
    <summary>{ar?"تصحيح الفاتورة":"Rechnung korrigieren"}</summary>
    {correction.reason&&<p>{ar?"سبب الإلغاء":"Stornogrund"} · <bdi>{correction.reason}</bdi></p>}
    {correction.replacementId&&<Link className="plain-button" href={root+"?invoice="+correction.replacementId+suffix}>{ar?"فتح الفاتورة البديلة":"Ersatzrechnung öffnen"}</Link>}
    {correction.canCancel&&<form className="auth-form" noValidate onSubmit={event=>void submit(event,"cancel")}>
      <p>{ar?"سيتم إلغاء المطالبة بالمبلغ مع الاحتفاظ بالفاتورة الأصلية. لا يتم رد أي مبلغ بهذه العملية.":"Die Forderung wird storniert. Die ursprüngliche Rechnung bleibt erhalten. Es wird kein Geld erstattet."}</p>
      <label>{ar?"سبب الإلغاء":"Stornogrund"}<textarea value={reason} disabled={busy} maxLength={500} aria-invalid={attempted&&reason.trim().length<3} onChange={event=>setReason(event.target.value)}/></label>
      {attempted&&reason.trim().length<3&&<p role="alert">{ar?"اكتب سببًا من ٣ حروف على الأقل.":"Gib einen Grund mit mindestens 3 Zeichen ein."}</p>}
      <NativeButton type="submit" variant="destructive" disabled={busy} busy={busyAction==="cancel"} busyLabel={ar?"جارٍ الحفظ":"Wird gespeichert"}>{ar?"تأكيد إلغاء الفاتورة":"Rechnung stornieren"}</NativeButton>
    </form>}
    {correction.canReissue&&<form className="auth-form" onSubmit={event=>void submit(event,"reissue")}>
      <p>{ar?"إصدار فاتورة جديدة بنفس البنود والمبلغ والشهر، باستخدام مسؤول السداد المحدد الآن لذلك الشهر.":"Neue Rechnung mit denselben Positionen, demselben Betrag und Monat, aber mit dem aktuell für diesen Monat hinterlegten Zahler."}</p>
      <NativeButton type="submit" variant="primary" disabled={busy} busy={busyAction==="reissue"} busyLabel={ar?"جارٍ الحفظ":"Wird gespeichert"}>{ar?"إصدار فاتورة بديلة":"Ersatzrechnung erstellen"}</NativeButton>
    </form>}
    {!correction.canCancel&&!correction.canReissue&&!correction.replacementId&&<p>{ar?"التصحيح غير متاح. راجع السداد أو تسويات الاشتراك أولًا.":"Korrektur nicht möglich. Prüfe zuerst Zahlungen oder Gebührenkorrekturen."}</p>}
    {error&&<p role="alert">{error}</p>}
  </details>
  {waitExit&&<p role="status">{ar?"انتظر انتهاء تصحيح الفاتورة قبل المغادرة.":"Warte auf den Abschluss der Rechnungskorrektur, bevor du die Seite verlässt."}</p>}
  <NativeOverlay open={!!discardHref} trigger={exitTrigger} className="scope-sheet" aria-label={confirmText} onDismiss={()=>setDiscardHref(undefined)}>
    <h2>{confirmText}</h2>
    <NativeActionGroup>
      <NativeButton autoFocus onClick={()=>setDiscardHref(undefined)}>{ar?"إلغاء":"Abbrechen"}</NativeButton>
      <NativeButton variant="destructive" onClick={discard}>{ar?"تجاهل التعديلات":"Änderungen verwerfen"}</NativeButton>
    </NativeActionGroup>
  </NativeOverlay></>;
}
