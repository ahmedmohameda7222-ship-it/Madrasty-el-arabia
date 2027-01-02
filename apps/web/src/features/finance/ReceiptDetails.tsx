"use client";

import { NativeActionGroup, NativeButton, NativeChoiceRow, NativeScopeSelect, NativeSurface } from "../../ui/NativeControls";
import { ActiveTask } from "../../ui/ScreenMode";
import { AsyncRegion,AsyncSurface } from "@/ui/AsyncSurface";
import css from "./FinanceWorkspace.module.css";

import Link from "next/link";
import {useLayoutEffect,useRef,useState,type FormEvent} from "react";
import {receiptAllocationInput,receiptDetail,receiptMutation,receiptReversalInput,receiptRefundInput,receiptRefundResult,receiptOptions,type Locale,type ReceiptStaffDetail} from "@madrasty/contracts";
import {ApiResponseError,requestApi} from "@/api/client";
import {useSchoolCommand} from "@/api/commands";
import {TimetableRead,timetableError,useTimetableRead} from "@/features/school/timetable/shared";
import {useAccountScope} from "@/ui/AccountScope";
import {webHeaders} from "@/api/client-headers";
import {useAcademicDraftExit,type AcademicDraftExitGate} from "@/features/academics/shared";
import {FinanceDateField,financeDate} from "./FinanceDateField";
import {ConfirmedAt} from "@/ui/RecordValues";
import {financeAmount,inputAmountMinor} from "./invoice-ui";
import {InvoicePicker,receiptCopy,type InvoiceCandidate} from "./receipt-ui";

export function ReceiptDetails({locale,id,staff,returnHref}:{locale:Locale;id:string;staff:boolean;returnHref?:string}){
  const text=receiptCopy[locale],root=`/${locale}/school/more`;
  function allocatedInvoiceHref(invoice:string){
    if(staff||!returnHref)return `${root}/invoices?invoice=${invoice}`;
    const source=new URL(returnHref,"https://school.invalid"),context=source.searchParams;
    const params=new URLSearchParams({invoice});
    if(source.pathname===`${root}/finance-reports`)params.set("returnFinanceOverview","1");
    for(const key of ["student","period","returnChild","returnFamily","returnFinanceOverview","view","from"]){const value=context.get(key);if(value)params.set(key,value);}
    return `${root}/invoices?${params}`;
  }
  const [version,setVersion]=useState(0),[notice,setNotice]=useState("");
  const [receiptEditor,setReceiptEditor]=useState<"correction"|"refund">();
  const editorOrigin=useRef<string|undefined>(undefined),receiptHeading=useRef<HTMLHeadingElement>(null);
  const receiptSurface=useRef<HTMLElement>(null),receiptIdentity=useRef(id);
  receiptIdentity.current=id;
  function discardEditor(message?:string){
    setReceiptEditor(undefined);
    if(message){setNotice(message);setVersion(n=>n+1);}
    const requested=editorOrigin.current,owner=receiptSurface.current;
    requestAnimationFrame(()=>{
      if(!owner||receiptSurface.current!==owner||receiptIdentity.current!==id||editorOrigin.current!==requested)return;
      const opener=requested?owner.querySelector<HTMLButtonElement>("#"+CSS.escape(requested)):null;
      if(opener?.isConnected&&!opener.disabled)opener.focus();
      else receiptHeading.current?.focus();
    });
  }
  const details=useTimetableRead(`/finance/receipts/${id}`,receiptDetail,version);
  return <section ref={receiptSurface} className={`${css.workspace} auth-form`} data-finance-audience={staff ? undefined : "guardian"}>
    <h1 ref={receiptHeading} tabIndex={-1}>{text.title}</h1>
    <Link className="plain-button" href={returnHref??`${root}/${staff?"receipts?view=cashbook":"invoices"}`}>{text.back}</Link>
    {notice&&<p role="status">{notice}</p>}
    <AsyncRegion shape="detail"><TimetableRead locale={locale} result={details} showRefresh>{item=>{
      if(item.id!==id||item.scope!==(staff?"staff":"payer"))return <AsyncSurface locale={locale} state={{kind:"error",retry:details.retry}}/>;
      const receiptCurrent=!details.pending&&!details.value?.error&&details.value?.readRevision===version;
      const receiptActionsCurrent=receiptCurrent&&!receiptEditor;
      const money=(value:number)=><bdi dir="ltr">{financeAmount(value,item.currency,locale)}</bdi>;
      return <div className="auth-form">
        <h2><bdi>{item.receiptNumber}</bdi></h2>
        {receiptActionsCurrent&&<a className="plain-button" href={`/api/v1/finance/receipts/${item.id}/pdf?locale=${locale}`} download>{locale==="ar"?"تحميل إثبات السداد PDF":"Zahlungsbestätigung als PDF"}</a>}
        <p>{text[item.method]} · <bdi>{financeDate(item.receivedDate,locale)}</bdi></p>
        <ConfirmedAt locale={locale} value={item.recordedAt}/>
        <NativeSurface variant="metric" className={css.balance}><small>{text.total}</small><strong>{money(item.amountMinor)}</strong></NativeSurface>
        {item.scope==="staff"&&<>
          <p>{text[item.state]} · <bdi>{item.externalReceiptRef}</bdi></p>
          <p>{text.active} · {money(item.activeMinor)}</p>
          {item.remainderMinor>0&&<p>{text.remainder} · {money(item.remainderMinor)}</p>}
          {item.suggestedInvoiceId&&<Link href={`${root}/invoices?invoice=${item.suggestedInvoiceId}`}>{text.forInvoice}</Link>}
        </>}
        <p>{text.applied} · {money(item.appliedMinor)}</p>
        {!!item.refunds?.length&&<div className={css.panel}><h3>{locale==="ar"?"المبالغ المرتجعة":"Erstattungen"}</h3>{item.refunds.map(refund=><p key={refund.id}><bdi>{financeDate(refund.refundedDate,locale)}</bdi> · {money(refund.amountMinor)}</p>)}</div>}
        <h3>{text.allocations}</h3>
        <ul className="group-list">{item.allocations.map((allocation)=><li key={allocation.id} className="timetable-day">
          <p><bdi>{allocation.studentName}</bdi> · <bdi>{allocation.studentNumber}</bdi> · <bdi>{financeDate(allocation.period,locale,"month")}</bdi></p>
          <p><Link href={allocatedInvoiceHref(allocation.invoiceId)}><bdi>{allocation.invoiceNumber}</bdi></Link> · {money(allocation.amountMinor)}</p>
          <ConfirmedAt locale={locale} value={allocation.postedAt}/>
          {allocation.reversedAt&&<p>{text.correction} <bdi>{new Date(allocation.reversedAt).toLocaleDateString(locale==="ar"?"ar":"de-DE")}</bdi></p>}
          {allocation.reason&&<p><bdi>{allocation.reason}</bdi></p>}
        </li>)}</ul>
        {item.scope==="staff"&&<>
          {item.canPost&&item.state!=="voided"&&!receiptEditor&&<NativeActionGroup>
            {item.activeMinor>0&&<button id="receipt-refund-open" className="plain-button" type="button" disabled={!receiptCurrent}
              onClick={event=>{editorOrigin.current=event.currentTarget.id;setNotice("");setReceiptEditor("refund");}}>{locale==="ar"?"تسجيل مبلغ مرتجع":"Erstattung erfassen"}</button>}
            <button id="receipt-correction-open" className="plain-button" type="button" disabled={!receiptCurrent}
              onClick={event=>{editorOrigin.current=event.currentTarget.id;setNotice("");setReceiptEditor("correction");}}>{locale==="ar"?"تصحيح تسجيل السداد":"Zahlungsbuchung korrigieren"}</button>
          </NativeActionGroup>}
          {item.canPost&&receiptEditor==="refund"&&<RefundSection key={item.id} locale={locale} item={item} current={receiptCurrent} close={discardEditor} reload={details.retry}/>}
          {item.canPost&&receiptEditor==="correction"&&<ReceiptActions key={item.id} locale={locale} item={item} current={receiptCurrent} close={discardEditor} reload={details.retry}/>}
          <details className={css.disclosure}><summary>{text.history}</summary><ul className="group-list">{item.history.map((entry)=><li key={entry.revision}>
            <p>{entry.kind==="record"?text.recorded:entry.kind==="allocate"?text.allocateEvent:entry.kind==="unapply"?text.reversed:entry.kind==="refund"?text.refund:text.voidEvent}</p>
            <ConfirmedAt locale={locale} value={entry.postedAt}/>
            {entry.reason&&<p><bdi>{entry.reason}</bdi></p>}
          </li>)}</ul></details>
        </>}
      </div>;
    }}</TimetableRead></AsyncRegion>
  </section>;
}

type AllocationInput=ReturnType<typeof receiptAllocationInput.parse>;
type ReversalInput=ReturnType<typeof receiptReversalInput.parse>;
type Proposal={endpoint:"allocations";input:AllocationInput}|{endpoint:"reversals";input:ReversalInput};

type Result=ReturnType<typeof receiptMutation.parse>;
type RefundInput=ReturnType<typeof receiptRefundInput.parse>;
type RefundResult=ReturnType<typeof receiptRefundResult.parse>;
type ReceiptProof=(after:ReceiptStaffDetail)=>boolean;
type RunReceiptAction=()=>Promise<ReceiptProof>;
function reviewedAllocationIds(before:ReceiptStaffDetail,proposal:Proposal){
  return proposal.endpoint==="reversals"?before.allocations.filter(item=>!item.reversedAt&&
    (proposal.input.kind==="void_receipt"||proposal.input.allocationIds.includes(item.id))).map(item=>item.id):[];
}
function receiptActionMatches(posted:Result,before:ReceiptStaffDetail,proposal:Proposal){
  if(posted.id!==before.id||posted.revision!==before.revision+1)return false;
  if(proposal.endpoint==="allocations"){
    const expected=proposal.input.lines;
    const remainder=before.remainderMinor-expected.reduce((total,row)=>total+row.amountMinor,0);
    return posted.remainderMinor===remainder&&posted.state===(remainder?"needs_matching":"allocated")&&posted.items.length===expected.length&&
      new Set(posted.items.map(row=>row.invoiceId)).size===expected.length&&posted.items.every(row=>expected.some(line=>
        line.invoiceId===row.invoiceId&&row.invoiceRevision===line.invoiceRevision+1));
  }
  const ids=reviewedAllocationIds(before,proposal);
  const added=before.allocations.filter(row=>ids.includes(row.id)).reduce((total,row)=>total+row.amountMinor,0);
  const rest=proposal.input.kind==="void_receipt"?0:before.remainderMinor+added;
  return posted.state===(proposal.input.kind==="void_receipt"?"voided":rest?"needs_matching":"allocated")&&posted.remainderMinor===rest&&
    posted.items.length===ids.length&&new Set(posted.items.map(row=>row.allocationId)).size===ids.length&&posted.items.every(row=>ids.includes(row.allocationId));
}
function receiptActionReadback(after:ReceiptStaffDetail,posted:Result,proposal:Proposal){
  if(after.id!==posted.id||after.revision!==posted.revision||after.state!==posted.state||after.remainderMinor!==posted.remainderMinor)return false;
  return posted.items.every(row=>after.allocations.some(entry=>row.allocationId===entry.id&&row.invoiceId===entry.invoiceId&&
    (proposal.endpoint==="reversals"?entry.reversedAt!==null:entry.reversedAt===null&&proposal.input.lines.some(line=>line.invoiceId===row.invoiceId&&line.amountMinor===entry.amountMinor))));
}
function refundReceiptMatches(after:ReceiptStaffDetail,before:ReceiptStaffDetail,input:RefundInput,result:RefundResult){
  const allocated=before.allocations.find(row=>row.id===input.allocationId&&!row.reversedAt);
  const refundDelta=!allocated?1:input.amountMinor===allocated.amountMinor?2:3;
  return after.id===before.id&&result.revision===before.revision+refundDelta&&after.revision===result.revision&&
    after.activeMinor===before.activeMinor-input.amountMinor&&!!after.refunds?.some(item=>item.id===result.id&&
      item.amountMinor===input.amountMinor&&item.refundedDate===input.refundedDate);
}
function useReceiptEditor({locale,item,current,dirty,close,reload}:{locale:Locale;item:ReceiptStaffDetail;current:boolean;dirty:boolean;close:(message?:string)=>void;reload:()=>void}){
  const ar=locale==="ar",actor=useAccountScope();
  const actorScope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,item.id]);
  const live=useRef(actorScope);live.current=actorScope;
  useLayoutEffect(()=>{live.current=actorScope;return()=>{live.current="";};},[actorScope]);
  const lock=useRef(false),gate=useRef<AcademicDraftExitGate|null>(null),receiptTaskFocus=useRef<HTMLHeadingElement>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[pendingExit,setPendingExit]=useState(false);
  const [pendingVerification,setPendingVerification]=useState<{verify:ReceiptProof;message:string}>();
  const [frozenReceiptAction,setFrozenReceiptAction]=useState<{run:RunReceiptAction;message:string}>();
  const [mismatch,setMismatch]=useState(false);
  const [revision]=useState(item.revision);
  const outdated=item.revision!==revision;
  const editable=current&&!outdated&&!busy&&!pendingVerification&&!mismatch&&!frozenReceiptAction;
  const guarded=useAcademicDraftExit({locale,gate,active:true,dirty:dirty||!!pendingVerification||!!frozenReceiptAction||mismatch,busy,flight:lock,pendingNote:()=>setPendingExit(true),ownerRestoresFocusOnDiscard:true});
  useLayoutEffect(()=>{receiptTaskFocus.current?.focus({preventScroll:true});},[]);
  async function verify(verification:{verify:ReceiptProof;message:string}){
    try{
      const {data}=await requestApi(`/finance/receipts/${item.id}`,receiptDetail,{headers:webHeaders(actor.persona),cache:"no-store"});
      if(live.current!==actorScope)return;
      if(data.scope!=="staff"||!verification.verify(data)){
        setPendingVerification(undefined);setMismatch(true);
        setError(ar?"الإيصال غير مطابق للتصحيح. راجع السجل قبل تسجيل عملية أخرى.":"Der Beleg stimmt nicht mit der Änderung überein. Prüfe den Verlauf vor einer weiteren Buchung.");
        return;
      }
      setPendingVerification(undefined);setError("");close(verification.message);
    }catch{if(live.current===actorScope)setError(ar?"تعذّر التحقق من الإيصال. أعد التحقق فقط.":"Der Beleg konnte noch nicht geprüft werden. Prüfe nur den Beleg erneut.");}
  }
  async function run(execute:RunReceiptAction,message:string){
    if(lock.current||!current||outdated||pendingVerification||mismatch)return;
    const operation=frozenReceiptAction??{run:execute,message};
    lock.current=true;setBusy(true);setError("");setPendingExit(false);
    try{
      const proof=await operation.run();
      if(live.current!==actorScope)return;
      const verification={verify:proof,message:operation.message};
      setFrozenReceiptAction(undefined);setPendingVerification(verification);
      await verify(verification);
    }catch(problem){
      if(live.current!==actorScope)return;
      if(problem instanceof ApiResponseError&&problem.status<500&&![408,429].includes(problem.status)){
        setFrozenReceiptAction(undefined);
        setError(timetableError(locale,problem));if(problem.status===409)reload();
      }else{
        setFrozenReceiptAction(operation);
        setError(ar?"لم يصل الرد. أعد نفس محاولة التسجيل دون تغييرات.":"Die Antwort fehlt. Wiederhole exakt denselben Vorgang ohne Änderungen.");
      }
    }finally{lock.current=false;setBusy(false);setPendingExit(false);}
  }
  const status=<>{guarded.dialog}
    {pendingExit&&<p role="status">{ar?"انتظر اكتمال الحفظ.":"Warte, bis gespeichert wurde."}</p>}
    {outdated&&<p role="alert">{ar?"اتغير الإيصال. اخرج من التعديل وراجع النسخة الحالية.":"Der Beleg hat sich geändert. Beende die Bearbeitung und prüfe die aktuelle Revision."}</p>}
    {error&&<p role="alert">{error}</p>}
    {pendingVerification&&<NativeButton busy={busy} busyLabel={ar?"جارٍ التحقق":"Wird geprüft"} onClick={()=>{
      if(lock.current)return;lock.current=true;setBusy(true);
      void verify(pendingVerification).finally(()=>{lock.current=false;setBusy(false);});
    }}>{ar?"تحقّق من الإيصال":"Beleg prüfen"}</NativeButton>}
    {frozenReceiptAction&&<NativeButton disabled={!current||outdated} busy={busy} busyLabel={ar?"جارٍ الحفظ":"Wird gespeichert"}
      onClick={()=>void run(frozenReceiptAction.run,frozenReceiptAction.message)}>{ar?"أعد نفس المحاولة":"Denselben Vorgang wiederholen"}</NativeButton>}
  </>;
  return {editable,busy,status,run,receiptTaskFocus,hideForm:!!pendingVerification||!!frozenReceiptAction||mismatch,
    close: (origin:HTMLElement)=>guarded.requestExit(()=>close(),origin,true)};
}

function ReceiptActions({locale,item,current,close,reload}:{locale:Locale;item:ReceiptStaffDetail;current:boolean;close:(message?:string)=>void;reload:()=>void}){
  const text=receiptCopy[locale],command=useSchoolCommand(useAccountScope().persona);
  const [tab,setTab]=useState<"allocate"|"unapply"|"void_receipt">("allocate");
  const [rows,setRows]=useState<{invoice:InvoiceCandidate;amount:string}[]>([]);
  const [selected,setSelected]=useState<string[]>([]),[reason,setReason]=useState("");
  const [preview,setPreview]=useState<Proposal>();
  const editor=useReceiptEditor({locale,item,current,dirty:!!preview||!!rows.length||!!selected.length||!!reason.trim(),close,reload});
  const {currency}=item,active=item.allocations.filter((entry)=>!entry.reversedAt);
  const allocation=receiptAllocationInput.safeParse({revision:item.revision,lines:rows.map(({invoice,amount})=>({
    invoiceId:invoice.id,invoiceRevision:invoice.revision,amountMinor:inputAmountMinor(amount,currency,invoice.balanceMinor),
  }))});
  const total=allocation.data?.lines.reduce((sum,entry)=>sum+entry.amountMinor,0)??0;
  const reversal=receiptReversalInput.safeParse({revision:item.revision,kind:tab,reason,...(tab==="unapply"?{allocationIds:selected}:{})});
  let candidate:Proposal|undefined;
  if(tab==="allocate"&&allocation.success&&rows.every(row=>row.invoice.currency===currency&&row.invoice.state!=="cancelled")&&total<=item.remainderMinor)candidate={endpoint:"allocations",input:allocation.data};
  if(tab!=="allocate"&&reversal.success&&(tab==="unapply"?selected.every(id=>active.some(row=>row.id===id)):!item.refunds?.length))candidate={endpoint:"reversals",input:reversal.data};
  const money=(value:number)=><bdi dir="ltr">{financeAmount(value,currency,locale)}</bdi>;
  const amountText=(value:number)=>financeAmount(value,currency).split(" ")[0];
  function choose(selectedTab:typeof tab){
    if(editor.editable){setTab(selectedTab);setPreview(undefined);}
  }
  function review(event:FormEvent){
    event.preventDefault();
    if(candidate&&editor.editable)setPreview(candidate);
  }
  function confirm(){
    if(!preview||!editor.editable)return;
    const reviewed=preview;
    void editor.run(async()=>{
      const posted=await command(`/finance/receipts/${item.id}/${reviewed.endpoint}`,"POST",reviewed.input,receiptMutation);
      return after=>receiptActionMatches(posted,item,reviewed)&&receiptActionReadback(after,posted,reviewed);
    },reviewed.endpoint==="allocations"?text.allocateEvent:text.corrected);
  }
  const adjustment=new Map<string,{number:string;before:number|null;add:number}>();
  if(preview?.endpoint==="reversals"){
    const {input}=preview;
    for(const one of active){
      if(input.kind==="unapply"&&!input.allocationIds.includes(one.id))continue;
      const existing=adjustment.get(one.invoiceId);
      adjustment.set(one.invoiceId,{number:one.invoiceNumber,before:one.invoiceBalanceMinor,add:(existing?.add??0)+one.amountMinor});
    }
  }
  return <div className="auth-form">
    <ActiveTask/>
    <h2 ref={editor.receiptTaskFocus} tabIndex={-1}>{locale==="ar"?"تصحيح تسجيل السداد":"Zahlungsbuchung korrigieren"}</h2>
    <NativeButton disabled={editor.busy} onClick={event=>editor.close(event.currentTarget)}>{text.back}</NativeButton>
    {editor.status}
    {editor.hideForm?null:preview?<div className="notice auth-form">
      <h3>{text.preview} · {text[tab]}</h3>
      {preview.endpoint==="allocations"?<>
        {preview.input.lines.map((line)=>{
          const invoice=rows.find((entry)=>entry.invoice.id===line.invoiceId)!.invoice;
          return <p key={line.invoiceId}><bdi>{invoice.invoiceNumber}</bdi> · {text.current} {money(invoice.balanceMinor)} · {text.after} {money(invoice.balanceMinor-line.amountMinor)}</p>;
        })}
        <p>{text.remainder} · {money(item.remainderMinor-total)}</p>
      </>:<>
        {[...adjustment.values()].map((one)=><p key={one.number}><bdi>{one.number}</bdi> · {one.before===null?money(one.add):<>{text.current} {money(one.before)} · {text.after} {money(one.before+one.add)}</>}</p>)}
        <p>{text.remainder} · {money(preview.input.kind==="void_receipt"?0:item.remainderMinor+[...adjustment.values()].reduce((sum,one)=>sum+one.add,0))}</p>
        <p>{text.reverseHint}</p><p><bdi>{preview.input.reason}</bdi></p>
      </>}
      <NativeActionGroup>
        <NativeButton variant="primary" disabled={!editor.editable} busy={editor.busy} busyLabel={locale==="ar"?"جارٍ الحفظ":"Wird gespeichert"} onClick={confirm}>{text.confirm}</NativeButton>
        <NativeButton disabled={editor.busy} onClick={()=>setPreview(undefined)}>{text.edit}</NativeButton>
      </NativeActionGroup>
    </div>:<>
      <div className="header-actions">
        {item.remainderMinor>0&&<button type="button" className="plain-button" aria-pressed={tab==="allocate"} onClick={()=>choose("allocate")}>{text.allocate}</button>}
        {active.length>0&&<button type="button" className="plain-button" aria-pressed={tab==="unapply"} onClick={()=>choose("unapply")}>{text.unapply}</button>}
        {!item.refunds?.length&&<button type="button" className="plain-button" aria-pressed={tab==="void_receipt"} onClick={()=>choose("void_receipt")}>{text.void_receipt}</button>}
      </div>
      {editor.editable&&tab==="allocate"&&item.remainderMinor>0&&<InvoicePicker locale={locale} currency={currency} payerInvoice={item.allocations[0]?.invoiceId??item.suggestedInvoiceId??rows[0]?.invoice.id} exclude={rows.map((row)=>row.invoice.id)}
        onPick={invoice=>{const amount=Math.min(invoice.balanceMinor,item.remainderMinor-total,20000000000000);if(amount>0&&rows.length<100&&!rows.some(row=>row.invoice.id===invoice.id))setRows(list=>[...list,{invoice,amount:amountText(amount)}]);}}/>}
      {(tab!=="allocate"||item.remainderMinor>0)&&<form className="auth-form" onSubmit={review}>
        {tab==="allocate"?rows.map((row,index)=><div key={row.invoice.id} className="timetable-day">
          <p><bdi>{row.invoice.invoiceNumber}</bdi> · <bdi>{row.invoice.studentName}</bdi> · {money(row.invoice.balanceMinor)}</p>
          <label>{text.amount}<input dir="ltr" inputMode="decimal" value={row.amount} maxLength={22}
            onChange={(event)=>setRows((list)=>list.map((one,i)=>i===index?{...one,amount:event.target.value}:one))}/></label>
          <button type="button" className="plain-button" onClick={()=>setRows((list)=>list.filter((_,i)=>i!==index))}>{text.remove}</button>
        </div>):<>
          {tab==="unapply"&&active.map((one)=><NativeChoiceRow key={one.id} checked={selected.includes(one.id)}
            onChange={(event)=>setSelected((list)=>event.target.checked?[...list,one.id]:list.filter((id)=>id!==one.id))}>
            <bdi>{one.invoiceNumber}</bdi> · <bdi>{one.studentName}</bdi> · {money(one.amountMinor)}
          </NativeChoiceRow>)}
          <label>{text.reason}<textarea value={reason} maxLength={500} minLength={3} required onChange={(event)=>setReason(event.target.value)}/></label>
          <p>{text.reverseHint}</p>
        </>}
        <button type="submit" className="primary-button" disabled={!candidate||!editor.editable}>{text.preview}</button>
      </form>}
    </>}
  </div>;
}

function RefundSection({locale,item,current,close,reload}:{locale:Locale;item:ReceiptStaffDetail;current:boolean;close:(message?:string)=>void;reload:()=>void}){
  const options=useTimetableRead("/finance/receipt-options",receiptOptions);
  return <><ActiveTask/><AsyncRegion shape="settings"><TimetableRead locale={locale} result={options} showRefresh>{setup=>
    <RefundForm locale={locale} item={item} today={setup.schoolDate} current={current&&!options.pending&&!options.value?.error} close={close} reload={reload}/>}
  </TimetableRead></AsyncRegion></>;
}
function RefundForm({locale,item,today,current,close,reload}:{locale:Locale;item:ReceiptStaffDetail;today:string;current:boolean;close:(message?:string)=>void;reload:()=>void}){
  const ar=locale==="ar",actor=useAccountScope(),command=useSchoolCommand(actor.persona),cashRef=useRef("CASH-REFUND-"+crypto.randomUUID());
  const active=item.allocations.filter(a=>!a.reversedAt),initial=active[0];
  const initialAmount=initial?financeAmount(initial.amountMinor,item.currency).split(" ")[0]:"";
  const [selected,setSelected]=useState(initial?.id??""),[amount,setAmount]=useState(initialAmount),
    [date,setDate]=useState(today),[reason,setReason]=useState(""),[reference,setReference]=useState(""),[attempted,setAttempted]=useState(false);
  const editor=useReceiptEditor({locale,item,current,dirty:selected!==(initial?.id??"")||amount!==initialAmount||date!==today||!!reason||!!reference,close,reload});
  const target=active.find(a=>a.id===selected),maximum=target?.amountMinor??item.remainderMinor;
  const minor=inputAmountMinor(amount,item.currency,maximum);
  const input=receiptRefundInput.safeParse({revision:item.revision,allocationId:target?.id,amountMinor:minor,refundedDate:date,
    externalRefundRef:item.method==="cash"?cashRef.current:reference,reason,verified:true});
  function save(event:FormEvent){
    event.preventDefault();setAttempted(true);
    if(!editor.editable||!input.success||date<item.receivedDate||date>today||!!selected&&!target)return;
    const proposal=input.data;
    void editor.run(async()=>{
      const result=await command(`/finance/receipts/${item.id}/refunds`,"POST",proposal,receiptRefundResult);
      return after=>refundReceiptMatches(after,item,proposal,result);
    },ar?"تم تسجيل رد المبلغ":"Erstattung erfasst");
  }
  return <>
    <h2 tabIndex={-1} ref={editor.receiptTaskFocus}>{ar?"تسجيل مبلغ مرتجع":"Erstattung erfassen"}</h2>
    <NativeButton disabled={editor.busy} onClick={event=>editor.close(event.currentTarget)}>{ar?"رجوع":"Zurück"}</NativeButton>
    {editor.status}
    {!editor.hideForm&&<form className="auth-form" noValidate onSubmit={save}>
      <p>{ar?"سجل هذه العملية فقط بعد رد المبلغ بالفعل. الفاتورة المرتبطة ترجع مستحقة بقيمة المبلغ المرتجع.":"Nur nach tatsächlich erfolgter Rückzahlung erfassen. Der erstattete Betrag wird auf der zugehörigen Rechnung wieder offen."}</p>
      <p>{item.method==="cash"?(ar?"رد نقدي من الخزنة":"Barauszahlung aus der Kasse"):(ar?"رد بتحويل بنكي":"Bankerstattung")}</p>
      {active.length>0&&<label>{ar?"الفاتورة":"Rechnung"}<NativeScopeSelect value={selected} disabled={!editor.editable} onChange={event=>{
        const id=event.target.value,a=active.find(row=>row.id===id);setSelected(id);setAmount(financeAmount(a?.amountMinor??item.remainderMinor,item.currency).split(" ")[0]);
      }}>{active.map(a=><option key={a.id} value={a.id}>{a.studentName} · {a.invoiceNumber} · {financeAmount(a.amountMinor,item.currency,locale)}</option>)}
      {item.remainderMinor>0&&<option value="">{ar?"مبلغ غير مخصص":"Nicht zugeordneter Betrag"}</option>}</NativeScopeSelect></label>}
      <label>{ar?"المبلغ المرتجع":"Erstattungsbetrag"}<input inputMode="decimal" dir="ltr" value={amount} disabled={!editor.editable} aria-invalid={attempted&&minor===null} onChange={event=>setAmount(event.target.value)}/></label>
      {attempted&&minor===null&&<p role="alert">{ar?"اكتب مبلغًا صحيحًا لا يتجاوز المبلغ المتاح.":"Gib einen gültigen Betrag bis zum verfügbaren Betrag ein."}</p>}
      <FinanceDateField locale={locale} label={ar?"تاريخ الاسترداد":"Erstattungsdatum"} type="date" min={item.receivedDate} max={today} value={date} disabled={!editor.editable} onChange={event=>setDate(event.target.value)}/>
      {attempted&&(!date||date<item.receivedDate||date>today)&&<p role="alert">{ar?"اختر تاريخًا صحيحًا.":"Wähle ein gültiges Datum."}</p>}
      {item.method==="bank"&&<label>{ar?"مرجع التحويل":"Buchungsreferenz"}<input value={reference} dir="auto" maxLength={160} disabled={!editor.editable} onChange={event=>setReference(event.target.value)}/></label>}
      <label>{ar?"سبب الاسترداد":"Erstattungsgrund"}<textarea value={reason} dir="auto" maxLength={500} disabled={!editor.editable} onChange={event=>setReason(event.target.value)}/></label>
      {attempted&&!input.success&&minor!==null&&<p role="alert">{ar?"راجع التاريخ والسبب ومرجع التحويل.":"Prüfe Datum, Grund und Buchungsreferenz."}</p>}
      <NativeButton type="submit" variant="primary" disabled={!editor.editable} busy={editor.busy} busyLabel={ar?"جارٍ الحفظ":"Wird gespeichert"}>{ar?"تأكيد رد المبلغ":"Erstattung bestätigen"}</NativeButton>
    </form>}
  </>;
}
