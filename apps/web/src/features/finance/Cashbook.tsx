"use client";
import { ActiveTask } from "../../ui/ScreenMode";
import { NativeActionGroup, NativeButton,NativeScopeSelect,NativeSearchField } from "../../ui/NativeControls";
import {useEffect,useLayoutEffect,useRef,useState,type FormEvent} from "react";
import {z} from "zod";
import {ApiResponseError,requestApi} from "@/api/client";
import {webHeaders} from "@/api/client-headers";
import {AsyncRegion,AsyncSurface} from "@/ui/AsyncSurface";
import {billingMonth,schoolDateSchema,cashbookMonth,cashMovementInput,cashMovementKind,cashMovementReversalInput,bankReconciliationInput,financeLedgerEntry,type CashbookMonth,type FinanceLedgerEntry,type Locale} from "@madrasty/contracts";
import {TimetableRead,timetableError,useTimetableRead} from "@/features/school/timetable/shared";
import {AcademicPageItems,useAcademicPage,useAcademicDraftExit,type AcademicDraftExitGate} from "@/features/academics/shared";
import {useSchoolCommand} from "@/api/commands";
import {useAccountScope} from "@/ui/AccountScope";
import {financeAmount,inputAmountMinor} from "./invoice-ui";
import css from "./FinanceWorkspace.module.css";
import {FinanceDateField,financeDate} from "./FinanceDateField";

const ledgerRows=financeLedgerEntry.array();
const cashbookAcknowledgement=z.object({id:z.uuid()});
type Movement=ReturnType<typeof cashMovementInput.parse>;
type Reversal=ReturnType<typeof cashMovementReversalInput.parse>;
type CashExpectation={actorId:string;currency:string;kind:string;signedMinor:number;description:string;date?:string;reversalOf?:string};
type CashIntent={input:Movement|Reversal;expect:CashExpectation;dateHint:string;path:"/finance/cashbook"|"/finance/cashbook/reversals"};
type AccountTab="cash"|"bank";
function cashbookLedgerMatches(rows:FinanceLedgerEntry[],month:string,channel:string){
  return new Set(rows.map(row=>row.id)).size===rows.length&&rows.every(row=>row.date.startsWith(month+"-")&&(channel==="transfer"?row.channel==="transfer":channel==="cash_account"?row.channel==="cash"||row.channel==="transfer":channel==="bank_account"?row.channel==="bank"||row.channel==="transfer":row.channel===channel));
}
function cashbookEntryMatches(entry:CashbookMonth["entries"][number],id:string,expect:CashExpectation){
  return entry.id===id&&entry.actorId===expect.actorId&&entry.kind===expect.kind&&entry.signedMinor===expect.signedMinor&&
    (!expect.date||entry.date===expect.date)&&(entry.reversalOf??undefined)===expect.reversalOf&&entry.description===expect.description;
}
const copy={
 ar:{title:"الخزنة والبنك",balance:"رصيد الخزنة المسجل للفترة",opening:"رصيد بداية الشهر",closing:"رصيد نهاية الفترة",income:"إيراد إضافي",donation:"تبرع",expense:"مصروف",bank_deposit:"إيداع في البنك",fee:"اشتراك نقدي",void:"تصحيح إيصال",refund:"رد مبلغ",in:"إجمالي المقبوض",out:"المصروفات",deposits:"الإيداعات البنكية",refunds:"المبالغ المرتجعة",corrections:"تصحيحات",month:"الشهر",new:"إضافة حركة",type:"نوع الحركة",date:"التاريخ",amount:"المبلغ",description:"السبب / البيان",save:"حفظ الحركة",review:"مراجعة",edit:"تعديل",saved:"تم تسجيل الحركة",empty:"لا توجد حركات",limited:"يتم عرض آخر ١٠٠٠ حركة.",export:"تحميل CSV"},
 de:{title:"Kasse & Bank",balance:"Erfasster Kassenbestand zum Periodenende",opening:"Anfangsbestand",closing:"Bestand zum Monatsende",income:"Sonstige Einnahme",donation:"Spende",expense:"Ausgabe",bank_deposit:"Bankeinzahlung",fee:"Barzahlung Schulgebühr",void:"Belegkorrektur",refund:"Erstattung",in:"Einnahmen",out:"Ausgaben",deposits:"Bankeinzahlungen",refunds:"Erstattungen",corrections:"Korrekturen",month:"Monat",new:"Neue Buchung",type:"Art",date:"Datum",amount:"Betrag",description:"Beschreibung / Grund",save:"Buchung speichern",review:"Prüfen",edit:"Bearbeiten",saved:"Buchung gespeichert",empty:"Keine Buchungen",limited:"Die letzten 1.000 Buchungen werden angezeigt.",export:"CSV herunterladen"},
} as const;
export function Cashbook({locale,initialMonth,initialAccount="cash"}:{locale:Locale;initialMonth?:string;initialAccount?:AccountTab}){
  const [month,setMonth]=useState(initialMonth??""),[refresh,update]=useState(0),[editing,setEditing]=useState(false),t=copy[locale];
  const [account,setAccount]=useState<AccountTab>(initialAccount);
  const result=useTimetableRead(`/finance/cashbook${month?"?month="+month:""}`,cashbookMonth,refresh);
  return <section className={css.workspace} data-cashbook-workspace>
    <h1>{t.title}</h1>
    <TimetableRead locale={locale} result={result} showRefresh>{data=>{
      if(month&&data.month!==month)return <AsyncSurface locale={locale} state={{kind:"error",retry:result.retry}}/>;
      const cashbookCurrent=!result.pending&&!result.value?.error&&result.value?.readRevision===refresh;
      return <>
        <FinanceDateField className={css.control} locale={locale} label={t.month} type="month" value={month||data.month} max={data.schoolDate.slice(0,7)}
          disabled={editing} onChange={event=>{
            const next=event.target.value;
            if(next&&(!billingMonth.safeParse(next).success||next>data.schoolDate.slice(0,7)))return;
            setMonth(next);
            const params=new URLSearchParams(window.location.search);
            if(next)params.set("month",next);else params.delete("month");
            window.history.replaceState(null,"",window.location.pathname+(params.size?"?"+params:"")+window.location.hash);
          }}/>
        <div className={css.cashbookTabs} role="tablist" aria-label={t.title}>
          {(["cash","bank"] as const).map(value=><button key={value} id={`cashbook-tab-${value}`} role="tab" type="button" aria-selected={account===value} aria-controls={`cashbook-panel-${value}`} tabIndex={account===value?0:-1} disabled={editing} onKeyDown={event=>{
            if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;
            event.preventDefault();const next=event.key==="Home"?"cash":event.key==="End"?"bank":account==="cash"?"bank":"cash";
            document.getElementById(`cashbook-tab-${next}`)?.click();document.getElementById(`cashbook-tab-${next}`)?.focus();
          }} onClick={()=>{setAccount(value);const params=new URLSearchParams(window.location.search);params.set("account",value);window.history.replaceState(null,"",window.location.pathname+"?"+params+window.location.hash);}}>{value==="cash"?(locale==="ar"?"الخزنة":"Kasse"):(locale==="ar"?"البنك":"Bank")}</button>)}
        </div>
        <section hidden id={`cashbook-panel-${account==="cash"?"bank":"cash"}`} role="tabpanel" aria-labelledby={`cashbook-tab-${account==="cash"?"bank":"cash"}`}/>
        <section className={css.cashbookPanel} id={`cashbook-panel-${account}`} role="tabpanel" aria-labelledby={`cashbook-tab-${account}`}>
        <CashbookContents key={data.month+account} account={account} locale={locale} data={data} version={refresh} current={cashbookCurrent}
          onEditing={setEditing} refresh={()=>update(n=>n+1)}/></section>
      </>;
    }}</TimetableRead>
  </section>;
}
function CashbookContents({locale,data,account,version,current,onEditing,refresh}:{locale:Locale;data:CashbookMonth;account:AccountTab;version:number;current:boolean;onEditing:(value:boolean)=>void;refresh:()=>void}){
  const t=copy[locale],ar=locale==="ar",money=(n:number)=>financeAmount(Math.abs(n),data.currency,locale);
  const [term,setTerm]=useState(""),[query,setQuery]=useState(""),[transfersOnly,setTransfersOnly]=useState(false);
  const channel=transfersOnly?"transfer":account==="cash"?"cash_account":"bank_account";
  const [activeEditor,setActiveEditor]=useState<{owner:string;entry?:FinanceLedgerEntry}>(),[bankEditing,setBankEditing]=useState(false);
  const [confirmed,setConfirmed]=useState<CashbookMonth["entries"][number]>();
  const editorOrigin=useRef<HTMLButtonElement|null>(null);
  useLayoutEffect(()=>{onEditing(!!activeEditor||bankEditing);return()=>onEditing(false);},[activeEditor,bankEditing,onEditing]);
  function openEditor(owner:string,source:HTMLButtonElement,entry?:FinanceLedgerEntry){
    if(activeEditor||bankEditing||!current||!data.canPost)return;
    editorOrigin.current=source;setConfirmed(undefined);setActiveEditor({owner,entry});
  }
  function closeEditor(saved:CashbookMonth["entries"][number]|false){
    setActiveEditor(undefined);
    if(saved){setConfirmed(saved);refresh();}
    const key=editorOrigin.current?.id;
    requestAnimationFrame(()=>{(key&&document.getElementById(key)||document.getElementById("cashbook-ledger-heading"))?.focus({preventScroll:true});});
  }
  useEffect(()=>{const timer=setTimeout(()=>setQuery(term.trim()),220);return()=>clearTimeout(timer);},[term]);
  const ledger=useAcademicPage(`/finance/ledger?limit=25&month=${data.month}${channel?"&channel="+channel:""}${query?"&q="+encodeURIComponent(query):""}`,ledgerRows,version,true,true);
  return <>
    {account==="cash"?<><div className={css.balance}><span>{t.balance}</span><strong><bdi>{data.closingMinor<0?"−":""}{money(data.closingMinor)}</bdi></strong></div>
    <div className={css.metrics}>{([["in",data.incomeMinor],["out",data.expenseMinor]] as const).map(([label,value])=><div key={label}><small>{t[label]}</small><strong><bdi>{value<0?"−":""}{money(value)}</bdi></strong></div>)}</div>
    <details className={css.disclosure}><summary>{locale==="ar"?"تفاصيل الشهر":"Monatsdetails"}</summary><div className={css.metrics}>{([["opening",data.openingMinor],["deposits",data.depositsMinor],["refunds",data.refundsMinor],["corrections",data.correctionsMinor],["closing",data.closingMinor]] as const).map(([label,value])=><div key={label}><small>{t[label]}</small><strong><bdi>{value<0?"−":""}{money(value)}</bdi></strong></div>)}</div></details>
    </>:<section aria-label={ar?"الحركات البنكية المسجلة":"Erfasste Bankbewegungen"} className={css.panel}>
      <h2>{ar?"الحركات البنكية المسجلة":"Erfasste Bankbewegungen"}</h2>
      <p className={css.secondary}>{ar?"حركات الفترة المسجلة؛ لا تمثل رصيد البنك أو كشف الحساب البنكي.":"Erfasste Monatswerte; kein Bankkontostand und kein Bankauszug."}</p>
      {data.recordedBank?<div className={css.metrics}>{([[ar?"وارد للبنك":"Bankzugänge",data.recordedBank.inflowMinor],[ar?"صادر من البنك":"Bankabgänge",data.recordedBank.outflowMinor],[ar?"صافي الحركات المسجلة":"Netto erfasst",data.recordedBank.netMinor]] as const).map(([label,value])=><div key={label}><small>{label}</small><strong><bdi>{value<0?"−":""}{money(value)}</bdi></strong></div>)}</div>:<p>{ar?"إجمالي الحركات البنكية غير متاح.":"Summe der Bankbewegungen nicht verfügbar."}</p>}
    </section>}
    {account==="bank"&&data.bankReconciliation&&<BankReconciliation locale={locale} data={data} current={current&&!activeEditor} onEditing={setBankEditing} refresh={refresh}/>}
    {confirmed&&<div role="status" className={css.panel}><strong>{t.saved}</strong><p><bdi>{confirmed.description}</bdi> · <bdi>{financeDate(confirmed.date,locale)}</bdi> · <bdi dir="ltr">{confirmed.signedMinor<0?"−":"+"}{money(confirmed.signedMinor)}</bdi></p></div>}
    {account==="cash"&&data.canPost&&!activeEditor&&!bankEditing&&<button id="cashbook-new" className="primary-button" type="button" disabled={!current} onClick={event=>openEditor("new",event.currentTarget)}>{t.new}</button>}
    {activeEditor&&<CashbookWriteForm key={activeEditor.owner} locale={locale} data={data} current={current&&data.canPost}
      owner={activeEditor.owner} entry={activeEditor.entry} close={closeEditor}/>}
    <h2 id="cashbook-ledger-heading" tabIndex={-1}>{ar?"سجل الحسابات":"Buchungen"}</h2>
    <NativeSearchField locale={locale} label={ar?"بحث في الحركات":"Buchungen suchen"} maxLength={100} disabled={!!activeEditor||bankEditing}
      value={term} onValueChange={setTerm} clear={()=>{setTerm("");setQuery("");}}/>
    <label className={css.cashbookTransferFilter}><input type="checkbox" checked={transfersOnly} disabled={!!activeEditor||bankEditing} onChange={event=>setTransfersOnly(event.target.checked)}/>{ar?"التحويلات فقط":"Nur Umbuchungen"}</label>
    {account==="cash"&&current&&!activeEditor&&<details className={css.disclosure}><summary>{ar?"تنزيل دفتر الخزنة":"Kassenbuch herunterladen"}</summary><div className="header-actions">{data.entryCount===data.entries.length&&<a className="plain-button" download href={"/api/v1/finance/cashbook/export?month="+data.month}>{t.export}</a>}{data.entryCount<=100&&<a className="plain-button" download href={"/api/v1/finance/cashbook/pdf?month="+data.month+"&locale="+locale}>PDF</a>}</div>{data.entryCount>data.entries.length&&<p>{ar?"الملف أكبر من الحد المسموح.":"Die Datei überschreitet das Exportlimit."}</p>}</details>}
    <AsyncRegion shape="records">{ledger.visible?.items&&!cashbookLedgerMatches(ledger.visible.items,data.month,channel)?
      <AsyncSurface locale={locale} state={{kind:"error",retry:ledger.retry}}/>:
      <AcademicPageItems locale={locale} page={ledger} filteredEmpty={!!query||transfersOnly} emptyMessage={query||transfersOnly?undefined:t.empty}>{items=><ul className={css.entries}>{items.map(entry=><li key={entry.id}>
       <strong className={(entry.channel==="transfer"&&account==="bank"?-entry.signedMinor:entry.signedMinor)<0?css.negative:css.positive}><bdi>{((entry.channel==="transfer"&&account==="bank"?-entry.signedMinor:entry.signedMinor)<0?"−":"+")+financeAmount(Math.abs(entry.signedMinor),entry.currency,locale)}</bdi></strong>
       <div><strong>{entry.reversalOf?(ar?"تصحيح حركة":"Buchungskorrektur"):entry.kind==="fee"&&entry.channel==="bank"?(ar?"اشتراك بتحويل بنكي":"Schulgebühr per Überweisung"):t[entry.kind]}</strong>
        <small>{entry.channel==="transfer"?(entry.signedMinor<0?(ar?"إلى البنك":"Zur Bank"):(ar?"إلى الخزنة":"Zur Kasse")):entry.channel==="bank"?(ar?"البنك":"Bank"):(ar?"الخزنة":"Kasse")} · <bdi>{financeDate(entry.date,locale)}</bdi></small><small>{entry.receiptId?(ar?"مرجع الإيصال: ":"Belegreferenz: "):""}<bdi>{entry.description}</bdi></small>
        {entry.receiptId&&<a href={"/"+locale+"/school/more/receipts?receipt="+entry.receiptId+"&returnCashbook=1&month="+data.month+"&account="+account}>{ar?"فتح الإيصال":"Beleg öffnen"}</a>}
        {data.canPost&&entry.canReverse&&!activeEditor&&!bankEditing&&<button id={"cashbook-correct-"+entry.id} type="button" disabled={!current} className="plain-button" onClick={event=>openEditor(entry.id,event.currentTarget,entry)}>
          {ar?"تصحيح الحركة":"Buchung korrigieren"}</button>}
       </div>
      </li>)}</ul>}</AcademicPageItems>}</AsyncRegion>

  </>;
}
// A statement declaration never creates or changes a ledger movement.
function signedStatementMinor(value:string,currency:string){
  const normalized=value.trim().replace(/[٠-٩]/g,x=>String(x.charCodeAt(0)-1632)).replace(/[۰-۹]/g,x=>String(x.charCodeAt(0)-1776));
  const negative=normalized.startsWith("-"),magnitude=negative?normalized.slice(1):normalized;
  if(/^0+(?:[.,٫]0+)?$/.test(magnitude))return 0;
  const parsed=inputAmountMinor(magnitude,currency,100000000000000);
  return parsed===null?null:negative?-parsed:parsed;
}
function BankReconciliation({locale,data,current,onEditing,refresh}:{locale:Locale;data:CashbookMonth;current:boolean;onEditing:(value:boolean)=>void;refresh:()=>void}){
  const ar=locale==="ar",status=data.bankReconciliation!,scope=status.current,latest=status.latest,actor=useAccountScope(),command=useSchoolCommand(actor.persona);
  const [editing,setEditing]=useState(false),[opening,setOpening]=useState(""),[closing,setClosing]=useState(""),[reference,setReference]=useState(""),[attested,setAttested]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[confirmed,setConfirmed]=useState(false);
  const [uncertain,setUncertain]=useState<z.infer<typeof bankReconciliationInput>>(),[receiptId,setReceiptId]=useState<string>();
  const lock=useRef(false),gate=useRef<AcademicDraftExitGate|null>(null),identity=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,data.month]);
  const live=useRef(identity);live.current=identity;useLayoutEffect(()=>{live.current=identity;return()=>{live.current="";};},[identity]);
  useLayoutEffect(()=>{onEditing(editing);return()=>onEditing(false);},[editing,onEditing]);
  const currentScope=()=>live.current===identity;
  const guarded=useAcademicDraftExit({locale,gate,active:editing,dirty:!!(opening||closing||reference||attested||uncertain||receiptId),busy,flight:lock,pendingNote:()=>{}});
  const amount=(n:number,currency:string)=>financeAmount(n,currency,locale);
  const matched=!!(latest&&scope&&latest.bankVersionId===scope.bankVersionId&&latest.currency===scope.currency&&latest.periodEnd===scope.periodEnd&&latest.ledgerFingerprint===scope.ledgerFingerprint);
  const draft=bankReconciliationInput.safeParse({month:data.month,bankVersionId:scope?.bankVersionId,expectedRevision:scope?.revision,ledgerFingerprint:scope?.ledgerFingerprint,periodEnd:scope?.periodEnd,openingMinor:signedStatementMinor(opening,data.currency),closingMinor:signedStatementMinor(closing,data.currency),statementReference:reference,attested});
  function reset(){setEditing(false);setOpening("");setClosing("");setReference("");setAttested(false);setError("");setUncertain(undefined);setReceiptId(undefined);}
  async function submit(event:FormEvent){
    event.preventDefault();if(lock.current||!current||!currentScope()||!scope?.canDeclare)return;
    const action=uncertain??(draft.success?draft.data:undefined);if(!action&&!receiptId)return;
    lock.current=true;setBusy(true);setError("");
    let id=receiptId;
    try{
      if(!id){setUncertain(action);const receipt=await command("/finance/cashbook/bank-reconciliation","POST",action,cashbookAcknowledgement);id=receipt.id;if(!currentScope())return;setReceiptId(id);}
      const {data:verified}=await requestApi(`/finance/cashbook?month=${data.month}`,cashbookMonth,{headers:webHeaders(actor.persona),cache:"no-store"});
      if(!currentScope())return;
      const actual=verified.bankReconciliation?.latest;
      if(!actual||actual.id!==id||(!action?false:actual.openingMinor!==action.openingMinor||actual.closingMinor!==action.closingMinor||actual.statementReference!==action.statementReference||actual.bankVersionId!==action.bankVersionId)){setError(ar?"لم يتم تأكيد الإقرار بعد. أعد التحقق دون تسجيل جديد.":"Erklärung noch nicht bestätigt. Erneut prüfen, nicht neu buchen.");return;}
      reset();setConfirmed(true);refresh();
    }catch(error){if(!currentScope())return;if(error instanceof ApiResponseError&&error.status<500&&error.status!==408&&error.status!==429&&!id){setUncertain(undefined);setAttested(false);setError(ar?"تغير السجل أو تعذر الحفظ. حدّث البيانات وراجعها.":"Buchungen geändert oder Speichern fehlgeschlagen. Daten aktualisieren und prüfen.");refresh();}else setError(ar?"النتيجة غير مؤكدة. أعد المحاولة نفسها.":"Ergebnis unklar. Dieselbe Anfrage erneut versuchen.");}
    finally{lock.current=false;if(currentScope())setBusy(false);}
  }
  return <section className={css.panel} aria-label={ar?"مطابقة كشف البنك":"Bankauszug abstimmen"}>
    <h2>{ar?"مطابقة كشف البنك":"Bankauszug abstimmen"}</h2><p>{ar?"إقرار يدوي من كشف الحساب؛ ليس رصيدًا مباشرًا ولا يغير الحركات.":"Manuelle Erklärung aus dem Kontoauszug; kein Live-Bankstand, keine Änderung der Buchungen."}</p>
    {latest&&<><p><bdi>{latest.maskedIban}</bdi> · <bdi>{financeDate(latest.periodEnd,locale)}</bdi> · {ar?"مرجع الكشف":"Auszugsreferenz"}: <bdi>{latest.statementReference}</bdi></p><div className={css.metrics}>{([[ar?"افتتاحي مصرّح":"Erklärter Anfangsbestand",latest.openingMinor],[ar?"ختامي مصرّح":"Erklärter Endbestand",latest.closingMinor],[ar?"صافي التسجيل وقت الإقرار":"Netto bei Erklärung",latest.recordedNetMinor],[ar?"الفرق":"Abweichung",latest.varianceMinor]] as const).map(([label,n])=><div key={label}><small>{label}</small><strong><bdi>{amount(n,latest.currency)}</bdi></strong></div>)}</div><p role="status">{matched?(latest.varianceMinor===0?(ar?"مطابق حسب الإقرار":"Laut Erklärung abgestimmt"):(ar?"يوجد فرق حسب الإقرار":"Abweichung laut Erklärung")):(ar?"إقرار سابق؛ لا يعد مطابقًا للسجل الحالي.":"Frühere Erklärung; nicht mit aktuellem Stand abgestimmt.")}</p></>}
    {!scope&&<p>{ar?"لا يمكن تحديد حساب واحد للحركات المسجلة. لا يمكن تسجيل مطابقة.":"Die erfassten Buchungen sind keinem eindeutigen Bankkonto zuordenbar. Keine Abstimmung möglich."}</p>}
    {confirmed&&<p role="status">{ar?"تم تأكيد حفظ الإقرار.":"Gespeicherte Erklärung bestätigt."}</p>}
    {scope?.canDeclare&&!editing&&<button type="button" className="plain-button" disabled={!current} onClick={()=>{setEditing(true);setConfirmed(false);}}>{ar?"إقرار مطابقة جديد":"Neue Erklärung"}</button>}
    {editing&&!scope&&<button type="button" className="plain-button" disabled={busy} onClick={event=>guarded.requestExit(reset,event.currentTarget,true)}>{ar?"إلغاء":"Abbrechen"}</button>}
    {editing&&scope&&<form className="auth-form" onSubmit={submit}><p><bdi>{scope.maskedIban}</bdi> · <bdi>{financeDate(scope.periodEnd,locale)}</bdi> · {ar?"صافي الحركات المسجلة":"Netto erfasst"} <bdi>{amount(scope.recordedNetMinor,scope.currency)}</bdi></p><fieldset disabled={busy||!!uncertain||!!receiptId||!current}>
      <label>{ar?"رصيد البداية من الكشف":"Anfangsbestand laut Auszug"}<input inputMode="decimal" maxLength={24} value={opening} onChange={e=>setOpening(e.target.value)}/></label>
      <label>{ar?"رصيد النهاية حتى التاريخ أعلاه":"Endbestand bis zum Datum oben"}<input inputMode="decimal" maxLength={24} value={closing} onChange={e=>setClosing(e.target.value)}/></label>
      <label>{ar?"مرجع كشف الحساب":"Auszugsreferenz"}<input maxLength={160} value={reference} onChange={e=>setReference(e.target.value)}/></label>
      <label><input type="checkbox" checked={attested} onChange={e=>setAttested(e.target.checked)}/>{ar?"أؤكد أن المبالغ لهذا الحساب والفترة من الكشف الأصلي.":"Ich bestätige die Beträge für dieses Konto und diesen Zeitraum aus dem Originalauszug."}</label>
    </fieldset>{draft.success&&<p>{ar?"الفرق المتوقع":"Erwartete Abweichung"} <bdi>{amount(draft.data.closingMinor-draft.data.openingMinor-scope.recordedNetMinor,scope.currency)}</bdi></p>}{error&&<p role="alert">{error}</p>}
    <button className="primary-button" disabled={busy||!current||(!draft.success&&!uncertain&&!receiptId)}>{receiptId?(ar?"إعادة التحقق":"Erneut prüfen"):uncertain?(ar?"إعادة المحاولة":"Erneut versuchen"):(ar?"حفظ الإقرار":"Erklärung speichern")}</button><button type="button" className="plain-button" disabled={busy} onClick={event=>guarded.requestExit(reset,event.currentTarget,true)}>{ar?"إلغاء":"Abbrechen"}</button></form>}{guarded.dialog}
  </section>;
}
function CashbookWriteForm({locale,data,current,owner,entry,close}:{locale:Locale;data:CashbookMonth;current:boolean;owner:string;entry?:FinanceLedgerEntry;close:(saved:CashbookMonth["entries"][number]|false)=>void}){
  const t=copy[locale],ar=locale==="ar",actor=useAccountScope(),command=useSchoolCommand(actor.persona);
  const [kind,setKind]=useState<z.infer<typeof cashMovementKind>>("expense"),[date,setDate]=useState(data.schoolDate),[amount,setAmount]=useState(""),[description,setDescription]=useState("");
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[attempted,setAttempted]=useState(false),[waitExit,setWaitExit]=useState(false);
  const [pendingProof,setPendingProof]=useState<{id:string;action:CashIntent}>();
  const [frozenAction,setFrozenAction]=useState<CashIntent>();
  const [mismatch,setMismatch]=useState(false);
  const lock=useRef(false),gate=useRef<AcademicDraftExitGate|null>(null),header=useRef<HTMLHeadingElement>(null),errorFocus=useRef<HTMLParagraphElement>(null);
  const scope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,data.month,owner]);
  const live=useRef(scope);live.current=scope;
  useLayoutEffect(()=>{live.current=scope;return()=>{live.current="";};},[scope]);
  const currentScope=()=>live.current===scope;
  useLayoutEffect(()=>{header.current?.focus({preventScroll:true});},[]);
  const reversing=owner!=="new";
  const dirty=!!(description.trim()||amount||kind!=="expense"||date!==data.schoolDate||pendingProof||frozenAction||mismatch);
  const guarded=useAcademicDraftExit({locale,gate,active:true,dirty,busy,flight:lock,pendingNote:()=>setWaitExit(true)});
  const minor=inputAmountMinor(amount,data.currency,100000000000000);
  const movement=cashMovementInput.safeParse({kind,date,amountMinor:minor,description});
  const reversal=cashMovementReversalInput.safeParse({movementId:entry?.id,reason:description});
  const outgoing=kind==="expense"||kind==="bank_deposit";
  const amountError=minor===null?(ar?"اكتب مبلغًا أكبر من صفر.":"Gib einen Betrag über 0 ein."):outgoing&&minor>data.balanceMinor?(ar?"المبلغ أكبر من رصيد الخزنة الحالي.":"Der Betrag ist höher als der aktuelle Kassenbestand."):"";
  const dateError=!schoolDateSchema.safeParse(date).success||date<"1900-01-01"||date>data.schoolDate?(ar?"اختر تاريخًا صحيحًا حتى اليوم.":"Wähle ein gültiges Datum bis heute."):"";
  const invalidNote=description.trim().length<3;
  const blocked=busy||!current||!!pendingProof||!!frozenAction||mismatch;
  function report(message:string){setError(message);requestAnimationFrame(()=>errorFocus.current?.focus());}
  async function verifyCashEntry(id:string,action:CashIntent){
    try{
      const path=`/finance/cashbook?month=${action.dateHint.slice(0,7)}` as const;
      let {data:receipt}=await requestApi(path,cashbookMonth,{headers:webHeaders(actor.persona),cache:"no-store"});
      if(!currentScope())return;
      let actual=receipt.entries.find(entry=>entry.id===id);
      if(!actual&&action.expect.reversalOf&&receipt.month!==receipt.schoolDate.slice(0,7)){
        ({data:receipt}=await requestApi("/finance/cashbook",cashbookMonth,{headers:webHeaders(actor.persona),cache:"no-store"}));
        if(!currentScope())return;
        actual=receipt.entries.find(entry=>entry.id===id);
      }
      if(!actual){report(ar?"لم تظهر الحركة في السجل بعد. أعد التحقق دون إعادة الحفظ.":"Die Buchung ist noch nicht sichtbar. Prüfe sie erneut, ohne zu speichern.");return;}
      if(receipt.currency!==action.expect.currency||!cashbookEntryMatches(actual,id,action.expect)){
        setPendingProof(undefined);setMismatch(true);
        report(ar?"الحركة غير مطابقة للبيانات. راجع السجل قبل أي محاولة أخرى.":"Die Buchung stimmt nicht mit den Daten überein. Prüfe den Verlauf vor einem weiteren Versuch.");
        return;
      }
      setPendingProof(undefined);setFrozenAction(undefined);close(actual);
    }catch{if(currentScope())report(ar?"تعذّر التحقق من تسجيل الحركة. أعد التحقق فقط.":"Die Buchung konnte nicht geprüft werden. Prüfe sie erneut.");}
  }
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(lock.current||!current||pendingProof||mismatch)return;
    setAttempted(true);setError("");setWaitExit(false);
    let action=frozenAction;
    if(!action){
      if(reversing&&reversal.success&&entry?.canReverse)action={path:"/finance/cashbook/reversals",input:reversal.data,dateHint:data.schoolDate,
        expect:{actorId:actor.accountId,currency:entry.currency,kind:"void",signedMinor:-entry.signedMinor,description:reversal.data.reason,reversalOf:entry.id}};
      if(!reversing&&movement.success&&!amountError&&!dateError&&!invalidNote)action={path:"/finance/cashbook",input:movement.data,dateHint:date,
        expect:{actorId:actor.accountId,currency:data.currency,kind,date,signedMinor:outgoing?-movement.data.amountMinor:movement.data.amountMinor,description:movement.data.description}};
      if(!action){const form=event.currentTarget;requestAnimationFrame(()=>form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());return;}
    }
    lock.current=true;setBusy(true);
    try{
      const receipt=await command(action.path,"POST",action.input,cashbookAcknowledgement);
      if(!currentScope())return;
      setFrozenAction(undefined);setPendingProof({id:receipt.id,action});
      await verifyCashEntry(receipt.id,action);
    }catch(problem){
      if(!currentScope())return;
      if(problem instanceof ApiResponseError&&problem.status<500&&![408,429].includes(problem.status)){
        setFrozenAction(undefined);report(timetableError(locale,problem));
      }else{
        setFrozenAction(action);
        report(ar?"لم يصل الرد. ستستخدم إعادة المحاولة نفس بيانات الحركة.":"Die Antwort fehlt. Wiederhole dieselbe Buchung ohne Änderungen.");
      }
    }finally{lock.current=false;setBusy(false);setWaitExit(false);}
  }
  return <div className={`${css.panel} auth-form`}>
    <ActiveTask/>
    <h2 ref={header} tabIndex={-1}>{reversing?(ar?"تصحيح الحركة":"Buchung korrigieren"):t.new}</h2>
    {guarded.dialog}
    {waitExit&&<p role="status">{ar?"انتظر اكتمال التسجيل.":"Warte, bis der Vorgang abgeschlossen ist."}</p>}
    {error&&<p tabIndex={-1} ref={errorFocus} role="alert">{error}</p>}
    {pendingProof||mismatch?<NativeActionGroup>
      {pendingProof&&<NativeButton busy={busy} busyLabel={t.save} onClick={()=>{
        if(lock.current)return;lock.current=true;setBusy(true);
        void verifyCashEntry(pendingProof.id,pendingProof.action).finally(()=>{lock.current=false;setBusy(false);});
      }}>{ar?"تحقق من الحركة":"Buchung prüfen"}</NativeButton>}
      <NativeButton disabled={busy} onClick={event=>guarded.requestExit(()=>close(false),event.currentTarget,true)}>{ar?"عودة":"Zurück"}</NativeButton>
    </NativeActionGroup>:<form className="auth-form" onSubmit={submit} noValidate>
      {reversing&&entry?<p>{ar?"سيتم تسجيل حركة عكسية بتاريخ اليوم مع الاحتفاظ بالحركة الأصلية.":"Eine Gegenbuchung mit heutigem Datum wird erfasst. Die ursprüngliche Buchung bleibt erhalten."} · <bdi dir="ltr">{entry.signedMinor>0?"−":"+"}{financeAmount(Math.abs(entry.signedMinor),entry.currency,locale)}</bdi></p>:<>
        <label>{t.type}<NativeScopeSelect value={kind} disabled={blocked} onChange={event=>setKind(cashMovementKind.parse(event.target.value))}>{cashMovementKind.options.map(value=><option key={value} value={value}>{t[value]}</option>)}</NativeScopeSelect></label>
        {outgoing&&<p>{ar?"المتاح في الخزنة":"Verfügbar in der Kasse"} · <bdi dir="ltr">{financeAmount(Math.max(0,data.balanceMinor),data.currency,locale)}</bdi></p>}
        <label>{t.amount}<input inputMode="decimal" dir="ltr" value={amount} disabled={blocked} aria-invalid={attempted&&!!amountError} onChange={event=>setAmount(event.target.value)}/></label>
        {attempted&&amountError&&<p role="alert">{amountError}</p>}
        <FinanceDateField locale={locale} label={t.date} type="date" min="1900-01-01" max={data.schoolDate} value={date} disabled={blocked} aria-invalid={attempted&&!!dateError} onChange={event=>setDate(event.target.value)}/>
        {attempted&&dateError&&<p role="alert">{dateError}</p>}
        {kind==="bank_deposit"&&<p>{ar?"نقل نقدي للبنك، وليس إيرادًا جديدًا.":"Umbuchung zur Bank, keine neue Einnahme."}</p>}
      </>}
      <label>{reversing?(ar?"سبب التصحيح":"Grund der Korrektur"):t.description}
        <textarea dir="auto" value={description} maxLength={500} disabled={blocked} aria-invalid={attempted&&invalidNote} onChange={event=>setDescription(event.target.value)}/>
      </label>
      {attempted&&invalidNote&&<p role="alert">{ar?"اكتب وصفًا من ٣ حروف على الأقل.":"Gib eine Beschreibung mit mindestens 3 Zeichen ein."}</p>}
      <NativeActionGroup>
        <NativeButton type="submit" variant={reversing?"destructive":"primary"} disabled={!current} busy={busy} busyLabel={t.save}>
          {frozenAction?(ar?"أعد نفس محاولة الحفظ":"Dieselbe Buchung erneut versuchen"):reversing?(ar?"تأكيد التصحيح":"Korrektur bestätigen"):t.save}</NativeButton>
        <NativeButton disabled={busy} onClick={event=>guarded.requestExit(()=>close(false),event.currentTarget,true)}>{ar?"إلغاء":"Abbrechen"}</NativeButton>
      </NativeActionGroup>
    </form>}
  </div>;
}
