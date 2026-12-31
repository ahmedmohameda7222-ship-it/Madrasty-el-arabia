"use client";

import { NativeActionGroup, NativeButton, NativeScopeSelect } from "../../ui/NativeControls";
import { ActiveTask, useScreenMode } from "../../ui/ScreenMode";
import css from "./FinanceWorkspace.module.css";
import {FinanceDateField,financeDate} from "./FinanceDateField";
import {AutomaticBilling} from "./AutomaticBilling";

import {useLayoutEffect,useId,useRef,useState,type FormEvent,type RefObject} from "react";
import Link from "next/link";
import {
  billingOptions,billingPupil,feeTariff,feeTariffInput,payerEdit,payerProfile,type Locale,
} from "@madrasty/contracts";
import {useSchoolCommand} from "@/api/commands";
import {AcademicPageItems,useAcademicPage,useAcademicDraftExit,type AcademicDraftExitGate} from "@/features/academics/shared";
import {TimetableRead,timetableError,useTimetableRead} from "@/features/school/timetable/shared";
import {useAccountScope} from "@/ui/AccountScope";
import {billingCopy,FeeLines,inputAmountMinor} from "./invoice-ui";

const tariffs=feeTariff.array(),pupils=billingPupil.array();
type Billing=ReturnType<typeof billingOptions.parse>;

export function FeeSettingsHeading({locale,bank}:{locale:Locale;bank:boolean}){
  const mode=useScreenMode();
  if(mode==="task")return null;
  return <><h1>{locale==="ar"?"إعدادات الحسابات":"Buchhaltung – Einstellungen"}</h1>
    {bank&&<Link className="plain-button" href={`/${locale}/school/more/bank`}>{locale==="ar"?"حساب التحصيل":"Zahlungskonto"}</Link>}</>;
}
export function FeeSettings({locale,student}:{locale:Locale;student?:string}){
  const options=useTimetableRead("/finance/billing-options",billingOptions);
  return <div className={css.workspace}><section className={`${css.panel} auth-form`}>
    <TimetableRead locale={locale} result={options} showRefresh>{(context)=><SettingsForm locale={locale} options={context} student={student} current={!options.pending&&!options.value?.error}/>}</TimetableRead>
  </section></div>;
}
function SettingsForm({locale,options,student,current}:{locale:Locale;options:Billing;student?:string;current:boolean}){
  const text=billingCopy[locale],{persona}=useAccountScope(),command=useSchoolCommand(persona);
  const [tab,setTab]=useState<"tariffs"|"payer">(student?"payer":"tariffs");
  const [month,setMonth]=useState(options.schoolMonth),[day,setDay]=useState(String(options.dueDay??1));
  const [amount,setAmount]=useState(""),[revision,setRevision]=useState(0);
  const [feeEditor,setFeeEditor]=useState<"tariff"|"billing"|null>(null);
  const ids=useId(),tariffHeading=useRef<HTMLHeadingElement>(null),feeBrowse=useRef<HTMLElement|null>(null);
  const tariffGate=useRef<AcademicDraftExitGate|null>(null);
  const starting=useRef({month,day,amount});
  const actor=useAccountScope();
  const tariffScope=JSON.stringify([actor.accountId,actor.sessionId,persona,options.schoolMonth,options.currency]);
  const live=useRef({scope:tariffScope,current});live.current={scope:tariffScope,current};
  useLayoutEffect(()=>{live.current={scope:tariffScope,current};return()=>{live.current.current=false;};},[tariffScope,current]);
  const [selected,setSelected]=useState(student),[attempted,setAttempted]=useState(false);
  const lock=useRef(false);
  const [term,setTerm]=useState(""),[query,setQuery]=useState("");
  const [pending,setPending]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState("");
  const [exitBusy,setExitBusy]=useState(false);
  const payerGate=useRef<AcademicDraftExitGate|null>(null);
  const payerPickerOrigin=useRef<string|null>(null),payerSearch=useRef<HTMLInputElement>(null);
  const payerFallback=useRef<HTMLHeadingElement>(null);
  const payerTask=tab==="payer"&&!!selected;
  const [payerPending,setPayerPending]=useState(false);
  const [payerReceipt,setPayerReceipt]=useState<PayerReceipt>();
  function focusPayerPicker(){
    setSelected(undefined);setPayerReceipt(undefined);
    requestAnimationFrame(()=>{
      const origin=payerPickerOrigin.current;
      const node=origin?document.getElementById(origin):null;
      (node??payerSearch.current)?.focus({preventScroll:true});
    });
  }
  const tariffDirty=feeEditor==="tariff"&&(month!==starting.current.month||day!==starting.current.day||amount!==starting.current.amount);
  const tariffExit=useAcademicDraftExit({locale,gate:tariffGate,active:feeEditor==="tariff",dirty:tariffDirty,busy:pending,flight:lock,pendingNote:()=>setExitBusy(true)});
  function focusFeeBrowse(){
    setFeeEditor(null);setExitBusy(false);
    requestAnimationFrame(()=>{const origin=feeBrowse.current;if(origin?.isConnected)origin.focus();
      else (document.getElementById(origin?.id??"")??document.getElementById(ids+"-fee-tabs")?.querySelector<HTMLButtonElement>('[aria-pressed="true"]'))?.focus();});
  }
  useLayoutEffect(()=>{if(feeEditor==="tariff")tariffHeading.current?.focus({preventScroll:true});},[feeEditor]);
  function openTariff(origin:HTMLElement){
    feeBrowse.current=origin;
    const next={month:options.schoolMonth,day:String(options.dueDay??1),amount:""};
    starting.current=next;setMonth(next.month);setDay(next.day);setAmount(next.amount);
    setError("");setNotice("");setAttempted(false);setFeeEditor("tariff");
  }
  const records=useAcademicPage(tab==="tariffs"?"/finance/tariffs?limit=25":null,tariffs,revision,true,true);
  const candidates=useAcademicPage(tab==="payer"?`/finance/pupils?limit=25&period=${options.schoolMonth}&q=${encodeURIComponent(query)}`:null,pupils,revision,false,true);
  const profile=useTimetableRead(payerTask?`/finance/children/${selected}/payer`:null,payerProfile,revision);
  const payerBrowseCurrent=current&&!candidates.refreshing&&!candidates.visible?.error;
  const payerCurrent=current&&!profile.pending&&!profile.value?.error&&profile.value?.data?.studentId===selected;
  const hasPayerProfile=profile.value?.data?.studentId===selected&&!!profile.value?.data;
  useLayoutEffect(()=>{if(payerTask&&!hasPayerProfile)payerFallback.current?.focus({preventScroll:true});},[payerTask,hasPayerProfile]);
  const validated=feeTariffInput.safeParse({effectiveFromMonth:month,dueDay:Number(day),lines:[{titleAr:"اشتراك شهري",titleDe:"Monatsbeitrag",amountMinor:options.currency?inputAmountMinor(amount,options.currency):null}]});
  const badMonth=!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||month<options.schoolMonth;
  const badDay=!Number.isInteger(Number(day))||Number(day)<1||Number(day)>31;
  const badAmount=!options.currency||inputAmountMinor(amount,options.currency)===null||!validated.success&&!badMonth&&!badDay;
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setAttempted(true);setError("");setNotice("");
    if(lock.current||!current)return;
    if(!validated.success||badMonth){
      const form=event.currentTarget;
      requestAnimationFrame(()=>form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    const input=validated.data;
    lock.current=true;setPending(true);setExitBusy(false);
    try{
      const receipt=await command("/finance/tariffs","POST",input,feeTariff);
      if(live.current.scope!==tariffScope||!live.current.current)return;
      if(receipt.currency!==options.currency||receipt.effectiveFromMonth!==input.effectiveFromMonth||receipt.dueDay!==input.dueDay||receipt.lines.length!==1||
        receipt.lines[0]?.amountMinor!==input.lines[0]?.amountMinor||
        receipt.lines[0]?.titleAr!==input.lines[0]?.titleAr||receipt.lines[0]?.titleDe!==input.lines[0]?.titleDe)throw new Error("tariff receipt");
      setAttempted(false);setNotice(text.saved);setRevision(value=>value+1);focusFeeBrowse();
    }catch(problem){if(live.current.scope===tariffScope&&live.current.current)setError(timetableError(locale,problem));}
    finally{lock.current=false;setPending(false);setExitBusy(false);}
  }
  return <>
    {tariffExit.dialog}
    {exitBusy&&<p role="status">{locale==="ar"?"انتظر انتهاء حفظ الاشتراك الشهري.":"Warte, bis der Monatsbeitrag gespeichert ist."}</p>}
    {feeEditor===null&&!payerTask&&<div id={ids+"-fee-tabs"} className={`${css.tabs} ${css.feeTabs}`} role="group" aria-label={locale==="ar"?"إعدادات الرسوم":"Gebühreneinstellungen"}>
      <button className="plain-button" type="button" aria-label={text.tariffs} aria-pressed={tab==="tariffs"} onClick={()=>setTab("tariffs")}>{locale==="ar"?"الرسوم":"Gebühren"}</button>
      <button className="plain-button" type="button" aria-label={text.payer} aria-pressed={tab==="payer"} onClick={()=>setTab("payer")}>{locale==="ar"?"مسؤول السداد":"Zahler"}</button>
    </div>}
    {tab==="tariffs"?<>
      {feeEditor!=="tariff"&&<section id="automatic-invoices"><AutomaticBilling locale={locale} editing={feeEditor==="billing"}
        start={origin=>{feeBrowse.current=origin;setFeeEditor("billing");}} finish={focusFeeBrowse}/></section>}
      {feeEditor!=="billing"&&<section className="auth-form" aria-labelledby={ids+"-tariff"}>
        {feeEditor==="tariff"?<h1 id={ids+"-tariff"} tabIndex={-1} ref={tariffHeading}>{locale==="ar"?"تعديل الاشتراك الشهري":"Monatsbeitrag bearbeiten"}</h1>:
          <h2 id={ids+"-tariff"}>{locale==="ar"?"الاشتراك الشهري":"Monatsbeitrag"}</h2>}
        {notice&&<p role="status">{notice}</p>}
        {feeEditor==="tariff"?<>
          <ActiveTask/>
          {error&&<p role="alert">{error}</p>}
          <form className="auth-form" onSubmit={save} noValidate>
            <FinanceDateField locale={locale} label={text.effective} type="month" value={month} min={options.schoolMonth} onChange={event=>setMonth(event.target.value)} disabled={pending||!current} required aria-invalid={attempted&&badMonth}/>
            {attempted&&badMonth&&<p role="alert">{locale==="ar"?"اختر الشهر الحالي أو شهرًا قادمًا.":"Wähle diesen oder einen zukünftigen Monat."}</p>}
            <label>{text.dueDay}<input type="number" dir="ltr" min={1} max={31} step={1} value={day} disabled={pending||!current} onChange={event=>setDay(event.target.value)} required aria-invalid={attempted&&badDay} aria-describedby={attempted&&badDay?ids+"-due":undefined}/></label>
            {attempted&&badDay&&<p id={ids+"-due"} role="alert">{locale==="ar"?"اختر يومًا من ١ إلى ٣١.":"Gib einen Tag zwischen 1 und 31 ein."}</p>}
            <label><span className={css.amountLabel}><span>{locale==="ar"?"الاشتراك الشهري لكل طالب":"Monatsbeitrag pro Schüler"}</span><bdi>{options.currency}</bdi></span><input dir="ltr" inputMode="decimal" value={amount} disabled={pending||!current} onChange={e=>setAmount(e.target.value)} required aria-invalid={attempted&&badAmount} aria-describedby={attempted&&badAmount?ids+"-amount":undefined}/></label>
            {attempted&&badAmount&&<p id={ids+"-amount"} role="alert">{locale==="ar"?"اكتب مبلغ اشتراك صحيحًا أكبر من صفر.":"Gib einen gültigen Monatsbeitrag über 0 ein."}</p>}
            <p className={css.secondary}>{locale==="ar"?"التغيير يسري من الشهر المختار، ولا يعدل الفواتير الصادرة.":"Die Änderung gilt ab dem gewählten Monat. Ausgestellte Rechnungen bleiben unverändert."}</p>
            <NativeActionGroup>
              <NativeButton disabled={pending} onClick={event=>tariffExit.requestExit(focusFeeBrowse,event.currentTarget,true)}>{locale==="ar"?"رجوع":"Zurück"}</NativeButton>
              <NativeButton type="submit" variant="primary" disabled={!current} busy={pending} busyLabel={text.busy}>{text.save}</NativeButton>
            </NativeActionGroup>
          </form>
        </>:<>
          {!options.currency&&<p role="status">{locale==="ar"?"عملة المدرسة غير متاحة.":"Die Schulwährung ist nicht verfügbar."}</p>}
          <NativeButton id="fee-tariff-edit" disabled={!current||!options.currency} onClick={event=>openTariff(event.currentTarget)}>{locale==="ar"?"تعديل الاشتراك الشهري":"Monatsbeitrag bearbeiten"}</NativeButton>
          <AcademicPageItems locale={locale} page={records}>{items=><ul className="group-list">{items.map(item=><li key={item.id} className="timetable-day">
            <details><summary>{text.effective} · <bdi>{financeDate(item.effectiveFromMonth,locale,"month")}</bdi></summary>
              <p>{text.dueDay} · <bdi>{item.dueDay}</bdi></p><FeeLines locale={locale} lines={item.lines} currency={item.currency}/>
            </details>
          </li>)}</ul>}</AcademicPageItems>
        </>}
      </section>}
    </>:selected?<>
      <ActiveTask/>
      {!hasPayerProfile&&<h1 ref={payerFallback} tabIndex={-1}>{text.payer}</h1>}
      <NativeButton disabled={payerPending} onClick={event=>{
        if(payerGate.current?.pending)return;
        const gate=payerGate.current;
        if(gate)gate.requestExit(focusPayerPicker,event.currentTarget,true);else focusPayerPicker();
      }}>{text.selectPupil}</NativeButton>
      <TimetableRead locale={locale} result={profile} showRefresh shape="detail">{value=>{
        if(value.studentId!==selected)return <p role="alert">{locale==="ar"?"تعذّر تأكيد الطالب المحدد.":"Der ausgewählte Schüler konnte nicht bestätigt werden."}</p>;
        const received=payerReceipt?.studentId===selected&&payerReceipt.revision>value.revision?payerReceipt:value;
        return <PayerForm key={value.studentId} locale={locale} profile={received} month={options.schoolMonth}
          current={payerCurrent} payerGate={payerGate} onPendingChange={setPayerPending}
          onConfirmed={receipt=>{setPayerReceipt(receipt);setRevision(n=>n+1);}}/>;
      }}</TimetableRead>
    </>:<>
      <form className="auth-form" onSubmit={event=>{event.preventDefault();setQuery(term.trim());}}>
        <label>{text.search}<input ref={payerSearch} type="search" dir="auto" value={term} maxLength={100} onChange={event=>setTerm(event.target.value)}/></label>
        <NativeButton type="submit">{text.find}</NativeButton>
      </form>
      <AcademicPageItems locale={locale} page={candidates} filteredEmpty={!!query}>{items=><ul className={css.recordList}>{items.map(item=><li key={item.id}>
        <button type="button" className={css.recordRow} id={ids+"-payer-"+item.id} disabled={!payerBrowseCurrent} onClick={event=>{
          payerPickerOrigin.current=event.currentTarget.id;setPayerReceipt(undefined);setSelected(item.id);
        }}><span><strong><bdi>{item.studentName}</bdi></strong><small><bdi>{item.officialNumber??item.studentNumber}</bdi></small></span><span className={css.chevron} aria-hidden="true"/></button>
      </li>)}</ul>}</AcademicPageItems>
    </>}

  </>;
}
type PayerReceipt=ReturnType<typeof payerProfile.parse>;
type PayerInput=ReturnType<typeof payerEdit.parse>;
function payerReceiptMatches(receipt:PayerReceipt,student:string,input:PayerInput){
  return receipt.studentId===student&&receipt.revision===input.revision+1&&
    receipt.designations.some(item=>item.revision===receipt.revision&&
      item.effectiveFromMonth===input.effectiveFromMonth&&item.guardianId===input.guardianId);
}
function confirmedPayer(profile:PayerReceipt,month:string){
  const stored=[...profile.designations].filter(item=>item.effectiveFromMonth<=month)
    .sort((a,b)=>b.effectiveFromMonth.localeCompare(a.effectiveFromMonth)||b.revision-a.revision)[0];
  return stored&&profile.choices.some(item=>item.id===stored.guardianId)?stored.guardianId:"";
}
function PayerForm({locale,profile,month,current,payerGate,onConfirmed,onPendingChange}:{
  locale:Locale;profile:PayerReceipt;month:string;current:boolean;
  payerGate:RefObject<AcademicDraftExitGate|null>;onConfirmed:(receipt:PayerReceipt)=>void;onPendingChange:(pending:boolean)=>void;
}){
  const text=billingCopy[locale],actor=useAccountScope(),command=useSchoolCommand(actor.persona);
  const [baseline,setBaseline]=useState(()=>({revision:profile.revision,guardian:confirmedPayer(profile,month),effective:month}));
  const [guardian,setGuardian]=useState(baseline.guardian),[effective,setEffective]=useState(baseline.effective);
  const [pending,setPending]=useState(false),[error,setError]=useState(""),[attempted,setAttempted]=useState(false);
  const [saved,setSaved]=useState(false),[exitBlocked,setExitBlocked]=useState(false);
  const lock=useRef(false),heading=useRef<HTMLHeadingElement>(null),confirmedFocus=useRef<HTMLParagraphElement>(null);
  const described=useId();
  const scope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,profile.studentId]);
  const live=useRef({scope,current,revision:profile.revision});live.current={scope,current,revision:profile.revision};
  useLayoutEffect(()=>{
    live.current={scope,current,revision:profile.revision};
    return()=>{live.current.current=false;};
  },[scope,current,profile.revision]);
  useLayoutEffect(()=>{heading.current?.focus({preventScroll:true});},[]);
  const dirty=guardian!==baseline.guardian||effective!==baseline.effective;
  const outOfDate=profile.revision!==baseline.revision;
  const guarded=useAcademicDraftExit({locale,gate:payerGate,active:true,dirty,busy:pending,flight:lock,pendingNote:()=>setExitBlocked(true)});
  const validGuardian=!!guardian&&profile.choices.some(choice=>choice.id===guardian);
  const validMonth=/^\d{4}-(0[1-9]|1[0-2])$/.test(effective)&&!effective.startsWith("0000")&&effective>=month;
  const input=payerEdit.safeParse({guardianId:guardian,effectiveFromMonth:effective,revision:baseline.revision});
  function reset(){
    const fresh={revision:profile.revision,guardian:confirmedPayer(profile,month),effective:month};
    setBaseline(fresh);setGuardian(fresh.guardian);setEffective(fresh.effective);setAttempted(false);setSaved(false);setError("");
    requestAnimationFrame(()=>{heading.current?.focus();});
  }
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(lock.current||!current||outOfDate||saved&&!dirty)return;
    setAttempted(true);setSaved(false);setError("");
    if(!input.success||!validGuardian||!validMonth){
      const form=event.currentTarget;
      requestAnimationFrame(()=>form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    lock.current=true;setPending(true);onPendingChange(true);setExitBlocked(false);
    try{
      const receipt=await command(`/finance/children/${profile.studentId}/payer`,"PUT",input.data,payerProfile);
      if(live.current.scope!==scope||!live.current.current||live.current.revision!==input.data.revision)return;
      if(!payerReceiptMatches(receipt,profile.studentId,input.data))throw new Error("payer receipt");
      setBaseline({revision:receipt.revision,guardian:input.data.guardianId,effective:input.data.effectiveFromMonth});
      setAttempted(false);setSaved(true);onConfirmed(receipt);
      requestAnimationFrame(()=>confirmedFocus.current?.focus({preventScroll:true}));
    }
    catch(problem){if(live.current.scope===scope&&live.current.current)setError(timetableError(locale,problem));}
    finally{lock.current=false;setPending(false);onPendingChange(false);setExitBlocked(false);}
  }
  return <div className="auth-form">
    <h1 ref={heading} tabIndex={-1}>{text.payer} · <bdi>{profile.studentName}</bdi> · <bdi>{profile.officialNumber??profile.studentNumber}</bdi></h1>
    {guarded.dialog}
    {saved&&<p ref={confirmedFocus} tabIndex={-1} role="status">{text.saved}</p>}
    {exitBlocked&&<p role="status">{text.busy}</p>}
    {error&&<p role="alert">{error}</p>}
    {outOfDate&&<div className="notice">
      <p role="alert">{locale==="ar"?"تغيّر مسؤول السداد. راجع أحدث البيانات قبل الحفظ.":"Der Zahler hat sich geändert. Prüfe vor dem Speichern den aktuellen Stand."}</p>
      <NativeButton disabled={!current||pending} onClick={event=>guarded.requestExit(reset,event.currentTarget,true)}>{locale==="ar"?"تحميل آخر بيانات":"Aktuellen Stand laden"}</NativeButton>
    </div>}
    {!profile.choices.length?<p role="status">{text.emptyPayer}</p>:<form className="auth-form" onSubmit={event=>void save(event)} noValidate>
      <label>{text.guardian}<NativeScopeSelect value={guardian} disabled={pending||!current||outOfDate} dir="auto" onChange={event=>setGuardian(event.target.value)}
        required aria-invalid={attempted&&!validGuardian} aria-describedby={attempted&&!validGuardian?described:undefined}>
        <option value="" disabled>{locale==="ar"?"اختر مسؤول السداد":"Zahler auswählen"}</option>
        {profile.choices.map(item=><option key={item.id} value={item.id}>{item.displayName}{!item.activeAccount?" · "+text.activeLater:""}</option>)}
      </NativeScopeSelect></label>
      {attempted&&!validGuardian&&<p id={described} role="alert">{locale==="ar"?"اختر ولي أمر مرتبط بالطالب.":"Wähle eine verknüpfte erziehungsberechtigte Person."}</p>}
      <FinanceDateField locale={locale} label={text.effective} type="month" min={month} value={effective} disabled={pending||!current||outOfDate}
        onChange={event=>setEffective(event.target.value)} required aria-invalid={attempted&&!validMonth}/>
      {attempted&&!validMonth&&<p role="alert">{locale==="ar"?"اختر الشهر الحالي أو شهرًا قادمًا.":"Wähle diesen oder einen zukünftigen Monat."}</p>}
      <NativeActionGroup>
        <NativeButton type="submit" variant="primary" disabled={!current||outOfDate||saved&&!dirty} busy={pending} busyLabel={text.busy}>{text.save}</NativeButton>
      </NativeActionGroup>
    </form>}
    {profile.designations.length>0&&<ul className={css.recordList}>{profile.designations.map(item=><li key={item.revision}>
      <span className={css.recordRow}><span><strong><bdi>{item.guardianName}</bdi></strong><small>{text.effective} · <bdi>{financeDate(item.effectiveFromMonth,locale,"month")}</bdi></small></span></span>
    </li>)}</ul>}
  </div>;
}
