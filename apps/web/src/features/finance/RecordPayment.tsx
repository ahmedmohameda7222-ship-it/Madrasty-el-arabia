"use client";

import css from "./FinanceWorkspace.module.css";
import simpleCss from "./SimplePayment.module.css";
import {Icon} from "@/ui/Icon";
import {FinanceDateField,financeDate} from "./FinanceDateField";

import Link from "next/link";
import {useRouter} from "next/navigation";
import {useEffect,useLayoutEffect,useRef,useState,type FormEvent} from "react";
import {hasExactReceiptAllocations,invoiceDetail,receiptMutation,receiptDetail,receiptOptions,recordReceiptInput,schoolDateSchema,type Locale} from "@madrasty/contracts";
import {PaymentRecoveryNotice,usePaymentRecovery,type PaymentRecoveryOwner} from "./PaymentRecovery";
import {ApiResponseError,requestApi} from "@/api/client";
import {TimetableRead,timetableError,useTimetableRead} from "@/features/school/timetable/shared";
import {useAccountScope} from "@/ui/AccountScope";
import {webHeaders} from "@/api/client-headers";
import {ActiveTask} from "@/ui/ScreenMode";
import {AsyncSurface} from "@/ui/AsyncSurface";
import {NativeActionGroup,NativeButton} from "@/ui/NativeControls";
import {NativeOverlay} from "@/ui/NativeOverlays";
import {billingCopy,financeAmount,inputAmountMinor} from "./invoice-ui";
import {InvoicePicker,receiptCopy,type InvoiceCandidate} from "./receipt-ui";

type Options=ReturnType<typeof receiptOptions.parse>;
type PaymentIntent=ReturnType<typeof recordReceiptInput.parse>;
type Posting=ReturnType<typeof receiptMutation.parse>;
type PaymentHistoryNavigation=EventTarget&{traverseTo:(key:string)=>{committed:Promise<unknown>;finished:Promise<unknown>}};
type PaymentExit={href:string}|{traverse:()=>void};
function basicPaymentPostingMatches(posted:Posting,initial:InvoiceCandidate,intent:PaymentIntent){
  return posted.revision===2&&posted.state==="allocated"&&posted.remainderMinor===0&&posted.items.length===1&&
    posted.items[0].invoiceId===initial.id&&posted.items[0].invoiceRevision===initial.revision+1&&
    posted.items[0].balanceMinor===initial.balanceMinor-intent.amountMinor;
}
function basicPaymentDetailMatches(proof:ReturnType<typeof receiptDetail.parse>,posted:Posting,intent:PaymentIntent){
  const expected=posted.items[0];
  return !!expected&&proof.scope==="staff"&&proof.id===posted.id&&proof.receiptNumber===posted.receiptNumber&&
    proof.revision===posted.revision&&proof.state==="allocated"&&proof.remainderMinor===0&&
    proof.externalReceiptRef===intent.externalReceiptRef&&proof.method===intent.method&&proof.receivedDate===intent.receivedDate&&
    proof.currency===intent.currency&&proof.amountMinor===intent.amountMinor&&proof.activeMinor===intent.amountMinor&&proof.appliedMinor===intent.amountMinor&&
    proof.allocations.filter(row=>row.reversedAt===null).length===1&&proof.allocations.some(row=>row.id===expected.allocationId&&
      row.reversedAt===null&&row.invoiceId===expected.invoiceId&&row.amountMinor===intent.amountMinor);
}
export function RecordPayment({locale,invoice,advanced=false,listQuery="",fromList=false}:{locale:Locale;invoice?:string;advanced?:boolean;listQuery?:string;fromList?:boolean}){
  const ar=locale==="ar",text=receiptCopy[locale],options=useTimetableRead("/finance/receipt-options",receiptOptions);
  const router=useRouter(),recovery=usePaymentRecovery();
  const root=`/${locale}/school/more`,listHref=root+"/invoices"+(listQuery?"?"+listQuery:""),invoiceHref=invoice?root+"/invoices?invoice="+invoice+(listQuery?"&"+listQuery:""):listHref;
  const exitHref=invoice?(fromList?listHref:invoiceHref):listHref;
  const discardLabel=ar?"تجاهل التغييرات غير المحفوظة؟":"Nicht gespeicherte Änderungen verwerfen?";
  const paymentPending=useRef(false),back=useRef<HTMLAnchorElement>(null),discardOrigin=useRef<HTMLElement|null>(null);
  const [blockingExit,setBlockingExit]=useState(false),[exitNotice,setExitNotice]=useState(false);
  const [dirty,setDirty]=useState(false),[discardDestination,setDiscardDestination]=useState<PaymentExit>();
  const detachExit=useRef<(()=>void)|null>(null);
  function setPaymentPending(value:boolean){paymentPending.current=value;setBlockingExit(value);if(!value)setExitNotice(false);}
  function exitBlocked(destination:string,origin?:HTMLElement|null){
    if(paymentPending.current){setExitNotice(true);return true;}
    if(!dirty)return false;
    discardOrigin.current=origin??back.current;
    setDiscardDestination({href:destination});
    return true;
  }
  useEffect(()=>{
    if(!blockingExit&&!dirty)return;
    const guard=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    const navigation=(window as Window&{navigation?:PaymentHistoryNavigation}).navigation;
    const traverse=(event:Event)=>{
      const item=event as Event&{navigationType?:string;destination?:{sameDocument?:boolean;key?:string}};
      if(!navigation||!event.cancelable||item.navigationType!=="traverse"||!item.destination?.sameDocument||!item.destination.key)return;
      const key=item.destination.key;
      event.preventDefault();
      if(paymentPending.current){setExitNotice(true);return;}
      discardOrigin.current=document.activeElement instanceof HTMLElement?document.activeElement:back.current;
      setDiscardDestination({traverse:()=>{const result=navigation.traverseTo(key);void Promise.all([result.committed,result.finished]).catch(()=>{});}});
    };
    function click(event:MouseEvent){
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;
      const anchor=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download")||anchor.getAttribute("href")?.startsWith("#"))return;
      const destination=new URL(anchor.href);
      if(destination.origin!==location.origin||destination.href===location.href)return;
      if(!exitBlocked(destination.pathname+destination.search+destination.hash,anchor))return;
      event.preventDefault();event.stopPropagation();
    }
    navigation?.addEventListener("navigate",traverse);window.addEventListener("beforeunload",guard);
    document.addEventListener("click",click,true);
    const remove=()=>{
      navigation?.removeEventListener("navigate",traverse);window.removeEventListener("beforeunload",guard);
      document.removeEventListener("click",click,true);
    };
    detachExit.current=remove;
    return()=>{remove();if(detachExit.current===remove)detachExit.current=null;};
  },[blockingExit,dirty,exitHref]);
  const selected=useTimetableRead(invoice?`/finance/invoices/${invoice}`:null,invoiceDetail);
  return <section className={`${css.workspace} ${css.narrowForm} auth-form`}>
    <ActiveTask/>
    <h1>{text.record}</h1>
    <Link ref={back} className="plain-button" href={exitHref} aria-disabled={blockingExit||undefined}
      onNavigate={event=>{if(exitBlocked(exitHref,back.current))event.preventDefault();}}>{ar?"عودة":"Zurück"}</Link>
    {exitNotice&&<p role="status">{ar?"انتظر انتهاء تسجيل الدفعة قبل المغادرة.":"Warte auf den Abschluss der Zahlungserfassung, bevor du die Seite verlässt."}</p>}
    <TimetableRead locale={locale} result={options} showRefresh>{value=>invoice?
      <TimetableRead locale={locale} result={selected} showRefresh>{target=>{
        if(target.id!==invoice)return <AsyncSurface locale={locale} state={{kind:"error",retry:selected.retry}}/>;
        const paymentCurrent=!selected.pending&&!selected.value?.error&&!options.pending&&!options.value?.error;
        if(recovery.phase.kind!=="ready")return <PaymentRecoveryNotice locale={locale} owner={recovery} invoice={advanced?undefined:target.id} listHref={listHref} onPending={setPaymentPending}/>;
        return advanced?<PaymentForm key={target.id} locale={locale} options={value} initial={target} paymentCurrent={paymentCurrent} onPending={setPaymentPending} onDirty={setDirty} recovery={recovery}/>:
          <SimpleInvoicePayment key={target.id} locale={locale} options={value} initial={target} paymentCurrent={paymentCurrent} recovery={recovery}
            listHref={listHref} invoiceHref={invoiceHref} listQuery={listQuery} fromList={fromList} reload={selected.retry}
            onPending={setPaymentPending} onDirty={setDirty} onExit={exitBlocked}/>;
      }}</TimetableRead>:
      recovery.phase.kind!=="ready"?<PaymentRecoveryNotice locale={locale} owner={recovery} listHref={listHref} onPending={setPaymentPending}/>:
      <PaymentForm locale={locale} options={value} paymentCurrent={!options.pending&&!options.value?.error} onPending={setPaymentPending} onDirty={setDirty} recovery={recovery}/>}</TimetableRead>
    <NativeOverlay open={!!discardDestination} onDismiss={()=>setDiscardDestination(undefined)} trigger={discardOrigin}
      className={css.paymentDiscardConfirmation} aria-label={discardLabel}>
      <h2>{discardLabel}</h2>
      <NativeActionGroup>
        <NativeButton autoFocus onClick={()=>setDiscardDestination(undefined)}>{ar?"متابعة التعديل":"Weiter bearbeiten"}</NativeButton>
        <NativeButton variant="destructive" onClick={()=>{
          if(!discardDestination||paymentPending.current)return;
          const destination=discardDestination;detachExit.current?.();
          setDirty(false);setDiscardDestination(undefined);
          if("traverse" in destination)destination.traverse();else router.push(destination.href);
        }}>{ar?"تجاهل التغييرات":"Änderungen verwerfen"}</NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
  </section>;
}


function SimpleInvoicePayment({locale,options,initial,paymentCurrent,listHref,invoiceHref,listQuery,fromList,reload,onPending,onDirty,onExit,recovery}:{
  locale:Locale;options:Options;initial:InvoiceCandidate;paymentCurrent:boolean;listHref:string;invoiceHref:string;listQuery:string;fromList:boolean;
  recovery:PaymentRecoveryOwner;reload:()=>void;onPending:(value:boolean)=>void;onDirty:(value:boolean)=>void;onExit:(href:string,origin:HTMLElement|null)=>boolean;
}){
  const ar=locale==="ar",text=receiptCopy[locale],actor=useAccountScope(),{persona}=actor;
  const currency=initial.currency,root=`/${locale}/school/more`;
  const initialMethod=options.cashEnabled?"cash":"bank",initialAmount=financeAmount(initial.balanceMinor,currency).split(" ")[0];
  const advancedHref=root+"/record-payment?advanced=1&invoice="+initial.id+(listQuery?"&"+listQuery:"")+(fromList?"&from=list":"");
  const alternate=useRef<HTMLAnchorElement>(null),confirmedReceiptFocus=useRef<HTMLHeadingElement>(null),errorFocus=useRef<HTMLParagraphElement>(null);
  const [method,setMethod]=useState<"cash"|"bank">(initialMethod),[date,setDate]=useState(options.schoolDate);
  const [reference,setReference]=useState(""),[showDate,setShowDate]=useState(false),[restoreNeeded,setRestoreNeeded]=useState(false);
  const [amount,setAmount]=useState(initialAmount),[baseline,setBaseline]=useState(initial.revision);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[attempted,setAttempted]=useState(false);
  const [receipt,setReceipt]=useState<Posting>();
  const [pendingProof,setPendingProof]=useState<{posted:Posting;intent:PaymentIntent}>();
  const [freezeAttempt,setFreezeAttempt]=useState<{intent:PaymentIntent;initial:InvoiceCandidate}>();
  const [ambiguous,setAmbiguous]=useState(false);
  const submitting=useRef(false),cashReference=useRef<string|null>(null);
  const scope=JSON.stringify([actor.accountId,actor.sessionId,persona,initial.id]);
  const live=useRef({scope,paymentCurrent,revision:initial.revision});live.current={scope,paymentCurrent,revision:initial.revision};
  useLayoutEffect(()=>{live.current={scope,paymentCurrent,revision:initial.revision};return()=>{live.current.scope="";};},[scope,paymentCurrent,initial.revision]);
  useLayoutEffect(()=>{if(receipt)confirmedReceiptFocus.current?.focus({preventScroll:true});},[receipt]);
  useEffect(()=>{if(!options.cashEnabled&&method==="cash"&&!busy&&!freezeAttempt)setMethod("bank");},[options.cashEnabled,method,busy,freezeAttempt]);
  const received=inputAmountMinor(amount,currency,Math.min(initial.balanceMinor,20000000000000));
  const amountError=received===null||received<=0?(ar?"اكتب مبلغًا أكبر من صفر ولا يتجاوز المتبقي.":"Gib einen Betrag über null und höchstens den offenen Betrag ein."):"";
  const dateError=!schoolDateSchema.safeParse(date).success||date<"1900-01-01"||date>options.schoolDate?(ar?"اختر تاريخ استلام صحيحًا، لا يتجاوز اليوم.":"Wähle ein gültiges Eingangsdatum bis heute."):"";
  const referenceError=method==="bank"&&(!reference.trim()||/[\p{Cc}\p{Cf}]/u.test(reference))?(ar?"اكتب مرجع العملية من كشف البنك.":"Gib die Buchungsreferenz vom Kontoauszug ein."):"";
  const unavailable=initial.balanceMinor<=0||initial.state==="cancelled"||currency!==options.currency;
  const dirty=!receipt&&(!!pendingProof||!!freezeAttempt||ambiguous||!unavailable&&(amount!==initialAmount||date!==options.schoolDate||method!==initialMethod||reference!==""));
  useEffect(()=>{onDirty(dirty);return()=>onDirty(false);},[dirty,onDirty]);
  const editBlocked=busy||!paymentCurrent||!!freezeAttempt||!!pendingProof||ambiguous;
  const outdated=initial.revision!==baseline;
  function explain(message:string){setError(message);requestAnimationFrame(()=>errorFocus.current?.focus());}
  async function verifyRecorded(posted:Posting,intent:PaymentIntent){
    if(live.current.scope!==scope)return;
    try{
      const {data:proof}=await requestApi(`/finance/receipts/${posted.id}`,receiptDetail,{headers:webHeaders(persona),cache:"no-store"});
      if(live.current.scope!==scope)return;
      if(!basicPaymentDetailMatches(proof,posted,intent)){
        setPendingProof(undefined);setAmbiguous(true);
        explain(ar?"تعذّر مطابقة الإيصال. راجع سجل المدفوعات قبل تسجيل أي سداد آخر.":"Der Beleg konnte nicht eindeutig zugeordnet werden. Prüfe den Zahlungsverlauf vor einer weiteren Buchung.");
        return;
      }
      await recovery.complete();if(live.current.scope!==scope)return;setPendingProof(undefined);setFreezeAttempt(undefined);setError("");setReceipt(posted);
    }catch(problem){if(live.current.scope===scope)explain(ar?"تعذّر التحقق من الإيصال بعد التسجيل. أعد التحقق، دون تسجيل دفعة أخرى.":"Der Beleg konnte noch nicht geprüft werden. Prüfe erneut, ohne eine weitere Zahlung zu erfassen.");}
  }
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(submitting.current||receipt||pendingProof||ambiguous||!paymentCurrent||(!freezeAttempt&&(unavailable||outdated||restoreNeeded)))return;
    setAttempted(true);setError("");
    if(!freezeAttempt&&(amountError||dateError||referenceError||received===null||method==="cash"&&!options.cashEnabled)){
      const form=event.currentTarget;requestAnimationFrame(()=>form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());return;
    }
    cashReference.current??="CASH-"+crypto.randomUUID();
    const parsed=freezeAttempt?{success:true as const,data:freezeAttempt.intent}:recordReceiptInput.safeParse({
      externalReceiptRef:method==="cash"?cashReference.current:reference,method,receivedDate:date,currency,amountMinor:received,
      allocations:[{invoiceId:initial.id,invoiceRevision:initial.revision,amountMinor:received}],verified:true});
    if(!parsed.success){explain(ar?"راجع بيانات الدفع الظاهرة وحاول مرة أخرى.":"Bitte prüfe die sichtbaren Zahlungsdaten und versuche es erneut.");return;}
    const intent=parsed.data,snapshot=freezeAttempt?.initial??initial;
    submitting.current=true;onPending(true);setBusy(true);
    try{
      const key=await recovery.reserve();if(!key||live.current.scope!==scope)return;
      const {data:posted}=await requestApi("/finance/receipts",receiptMutation,{method:"POST",body:JSON.stringify(intent),headers:{...webHeaders(persona),"Idempotency-Key":key}});
      if(live.current.scope!==scope)return;
      setFreezeAttempt(undefined);
      if(!basicPaymentPostingMatches(posted,snapshot,intent)){
        setAmbiguous(true);
        explain(ar?"الرد غير مطابق للسداد المطلوب. راجع سجل المدفوعات قبل إعادة التسجيل.":"Die Antwort entspricht nicht der erfassten Zahlung. Prüfe den Zahlungsverlauf vor einer erneuten Buchung.");
        return;
      }
      setPendingProof({posted,intent});
      await verifyRecorded(posted,intent);
    }catch(problem){
      if(live.current.scope!==scope)return;
      if(problem instanceof ApiResponseError&&problem.status<500&&![408,429].includes(problem.status)){
        // A later rejection after a lost response does not prove that the
        // earlier attempt never committed. Preserve its read-only pointer.
        if(freezeAttempt){recovery.inspect();return;}
        await recovery.complete();if(live.current.scope!==scope)return;setFreezeAttempt(undefined);
        if(problem.status===409){setRestoreNeeded(true);explain(ar?"تغيّرت الفاتورة أو المرجع. حدّث الفاتورة وراجع سجل السداد قبل المحاولة.":"Rechnung oder Buchungsreferenz hat sich geändert. Aktualisiere die Rechnung und prüfe den Zahlungsverlauf.");}
        else explain(timetableError(locale,problem));
      }else{
        setFreezeAttempt({intent,initial:snapshot});
        explain(ar?"لم يصل الرد. ستستخدم إعادة المحاولة نفس بيانات السداد، دون إنشاء طلب مختلف.":"Die Antwort fehlt. Beim erneuten Versuch werden exakt dieselben Zahlungsdaten verwendet.");
      }
    }finally{submitting.current=false;onPending(false);setBusy(false);}
  }
  if(receipt){
    const balance=receipt.items[0].balanceMinor;
    return <div className={`${simpleCss.receipt} auth-form`} role="status">
      <div className={simpleCss.confirmed}><Icon name="check"/><h2 ref={confirmedReceiptFocus} tabIndex={-1}>{ar?"تم تسجيل السداد":"Zahlung erfasst"}</h2></div>
      <p><bdi>{receipt.receiptNumber}</bdi> · {balance===0?(ar?"مدفوعة بالكامل":"Bezahlt"):(ar?"مدفوعة جزئيًا":"Teilweise bezahlt")}</p>
      <div className={simpleCss.remaining}><span>{ar?"المتبقي بعد هذه الدفعة":"Nach dieser Zahlung offen"}</span><strong><bdi>{financeAmount(balance,currency,locale)}</bdi></strong></div>
      <Link className="primary-button" href={listHref}>{ar?"تم · العودة إلى الفواتير":"Fertig · Zu Rechnungen"}</Link>
      <Link className="plain-button" href={root+"/receipts?receipt="+receipt.id+"&invoice="+initial.id+(listQuery?"&"+listQuery:"")}>{ar?"عرض إيصال السداد":"Zahlungsbeleg ansehen"}</Link>
      <Link className="plain-button" href={invoiceHref}>{ar?"عرض الفاتورة":"Rechnung ansehen"}</Link>
    </div>;
  }
  if(ambiguous||pendingProof)return <div className="notice auth-form">
    {error&&<p ref={errorFocus} role="alert" tabIndex={-1}>{error}</p>}
    {pendingProof&&<NativeButton variant="primary" busy={busy} busyLabel={text.record} onClick={()=>{
      if(submitting.current)return;
      submitting.current=true;onPending(true);setBusy(true);
      void verifyRecorded(pendingProof.posted,pendingProof.intent).finally(()=>{submitting.current=false;onPending(false);setBusy(false);});
    }}>{ar?"تحقق من الإيصال":"Beleg prüfen"}</NativeButton>}
    <Link className="plain-button" href={root+"/receipts?view=cashbook"}>{ar?"الخزنة والبنك":"Kasse & Bank"}</Link>
  </div>;
  if(unavailable&&!freezeAttempt)return <p role="status">{ar?"لا يمكن تسجيل سداد لهذه الفاتورة. راجع حالتها أو العملة.":"Für diese Rechnung kann keine Zahlung erfasst werden. Prüfe Status und Währung."}</p>;
  return <form className={`auth-form ${simpleCss.form}`} noValidate onSubmit={submit}>
    <div className={simpleCss.invoice}>
      <p><strong><bdi>{initial.studentName}</bdi></strong><small><bdi>{initial.invoiceNumber}</bdi></small></p>
      <div><small>{ar?"المبلغ المتبقي":"Offener Betrag"}</small><strong className={simpleCss.openBalance}><bdi dir="ltr">{financeAmount(initial.balanceMinor,currency,locale)}</bdi></strong></div>
    </div>
    <label className={css.amountInput}><span className={css.amountLabel}>{ar?"المبلغ المستلم":"Erhaltener Betrag"} <bdi>{currency}</bdi></span><input value={amount} inputMode="decimal" dir="ltr" maxLength={22} disabled={editBlocked} aria-invalid={attempted&&!!amountError} onChange={event=>setAmount(event.target.value)}/></label>
    {attempted&&amountError&&<p role="alert">{amountError}</p>}
    <fieldset className={simpleCss.methods} disabled={editBlocked}><legend>{ar?"طريقة الدفع":"Zahlungsart"}</legend>
      <div className={simpleCss.segment}>
        {options.cashEnabled&&<NativeButton aria-pressed={method==="cash"} variant={method==="cash"?"primary":"secondary"} onClick={()=>setMethod("cash")}>{method==="cash"&&<Icon name="check"/>}{ar?"نقدًا":"Bar"}</NativeButton>}
        <NativeButton aria-pressed={method==="bank"} variant={method==="bank"?"primary":"secondary"} onClick={()=>setMethod("bank")}>{method==="bank"&&<Icon name="check"/>}{ar?"تحويل بنكي":"Überweisung"}</NativeButton>
      </div>
    </fieldset>
    {method==="bank"&&<><label>{ar?"مرجع التحويل البنكي":"Buchungsreferenz"}<input value={reference} dir="auto" maxLength={160} disabled={editBlocked} aria-invalid={attempted&&!!referenceError} onChange={event=>setReference(event.target.value)}/></label>{attempted&&referenceError&&<p role="alert">{referenceError}</p>}</>}
    <NativeButton className={simpleCss.dateButton} disabled={editBlocked} aria-expanded={showDate} onClick={()=>setShowDate(v=>!v)}>{text.received} · <bdi>{date===options.schoolDate?(ar?"اليوم":"Heute"):financeDate(date,locale)}</bdi><Icon name="chevron"/></NativeButton>
    {showDate&&<FinanceDateField locale={locale} label={text.received} type="date" value={date} min="1900-01-01" max={options.schoolDate} disabled={editBlocked} aria-invalid={attempted&&!!dateError} onChange={event=>setDate(event.target.value)}/>}
    {received!==null&&<p className={simpleCss.remaining} aria-live="polite"><span>{ar?"المتبقي بعد السداد":"Danach offen"}</span><strong><bdi dir="ltr">{financeAmount(initial.balanceMinor-received,currency,locale)}</bdi></strong></p>}
    {attempted&&dateError&&<p role="alert">{dateError}</p>}
    {error&&<p role="alert" ref={errorFocus} tabIndex={-1}>{error}</p>}
    {(restoreNeeded||outdated)&&!freezeAttempt&&<NativeButton disabled={busy} onClick={()=>{
      if(outdated&&paymentCurrent){setBaseline(initial.revision);setRestoreNeeded(false);setError("");}
      else {reload();setRestoreNeeded(false);}
    }}>{outdated?(ar?"راجعت المبلغ المحدّث":"Aktuellen Betrag übernehmen"):(ar?"تحديث الفاتورة":"Rechnung aktualisieren")}</NativeButton>}
    <NativeActionGroup className={css.formAction} aria-busy={busy}><NativeButton type="submit" variant="primary" busy={busy} busyLabel={ar?"جاري التسجيل…":"Wird gespeichert…"}
      disabled={!paymentCurrent||!freezeAttempt&&(restoreNeeded||outdated)}>{freezeAttempt?(ar?"أعد نفس محاولة التسجيل":"Dieselbe Buchung erneut versuchen"):(ar?"تأكيد السداد":"Zahlung bestätigen")}</NativeButton></NativeActionGroup>
    {!freezeAttempt&&<details className={css.disclosure}><summary>{ar?"خيارات أخرى":"Weitere Optionen"}</summary><Link ref={alternate} className="plain-button" href={advancedHref} aria-disabled={busy||undefined} onNavigate={event=>{if(onExit(advancedHref,alternate.current))event.preventDefault();}}>{ar?"سداد عدة فواتير":"Mehrere Rechnungen bezahlen"}</Link></details>}
  </form>;
}

type AdvancedAllocation={invoice:InvoiceCandidate;amount:string};
type ReviewedPayment={scope:string;intent:PaymentIntent;rows:AdvancedAllocation[];assigned:number};
function advancedPaymentPostingMatches(posted:Posting,preview:ReviewedPayment){
  const {intent}=preview,allocations=intent.allocations??[],remainder=intent.amountMinor-preview.assigned;
  return allocations.length>0&&remainder===0&&posted.state==="allocated"&&posted.revision===2&&
    posted.remainderMinor===remainder&&posted.items.length===allocations.length&&
    new Set(posted.items.map(item=>item.invoiceId)).size===posted.items.length&&
    new Set(posted.items.map(item=>item.allocationId)).size===posted.items.length&&posted.items.every(item=>{
      const allocation=allocations.find(line=>line.invoiceId===item.invoiceId),source=preview.rows.find(row=>row.invoice.id===item.invoiceId);
      return !!allocation&&!!source&&allocation.invoiceRevision===source.invoice.revision&&item.invoiceRevision===allocation.invoiceRevision+1&&
        item.balanceMinor===source.invoice.balanceMinor-allocation.amountMinor;
    });
}
function advancedPaymentDetailMatches(details:ReturnType<typeof receiptDetail.parse>,posted:Posting,intent:PaymentIntent){
  const assigned=(intent.allocations??[]).reduce((sum,item)=>sum+item.amountMinor,0);
  if(details.scope!=="staff"||details.id!==posted.id||details.receiptNumber!==posted.receiptNumber||
     details.revision!==posted.revision||details.state!==posted.state||details.remainderMinor!==posted.remainderMinor||
     details.externalReceiptRef!==intent.externalReceiptRef||details.method!==intent.method||details.receivedDate!==intent.receivedDate||
     details.currency!==intent.currency||details.amountMinor!==intent.amountMinor||details.activeMinor!==intent.amountMinor||details.appliedMinor!==assigned)return false;
  const live=details.allocations.filter(item=>!item.reversedAt);
  return live.length===posted.items.length&&posted.items.every(item=>{
    const expected=intent.allocations?.find(allocation=>allocation.invoiceId===item.invoiceId);
    return !!expected&&live.some(entry=>entry.id===item.allocationId&&entry.invoiceId===item.invoiceId&&entry.amountMinor===expected.amountMinor);
  });
}
function PaymentForm({locale,options,initial,paymentCurrent,onPending,onDirty,recovery}:{
  locale:Locale;options:Options;initial?:InvoiceCandidate;paymentCurrent:boolean;recovery:PaymentRecoveryOwner;onPending:(value:boolean)=>void;onDirty:(value:boolean)=>void;
}){
  const text=receiptCopy[locale],ar=locale==="ar",actor=useAccountScope(),{persona}=actor,{currency}=options;
  const amountText=(n:number)=>financeAmount(n,currency).split(" ")[0];
  const initialMethod=options.cashEnabled?"cash":"bank";
  const initialAmount=initial&&initial.balanceMinor>0&&initial.state!=="cancelled"&&initial.currency===currency?amountText(initial.balanceMinor):"";
  const [method,setMethod]=useState<"bank"|"cash">(initialMethod),[date,setDate]=useState(options.schoolDate);
  const [reference,setReference]=useState(""),[amount,setAmount]=useState(initialAmount),[verified,setVerified]=useState(false);
  const cashReference=useRef<string|undefined>(undefined);
  const [amountEdited,setAmountEdited]=useState(false);
  const [rows,setRows]=useState<AdvancedAllocation[]>(initial&&initialAmount?[{invoice:initial,amount:initialAmount}]:[]);
  const [payerAnchor,setPayerAnchor]=useState<string>(),[picker,setPicker]=useState(false);
  const [preview,setPreview]=useState<ReviewedPayment>();
  const [receipt,setReceipt]=useState<Posting>(),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [needsReceiptProof,setNeedsReceiptProof]=useState<{posted:Posting;review:ReviewedPayment}>();
  const [frozenReview,setFrozenReview]=useState<ReviewedPayment>();
  const [uncertainPosting,setUncertainPosting]=useState(false),[reloadNeeded,setReloadNeeded]=useState(false);
  const [reloading,setReloading]=useState(false);
  const confirming=useRef(false),reviewFocus=useRef<HTMLHeadingElement>(null),formFocus=useRef<HTMLHeadingElement>(null);
  const receiptFocus=useRef<HTMLParagraphElement>(null),errorFocus=useRef<HTMLParagraphElement>(null);
  const scope=JSON.stringify([actor.accountId,actor.sessionId,persona,initial?.id,currency]);
  const latest=useRef({scope,paymentCurrent});latest.current={scope,paymentCurrent};
  useLayoutEffect(()=>{latest.current={scope,paymentCurrent};return()=>{latest.current.scope="";};},[scope,paymentCurrent]);
  useLayoutEffect(()=>{if(preview)reviewFocus.current?.focus({preventScroll:true});},[preview]);
  useLayoutEffect(()=>{if(receipt)receiptFocus.current?.focus({preventScroll:true});},[receipt]);
  useEffect(()=>{if(!options.cashEnabled&&!preview&&!frozenReview&&method==="cash")setMethod("bank");},[options.cashEnabled,preview,frozenReview,method]);
  const initialAllocation=initialAmount?rows.length===1&&rows[0].invoice.id===initial?.id&&rows[0].amount===initialAmount:rows.length===0;
  const dirty=!receipt&&(Boolean(preview)||!!frozenReview||!!needsReceiptProof||uncertainPosting||amount!==initialAmount||
    date!==options.schoolDate||method!==initialMethod||reference!==""||verified||!initialAllocation);
  useEffect(()=>{onDirty(dirty);return()=>onDirty(false);},[dirty,onDirty]);
  const allocations=rows.map(row=>({invoiceId:row.invoice.id,invoiceRevision:row.invoice.revision,
    amountMinor:inputAmountMinor(row.amount,currency,Math.min(row.invoice.balanceMinor,20000000000000))}));
  const assigned=allocations.reduce((sum,line)=>sum+(line.amountMinor??0),0);
  const received=inputAmountMinor(amount,currency,100000000000000);
  const validDate=schoolDateSchema.safeParse(date).success&&date>="1900-01-01"&&date<=options.schoolDate;
  const validRows=rows.length>0&&rows.length<=100&&rows.every(row=>row.invoice.currency===currency&&row.invoice.balanceMinor>0&&row.invoice.state!=="cancelled");
  const input=recordReceiptInput.safeParse({externalReceiptRef:method==="cash"?(cashReference.current||"CASH-PREVIEW"):reference,
    method,receivedDate:date,currency,amountMinor:received,...(rows.length?{allocations}:{}),verified});
  const samePayerAnchor=rows[0]?.invoice.id;
  const exactAllocation=received!==null&&assigned===received&&allocations.every(line=>line.amountMinor!==null);
  const canPrepare=paymentCurrent&&validDate&&validRows&&exactAllocation&&(method!=="cash"||options.cashEnabled)&&input.success&&hasExactReceiptAllocations(input.data)&&!reloadNeeded&&!reloading;
  function explain(message:string){setError(message);requestAnimationFrame(()=>errorFocus.current?.focus({preventScroll:true}));}
  function prepare(event:FormEvent){
    event.preventDefault();
    if(!canPrepare||!input.success||confirming.current)return;
    if(method==="cash")cashReference.current??="CASH-"+crypto.randomUUID();
    setPreview({scope,intent:{...input.data,externalReceiptRef:method==="cash"?cashReference.current!:input.data.externalReceiptRef},
      rows:rows.map(row=>({...row})),assigned});
    setPicker(false);setError("");setReceipt(undefined);
  }
  async function verifyAdvancedReceipt(posted:Posting,review:ReviewedPayment){
    if(latest.current.scope!==review.scope)return;
    try{
      const {data:details}=await requestApi(`/finance/receipts/${posted.id}`,receiptDetail,{headers:webHeaders(persona),cache:"no-store"});
      if(latest.current.scope!==review.scope)return;
      if(!advancedPaymentDetailMatches(details,posted,review.intent)){
        setNeedsReceiptProof(undefined);setUncertainPosting(true);
        explain(ar?"الإيصال غير مطابق للمراجعة. راجع سجل المدفوعات، دون تسجيل دفعة أخرى.":"Der Beleg stimmt nicht mit der Prüfung überein. Prüfe den Zahlungsverlauf ohne eine weitere Buchung.");
        return;
      }
      await recovery.complete();if(latest.current.scope!==review.scope)return;setNeedsReceiptProof(undefined);setFrozenReview(undefined);setUncertainPosting(false);setError("");setReceipt(posted);
      setPreview(undefined);setReference("");cashReference.current=undefined;setPayerAnchor(undefined);
      setAmount("");setAmountEdited(false);setVerified(false);setRows([]);
    }catch{if(latest.current.scope===review.scope)explain(ar?"أُرسلت عملية السداد، لكن التحقق من الإيصال غير متاح بعد. أعد التحقق فقط.":"Die Zahlung wurde gesendet, der Beleg ist aber noch nicht bestätigt. Prüfe nur den Beleg erneut.");}
  }
  async function confirm(){
    const lockedReview=frozenReview??preview;
    if(!lockedReview||!lockedReview.intent.allocations?.length||lockedReview.assigned!==lockedReview.intent.amountMinor||confirming.current||lockedReview.scope!==scope||!paymentCurrent||needsReceiptProof||uncertainPosting)return;
    if(!frozenReview&&(lockedReview.intent.receivedDate>options.schoolDate||lockedReview.intent.method==="cash"&&!options.cashEnabled))return;
    confirming.current=true;onPending(true);setBusy(true);setError("");
    try{
      const key=await recovery.reserve();if(!key||latest.current.scope!==lockedReview.scope)return;
      const {data:posted}=await requestApi("/finance/receipts",receiptMutation,{method:"POST",body:JSON.stringify(lockedReview.intent),headers:{...webHeaders(persona),"Idempotency-Key":key}});
      if(latest.current.scope!==lockedReview.scope)return;
      setFrozenReview(undefined);
      if(!advancedPaymentPostingMatches(posted,lockedReview)){
        setUncertainPosting(true);explain(ar?"الرد غير مطابق للمراجعة. راجع سجل المدفوعات قبل تسجيل أي دفعة أخرى.":"Die Antwort stimmt nicht mit der Prüfung überein. Prüfe vor einer erneuten Buchung den Zahlungsverlauf.");return;
      }
      setNeedsReceiptProof({posted,review:lockedReview});
      await verifyAdvancedReceipt(posted,lockedReview);
    }catch(problem){
      if(latest.current.scope!==lockedReview.scope)return;
      if(problem instanceof ApiResponseError&&problem.status<500&&![408,429].includes(problem.status)){
        if(frozenReview){recovery.inspect();return;}
        await recovery.complete();if(latest.current.scope!==lockedReview.scope)return;setFrozenReview(undefined);
        if(problem.status===409){setPreview(undefined);setReloadNeeded(true);}
        explain(timetableError(locale,problem));
      }else{
        // A retry is only safe for the same actor and immutable submitted body.
        setFrozenReview(lockedReview);
        explain(ar?"لم يصل الرد. أعد نفس عملية التسجيل بدون تغييرات.":"Die Antwort fehlt. Wiederhole dieselbe Buchung ohne Änderungen.");
      }
    }finally{confirming.current=false;onPending(false);setBusy(false);}
  }
  async function reloadAllocations(){
    if(reloading||!paymentCurrent||!reloadNeeded)return;
    setReloading(true);onPending(true);
    const source=rows;
    try{
      const updated:AdvancedAllocation[]=[];
      for(let index=0;index<source.length;index+=6){
        const chunk=await Promise.all(source.slice(index,index+6).map(async row=>{
          const {data}=await requestApi(`/finance/invoices/${row.invoice.id}`,invoiceDetail,{headers:webHeaders(persona),cache:"no-store"});
          if(data.id!==row.invoice.id)throw new Error("invoice scope");
          return {...row,invoice:data};
        }));
        if(latest.current.scope!==scope)return;
        updated.push(...chunk);
      }
      setRows(updated);setReloadNeeded(false);setError("");
    }catch(problem){if(latest.current.scope===scope)explain(timetableError(locale,problem));}
    finally{setReloading(false);onPending(false);}
  }
  function updateRows(next:AdvancedAllocation[]){
    setRows(next);
    if(!amountEdited){
      const values=next.map(row=>inputAmountMinor(row.amount,currency,Math.min(row.invoice.balanceMinor,20000000000000)));
      setAmount(next.length&&values.every(value=>value!==null)?amountText(values.reduce<number>((sum,value)=>sum+(value??0),0)):"");
    }
  }
  function pick(invoice:InvoiceCandidate){
    if(invoice.currency!==currency||invoice.state==="cancelled"||invoice.balanceMinor<=0||rows.length>=100||
       rows.some(row=>row.invoice.id===invoice.id)||payerAnchor!==samePayerAnchor)return;
    updateRows([...rows,{invoice,amount:amountText(invoice.balanceMinor)}]);
    setPicker(false);
  }
  return <>
    {error&&<p ref={errorFocus} tabIndex={-1} role="alert">{error}</p>}
    {receipt?<div className="notice auth-form" role="status"><p ref={receiptFocus} tabIndex={-1}>{text.recorded} · <bdi>{receipt.receiptNumber}</bdi> · {text[receipt.state]}</p>
      <Link className="plain-button" href={`/${locale}/school/more/receipts?receipt=${receipt.id}`}>{text.open}</Link>
      <NativeButton onClick={()=>{setReceipt(undefined);requestAnimationFrame(()=>formFocus.current?.focus());}}>{ar?"تسجيل دفعة أخرى":"Weitere Zahlung erfassen"}</NativeButton>
    </div>:needsReceiptProof||uncertainPosting?<div className="auth-form">
      {needsReceiptProof&&<NativeButton variant="primary" busy={busy} busyLabel={text.record} onClick={()=>{
        if(confirming.current)return;
        confirming.current=true;onPending(true);setBusy(true);
        void verifyAdvancedReceipt(needsReceiptProof.posted,needsReceiptProof.review).finally(()=>{confirming.current=false;onPending(false);setBusy(false);});
      }}>{ar?"تحقق من الإيصال":"Beleg prüfen"}</NativeButton>}
      <Link className="plain-button" href={`/${locale}/school/more/receipts?view=cashbook`}>{ar?"الخزنة والبنك":"Kasse & Bank"}</Link>
    </div>:preview?<div className="auth-form">
      <h2 ref={reviewFocus} tabIndex={-1}>{text.preview}</h2>
      <p>{text[preview.intent.method]} · <bdi>{financeDate(preview.intent.receivedDate,locale)}</bdi></p>
      {preview.intent.method==="bank"&&<p>{text.reference}: <bdi>{preview.intent.externalReceiptRef}</bdi></p>}
      <div className={css.balance}><small>{ar?"المبلغ المستلم":"Erhaltener Betrag"}</small><strong><bdi dir="ltr">{financeAmount(preview.intent.amountMinor,currency,locale)}</bdi></strong></div>
      {preview.rows.map(row=>{
        const line=preview.intent.allocations?.find(allocation=>allocation.invoiceId===row.invoice.id);
        return line?<p key={row.invoice.id}><bdi>{row.invoice.studentName}</bdi> · <bdi>{row.invoice.invoiceNumber}</bdi> · <bdi dir="ltr">{financeAmount(line.amountMinor,currency,locale)}</bdi></p>:null;
      })}
      <NativeActionGroup className={css.formAction} aria-busy={busy}>
        <NativeButton variant="primary" disabled={!paymentCurrent} busy={busy} busyLabel={ar?"جاري التسجيل…":"Wird gespeichert…"} onClick={()=>void confirm()}>
          {frozenReview?(ar?"أعد نفس محاولة التسجيل":"Dieselbe Buchung erneut versuchen"):text.confirm}</NativeButton>
        <NativeButton disabled={busy||!!frozenReview} onClick={()=>{setPreview(undefined);requestAnimationFrame(()=>formFocus.current?.focus());}}>{text.edit}</NativeButton>
      </NativeActionGroup>
    </div>:<>
      <h2 ref={formFocus} tabIndex={-1}>{ar?"بيانات السداد":"Zahlungsdaten"}</h2>
      {reloadNeeded&&<NativeButton disabled={reloading} busy={reloading} busyLabel={text.record} onClick={()=>void reloadAllocations()}>{ar?"تحديث الفواتير المختارة":"Ausgewählte Rechnungen aktualisieren"}</NativeButton>}
      <form className="auth-form" onSubmit={prepare}>
        <label className={css.amountInput}><span className={css.amountLabel}>{ar?"المبلغ المستلم":"Erhaltener Betrag"} <bdi>{currency}</bdi></span><input value={amount} dir="ltr" inputMode="decimal" maxLength={22} onChange={event=>{setAmountEdited(true);setAmount(event.target.value);}} required/></label>
        <div className={css.fieldPair}>
        {options.cashEnabled&&<label>{ar?"طريقة الدفع":"Zahlungsart"}<select value={method} onChange={event=>setMethod(event.target.value==="cash"?"cash":"bank")}><option value="cash">{text.cash}</option><option value="bank">{text.bank}</option></select></label>}
        {!options.cashEnabled&&<p>{text.bank}</p>}
        <FinanceDateField locale={locale} label={text.received} type="date" value={date} min="1900-01-01" max={options.schoolDate} aria-invalid={!validDate} onChange={event=>setDate(event.target.value)} required/>
        {!validDate&&<p role="alert">{ar?"اختر تاريخ استلام صحيحًا، لا يتجاوز اليوم.":"Wähle ein gültiges Eingangsdatum bis heute."}</p>}
        </div>
        {method==="bank"&&<label>{text.reference}<input value={reference} dir="auto" maxLength={160} onChange={event=>setReference(event.target.value)} required/></label>}
        {rows.length>0&&<h2>{ar?"الفواتير المختارة":"Ausgewählte Rechnungen"}</h2>}
        {rows.map((row,index)=><div key={row.invoice.id} className="timetable-day auth-form">
          <p><bdi>{row.invoice.studentName}</bdi> · <bdi>{financeDate(row.invoice.period,locale,"month")}</bdi> · <bdi>{row.invoice.invoiceNumber}</bdi></p>
          <p>{billingCopy[locale].balance} · <bdi dir="ltr">{financeAmount(row.invoice.balanceMinor,currency,locale)}</bdi></p>
          <label>{text.amount}<input dir="ltr" inputMode="decimal" value={row.amount} aria-invalid={allocations[index].amountMinor===null} onChange={e=>updateRows(rows.map((item,i)=>i===index?{...item,amount:e.target.value}:item))}/></label>
          <NativeButton onClick={()=>{setPicker(false);updateRows(rows.filter((_,i)=>i!==index));}}>{text.remove}</NativeButton>
        </div>)}
        <NativeButton disabled={rows.length>=100} onClick={()=>{setPayerAnchor(samePayerAnchor);setPicker(payerAnchor!==samePayerAnchor||!picker);}}>{ar?"+ اختيار فاتورة":"+ Rechnung auswählen"}</NativeButton>
        {rows.length>0&&<p className={css.secondary}>{text.applied} · <bdi dir="ltr">{financeAmount(assigned,currency,locale)}</bdi></p>}
        {received!==null&&assigned>received&&<p role="alert">{ar?"المبلغ المخصص للفواتير أكبر من المبلغ المستلم. عدّل مبالغ الفواتير أو صحّح المبلغ المستلم.":"Die Rechnungsbeträge übersteigen den erhaltenen Betrag. Bitte die Zuordnung oder den erhaltenen Betrag korrigieren."}</p>}
        {received!==null&&received>assigned&&<p role="alert">{ar?"يجب توزيع كامل المبلغ المستلم على الفواتير المختارة.":"Der gesamte erhaltene Betrag muss den ausgewählten Rechnungen zugeordnet sein."}</p>}
        <label className={css.checkRow}><input type="checkbox" checked={verified} onChange={event=>setVerified(event.target.checked)}/>{text.verification}</label>
        <NativeActionGroup className={css.formAction}><NativeButton type="submit" variant="primary" disabled={!canPrepare}>{text.preview}</NativeButton></NativeActionGroup>
      </form>
      {picker&&payerAnchor===samePayerAnchor&&<InvoicePicker key={samePayerAnchor??"all"} locale={locale} currency={currency} payerInvoice={samePayerAnchor} exclude={rows.map(row=>row.invoice.id)} onPick={pick}/>}
    </>}
  </>;
}
