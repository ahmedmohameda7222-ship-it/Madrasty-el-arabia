"use client";
import { ActiveTask } from "../../ui/ScreenMode";
import { NativeActionGroup, NativeButton, NativeChoiceRow, NativeMultiline, NativeScopeSelect, NativeSurface } from "../../ui/NativeControls";
import {FinanceDateField,financeDate} from "./FinanceDateField";

import css from "./FinanceWorkspace.module.css";

import Link from "next/link";
import {useEffect,useLayoutEffect,useRef,useState,type FormEvent} from "react";
import {stopRefund,stopRefundReceipt,stopResolution,stopReviewDetail,stopReviewState,stopReviewSummary,type StopReviewDetail,type Locale} from "@madrasty/contracts";
import {ApiResponseError} from "@/api/client";
import { dictionary,localizedError } from "@/i18n";
import {useSchoolCommand} from "@/api/commands";
import {useAcademicPage} from "@/features/academics/shared";
import {timetableError,useTimetableRead} from "@/features/school/timetable/shared";
import {useAccountScope} from "@/ui/AccountScope";
import {AsyncSurface} from "@/ui/AsyncSurface";
import {useStopQueueBrowse} from "@/ui/Shell";
import {Icon} from "@/ui/Icon";
import {NativeOverlay} from "@/ui/NativeOverlays";
import {guardHistoryExit} from "@/ui/history-exit";
import {useRouter} from "next/navigation";
import {ConfirmedAt} from "@/ui/RecordValues";
import {billingCopy,financeAmount,inputAmountMinor} from "./invoice-ui";
import {stopCopy} from "./stop-ui";

const reviews=stopReviewSummary.array();
const reviewBrowseKey="stop-finance-review";
const reviewDenied=(error:unknown)=>error instanceof ApiResponseError&&[401,403,404].includes(error.status);
export function StopReview(props:{locale:Locale;id?:string}){
  const {accountId,sessionId,persona}=useAccountScope();
  return <ScopedStopReview key={JSON.stringify([accountId,sessionId,persona])} {...props}/>;
}

function ScopedStopReview({locale,id}:{locale:Locale;id?:string}){
  const text=stopCopy[locale],root=`/${locale}/school/more`;
  const browse=useStopQueueBrowse();
  const [initialReview]=useState(()=>browse?.peek(reviewBrowseKey));
  const [state,setState]=useState<string>(()=>initialReview?.status===""?"":stopReviewState.safeParse(initialReview?.status).data??"open");
  const [refresh]=useState(0);
  const [restoreCount,setRestoreCount]=useState(initialReview?.loadedCount??0);
  const [offline,setOffline]=useState(false);
  const reviewReturnScope=JSON.stringify([reviewBrowseKey,state]);
  const list=useAcademicPage(id?null:`/finance/stop-reviews?limit=25${state?"&status="+state:""}`,reviews,refresh,true,true,undefined,restoreCount);
  const read=list.visible,items=read?.items,issue=read?.error??list.notice;
  const denied=reviewDenied(issue);
  const ready=!!items&&!issue&&!list.refreshing&&read?.refresh===refresh;
  useEffect(()=>{
    const track=()=>setOffline(!navigator.onLine);
    track();window.addEventListener("online",track);window.addEventListener("offline",track);
    return()=>{window.removeEventListener("online",track);window.removeEventListener("offline",track);};
  },[]);
  useLayoutEffect(()=>{
    if(id)return;
    if(denied){browse?.forget(reviewBrowseKey);return;}
    if(ready&&items)browse?.remember(reviewBrowseKey,{status:state,loadedCount:items.length});
  },[browse,denied,id,items,ready,state]);
  function filterBy(value:string){
    const checked=stopReviewState.safeParse(value).data??"";
    if(state===checked)return;
    browse?.forget(reviewBrowseKey);setRestoreCount(0);setState(checked);
  }
  const rows=<>
    {items?.length?<ul className={css.stopQueueList}>{items.map(item=><li key={item.id}>
      <Link className={css.stopQueueRow} id={`stop-review-row-${item.id}`} href={`${root}/stop-reviews?review=${item.id}`}>
        <span className={css.stopQueueIdentity}>
          <strong><bdi>{item.studentName}</bdi></strong>
          <small><bdi>{item.invoiceNumber}</bdi> · {billingCopy[locale][item.kind]} · <bdi>{financeDate(item.period,locale,"month")}</bdi></small>
        </span>
        <span className={css.stopQueueTiming}>
          <span className={css.stopQueueStatus}>{text[item.state]}</span>
          <span>{text.originalPaid} <bdi className={css.stopQueueAmount} dir="ltr">{financeAmount(item.originalAllocatedMinor,item.currency,locale)}</bdi></span>
        </span>
        <span className={css.stopQueueChevron} aria-hidden="true"><Icon name="chevron"/></span>
      </Link>
    </li>)}</ul>:<AsyncSurface locale={locale} state={{kind:"empty",filtered:!!state,
      action:state?<NativeButton onClick={()=>filterBy("")}>{text.all}</NativeButton>:undefined}}/>}
    {read?.cursor&&<NativeButton disabled={!!issue} busy={list.busy} busyLabel={text.loading} onClick={()=>void list.more()}>{text.more}</NativeButton>}
  </>;
  const availability=denied?{kind:"forbidden" as const}:issue?items&&read?.confirmedAt?
    {kind:"stale" as const,content:rows,lastConfirmed:read.confirmedAt,retry:list.retry}:
    offline?{kind:"offline" as const,retry:list.retry}:{kind:"error" as const,retry:list.retry,message:timetableError(locale,issue)}:
    !items?{kind:"initialLoading" as const,shape:"queue" as const}:list.refreshing?
    {kind:"refreshing" as const,content:rows,lastConfirmed:read?.confirmedAt}:{kind:"ready" as const,content:rows};
  return <section className={`${css.workspace} auth-form`}
    data-stop-queue-state={id?undefined:denied?"denied":issue?"error":ready?"ready":"loading"}
    data-stop-queue-scope={!id&&ready?reviewReturnScope:undefined}>
    {id?<VerifiedStopReviewDetail key={id} locale={locale} id={id} offline={offline}/>:<>
      <h1 id="stop-queue-heading" tabIndex={-1}>{text.reviewTitle}</h1>
      {!denied&&<div className={css.stopQueueFilters}>
        <label className={css.control}>{billingCopy[locale].status}<select id="stop-review-status" value={state} onChange={(event)=>filterBy(event.target.value)}>
          <option value="">{text.all}</option>{stopReviewState.options.map((key)=><option key={key} value={key}>{text[key]}</option>)}
        </select></label>
      </div>}
      <AsyncSurface locale={locale} state={availability}/>
    </>}
  </section>;
}

function VerifiedStopReviewDetail({locale,id,offline}:{locale:Locale;id:string;offline:boolean}){
  const text=stopCopy[locale],root=`/${locale}/school/more`;
  const [refresh,setRefresh]=useState(0),[notice,setNotice]=useState("");
  const [confirmationReadStamp,setConfirmationReadStamp]=useState<string>();
  const postReceiptFocus=useRef<HTMLParagraphElement>(null),heading=useRef<HTMLHeadingElement>(null),reviewReadActivate=useRef(false);
  const detail=useTimetableRead(`/finance/stop-reviews/${encodeURIComponent(id)}`,stopReviewDetail,refresh);
  const read=detail.value,error=read?.error,exact=read?.data?.id===id?read.data:undefined;
  const mismatch=!!read?.data&&!exact;
  const detailReady=!!exact&&!error&&!detail.pending&&(!confirmationReadStamp||read?.confirmedAt!==confirmationReadStamp);
  useLayoutEffect(()=>{
    if(detailReady&&!reviewReadActivate.current){reviewReadActivate.current=true;heading.current?.focus({preventScroll:true});}
  },[detailReady]);
  useLayoutEffect(()=>{if(notice)postReceiptFocus.current?.focus({preventScroll:true});},[notice,refresh]);
  function updated(result?:string){
    setConfirmationReadStamp(read?.confirmedAt);
    setNotice(result??"");setRefresh(n=>n+1);
  }
  const content=exact?<ReviewDocument key={exact.id} locale={locale} item={exact} detailReady={detailReady} updated={updated}/>:null;
  const state=reviewDenied(error)||mismatch?{kind:"forbidden" as const}:error?exact&&read?.confirmedAt?
    {kind:"stale" as const,content,lastConfirmed:read.confirmedAt,retry:detail.retry}:
    offline?{kind:"offline" as const,retry:detail.retry}:{kind:"error" as const,message:timetableError(locale,error),retry:detail.retry}:
    !exact?{kind:"initialLoading" as const,shape:"detail" as const}:!detailReady?
    {kind:"refreshing" as const,content,lastConfirmed:read?.confirmedAt}:{kind:"ready" as const,content};
  return <>
    <div className={css.stopTaskHeader}><Link href={`${root}/stop-reviews`} id="stop-review-detail-back" className="plain-button">{text.back}</Link>
      <h1 ref={heading} tabIndex={-1}>{text.reviewTitle}</h1></div>
    {notice&&state.kind!=="forbidden"&&<p ref={postReceiptFocus} tabIndex={-1} role="status">{notice}</p>}
    <AsyncSurface locale={locale} state={state}/>
  </>;
}

type ReviewTask={kind:"refund";revision:number;receiptId:string}|{kind:"resolution";revision:number};

function ReviewDocument({locale,item,detailReady,updated}:{locale:Locale;item:StopReviewDetail;detailReady:boolean;updated:(message?:string)=>void}){
  const text=stopCopy[locale],root=`/${locale}/school/more`;
  const money=(amount:number)=><bdi dir="ltr">{financeAmount(amount,item.currency,locale)}</bdi>;
  const [task,setTask]=useState<ReviewTask>();
  const opener=useRef<HTMLElement>(null),restore=useRef(false),taskHeading=useRef<HTMLHeadingElement>(null);
  const startAllowed=detailReady&&item.canPost;
  const liveFund=task?.kind==="refund"?item.funds.find(fund=>fund.receiptId===task.receiptId):undefined;
  const liveAvailable=liveFund?Math.min(liveFund.unmatchedMinor,liveFund.sourceMinor-liveFund.activeMinor-liveFund.refundedMinor):0;
  const taskWriteAllowed=startAllowed&&task?.revision===item.revision&&(task.kind!=="refund"||liveAvailable>0);
  useLayoutEffect(()=>{
    if(task)taskHeading.current?.focus({preventScroll:true});
    else if(restore.current){
      restore.current=false;
      const current=opener.current;
      (current?.isConnected&&!current.matches(":disabled")?current:document.getElementById("stop-review-record-heading"))?.focus({preventScroll:true});
    }
  },[task]);
  function begin(next:ReviewTask,origin:HTMLElement){
    if(!startAllowed||task)return;
    opener.current=origin;setTask(next);
  }
  function close(){restore.current=true;setTask(undefined);}
  function finish(message:string){setTask(undefined);updated(message);}
  return <article className={`${css.stopDetail} auth-form`} aria-labelledby="stop-review-record-heading">
    <header className={css.stopDetailIdentity}>
      <h2 id="stop-review-record-heading" tabIndex={-1}><bdi>{item.studentName}</bdi> · <bdi>{item.studentNumber}</bdi></h2>
      <Link href={`${root}/invoices?invoice=${item.invoiceId}`}><bdi>{item.invoiceNumber}</bdi></Link>
      <span className={css.stopQueueStatus}>{text[item.state]}</span>
      <p>{billingCopy[locale][item.kind]} · <bdi>{financeDate(item.period,locale,"month")}</bdi></p>
      <ConfirmedAt locale={locale} value={item.resolvedAt??item.openedAt}/>
    </header>
    <NativeSurface><dl className="account-values">
      <dt>{text.original}</dt><dd>{money(item.originalMinor)}</dd>
      <dt>{text.collectible}</dt><dd>{money(item.collectibleMinor)}</dd>
      <dt>{text.originalPaid}</dt><dd>{money(item.originalAllocatedMinor)}</dd>
      <dt>{text.activePaid}</dt><dd>{money(item.currentAllocatedMinor)}</dd>
    </dl></NativeSurface>
    {item.reason&&<p>{text.reasonFinance} · <bdi>{item.reason}</bdi></p>}
    {item.adjustmentId&&<p>{text.adjustment} · <bdi>{item.adjustmentId}</bdi></p>}
    {item.funds.length>0&&<><h3>{text.funds}</h3><ul className="group-list">{item.funds.map(fund=>{
      const available=Math.min(fund.unmatchedMinor,fund.sourceMinor-fund.activeMinor-fund.refundedMinor);
      return <li className="timetable-day auth-form" key={fund.receiptId}>
        <Link className="plain-button" href={`${root}/receipts?receipt=${fund.receiptId}`}>{text.originalReceipt} · <bdi>{fund.receiptNumber}</bdi></Link>
        <p>{text.originalPaid} {money(fund.sourceMinor)} · {text.activePaid} {money(fund.activeMinor)}</p>
        <p>{text.unallocated} {money(Math.max(0,available))}</p>
        {item.canPost&&fund.activeMinor>0&&<p>{text.unapplyFirst}</p>}
        {!task&&item.canPost&&available>0&&<NativeButton disabled={!startAllowed} onClick={event=>begin({kind:"refund",revision:item.revision,receiptId:fund.receiptId},event.currentTarget)}>{text.refund}</NativeButton>}
      </li>;
    })}</ul></>}
    {!task&&item.canPost&&<NativeButton disabled={!startAllowed} variant="primary" onClick={event=>begin({kind:"resolution",revision:item.revision},event.currentTarget)}>{text.review}</NativeButton>}
    {!item.canPost&&item.evidence.length>0&&<ul className="group-list">{item.evidence.map(one=><li key={one.id}>
      {one.kind==="refund"?text.refundProof:text.reallocation} · <bdi>{one.reference}</bdi> · {money(one.amountMinor)}
    </li>)}</ul>}
    {task&&<section className={css.stopReviewTask}>
      <ActiveTask/>
      <h3 ref={taskHeading} tabIndex={-1}>{task.kind==="refund"?text.refund:text.review}</h3>
      {!taskWriteAllowed&&<p role="status">{task.revision!==item.revision?text.stale:dictionary(locale).readOnly}</p>}
      {task.kind==="refund"&&<RefundForm locale={locale} item={item} receiptId={task.receiptId} available={Math.max(0,liveAvailable)}
        revision={task.revision} taskWriteAllowed={taskWriteAllowed} updated={finish} refresh={()=>updated()} close={close}/>}
      {task.kind==="resolution"&&<ResolutionForm locale={locale} item={item} revision={task.revision}
        taskWriteAllowed={taskWriteAllowed} updated={finish} refresh={()=>updated()} close={close}/>}
    </section>}
  </article>;
}

function useStopReviewTaskExit(locale:Locale,dirty:boolean,busy:boolean,flight:React.RefObject<boolean>,close:()=>void){
  const text=stopCopy[locale],router=useRouter();
  const [leave,setLeave]=useState<"close"|{href:string}>();
  const target=useRef<HTMLElement>(null),accepted=useRef(false);
  function requestClose(opener:HTMLElement){
    if(flight.current)return;
    if(!dirty){close();return;}
    accepted.current=false;target.current=opener;setLeave("close");
  }
  useEffect(()=>{
    if(!dirty&&!busy)return;
    function unload(event:BeforeUnloadEvent){event.preventDefault();event.returnValue="";}
    function link(event:MouseEvent){
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;
      const anchor=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download")||anchor.getAttribute("href")?.startsWith("#"))return;
      const url=new URL(anchor.href);
      if(url.origin!==window.location.origin||url.href===window.location.href)return;
      event.preventDefault();event.stopPropagation();
      if(flight.current)return;
      accepted.current=false;target.current=anchor;setLeave({href:url.pathname+url.search+url.hash});
    }
    const history=guardHistoryExit((window as Window&{navigation?:EventTarget}).navigation,()=>{
      if(flight.current)return;
      accepted.current=false;target.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setLeave("close");
    });
    window.addEventListener("beforeunload",unload);document.addEventListener("click",link,true);
    return()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",link,true);history();};
  },[busy,dirty,flight]);
  const overlay=<NativeOverlay open={!!leave} trigger={target} onDismiss={()=>setLeave(undefined)}
    shouldRestoreFocus={()=>!accepted.current} className={css.paymentDiscardConfirmation} aria-label={text.discardEdit}>
    <h2>{text.discardEdit}</h2>
    <NativeActionGroup>
      <NativeButton autoFocus onClick={()=>setLeave(undefined)}>{text.keepEditing}</NativeButton>
      <NativeButton variant="destructive" onClick={()=>{
        if(!leave||flight.current)return;
        accepted.current=true;setLeave(undefined);
        if(leave==="close")close();else router.push(leave.href);
      }}>{text.discardChanges}</NativeButton>
    </NativeActionGroup>
  </NativeOverlay>;
  return {requestClose,overlay};
}

type ReviewFormProps={locale:Locale;item:StopReviewDetail;revision:number;taskWriteAllowed:boolean;updated:(message:string)=>void;refresh:()=>void;close:()=>void};

function useStopReviewOutcome(locale:Locale,refresh:()=>void){
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[conflict,setConflict]=useState(false),[denied,setDenied]=useState(false);
  const flight=useRef(false),active=useRef(true),taskErrorFocus=useRef<HTMLParagraphElement>(null);
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  useLayoutEffect(()=>{if(error)taskErrorFocus.current?.focus();},[error]);
  function fail(problem:unknown){
    if(!active.current)return;
    if(problem instanceof ApiResponseError&&problem.status===409){setConflict(true);setError(stopCopy[locale].stale);refresh();}
    else if(reviewDenied(problem)){setDenied(true);setError(timetableError(locale,problem));refresh();}
    else if(problem instanceof ApiResponseError&&problem.fields&&Object.values(problem.fields)[0]){
      setError(localizedError(locale,Object.values(problem.fields)[0]));
    }else setError(timetableError(locale,problem));
  }
  return {
    active,flight,busy,conflict,denied,setError,fail,
    start:()=>{flight.current=true;setBusy(true);setError("");},
    end:()=>{flight.current=false;if(active.current)setBusy(false);},
    issue:error&&<p ref={taskErrorFocus} role="alert" tabIndex={-1}>{error}</p>,
  };
}

function RefundForm({locale,item,receiptId,available,revision,taskWriteAllowed,updated,refresh,close}:ReviewFormProps&{receiptId:string;available:number}){
  const text=stopCopy[locale],command=useSchoolCommand(useAccountScope().persona);
  const [reference,setReference]=useState(""),[date,setDate]=useState(""),[amount,setAmount]=useState(""),[verified,setVerified]=useState(false);
  const [preview,setPreview]=useState<ReturnType<typeof stopRefund.parse>>();
  const outcome=useStopReviewOutcome(locale,refresh);
  const {flight,busy}=outcome;
  const exit=useStopReviewTaskExit(locale,!!preview||!!reference||!!date||!!amount||verified,busy,flight,close);
  const input=stopRefund.safeParse({receiptId,revision,externalRefundRef:reference,refundedDate:date,
    amountMinor:inputAmountMinor(amount,item.currency,available),verified});
  const enabled=taskWriteAllowed&&item.canPost&&!outcome.conflict&&!outcome.denied;
  const previewAllowed=!!preview&&preview.amountMinor<=available;
  const previewHeading=useRef<HTMLHeadingElement>(null);
  useLayoutEffect(()=>{if(preview)previewHeading.current?.focus({preventScroll:true});},[preview]);
  async function save(event:FormEvent){
    event.preventDefault();
    if(!enabled||flight.current||revision!==item.revision)return;
    if(!preview){if(input.success)setPreview(input.data);return;}
    if(preview.revision!==item.revision||!preview.verified||preview.amountMinor>available)return;
    outcome.start();
    try{
      const result=await command(`/finance/stop-reviews/${item.id}/refunds`,"POST",preview,stopRefundReceipt);
      if(!outcome.active.current)return;
      if(result.revision<=preview.revision)throw new Error("Invalid refund receipt");
      updated(text.refundSaved);
    }catch(problem){outcome.fail(problem);}
    finally{outcome.end();}
  }
  return <><form className="auth-form" onSubmit={event=>void save(event)}>
    <p>{text.refundHint}</p>
    {outcome.issue}
    {preview&&!previewAllowed&&<p role="status">{text.stale}</p>}
    {preview?<NativeSurface variant="content">
      <h4 ref={previewHeading} tabIndex={-1}>{text.preview}</h4>
      <p>{text.refundRef} · <bdi>{preview.externalRefundRef}</bdi></p><p>{text.refundDate} · <bdi>{financeDate(preview.refundedDate,locale,"date")}</bdi></p>
      <p>{text.refundAmount} · <bdi dir="ltr">{financeAmount(preview.amountMinor,item.currency,locale)}</bdi></p><p>{text.verifyRefund}</p>
    </NativeSurface>:<>
      <label>{text.refundRef}<input value={reference} maxLength={160} onChange={event=>setReference(event.target.value)} required disabled={!enabled||busy}/></label>
      <FinanceDateField locale={locale} label={text.refundDate} type="date" value={date} onChange={event=>setDate(event.target.value)} required disabled={!enabled||busy}/>
      <label>{text.refundAmount}<input dir="ltr" inputMode="decimal" value={amount} maxLength={24} onChange={event=>setAmount(event.target.value)} required disabled={!enabled||busy}/></label>
      <NativeChoiceRow checked={verified} disabled={!enabled||busy} onChange={event=>setVerified(event.target.checked)}>{text.verifyRefund}</NativeChoiceRow>
    </>}
    <NativeActionGroup>
      <NativeButton type="submit" variant="primary" busy={busy} busyLabel={dictionary(locale).pending} disabled={!enabled||(preview?!previewAllowed:!input.success)}>{preview?text.confirm:text.preview}</NativeButton>
      {preview&&<NativeButton disabled={busy} onClick={()=>setPreview(undefined)}>{text.edit}</NativeButton>}
      <NativeButton disabled={busy} onClick={event=>exit.requestClose(event.currentTarget)}>{text.back}</NativeButton>
    </NativeActionGroup>
  </form>{exit.overlay}</>;
}

function ResolutionForm({locale,item,revision,taskWriteAllowed,updated,refresh,close}:ReviewFormProps){
  const text=stopCopy[locale],command=useSchoolCommand(useAccountScope().persona);
  const [resolution,setResolution]=useState<"waive"|"retain_manual">("waive");
  const [initialEvidence]=useState(()=>item.evidence.filter(one=>one.kind==="refund").map(one=>one.id));
  const [selected,setSelected]=useState<string[]>(initialEvidence);
  const [reason,setReason]=useState(""),[preview,setPreview]=useState<ReturnType<typeof stopResolution.parse>>();
  const outcome=useStopReviewOutcome(locale,refresh);
  const {flight,busy}=outcome;
  const exit=useStopReviewTaskExit(locale,!!preview||!!reason||resolution!=="waive"||JSON.stringify(selected)!==JSON.stringify(initialEvidence),busy,flight,close);
  const [first,...remainder]=resolution==="waive"?selected:[];
  const input=stopResolution.safeParse({resolution,reason,revision,receiptOrAdjustmentRef:first,references:remainder});
  const chosen=item.evidence.filter(one=>selected.includes(one.id));
  const disposed=item.funds.every(fund=>fund.sourceMinor===chosen.filter(one=>one.receiptId===fund.receiptId)
    .reduce((sum,one)=>sum+one.amountMinor,0));
  const eligible=resolution==="retain_manual"?item.kind==="manual"&&item.originalAllocatedMinor===item.currentAllocatedMinor
    &&!item.evidence.some(one=>one.kind==="refund"):item.currentAllocatedMinor===0&&disposed;
  const enabled=taskWriteAllowed&&item.canPost&&!outcome.conflict&&!outcome.denied;
  const previewHeading=useRef<HTMLHeadingElement>(null);
  useLayoutEffect(()=>{if(preview)previewHeading.current?.focus({preventScroll:true});},[preview]);
  async function save(event:FormEvent){
    event.preventDefault();
    if(!enabled||flight.current||!eligible||revision!==item.revision)return;
    if(!preview){if(input.success)setPreview(input.data);return;}
    if(preview.revision!==item.revision)return;
    const expected=preview.resolution==="waive"?"waived":"retained";
    outcome.start();
    try{
      const result=await command(`/finance/stop-reviews/${item.id}`,"PATCH",preview,stopReviewDetail);
      if(!outcome.active.current)return;
      if(result.id!==item.id||result.stopId!==item.stopId||result.invoiceId!==item.invoiceId||result.state!==expected||result.revision<=preview.revision)
        throw new Error("Invalid resolution receipt");
      updated(text[result.state]);
    }catch(problem){outcome.fail(problem);}
    finally{outcome.end();}
  }
  return <><form className="auth-form" onSubmit={event=>void save(event)}>
    {outcome.issue}
    {preview?<NativeSurface variant="content">
      <h4 ref={previewHeading} tabIndex={-1}>{text.preview}</h4>
      <p>{preview.resolution==="waive"?text.waiver:text.keep} · <bdi>{preview.reason}</bdi></p>
      {preview.resolution==="waive"&&chosen.length>0&&<ul>{chosen.map(one=><li key={one.id}>{one.kind==="refund"?text.refundProof:text.reallocation} · <bdi>{one.reference}</bdi></li>)}</ul>}
    </NativeSurface>:<>
      <label>{billingCopy[locale].status}<NativeScopeSelect value={resolution} disabled={!enabled||busy} onChange={event=>setResolution(event.target.value==="retain_manual"?"retain_manual":"waive")}>
        <option value="waive">{text.waiver}</option>
        {item.kind==="manual"&&<option value="retain_manual">{text.keep}</option>}
      </NativeScopeSelect></label>
      {resolution==="waive"&&item.evidence.length>0&&<fieldset className="auth-form"><legend>{text.evidence}</legend>
        {item.evidence.map(one=><NativeChoiceRow key={one.id} disabled={!enabled||busy||one.kind==="refund"} checked={selected.includes(one.id)}
          onChange={event=>setSelected(previous=>event.target.checked?[...previous,one.id]:previous.filter(id=>id!==one.id))}>
          {one.kind==="refund"?text.refundProof:text.reallocation} · <bdi>{one.reference}</bdi> · <bdi dir="ltr">{financeAmount(one.amountMinor,item.currency,locale)}</bdi>
        </NativeChoiceRow>)}
      </fieldset>}
      {resolution==="waive"&&!eligible&&<p>{text.missingEvidence}</p>}
      <label>{text.reasonFinance}<NativeMultiline minLength={3} maxLength={800} value={reason} disabled={!enabled||busy}
        onChange={event=>setReason(event.target.value)} required/></label>
    </>}
    <NativeActionGroup>
      <NativeButton type="submit" variant="primary" busy={busy} busyLabel={dictionary(locale).pending} disabled={!enabled||!eligible||!input.success}>{preview?text.confirmResolution:text.preview}</NativeButton>
      {preview&&<NativeButton disabled={busy} onClick={()=>setPreview(undefined)}>{text.edit}</NativeButton>}
      <NativeButton disabled={busy} onClick={event=>exit.requestClose(event.currentTarget)}>{text.back}</NativeButton>
    </NativeActionGroup>
  </form>{exit.overlay}</>;
}
