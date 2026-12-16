"use client";

import { ActiveTask } from "../../ui/ScreenMode";
import { NativeActionGroup, NativeButton, NativeChoiceRow } from "../../ui/NativeControls";
import css from "./FinanceWorkspace.module.css";
import {FinanceDateField,financeDate} from "./FinanceDateField";
import Link from "next/link";
import {useLayoutEffect,useRef,useState,type FormEvent} from "react";
import {automaticBillingInput,automaticBillingSettings,type Locale} from "@madrasty/contracts";
import {useTimetableRead,TimetableRead,timetableError} from "@/features/school/timetable/shared";
import {useSchoolCommand} from "@/api/commands";
import {useAccountScope} from "@/ui/AccountScope";
import {useAcademicDraftExit,type AcademicDraftExitGate} from "@/features/academics/shared";
type Settings=ReturnType<typeof automaticBillingSettings.parse>;
export function AutomaticBilling({locale,editing,start,finish}:{locale:Locale;editing:boolean;start:(origin:HTMLElement)=>void;finish:()=>void}){
  const ar=locale==="ar",actor=useAccountScope(),[version,refresh]=useState(0);
  const scope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona]);
  const [confirmed,setConfirmed]=useState<{scope:string;receipt:Settings}>();
  const value=useTimetableRead("/finance/automatic-billing",automaticBillingSettings,version);
  const current=!value.pending&&!value.value?.error;
  const recent=confirmed?.scope===scope?confirmed.receipt:undefined;
  return <section className={`${css.panel} auth-form`}>
    {editing&&<ActiveTask/>}
    {!editing&&<h2>{ar?"الفواتير الشهرية التلقائية":"Automatische Monatsrechnungen"}</h2>}
    {!editing&&recent&&<p role="status">{ar?"تم حفظ إصدار الفواتير التلقائي.":"Automatische Rechnungsausstellung gespeichert."}</p>}
    <TimetableRead locale={locale} result={value} showRefresh>{loaded=>{
      const data=recent&&recent.revision>loaded.revision?recent:loaded;
      return editing?<BillingForm key={scope} locale={locale} data={data} current={current} finish={finish}
        onConfirmed={receipt=>{setConfirmed({scope,receipt});refresh(n=>n+1);finish();}}/>
        :<BillingSummary locale={locale} data={data} current={current} start={start}/>;
    }}</TimetableRead>
    {editing&&!value.value?.data&&<NativeButton onClick={finish}>{ar?"رجوع":"Zurück"}</NativeButton>}
  </section>;
}
function BillingSummary({locale,data,current,start}:{locale:Locale;data:Settings;current:boolean;start:(origin:HTMLElement)=>void}){
  const ar=locale==="ar";
  const formatInstant=(value:string)=>{
    try{return new Intl.DateTimeFormat(ar?"ar-EG":"de-DE",{dateStyle:"medium",timeStyle:"short",timeZone:data.timezone}).format(new Date(value));}
    catch{return value;}
  };
  return <>
    <p>{data.enabled?(ar?"الإصدار التلقائي مُفعّل":"Automatische Ausstellung aktiv"):(ar?"الإصدار التلقائي متوقف":"Automatische Ausstellung aus")}</p>
    <p>{ar?"شهر البداية":"Startmonat"}: <bdi>{financeDate(data.startMonth,locale,"month")}</bdi></p>
    <p>{ar?"يوم ووقت الإصدار":"Ausstellungstag und Uhrzeit"}: <bdi>{data.issueDay} · {data.issueTime}</bdi></p>
    <p className={css.secondary}>{ar?"التوقيت المحلي للمدرسة":"Schulzeitzone"}: <bdi>{data.timezone}</bdi></p>
    {data.nextIssueAt&&<p>{ar?"موعد الإصدار التالي المخطط":"Nächste geplante Ausstellung"}: <bdi>{formatInstant(data.nextIssueAt)}</bdi></p>}
    {data.dueDay!==null&&<p>{ar?"موعد السداد":"Zahlungsfrist"}: <bdi>{data.dueDay}</bdi> {ar?"من الشهر":"des Monats"}{data.issueDay>data.dueDay&&(ar?" التالي":" (Folgemonat)")}</p>}
    {data.missingPayers>0&&<p className="notice">{ar?`طلاب بدون مسؤول سداد جاهز: ${data.missingPayers}`:data.missingPayers===1?"Für einen Schüler fehlt ein verfügbarer Zahler.":`Für ${data.missingPayers} Schüler fehlt ein verfügbarer Zahler.`}</p>}
    {data.payerIssues.some(item=>item.reason==="payer_unreachable")&&<p className="notice" role="status">{ar?`طلاب لا يستطيع مسؤول السداد لديهم استقبال الإشعارات حاليًا: ${data.payerIssues.filter(item=>item.reason==="payer_unreachable").length}`:`Schüler mit derzeit nicht erreichbarem Zahler: ${data.payerIssues.filter(item=>item.reason==="payer_unreachable").length}`}</p>}
    {data.payerIssues.length>0&&<details className={css.disclosure}>
      <summary>{ar?"طلاب يحتاجون متابعة":"Handlungsbedarf"} · {data.payerIssues.length}</summary>
      <p className={css.secondary}>{ar?"راجع مسؤول السداد وتفعيل حساب ولي الأمر قبل الاعتماد على الإشعارات.":"Zahler und Kontofreischaltung prüfen, bevor Sie sich auf Benachrichtigungen verlassen."}</p>
      <ul className={css.recordList}>{data.payerIssues.map(item=><li key={item.studentId}><Link className={css.recordRow} href={`/${locale}/school/more/fee-settings?student=${item.studentId}`}><span><strong><bdi>{item.studentName}</bdi></strong><small><bdi>{item.studentNumber}</bdi> · {item.reason==="payer_missing"?(ar?"مسؤول سداد غير جاهز":"Zahler fehlt oder ist nicht verfügbar"):(ar?"الحساب غير جاهز للإشعارات":"Konto nicht für Benachrichtigungen bereit")}</small></span><span className={css.chevron} aria-hidden="true"/></Link></li>)}</ul>
    </details>}
    <NativeButton id="automatic-billing-edit" disabled={!current} onClick={event=>start(event.currentTarget)}>{ar?"تعديل الإصدار التلقائي":"Automatische Ausstellung bearbeiten"}</NativeButton>
  </>;
}
function BillingForm({locale,data,current,finish,onConfirmed}:{locale:Locale;data:Settings;current:boolean;finish:()=>void;onConfirmed:(receipt:Settings)=>void}){
  const ar=locale==="ar",command=useSchoolCommand(useAccountScope().persona);
  const [initial]=useState(data);
  const [enabled,setEnabled]=useState(initial.enabled),[month,setMonth]=useState(initial.startMonth);
  const [day,setDay]=useState(String(initial.issueDay)),[time,setTime]=useState(initial.issueTime);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[pendingExit,setPendingExit]=useState(false);
  const busyLock=useRef(false),gate=useRef<AcademicDraftExitGate|null>(null),focus=useRef<HTMLHeadingElement>(null);
  const live=useRef({current,revision:data.revision});live.current={current,revision:data.revision};
  useLayoutEffect(()=>{live.current={current,revision:data.revision};return()=>{live.current.current=false;};},[current,data.revision]);
  useLayoutEffect(()=>{focus.current?.focus({preventScroll:true});},[]);
  const input=automaticBillingInput.safeParse({enabled,startMonth:month,revision:initial.revision,issueDay:Number(day),issueTime:time});
  const allowedMonth=month===initial.startMonth||month>=data.schoolMonth;
  const dirty=enabled!==initial.enabled||month!==initial.startMonth||day!==String(initial.issueDay)||time!==initial.issueTime;
  const outdated=initial.revision!==data.revision;
  const exit=useAcademicDraftExit({locale,gate,active:true,dirty,busy,flight:busyLock,pendingNote:()=>setPendingExit(true)});
  async function save(event:FormEvent){
    event.preventDefault();
    if(!input.success||!dirty||busyLock.current||!allowedMonth||!current||outdated)return;
    busyLock.current=true;setBusy(true);setError("");setPendingExit(false);
    try{
      const receipt=await command("/finance/automatic-billing","PUT",input.data,automaticBillingSettings);
      if(!live.current.current||live.current.revision!==initial.revision)return;
      // This endpoint returns a fresh read after the command; a newer unrelated revision is not our confirmation.
      if(receipt.revision!==input.data.revision+1||receipt.startMonth!==input.data.startMonth||receipt.enabled!==input.data.enabled||
        receipt.issueTime!==input.data.issueTime||receipt.issueDay!==input.data.issueDay)throw new Error("billing receipt");
      onConfirmed(receipt);
    }catch(problem){if(live.current.current)setError(timetableError(locale,problem));}
    finally{busyLock.current=false;setBusy(false);setPendingExit(false);}
  }
  const badMonth=!allowedMonth||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||month.startsWith("0000");
  const badDay=!Number.isInteger(Number(day))||Number(day)<1||Number(day)>31;
  const badTime=!/^([01]\d|2[0-3]):[0-5]\d$/.test(time);
  return <>
    <h1 ref={focus} tabIndex={-1}>{ar?"تعديل إصدار الفواتير التلقائي":"Automatische Rechnungsausstellung bearbeiten"}</h1>
    {exit.dialog}
    {outdated&&<p role="alert">{ar?"اتغيرت الإعدادات. ارجع وافتحها تاني قبل الحفظ.":"Die Einstellungen haben sich geändert. Öffne sie vor dem Speichern erneut."}</p>}
    {pendingExit&&<p role="status">{ar?"انتظر انتهاء الحفظ.":"Warte, bis gespeichert wurde."}</p>}
    {error&&<p role="alert">{error}</p>}
    <form className="auth-form" onSubmit={save}>
      <p className={css.secondary}>{ar?"فاتورة شهرية للطلاب النشطين فقط.":"Monatsrechnung nur für aktive Schüler."}</p>
      <fieldset disabled={busy||!current||outdated} className={css.scheduleFields}>
        <legend>{ar?"جدول الإصدار":"Ausstellungsplan"}</legend>
        <NativeChoiceRow kind="switch" checked={enabled} onChange={event=>setEnabled(event.target.checked)}>{ar?"إصدار تلقائي":"Automatisch ausstellen"}</NativeChoiceRow>
        <FinanceDateField locale={locale} label={ar?"شهر البداية":"Startmonat"} type="month" min={initial.startMonth<data.schoolMonth?initial.startMonth:data.schoolMonth} value={month} onChange={e=>setMonth(e.target.value)} required aria-invalid={badMonth}/>
        {badMonth&&<p role="alert">{ar?"اختر شهر بداية صالحًا.":"Wähle einen gültigen Startmonat."}</p>}
        <label>{ar?"يوم إصدار الفاتورة":"Ausstellungstag"}<input dir="ltr" type="number" min={1} max={31} step={1} required value={day} aria-invalid={badDay} onChange={e=>setDay(e.target.value)}/></label>
        {badDay&&<p role="alert">{ar?"اختر يومًا من ١ إلى ٣١.":"Gib einen Tag zwischen 1 und 31 ein."}</p>}
        <label>{ar?"وقت الإصدار":"Uhrzeit"}<input dir="ltr" type="time" required value={time} aria-invalid={badTime} onChange={e=>setTime(e.target.value)}/></label>
        {badTime&&<p role="alert">{ar?"اختر وقت إصدار صالحًا.":"Wähle eine gültige Uhrzeit."}</p>}
      </fieldset>
      <p className={css.secondary}>{ar?"التوقيت المحلي للمدرسة":"Schulzeitzone"}: <bdi>{data.timezone}</bdi></p>
      {enabled&&month<=data.schoolMonth&&<p className="notice">{ar?"إذا كان موعد الشهر الحالي قد مر، فقد تصدر الفواتير المؤهلة فورًا بعد الحفظ.":"Liegt der Ausstellungszeitpunkt dieses Monats bereits zurück, können berechtigte Rechnungen nach dem Speichern sofort ausgestellt werden."}</p>}
      {data.dueDay!==null&&<p>{ar?"موعد السداد":"Zahlungsfrist"}: <bdi>{data.dueDay}</bdi> {ar?"من الشهر":"des Monats"}{Number(day)>data.dueDay&&(ar?" التالي":" (Folgemonat)")}</p>}
      <NativeActionGroup>
        <NativeButton disabled={busy} onClick={event=>exit.requestExit(finish,event.currentTarget,true)}>{ar?"رجوع":"Zurück"}</NativeButton>
        <NativeButton type="submit" variant="primary" busy={busy} busyLabel={ar?"جارٍ الحفظ":"Wird gespeichert"} disabled={!input.success||!allowedMonth||!dirty||!current||outdated}>{ar?"حفظ":"Speichern"}</NativeButton>
      </NativeActionGroup>
    </form>
  </>;
}
