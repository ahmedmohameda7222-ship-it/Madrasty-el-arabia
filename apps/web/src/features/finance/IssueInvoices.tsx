"use client";

import { NativeActionGroup, NativeButton, NativeScopeSelect } from "../../ui/NativeControls";
import { ActiveTask } from "../../ui/ScreenMode";
import css from "./FinanceWorkspace.module.css";
import issueCss from "./InvoiceIssue.module.css";
import {historicalInvoicePayer} from "./historical-invoice";
import {FinanceDateField,financeDate} from "./FinanceDateField";
import Link from "next/link";
import {NativeOverlay} from "@/ui/NativeOverlays";
import {useEffect,useLayoutEffect,useRef,useState,type FormEvent} from "react";
import {billingMonth,billingOptions,billingPupil,invoiceBatch,invoicePreview,invoicePreviewInput,payerEdit,payerProfile,schoolDateSchema,type InvoicePreview,type Locale} from "@madrasty/contracts";
import {ApiResponseError,requestApi} from "@/api/client";
import {webHeaders} from "@/api/client-headers";
import {useSchoolCommand} from "@/api/commands";
import {AcademicPageItems,useAcademicPage,useAcademicDraftExit,type AcademicDraftExitGate} from "@/features/academics/shared";
import {TimetableRead,timetableError,useTimetableRead} from "@/features/school/timetable/shared";
import {useAccountScope} from "@/ui/AccountScope";
import {billingCopy,emptyFeeLine,FeeLinesEditor,formatFeeLines} from "./invoice-ui";

const pupils=billingPupil.array();
type Student=ReturnType<typeof billingPupil.parse>;
type Options=ReturnType<typeof billingOptions.parse>;
type Receipt=ReturnType<typeof invoiceBatch.parse>;
type Proposal=ReturnType<typeof invoicePreviewInput.parse>;
type Plan={scope:string;key:string;preview?:InvoicePreview;error?:string};
type InlinePayerStage={dirty:boolean;busy:boolean};
function invoiceIssuePreviewMatches(preview:InvoicePreview,proposal:Proposal,now=Date.now()){
  return preview.revision===1&&preview.period===proposal.period&&preview.kind===proposal.kind&&Date.parse(preview.expiresAt)>now&&
    new Set(preview.rows.map(row=>row.studentId)).size===preview.rows.length&&
    preview.rows.every(row=>(!proposal.studentIds||proposal.studentIds.includes(row.studentId))&&
      (row.outcome!=="ready"||(!!row.currency&&!!row.payerId&&!!row.dueDate&&row.lines.length>0&&
        row.lines.reduce((sum,line)=>sum+BigInt(line.amountMinor),0n)===BigInt(row.totalMinor)&&
        (proposal.kind!=="monthly"||!proposal.historicalPayerId||(row.payerId===proposal.historicalPayerId&&row.dueDate===proposal.dueDate&&
          row.pricingSource==="custom_monthly"&&row.tariffId===null&&!!proposal.customLineItems&&
          row.lines.length===proposal.customLineItems.length&&row.lines.every((line,index)=>{
            const expected=proposal.customLineItems![index];
            return line.titleAr===expected.titleAr&&line.titleDe===expected.titleDe&&line.amountMinor===expected.amountMinor;
          })))))&&
      (row.outcome!=="existing"||!!row.existingId));
}
function invoiceBatchReceiptMatches(result:Receipt,preview:InvoicePreview){
  const readyCount=preview.rows.filter(row=>row.outcome==="ready").length;
  const existing=new Set(preview.rows.filter(row=>row.outcome==="existing").map(row=>row.existingId));
  const skipped=new Map(preview.rows.filter(row=>row.outcome!=="ready"&&row.outcome!=="existing").map(row=>[row.studentId,row.outcome]));
  if(result.issuedIds.length!==readyCount||result.existingIds.length!==existing.size||result.skipped.length!==skipped.size)return false;
  if(new Set([...result.issuedIds,...result.existingIds]).size!==result.issuedIds.length+result.existingIds.length)return false;
  return result.existingIds.every(id=>existing.has(id))&&new Set(result.skipped.map(row=>row.studentId)).size===skipped.size&&
    result.skipped.every(row=>skipped.get(row.studentId)===row.reason);
}
function formatIssueTotal(value:bigint,currency:string,locale:Locale){
  const language=locale==="ar"?"ar-EG":"de-DE";
  const money=new Intl.NumberFormat(language,{style:"currency",currency});
  const digits=money.resolvedOptions().maximumFractionDigits??2,divisor=10n**BigInt(digits);
  const fraction=digits?new Intl.NumberFormat(language,{minimumIntegerDigits:digits,useGrouping:false}).format(value%divisor):"";
  return money.formatToParts(value/divisor).map(part=>part.type==="fraction"?fraction:part.value).join("");
}

export function IssueInvoices({locale,initialStudent,mayConfigureBank,initialPeriod,initialFamily,initialKind}:{locale:Locale;initialStudent?:string;mayConfigureBank:boolean;initialPeriod?:string;initialFamily?:string;initialKind?:"custom_monthly"}){
  const setup=useTimetableRead(initialPeriod?`/finance/billing-options?period=${initialPeriod}`:"/finance/billing-options",billingOptions);
  return <section className={`${css.workspace} ${css.narrowForm} auth-form`}>
    <h1>{locale==="ar"?"إنشاء فاتورة":"Rechnung erstellen"}</h1>
    <TimetableRead locale={locale} result={setup}>{options=><InvoiceIssuer locale={locale} initial={options} preferred={initialStudent} mayConfigureBank={mayConfigureBank} family={initialFamily} initialKind={initialKind}/>}</TimetableRead>
  </section>;
}

function InvoiceIssuer({locale,initial,preferred,mayConfigureBank,family,initialKind}:{locale:Locale;initial:Options;preferred?:string;mayConfigureBank:boolean;family?:string;initialKind?:"custom_monthly"}){
  const ar=locale==="ar",t=billingCopy[locale],actor=useAccountScope(),{persona}=actor,command=useSchoolCommand(persona),root=`/${locale}/school/more`;
  const [scope,setScope]=useState<"student"|"class"|"school">("student");
  const [kind,setKind]=useState<"monthly"|"custom_monthly"|"manual">(initialKind??"monthly");
  const [period,setPeriod]=useState(initial.period),[classId,setClass]=useState(""),[dueDate,setDueDate]=useState("");
  const [picked,setPicked]=useState<Student>(),[studentId,setStudentId]=useState(preferred??""),[query,setQuery]=useState(""),[choosing,setChoosing]=useState(!preferred);
  const [historicalDraft,setHistoricalDraft]=useState<{scope:string;guardian:string;reason:string}>();
  const [lines,setLines]=useState([emptyFeeLine()]),[manualKey,setManualKey]=useState(()=>crypto.randomUUID());
  const [plan,setPlan]=useState<Plan>(),[refresh,setRefresh]=useState(0),[fixing,setFixing]=useState<string>();
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[attempted,setAttempted]=useState(false);
  const [receipt,setReceipt]=useState<Receipt>();
  const locked=useRef(false),escapeFlight=useRef(false),exitGate=useRef<AcademicDraftExitGate|null>(null);
  const settledIssueFocus=useRef<HTMLHeadingElement>(null);
  const [stage,setStage]=useState<InlinePayerStage>({dirty:false,busy:false});
  const [waitingExit,setWaitingExit]=useState(false);
  const actorScope=JSON.stringify([actor.accountId,actor.sessionId,persona]);
  function updateInline(value:InlinePayerStage){escapeFlight.current=locked.current||value.busy;setStage(value);}
  const promptDirty=!!receipt?false:stage.dirty||scope!=="student"||kind!==(initialKind??"monthly")||period!==initial.period||
    studentId!==(preferred??"")||!!classId||!!dueDate||!!historicalDraft?.guardian||!!historicalDraft?.reason||(kind!=="monthly"&&JSON.stringify(lines)!==JSON.stringify([emptyFeeLine()]));
  const exit=useAcademicDraftExit({locale,gate:exitGate,active:!receipt,dirty:promptDirty,busy:busy||stage.busy,flight:escapeFlight,pendingNote:()=>setWaitingExit(true)});
  useLayoutEffect(()=>{if(receipt)settledIssueFocus.current?.focus({preventScroll:true});},[receipt]);
  const invoiceReturn=`${root}/invoices?period=${period}${family?"&family="+family:"&view=all"}`;
  const month=billingMonth.safeParse(period);
  const historical=month.success&&period<initial.schoolMonth;
  const historicalCustom=historical&&kind==="custom_monthly";
  const historicalScope=JSON.stringify([actorScope,studentId,period]);
  const historicalValue=historicalDraft?.scope===historicalScope?historicalDraft:{scope:historicalScope,guardian:"",reason:""};
  const historicalRead=useTimetableRead(historicalCustom&&studentId&&!choosing?`/finance/children/${studentId}/payer`:null,payerProfile,refresh);
  const historicalProfile=historicalRead.value?.data?.studentId===studentId&&!historicalRead.pending&&!historicalRead.value?.error?historicalRead.value.data:undefined;
  const historicalPayer=historicalProfile?historicalInvoicePayer(historicalProfile,period,initial.schoolMonth):undefined;
  const historicalReady=!historicalCustom||!!historicalPayer&&historicalValue.guardian===historicalPayer.id&&historicalValue.reason.trim().length>=3;
  const options=useTimetableRead(month.success&&period!==initial.period?`/finance/billing-options?period=${period}`:null,billingOptions,refresh);
  const current=period===initial.period?initial:options.value?.data?.period===period?options.value.data:undefined;
  const optionsCurrent=!!current&&(period===initial.period||!options.pending&&!options.value?.error);
  const students=useAcademicPage(month.success&&scope==="student"&&choosing?`/finance/pupils?limit=30&period=${period}&missing=false&q=${encodeURIComponent(query.trim())}`:null,pupils,refresh);
  const dateOK=!dueDate||schoolDateSchema.safeParse(dueDate).success;
  const validTarget=scope==="student"?!!studentId:scope==="class"?!!classId&&!!current?.classes.some(item=>item.id===classId):true;
  const dueOK=dateOK&&(kind==="monthly"?!dueDate||dueDate.startsWith(period+"-"):!!dueDate);
  const common={period,dueDate:dueDate||undefined,classId:scope==="class"?classId:undefined};
  const proposed=invoicePreviewInput.safeParse(kind==="monthly"?{...common,kind,studentIds:scope==="student"?[studentId]:undefined}:
    kind==="custom_monthly"?{period,dueDate:dueDate||undefined,kind:"monthly",studentIds:[studentId],customLineItems:formatFeeLines(lines,current?.currency??null),...(historicalCustom?{historicalPayerId:historicalValue.guardian,historicalReason:historicalValue.reason}: {})}:
    {period,dueDate:dueDate||undefined,kind:"manual",studentIds:[studentId],chargeSourceId:manualKey,lineItems:formatFeeLines(lines,current?.currency??null)});
  const key=month.success&&historicalReady&&optionsCurrent&&dueOK&&validTarget&&proposed.success?JSON.stringify(proposed.data):"";
  const latest=useRef({scope:actorScope,key});latest.current={scope:actorScope,key};
  useLayoutEffect(()=>{latest.current={scope:actorScope,key};return()=>{latest.current.scope="";};},[actorScope,key]);
  useEffect(()=>{
    if(!key||!proposed.success||receipt||fixing)return;
    const request=proposed.data;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      void requestApi("/finance/invoice-previews",invoicePreview,{method:"POST",headers:webHeaders(persona),body:key,signal:controller.signal})
        .then(reply=>{
          if(controller.signal.aborted||latest.current.scope!==actorScope||latest.current.key!==key)return;
          if(!invoiceIssuePreviewMatches(reply.data,request))throw new Error("issue preview scope");
          setPlan({scope:actorScope,key,preview:reply.data});
        })
        .catch(problem=>{if(!controller.signal.aborted&&latest.current.scope===actorScope&&latest.current.key===key)setPlan({scope:actorScope,key,error:timetableError(locale,problem)});});
    },250);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[key,actorScope,persona,locale,refresh,receipt,fixing]);
  const preview=plan?.scope===actorScope&&plan.key===key?plan.preview:undefined;
  useEffect(()=>{
    if(!preview||receipt||busy)return;
    const timer=window.setTimeout(()=>setPlan(previous=>previous?.preview?.previewId===preview.previewId?{
      scope:actorScope,key,error:ar?"المراجعة انتهت. احسب الفواتير من جديد.":"Die Vorschau ist abgelaufen. Berechne die Rechnungen erneut."
    }:previous),Math.max(0,Date.parse(preview.expiresAt)-Date.now()+10));
    return()=>window.clearTimeout(timer);
  },[preview,receipt,busy,actorScope,key,ar]);
  const readyRows=preview?.rows.filter(row=>row.outcome==="ready")??[];
  const blockers=preview?.rows.filter(row=>row.outcome!=="ready")??[];
  const outcomeCounts=new Map<string,number>();
  for(const row of preview?.rows??[])outcomeCounts.set(row.outcome,(outcomeCounts.get(row.outcome)??0)+1);
  const payerBlockers=(outcomeCounts.get("payer_missing")??0)+(outcomeCounts.get("payer_inactive")??0);
  const stoppedCount=outcomeCounts.get("stopped")??0,existingCount=outcomeCounts.get("existing")??0;
  const otherBlockers=blockers.length-payerBlockers-stoppedCount-existingCount;
  const totalsByCurrency=new Map<string,bigint>();
  for(const row of readyRows)if(row.currency)totalsByCurrency.set(row.currency,(totalsByCurrency.get(row.currency)??0n)+BigInt(row.totalMinor));
  const missingPayer=!historical&&scope==="student"?blockers.find(row=>row.outcome==="payer_missing"||row.outcome==="payer_inactive"):undefined;
  const title=scope==="student"?(ar?"إنشاء فاتورة":"Rechnung erstellen"):`${readyRows.length} ${ar?"فاتورة إصدار":"Rechnungen erstellen"}`;
  function invalidate(){setError("");setAttempted(false);}
  function reset(){setReceipt(undefined);setStudentId("");setPicked(undefined);setScope("student");setClass("");setChoosing(true);setLines([emptyFeeLine()]);setManualKey(crypto.randomUUID());setHistoricalDraft(undefined);invalidate();setRefresh(n=>n+1);}
  async function issue(event:FormEvent){
    event.preventDefault();setAttempted(true);setError("");
    if(locked.current||fixing||stage.busy)return;
    if(missingPayer){setFixing(missingPayer.studentId);return;}
    if(!key||!preview||!readyRows.length||!proposed.success||!invoiceIssuePreviewMatches(preview,proposed.data))return;
    locked.current=true;escapeFlight.current=true;setWaitingExit(false);setBusy(true);
    try{
      const response=await command("/finance/invoice-batches","POST",{previewId:preview.previewId,revision:preview.revision},invoiceBatch);
      if(latest.current.scope!==actorScope||latest.current.key!==key)return;
      if(!invoiceBatchReceiptMatches(response,preview))throw new Error("issue receipt scope");
      setReceipt(response);
    }catch(problem){
      if(latest.current.scope!==actorScope||latest.current.key!==key)return;
      if(problem instanceof ApiResponseError&&problem.status===409){setPlan(undefined);setRefresh(n=>n+1);setError(ar?"تغيّرت البيانات. راجع العدد الجديد ثم اختر الإصدار مرة أخرى.":"Die Daten haben sich geändert. Prüfe die neue Anzahl und erstelle erneut.");}
      else setError(timetableError(locale,problem));
    }finally{locked.current=false;escapeFlight.current=false;setBusy(false);setWaitingExit(false);}
  }
  if(receipt)return <div className={css.panel} role="status">
    <h2 tabIndex={-1} ref={settledIssueFocus}>{receipt.issuedIds.length?(ar?"تم إصدار الفواتير":"Rechnungen erstellt"):(ar?"لم تصدر فاتورة جديدة":"Keine neue Rechnung erstellt")}</h2>
    <p>{t.issued} · {receipt.issuedIds.length} · {t.existing} {receipt.existingIds.length} · {t.skipped} {receipt.skipped.length}</p>
    {receipt.skipped.map(item=><p key={item.studentId}>{preview?.rows.find(row=>row.studentId===item.studentId)?.studentName??""} · {t[item.reason]}</p>)}
    <Link className="primary-button" href={receipt.issuedIds.length===1?`${root}/invoices?invoice=${receipt.issuedIds[0]}&period=${period}`:`${root}/invoices?period=${period}`}>{receipt.issuedIds.length===1?t.open:t.invoices}</Link>
    <button className="plain-button" onClick={reset}>{ar?"إنشاء فاتورة أخرى":"Weitere Rechnung erstellen"}</button>
    <Link className="plain-button" href={invoiceReturn}>{ar?"تم":"Fertig"}</Link>
  </div>;
  return <div className={`auth-form ${issueCss.workspace}`}>
    {exit.dialog}
    {waitingExit&&<p role="status">{ar?"انتظر اكتمال الحفظ.":"Warte, bis der Vorgang abgeschlossen ist."}</p>}
    <Link className="plain-button" href={invoiceReturn}>{ar?"العودة إلى الفواتير":"Zurück zu Rechnungen"}</Link>
    <form className="auth-form" noValidate onSubmit={issue}>
      <ActiveTask/>
      <fieldset className={`auth-form ${issueCss.fields}`} disabled={busy||!!fixing}>
        <FinanceDateField locale={locale} label={t.period} type="month" value={period} required onChange={e=>{invalidate();setPeriod(e.target.value);setClass("");setDueDate("");}} aria-invalid={attempted&&!month.success}/>
        {historical&&kind==="monthly"&&<p className={issueCss.notice} role="status">{ar?"الرسوم الشهرية العادية تعتمد على البيانات السابقة المسجّلة. إذا كانت ناقصة اختر فاتورة شهرية تاريخية يدوية.":"Regulär werden nur vorhandene historische Daten verwendet. Fehlen diese, wähle die manuelle historische Monatsrechnung."}</p>}
        <label>{ar?"نوع الفاتورة":"Rechnungsart"}<select value={kind} onChange={e=>{invalidate();const next=e.target.value as typeof kind;setKind(next);if(next!=="monthly")setScope("student");}}>
          <option value="monthly">{t.monthly}</option><option value="custom_monthly">{historical?(ar?"فاتورة شهرية تاريخية يدوية":"Historische Monatsrechnung (manuell)"):(ar?"رسوم شهرية بمبلغ مخصص":"Individuelle Monatsgebühr")}</option><option value="manual">{t.manual}</option>
        </select></label>
        {historicalCustom&&<p className={issueCss.notice}>{ar?"سجّل المبلغ الحقيقي وتاريخ الاستحقاق من السجلات السابقة. لن يتم تعديل القيد أو مسؤول السداد أو الرسوم السابقة، ولن يتم تسجيل سداد تلقائي.":"Betrag und Fälligkeit anhand der Originalunterlagen erfassen. Keine Änderung der früheren Einschreibung, Tarife oder Zahler; keine automatische Zahlung."}</p>}
        {kind==="manual"&&<p className={issueCss.notice}>{ar?"تكلفة إضافية موثقة فقط، وليست بديلًا عن اشتراك شهري مفقود.":"Nur belegte Zusatzkosten, kein Ersatz für fehlende Monatsrechnungen."}</p>}
        {kind==="monthly"&&<label>{ar?"لمن؟":"Für wen?"}<select value={scope} onChange={e=>{invalidate();setScope(e.target.value as typeof scope);}}>
          <option value="student">{ar?"طالب":"Ein Schüler"}</option><option value="class">{ar?"فصل":"Eine Klasse"}</option><option value="school">{ar?"المدرسة كلها":"Alle Schüler"}</option>
        </select></label>}
        {scope==="class"&&<label>{t.classes}<select value={classId} onChange={e=>{invalidate();setClass(e.target.value);}} aria-invalid={attempted&&!classId}>
          <option value="">{ar?"اختر الفصل":"Klasse auswählen"}</option>{current?.classes.map(item=><option key={item.id} value={item.id}>{item.code} · {ar?item.nameAr:item.nameDe}</option>)}
        </select></label>}
        {scope==="student"&&<div className={css.panel}>
          {studentId&&!choosing?<><strong><bdi>{picked?.studentName??preview?.rows[0]?.studentName??t.student}</bdi></strong><button className="plain-button" type="button" onClick={()=>setChoosing(true)}>{ar?"تغيير الطالب":"Schüler ändern"}</button></>:<>
            <label>{t.search}<input type="search" value={query} maxLength={100} onChange={e=>setQuery(e.target.value)}/></label>
            <AcademicPageItems locale={locale} page={students}>{choices=><ul className={css.recordList}>{choices.map(item=><li key={item.id}><button className="plain-button" type="button" onClick={()=>{invalidate();setPicked(item);setStudentId(item.id);setChoosing(false);}}><bdi>{item.studentName}</bdi> · <bdi>{item.officialNumber??item.studentNumber}</bdi></button></li>)}</ul>}</AcademicPageItems>
          </>}
        </div>}
        {kind==="monthly"?<details className={css.disclosure}><summary>{ar?"تاريخ الاستحقاق (اختياري)":"Fälligkeit ändern (optional)"}</summary><FinanceDateField locale={locale} label={t.due} type="date" value={dueDate} onChange={e=>{invalidate();setDueDate(e.target.value);}} aria-invalid={attempted&&!dueOK}/></details>:<FinanceDateField locale={locale} label={t.due} type="date" required value={dueDate} onChange={e=>{invalidate();setDueDate(e.target.value);}} aria-invalid={attempted&&!dueOK}/>}
        {historicalCustom&&studentId&&!choosing&&<section className={issueCss.basis}>
          <h2>{ar?"أساس الفاتورة التاريخية":"Historischer Nachweis"}</h2>
          {historicalRead.pending?<p role="status">{ar?"جارٍ التحقق من مسؤول السداد":"Zahler wird geprüft…"}</p>:historicalRead.value?.error?<p role="alert">{timetableError(locale,historicalRead.value.error)} <NativeButton onClick={historicalRead.retry}>{ar?"إعادة المحاولة":"Erneut versuchen"}</NativeButton></p>:historicalPayer?<>
            <label>{ar?"مسؤول السداد المؤكد":"Bestätigter Zahler"}<NativeScopeSelect value={historicalValue.guardian} onChange={event=>{invalidate();setHistoricalDraft({...historicalValue,guardian:event.target.value});}}><option value="">{ar?"اختر صراحة":"Ausdrücklich auswählen"}</option><option value={historicalPayer.id}>{historicalPayer.name}{!historicalPayer.activeAccount?(ar?" · الحساب غير مفعل":" · Konto inaktiv"):""}</option></NativeScopeSelect></label>
            <p className={issueCss.notice}>{ar?"تعيين مسؤول السداد من":"Zahlerzuordnung gültig ab"} · <bdi>{financeDate(historicalPayer.effectiveFrom,locale,"month")}</bdi>{!historicalPayer.historical&&(ar?" · تعيين حالي، دون أثر رجعي":" · aktuelle Zuordnung, keine Rückdatierung")}</p>
          </>:<><p role="alert">{ar?"لا يوجد مسؤول سداد مؤكد بتعيين محفوظ. لا يمكن إصدار فاتورة باسم شخص غير مؤكد.":"Kein bestätigter Zahler mit gespeicherter Zuordnung. Ohne gesicherte Identität keine Ausstellung."}</p><Link className="plain-button" href={`${root}/fee-settings?student=${studentId}`}>{ar?"راجع مسؤول السداد الحالي":"Aktuelle Zahlerzuordnung prüfen"}</Link></>}
          <label>{ar?"مصدر المبلغ / ملاحظة إثبات":"Quelle / Nachweis der Forderung"}<textarea value={historicalValue.reason} maxLength={500} required placeholder={ar?"مثل سجل الاشتراكات للشهر المحدد":"z. B. Beitragsliste für den ausgewählten Monat"} onChange={event=>{invalidate();setHistoricalDraft({...historicalValue,reason:event.target.value});}}/></label>
        </section>}
        {kind!=="monthly"&&<FeeLinesEditor locale={locale} lines={lines} update={next=>{invalidate();setLines(next);}} currency={current?.currency??null} busy={busy}/>}
      </fieldset>
      {period!==initial.period&&!!options.value?.error&&<p role="alert">{timetableError(locale,options.value.error)} <NativeButton onClick={options.retry}>{ar?"إعادة المحاولة":"Erneut versuchen"}</NativeButton></p>}
      {!key&&<p role={attempted?"alert":"status"}>{!month.success?(ar?"اختر شهرًا صحيحًا.":"Wähle einen gültigen Monat."):!validTarget?(scope==="class"?(ar?"اختر الفصل.":"Wähle eine Klasse."):(ar?"اختر الطالب.":"Wähle einen Schüler.")):!dueOK?(ar?"اختر تاريخ استحقاق صحيحًا.":"Wähle ein gültiges Fälligkeitsdatum."):!historicalReady?(ar?"اختر مسؤول السداد المؤكد وأدخل مصدر المبلغ.":"Bestätigten Zahler auswählen und Nachweis angeben."):(ar?"أكمل وصف الرسوم والمبلغ.":"Ergänze Beschreibung und gültigen Betrag.")}</p>}
      {key&&!preview&&!(plan?.key===key&&plan.error)&&<p role="status">{ar?"جاري حساب الفواتير…":"Rechnungen werden berechnet…"}</p>}
      {key&&plan?.key===key&&plan.error&&<div role="alert"><p>{plan.error}</p><button className="plain-button" type="button" onClick={()=>{setPlan(undefined);setRefresh(n=>n+1);}}>{ar?"إعادة المحاولة":"Erneut versuchen"}</button></div>}
      {preview&&<div className={css.panel}>
        <h2>{ar?"ملخص الإصدار":"Zusammenfassung"}</h2>
        <p>{financeDate(period,locale,"month")} · {readyRows.length} {ar?"جاهزة للإصدار":"bereit zur Ausstellung"}</p>
        {scope==="student"&&readyRows[0]?.payerName&&<p>{ar?"مسؤول السداد":"Zahler"} · <bdi>{readyRows[0].payerName}</bdi></p>}
        {historicalCustom&&readyRows.length>0&&<p>{ar?"المصدر":"Nachweis"} · <bdi>{historicalValue.reason}</bdi></p>}
        {[...totalsByCurrency].map(([unit,value])=><strong key={unit} className={css.issueTotal}><bdi dir="ltr">{formatIssueTotal(value,unit,locale)}</bdi></strong>)}
        {scope!=="student"&&<dl data-issue-status-summary className={css.parentSummaryRows}>
          <div><dt>{t.ready}</dt><dd>{readyRows.length}</dd></div>
          <div><dt>{ar?"مسؤول سداد غير جاهز":"Zahler nicht verfügbar"}</dt><dd>{payerBlockers}</dd></div>
          <div><dt>{t.stopped}</dt><dd>{stoppedCount}</dd></div>
          <div><dt>{t.existing}</dt><dd>{existingCount}</dd></div>
          {otherBlockers>0&&<div><dt>{ar?"أسباب أخرى تمنع الإصدار":"Weitere Ausstellungshindernisse"}</dt><dd>{otherBlockers}</dd></div>}
        </dl>}
        {scope!=="student"&&readyRows.length>0&&<details className={css.disclosure}>
          <summary>{ar?"الطلاب الجاهزون للإصدار":"Bereite Schüler"} · {readyRows.length}</summary>
          <ul className={css.recordList}>{readyRows.map(row=><li key={row.studentId} data-issue-student-id={row.studentId} data-issue-outcome="ready">
            <strong><bdi>{row.studentName}</bdi></strong> · <bdi>{row.studentNumber}</bdi>
            <p>{row.currency&&<bdi dir="ltr">{formatIssueTotal(BigInt(row.totalMinor),row.currency,locale)}</bdi>}
              {row.dueDate&&<> · {t.due} <bdi>{financeDate(row.dueDate,locale)}</bdi></>}</p>
          </li>)}</ul>
        </details>}
        {blockers.length>0&&<p>{blockers.length} {ar?"لن تصدر تلقائيًا":"werden nicht ausgestellt"}</p>}
        {!readyRows.length&&!blockers.length&&<p>{ar?"لا يوجد طلاب لهذا الاختيار.":"Keine Schüler für diese Auswahl."}</p>}
      </div>}
      {error&&<p role="alert">{error}</p>}
      <NativeActionGroup className={css.formAction}><NativeButton type="submit" variant="primary" busy={busy} busyLabel={t.busy}
        disabled={!historicalReady||!!fixing||!!key&&(!preview||!readyRows.length&&!missingPayer)}>{missingPayer?(ar?"تحديد مسؤول السداد":"Zahler festlegen"):title}</NativeButton></NativeActionGroup>
    </form>
    {blockers.map(row=><div key={row.studentId} className={css.panel} data-issue-student-id={row.studentId} data-issue-outcome={row.outcome}>
      <strong><bdi>{row.studentName}</bdi></strong><p>{t[row.outcome]}</p>
      {row.existingId&&<Link className="plain-button" href={`${root}/invoices?invoice=${row.existingId}&period=${period}`}>{t.open}</Link>}
      {historical&&(row.outcome==="payer_missing"||row.outcome==="payer_inactive")&&<p className={issueCss.notice}>{ar?"لا يمكن إنشاء مسؤول سداد لشهر سابق من هنا. راجع السجلات السابقة ووثّق مسؤول السداد قبل إعداد الفواتير التاريخية.":"Kein rückwirkender Zahlerwechsel. Historische Zahlerzuordnung anhand der Originalunterlagen klären; erst danach nacherfassen."}</p>}
      {!historical&&(row.outcome==="payer_missing"||row.outcome==="payer_inactive")&&(fixing===row.studentId?<InlinePayerEditor locale={locale} studentId={row.studentId} schoolMonth={initial.schoolMonth} period={period} onStage={updateInline} close={()=>{setFixing(undefined);updateInline({dirty:false,busy:false});}} saved={()=>{setFixing(undefined);updateInline({dirty:false,busy:false});setPlan(undefined);setRefresh(n=>n+1);}}/>:
        missingPayer?null:<button type="button" className="plain-button" disabled={busy||!!fixing} onClick={()=>setFixing(row.studentId)}>{ar?"تحديد مسؤول السداد":"Zahler festlegen"}</button>)}
      {row.outcome==="tariff_missing"&&<p>{historical?(ar?"لا توجد رسوم شهرية مسجّلة لهذا الشهر. راجع التعريفة التاريخية الفعلية؛ لا تستخدم رسوم اليوم تلقائيًا.":"Für diesen Monat ist kein Beitrag hinterlegt. Den damaligen Beitrag belegen; heutige Tarife nicht rückwirkend übernehmen."):(ar?"حدد الاشتراك الشهري في إعدادات الحسابات قبل الإصدار.":"Lege zuerst den Monatsbeitrag in den Buchhaltungseinstellungen fest.")}</p>}
      {row.outcome==="not_enrolled"&&historical&&<p>{ar?"راجع تاريخ القيد الحقيقي في ملف الطالب قبل الإصدار.":"Tatsächlichen Einschreibungszeitraum im Schülerprofil prüfen."}</p>}
      {row.existingId&&<p>{ar?"إذا كانت الفاتورة تحتاج تصحيحًا، افتحها واستخدم إجراءات التصحيح المتاحة.":"Bei einer falschen Rechnung den vorhandenen Beleg öffnen und die zulässige Korrektur nutzen."}</p>}
      {row.outcome==="bank_missing"&&mayConfigureBank&&<p>{ar?"حدد حساب التحصيل في الإعدادات.":"Richte das Zahlungskonto in den Einstellungen ein."}</p>}
    </div>)}
  </div>;
}

function InlinePayerEditor({locale,studentId,schoolMonth,period,close,saved,onStage}:{locale:Locale;studentId:string;schoolMonth:string;period:string;close:()=>void;saved:()=>void;onStage:(stage:InlinePayerStage)=>void}){
  const profile=useTimetableRead(`/finance/children/${studentId}/payer`,payerProfile);
  return <TimetableRead locale={locale} result={profile} showRefresh>{value=>value.studentId===studentId?
    <PayerFields key={studentId} locale={locale} profile={value} schoolMonth={schoolMonth} period={period} close={close} saved={saved}
      current={!profile.pending&&!profile.value?.error} onStage={onStage}/>:<p role="alert">{locale==="ar"?"تعذّر تأكيد الطالب.":"Der ausgewählte Schüler konnte nicht bestätigt werden."}</p>}</TimetableRead>;
}
function PayerFields({locale,profile,schoolMonth,period,close,saved,current,onStage}:{locale:Locale;profile:ReturnType<typeof payerProfile.parse>;schoolMonth:string;period:string;close:()=>void;saved:()=>void;current:boolean;onStage:(stage:InlinePayerStage)=>void}){
  const actor=useAccountScope(),ar=locale==="ar",command=useSchoolCommand(actor.persona);
  const eligible=profile.choices;
  const [baseline]=useState(()=>({guardian:eligible.length===1?eligible[0].id:"",revision:profile.revision}));
  const [guardian,setGuardian]=useState(baseline.guardian),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [discard,setDiscard]=useState(false);
  const lock=useRef(false),trigger=useRef<HTMLElement|null>(null),payerHeading=useRef<HTMLHeadingElement>(null),setter=useRef(onStage);setter.current=onStage;
  const context=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,profile.studentId,period]);
  const local=useRef({context,current});local.current={context,current};
  useLayoutEffect(()=>{local.current={context,current};return()=>{local.current.current=false;};},[context,current]);
  const dirty=guardian!==baseline.guardian,outdated=profile.revision!==baseline.revision;
  useLayoutEffect(()=>{setter.current({dirty,busy});return()=>setter.current({dirty:false,busy:false});},[dirty,busy]);
  useLayoutEffect(()=>{payerHeading.current?.focus({preventScroll:true});},[]);
  const disabled=!current||busy||outdated||period<schoolMonth;
  async function save(e:FormEvent){e.preventDefault();if(lock.current||disabled)return;
    const input=payerEdit.safeParse({guardianId:guardian,effectiveFromMonth:period,revision:baseline.revision});
    if(!input.success||!eligible.some(item=>item.id===guardian)){setError(ar?"اختر ولي أمر مرتبط بالطالب.":"Wähle einen bestätigten Erziehungsberechtigten.");return;}
    lock.current=true;setter.current({dirty,busy:true});setBusy(true);setError("");
    try{
      const receipt=await command(`/finance/children/${profile.studentId}/payer`,"PUT",input.data,payerProfile);
      if(local.current.context!==context||!local.current.current)return;
      if(receipt.studentId!==profile.studentId||receipt.revision!==input.data.revision+1||
        !receipt.designations.some(item=>item.revision===receipt.revision&&item.guardianId===input.data.guardianId&&item.effectiveFromMonth===input.data.effectiveFromMonth))throw new Error("inline payer receipt");
      saved();
    }
    catch(problem){if(local.current.context===context&&local.current.current)setError(timetableError(locale,problem));}
    finally{lock.current=false;setter.current({dirty,busy:false});setBusy(false);}
  }
  return <form className="auth-form" onSubmit={save} noValidate>
    <h3 ref={payerHeading} tabIndex={-1}>{ar?"مسؤول السداد":"Zahler"} · <bdi>{financeDate(period,locale,"month")}</bdi></h3>
    {outdated&&<p role="alert">{ar?"اتغير مسؤول السداد. اقفل التعديل وافتحه من جديد.":"Der Zahler hat sich geändert. Öffne die Bearbeitung erneut."}</p>}
    {period<schoolMonth&&<p role="status">{ar?"لا يمكن تعديل مسؤول السداد لشهر سابق.":"Der Zahler kann nicht rückwirkend geändert werden."}</p>}
    {!eligible.length?<p role="status">{ar?"لا يوجد ولي أمر مرتبط. اربط ولي الأمر من ملف الطالب.":"Kein bestätigter Erziehungsberechtigter. Stelle die Verknüpfung im Schülerprofil her."}</p>:
      <label>{ar?"ولي الأمر":"Elternteil"}<NativeScopeSelect value={guardian} disabled={disabled} dir="auto" onChange={e=>setGuardian(e.target.value)}><option value="">{ar?"اختر":"Auswählen"}</option>{profile.choices.map(item=><option key={item.id} value={item.id} >{item.displayName}{!item.activeAccount?(ar?" · غير مفعل":" · Konto inaktiv"):""}</option>)}</NativeScopeSelect></label>}
    {error&&<p role="alert">{error}</p>}
    <NativeActionGroup>
      {eligible.length>0&&<NativeButton type="submit" variant="primary" disabled={disabled} busy={busy} busyLabel={ar?"جارٍ الحفظ":"Wird gespeichert"}>{ar?"حفظ والعودة للإصدار":"Speichern und weiter"}</NativeButton>}
      <NativeButton disabled={busy} onClick={event=>{if(!dirty){close();return;}trigger.current=event.currentTarget;setDiscard(true);}}>{ar?"إلغاء":"Abbrechen"}</NativeButton>
    </NativeActionGroup>
    <NativeOverlay open={discard} trigger={trigger} onDismiss={()=>setDiscard(false)} role="alertdialog" className="scope-sheet auth-form"
      aria-label={ar?"تجاهل تعديلات مسؤول السداد؟":"Änderungen am Zahler verwerfen?"}>
      <NativeActionGroup>
        <NativeButton autoFocus onClick={()=>setDiscard(false)}>{ar?"متابعة التعديل":"Weiter bearbeiten"}</NativeButton>
        <NativeButton variant="destructive" onClick={close}>{ar?"تجاهل التغييرات":"Änderungen verwerfen"}</NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
  </form>;
}
