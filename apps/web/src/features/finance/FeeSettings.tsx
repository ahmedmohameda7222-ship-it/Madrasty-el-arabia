"use client";

import { NativeActionGroup, NativeButton, NativeScopeSelect } from "../../ui/NativeControls";
import { ActiveTask } from "../../ui/ScreenMode";
import { NativeOverlay } from "@/ui/NativeOverlays";
import css from "./FinanceWorkspace.module.css";
import {FinanceDateField,financeDate} from "./FinanceDateField";
import {AutomaticBilling} from "./AutomaticBilling";

import {useLayoutEffect,useRef,useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import {
  billingOptions,billingPupil,feeTariff,feeTariffInput,payerEdit,payerProfile,type Locale,
} from "@madrasty/contracts";
import {useSchoolCommand} from "@/api/commands";
import {AcademicPageItems,useAcademicPage} from "@/features/academics/shared";
import {TimetableRead,timetableError,useTimetableRead} from "@/features/school/timetable/shared";
import {useAccountScope} from "@/ui/AccountScope";
import {billingCopy,FeeLines,inputAmountMinor} from "./invoice-ui";

const tariffs=feeTariff.array(),pupils=billingPupil.array();
type Billing=ReturnType<typeof billingOptions.parse>;

export function FeeSettings({locale,student}:{locale:Locale;student?:string}){
  const options=useTimetableRead("/finance/billing-options",billingOptions);
  return <div className={css.workspace}><section className={`${css.panel} auth-form`}>
    <TimetableRead locale={locale} result={options}>{(context)=><SettingsForm locale={locale} options={context} student={student}/>}</TimetableRead>
  </section></div>;
}
function SettingsForm({locale,options,student}:{locale:Locale;options:Billing;student?:string}){
  const text=billingCopy[locale],{persona}=useAccountScope(),command=useSchoolCommand(persona);
  const [tab,setTab]=useState<"tariffs"|"payer">(student?"payer":"tariffs");
  const [month,setMonth]=useState(options.schoolMonth),[day,setDay]=useState(String(options.dueDay??1));
  const [amount,setAmount]=useState(""),[revision,setRevision]=useState(0);
  const [confirmed,setConfirmed]=useState({month,day,amount});
  const [selected,setSelected]=useState(student),[attempted,setAttempted]=useState(false);
  const lock=useRef(false);
  const [term,setTerm]=useState(""),[query,setQuery]=useState("");
  const [pending,setPending]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState("");
  const router=useRouter();
  const [tariffExit,setTariffExit]=useState<{href:string;replace:boolean}>();
  const [exitBusy,setExitBusy]=useState(false);
  const tariffExitOrigin=useRef<HTMLElement|null>(null);
  const [payerDirty,setPayerDirty]=useState(false),[payerPending,setPayerPending]=useState(false);
  const [payerExit,setPayerExit]=useState<{commit:()=>void}>();
  const payerExitOrigin=useRef<HTMLElement|null>(null);
  function leavePayer(commit:()=>void,origin:HTMLElement){
    if(payerPending)return;
    if(!payerDirty){commit();return;}
    payerExitOrigin.current=origin;
    setPayerExit({commit});
  }
  const tariffDirty=tab==="tariffs"&&(amount!==confirmed.amount||month!==confirmed.month||day!==confirmed.day);
  useLayoutEffect(()=>{
    if(!tariffDirty&&!pending)return;
    const unload=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    function link(event:MouseEvent){
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;
      const anchor=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download")||anchor.getAttribute("href")?.startsWith("#"))return;
      const path=new URL(anchor.href);
      if(path.origin!==location.origin||path.href===location.href)return;
      event.preventDefault();event.stopPropagation();
      if(pending||lock.current){setExitBusy(true);return;}
      tariffExitOrigin.current=anchor;
      setTariffExit(current=>current??{href:path.pathname+path.search+path.hash,replace:anchor.classList.contains("more-back-link")});
    }
    window.addEventListener("beforeunload",unload);
    document.addEventListener("click",link,true);
    return ()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",link,true);};
  },[tariffDirty,pending]);
  const records=useAcademicPage(tab==="tariffs"?"/finance/tariffs?limit=25":null,tariffs,revision);
  const candidates=useAcademicPage(tab==="payer"&&!selected?`/finance/pupils?limit=25&period=${options.schoolMonth}&q=${encodeURIComponent(query)}`:null,pupils,revision);
  const profile=useTimetableRead(tab==="payer"&&selected?`/finance/children/${selected}/payer`:null,payerProfile,revision);
  const validated=feeTariffInput.safeParse({effectiveFromMonth:month,dueDay:Number(day),lines:[{titleAr:"اشتراك شهري",titleDe:"Monatsbeitrag",amountMinor:options.currency?inputAmountMinor(amount,options.currency):null}]});
  async function save(event:FormEvent){
    event.preventDefault();setAttempted(true);setError("");setNotice("");
    if(!validated.success||month<options.schoolMonth||lock.current)return;
    lock.current=true;setPending(true);setExitBusy(false);
    try{
      await command("/finance/tariffs","POST",validated.data,feeTariff);
      setConfirmed({month,day,amount});
      setAttempted(false);setNotice(text.saved);setRevision((value)=>value+1);
    }catch(problem){setError(timetableError(locale,problem));}
    finally{lock.current=false;setPending(false);setExitBusy(false);}
  }
  return <>
    <NativeOverlay open={!!tariffExit} trigger={tariffExitOrigin} onDismiss={()=>setTariffExit(undefined)}
      className="scope-sheet auth-form" aria-label={locale==="ar"?"تجاهل التعديلات غير المحفوظة؟":"Nicht gespeicherte Änderungen verwerfen?"}>
      <p>{locale==="ar"?"لم يُحفَظ تعديل الاشتراك الشهري بعد.":"Der Monatsbeitrag wurde noch nicht gespeichert."}</p>
      <NativeActionGroup>
        <NativeButton onClick={()=>setTariffExit(undefined)}>{locale==="ar"?"إلغاء":"Abbrechen"}</NativeButton>
        <NativeButton variant="destructive" onClick={()=>{
          const exit=tariffExit;
          if(!exit||lock.current)return;
          setTariffExit(undefined);
          setMonth(confirmed.month);setDay(confirmed.day);setAmount(confirmed.amount);
          setAttempted(false);
          if(exit.replace)router.replace(exit.href);else router.push(exit.href);
        }}>{locale==="ar"?"تجاهل التعديلات":"Änderungen verwerfen"}</NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
    <NativeOverlay open={!!payerExit} trigger={payerExitOrigin} onDismiss={()=>setPayerExit(undefined)}
      className="scope-sheet auth-form" aria-label={locale==="ar"?"تجاهل التعديلات غير المحفوظة؟":"Nicht gespeicherte Änderungen verwerfen?"}>
      <p>{locale==="ar"?"لم يُحفَظ تعديل مسؤول السداد بعد.":"Die Änderung am Zahler wurde noch nicht gespeichert."}</p>
      <NativeActionGroup>
        <NativeButton onClick={()=>setPayerExit(undefined)}>{locale==="ar"?"إلغاء":"Abbrechen"}</NativeButton>
        <NativeButton variant="destructive" onClick={()=>{
          const exit=payerExit;
          if(!exit||payerPending)return;
          setPayerExit(undefined);
          setPayerDirty(false);
          exit.commit();
        }}>{locale==="ar"?"تجاهل التعديلات":"Änderungen verwerfen"}</NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
    {exitBusy&&<p role="status">{locale==="ar"?"انتظر انتهاء حفظ الاشتراك الشهري.":"Warte, bis der Monatsbeitrag gespeichert ist."}</p>}
    <div className={`${css.tabs} ${css.feeTabs}`}>
      <button className="plain-button" type="button" aria-label={text.tariffs} aria-pressed={tab==="tariffs"} disabled={payerPending}
        onClick={event=>leavePayer(()=>setTab("tariffs"),event.currentTarget)}>{locale==="ar"?"الرسوم":"Gebühren"}</button>
      <button className="plain-button" type="button" aria-label={text.payer} aria-pressed={tab==="payer"} onClick={()=>setTab("payer")}>{locale==="ar"?"مسؤول السداد":"Zahler"}</button>
    </div>
    {tab==="tariffs"?<>
      <section id="automatic-invoices"><AutomaticBilling locale={locale}/></section>
      <h2>{locale==="ar"?"الاشتراك الشهري":"Monatsbeitrag"}</h2>
      {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
      <form className="auth-form" onSubmit={save} noValidate>
        {(pending||attempted)&&<ActiveTask/>}
        <FinanceDateField locale={locale} label={text.effective} type="month" value={month} min={options.schoolMonth} onChange={(event)=>setMonth(event.target.value)} disabled={pending} required aria-invalid={attempted&&(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||month<options.schoolMonth)}/>
        {attempted&&(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||month<options.schoolMonth)&&<p role="alert">{locale==="ar"?"اختر الشهر الحالي أو شهرًا قادمًا.":"Wähle diesen oder einen zukünftigen Monat."}</p>}
        <label>{text.dueDay}<input type="number" dir="ltr" min={1} max={31} value={day} disabled={pending} onChange={(event)=>setDay(event.target.value)} required aria-invalid={attempted&&(!Number.isInteger(Number(day))||Number(day)<1||Number(day)>31)}/></label>
        {attempted&&(!Number.isInteger(Number(day))||Number(day)<1||Number(day)>31)&&<p role="alert">{locale==="ar"?"اختر يومًا من ١ إلى ٣١.":"Gib einen Tag zwischen 1 und 31 ein."}</p>}
        <label><span className={css.amountLabel}><span>{locale==="ar"?"الاشتراك الشهري لكل طالب":"Monatsbeitrag pro Schüler"}</span><bdi>{options.currency}</bdi></span><input dir="ltr" inputMode="decimal" value={amount} disabled={pending} onChange={e=>setAmount(e.target.value)} required aria-invalid={attempted&&(!options.currency||inputAmountMinor(amount,options.currency)===null)}/></label>
        {attempted&&(!options.currency||inputAmountMinor(amount,options.currency)===null)&&<p role="alert">{locale==="ar"?"اكتب مبلغ اشتراك صحيحًا أكبر من صفر.":"Gib einen gültigen Monatsbeitrag über 0 ein."}</p>}
        <p className={css.secondary}>{locale==="ar"?"التغيير يسري من الشهر المختار، ولا يعدل الفواتير الصادرة.":"Die Änderung gilt ab dem gewählten Monat. Ausgestellte Rechnungen bleiben unverändert."}</p>
        <NativeButton type="submit" variant="primary" busy={pending} busyLabel={text.busy}>{text.save}</NativeButton>
      </form>
      <AcademicPageItems locale={locale} page={records}>{(items)=><ul className="group-list">{items.map((item)=><li key={item.id} className="timetable-day">
        <details><summary>{text.effective} · <bdi>{financeDate(item.effectiveFromMonth,locale,"month")}</bdi></summary>
          <p>{text.dueDay} · {item.dueDay}</p><FeeLines locale={locale} lines={item.lines} currency={item.currency}/>
        </details>
      </li>)}</ul>}</AcademicPageItems>
    </>:selected?<>
      <button className="plain-button" type="button" disabled={payerPending}
        onClick={event=>leavePayer(()=>setSelected(undefined),event.currentTarget)}>{text.selectPupil}</button>
      <TimetableRead locale={locale} result={profile}>{(value)=><PayerForm key={value.studentId+"/"+value.revision} locale={locale}
        profile={value} month={options.schoolMonth} refresh={()=>setRevision((n)=>n+1)}
        onDraftChange={setPayerDirty} onPendingChange={setPayerPending}/>}</TimetableRead>
    </>:<>
      <form className="auth-form" onSubmit={(event)=>{event.preventDefault();setQuery(term.trim());}}>
        <label>{text.search}<input type="search" value={term} maxLength={100} onChange={(event)=>setTerm(event.target.value)}/></label>
        <button type="submit" className="plain-button">{text.find}</button>
      </form>
      <AcademicPageItems locale={locale} page={candidates}>{(items)=><ul className="group-list">{items.map((item)=><li key={item.id}>
        <button className="plain-button" type="button" onClick={()=>setSelected(item.id)}><bdi>{item.studentName}</bdi> · <bdi>{item.studentNumber}</bdi></button>
      </li>)}</ul>}</AcademicPageItems>
    </>}
  </>;
}
function PayerForm({locale,profile,month,refresh,onDraftChange,onPendingChange}:{
  locale:Locale;profile:ReturnType<typeof payerProfile.parse>;month:string;refresh:()=>void;
  onDraftChange:(dirty:boolean)=>void;onPendingChange:(pending:boolean)=>void;
}){
  const text=billingCopy[locale],{persona}=useAccountScope(),command=useSchoolCommand(persona);
  const current=[...profile.designations].filter(item=>item.effectiveFromMonth<=month).sort((a,b)=>b.effectiveFromMonth.localeCompare(a.effectiveFromMonth)||b.revision-a.revision)[0];
  const initialGuardian=current&&profile.choices.some(item=>item.id===current.guardianId)?current.guardianId:"";
  const [guardian,setGuardian]=useState(initialGuardian),[effective,setEffective]=useState(month);
  const [pending,setPending]=useState(false),[error,setError]=useState("");
  const lock=useRef(false);
  useLayoutEffect(()=>{onDraftChange(guardian!==initialGuardian||effective!==month);},[guardian,initialGuardian,effective,month,onDraftChange]);
  useLayoutEffect(()=>{onPendingChange(pending);},[pending,onPendingChange]);
  useLayoutEffect(()=>()=>{onDraftChange(false);onPendingChange(false);},[onDraftChange,onPendingChange]);
  const input=payerEdit.safeParse({guardianId:guardian,effectiveFromMonth:effective,revision:profile.revision});
  async function save(event:FormEvent){
    event.preventDefault();
    if(lock.current)return;
    if(!input.success||effective<month){setError(locale==="ar"?"اختر ولي الأمر وشهر السريان الصحيح.":"Wähle einen Elternteil und einen gültigen Monat.");return;}
    lock.current=true;setPending(true);setError("");
    try{await command(`/finance/children/${profile.studentId}/payer`,"PUT",input.data,payerProfile);refresh();}
    catch(problem){setError(timetableError(locale,problem));}
    finally{lock.current=false;setPending(false);}
  }
  return <div className="auth-form">
    <h2><bdi>{profile.studentName}</bdi> · <bdi>{profile.studentNumber}</bdi></h2>
    {!profile.choices.length?<p>{text.emptyPayer}</p>:<form className="auth-form" onSubmit={(event)=>void save(event)} noValidate>
      <ActiveTask/>
      <>
        <label>{text.guardian}<NativeScopeSelect value={guardian} disabled={pending} onChange={(event)=>setGuardian(event.target.value)}>
          <option value="" disabled>{locale==="ar"?"اختر مسؤول السداد":"Zahler auswählen"}</option>
          {profile.choices.map((item)=><option key={item.id} value={item.id}>{item.displayName}{!item.activeAccount?" · "+text.activeLater:""}</option>)}
        </NativeScopeSelect></label>
        <FinanceDateField locale={locale} label={text.effective} type="month" min={month} value={effective} disabled={pending} onChange={(event)=>setEffective(event.target.value)} required/>
      </>
      <NativeActionGroup>
        <NativeButton type="submit" variant="primary" busy={pending} busyLabel={text.busy}>{text.save}</NativeButton>
      </NativeActionGroup>
    </form>}
    {error&&<p role="alert">{error}</p>}
    <ul className="group-list">{profile.designations.map((item)=><li key={item.revision}>
      <bdi>{financeDate(item.effectiveFromMonth,locale,"month")}</bdi> · <bdi>{item.guardianName}</bdi>
    </li>)}</ul>
  </div>;
}
