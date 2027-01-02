"use client";

import { ActiveTask } from "../../ui/ScreenMode";
import { NativeActionGroup, NativeButton, NativeMultiline } from "../../ui/NativeControls";
import css from "./FinanceWorkspace.module.css";

import Link from "next/link";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {enrollmentStop,stopOptions,stopState,type EnrollmentStop,type Locale} from "@madrasty/contracts";
import {ApiResponseError} from "@/api/client";
import {useSchoolCommand} from "@/api/commands";
import {useAcademicPage} from "@/features/academics/shared";
import {timetableError,useTimetableRead} from "@/features/school/timetable/shared";
import {useAccountScope} from "@/ui/AccountScope";
import {AsyncSurface} from "@/ui/AsyncSurface";
import {useStopQueueBrowse} from "@/ui/Shell";
import {Icon} from "@/ui/Icon";
import {NativeOverlay} from "@/ui/NativeOverlays";
import {guardHistoryExit} from "@/ui/history-exit";
import {localizedError} from "@/i18n";
import {useRouter} from "next/navigation";
import {StopRequest} from "./StopRequest";
import {nextBillingMonth,stopCopy,StopFacts} from "./stop-ui";
import {adminPauseLabels,groupPauseRows,monthLabel,pauseStatus,resumeFact} from "./admin-pause";
import pauseCss from "./AdminPause.module.css";

const records=enrollmentStop.array();
const stopDenied=(error:unknown)=>error instanceof ApiResponseError&&[401,403,404].includes(error.status);
type StopQueueProps={locale:Locale;id?:string;student?:string;returnChild?:string;staff:boolean};
export function StopQueue(props:StopQueueProps){
  const {accountId,sessionId,persona}=useAccountScope();
  return <ScopedStopQueue key={JSON.stringify([accountId,sessionId,persona,props.student])} {...props}/>;
}

function ScopedStopQueue({locale,id,student,returnChild,staff}:StopQueueProps){
  const text=stopCopy[locale],root=`/${locale}/school/more/enrollment-stops`;
  const caller=new URLSearchParams();
  if(student)caller.set("student",student);
  if(returnChild)caller.set("returnChild",returnChild);
  const browseRoot=caller.size?`${root}?${caller}`:root;
  const detailHref=(itemId:string)=>{const params=new URLSearchParams(caller);params.set("request",itemId);return `${root}?${params}`;};
  const browse=useStopQueueBrowse(),browseKey=JSON.stringify([staff,student??null]);
  const [initialBrowse]=useState(()=>browse?.peek(browseKey));
  const [status,setStatus]=useState<string>(()=>staff?(initialBrowse?.status==="current"?"current":initialBrowse?.status===""?"":"next"):stopState.safeParse(initialBrowse?.status).data??"");
  const [restoreCount,setRestoreCount]=useState(initialBrowse?.loadedCount??0);
  const [refresh,setRefresh]=useState(0);
  // The existing selected-child quick action opens the request directly; a known clean queue returns to its list.
  const [requestOpen,setRequestOpen]=useState(()=>!staff&&!!student&&!id&&!initialBrowse);
  const restoreRequestFocus=useRef(false);
  const options=useTimetableRead(staff&&!id&&["next","current"].includes(status)?"/enrollment-stops/options":null,stopOptions,refresh);
  const next=staff&&["next","current"].includes(status);
  const pauseMonth=options.value?.data?(status==="current"?options.value.data.schoolMonth:nextBillingMonth(options.value.data.schoolMonth)):undefined;
  const monthReady=!next||!!pauseMonth&&!options.pending&&!options.value?.error&&options.value?.readRevision===refresh;
  const stopQueueScope=JSON.stringify([browseKey,status,next?pauseMonth:null]);
  const queue=useAcademicPage(id||!monthReady?null:`/enrollment-stops?limit=25${next?"&status=approved&pauseMonth="+pauseMonth:status?"&status="+status:""}${student?"&studentId="+encodeURIComponent(student):""}`,records,refresh,true,true,undefined,restoreCount);
  const read=queue.visible,items=queue.visible?.items,problem=(next?options.value?.error:undefined)??read?.error??queue.notice;
  const denied=stopDenied(problem),loading=!items&&!problem,ready=monthReady&&!!items&&!problem&&!queue.refreshing&&read?.refresh===refresh;
  const [offline,setOffline]=useState(false);
  useEffect(()=>{
    const track=()=>setOffline(!navigator.onLine);
    track();window.addEventListener("online",track);window.addEventListener("offline",track);
    return()=>{window.removeEventListener("online",track);window.removeEventListener("offline",track);};
  },[]);
  useLayoutEffect(()=>{
    if(id)return;
    if(denied){browse?.forget(browseKey);return;}
    if(ready&&items&&!requestOpen)browse?.remember(browseKey,{status,loadedCount:items.length});
  },[browse,browseKey,denied,id,items,ready,requestOpen,status]);
  useLayoutEffect(()=>{
    if(!requestOpen&&restoreRequestFocus.current){restoreRequestFocus.current=false;(document.getElementById("stop-new-request")??document.getElementById("stop-queue-heading"))?.focus();}
  },[requestOpen]);
  function closeRequest(){restoreRequestFocus.current=true;setRequestOpen(false);}
  function changeStatus(value:string){
    const checked=staff?(value==="current"||value==="next"?value:""):stopState.safeParse(value).data??"";
    if(checked===status)return;
    browse?.forget(browseKey);setRestoreCount(0);setStatus(checked);
  }
  const rows=<>
    {staff&&items?.length?<div className={pauseCss.groups}>{groupPauseRows(items,next?pauseMonth:undefined).map(([month,rows])=><section className={pauseCss.group} key={month} data-pause-month={month}>
      <h2>{monthLabel(month,locale)}</h2><ul className={css.stopQueueList}>{rows.map(item=>{const resume=resumeFact(item,locale);return <li key={item.id}>
        <Link className={pauseCss.row} id={`stop-row-${item.id}`} href={detailHref(item.id)}><span className={pauseCss.identity}><strong><bdi>{item.studentName}</bdi></strong>
          <small>{pauseStatus(item,locale)}</small>{resume&&<small>{resume.label}: <bdi>{resume.value}</bdi></small>}</span><Icon name="chevron"/>
        </Link></li>;})}</ul></section>)}</div>:staff?<p className={pauseCss.empty}>{adminPauseLabels[locale].empty}</p>:items?.length?<ul className={css.stopQueueList}>{items.map((item)=><li key={item.id}>
      <Link className={css.stopQueueRow} id={`stop-row-${item.id}`} href={detailHref(item.id)}>
        <span className={css.stopQueueIdentity}><strong><bdi>{item.studentName}</bdi></strong><small><bdi>{item.studentNumber}</bdi></small></span>
        <span className={css.stopQueueTiming}><span className={css.stopQueueStatus}>{text[item.state]}</span>
          <span>{text.start} <bdi>{item.startMonth}</bdi> · {item.endMonthExclusive?<>{text.end} <bdi>{item.endMonthExclusive}</bdi></>:text.indefinite}</span></span>
        <span className={css.stopQueueChevron} aria-hidden="true"><Icon name="chevron"/></span>
      </Link>
    </li>)}</ul>:<AsyncSurface locale={locale} state={{kind:"empty",filtered:!!status||!!student,
      action:status?<NativeButton onClick={()=>changeStatus("")}>{text.all}</NativeButton>:student?<Link className="plain-button" href={root}>{text.allStudents}</Link>:undefined}}/>}
    {read?.cursor&&<NativeButton disabled={!!problem} busy={queue.busy} busyLabel={text.loading} onClick={()=>void queue.more()}>{text.more}</NativeButton>}
  </>;
  const availability=denied?{kind:"forbidden" as const}:problem?items&&read?.confirmedAt?
    {kind:"stale" as const,content:rows,lastConfirmed:read.confirmedAt,retry:next&&!monthReady?options.retry:queue.retry}:
    offline?{kind:"offline" as const,retry:next&&!monthReady?options.retry:queue.retry}:{kind:"error" as const,retry:next&&!monthReady?options.retry:queue.retry,message:timetableError(locale,problem)}:
    !monthReady||loading||!items?{kind:"initialLoading" as const,shape:"queue" as const}:queue.refreshing?
    {kind:"refreshing" as const,content:rows,lastConfirmed:read?.confirmedAt}:{kind:"ready" as const,content:rows};
  return <section className={`${css.workspace} auth-form`} data-finance-audience={staff ? undefined : "guardian"}
    data-stop-queue-state={id?undefined:denied?"denied":requestOpen||!items&&!problem?"loading":problem?"error":ready?"ready":"loading"}
    data-stop-queue-scope={!id&&ready&&!requestOpen?stopQueueScope:undefined}>
    {id?<VerifiedStopDetail key={id} locale={locale} id={id} staff={staff} browseRoot={browseRoot} offline={offline} student={staff?student:undefined}/>:requestOpen&&!staff?<StopRequest locale={locale} initialStudent={student} returnChild={returnChild} closeRequest={closeRequest} submitted={()=>setRefresh((n)=>n+1)}/>:<>
      <h1 id="stop-queue-heading" tabIndex={-1}>{staff?text.staffTitle:text.title}</h1>
      {!staff&&!denied&&ready&&<NativeButton id="stop-new-request" variant="primary" onClick={()=>setRequestOpen(true)}>{text.newRequest}</NativeButton>}
      {!denied&&staff&&<div className={pauseCss.filters} aria-label={text.filterStatus}>{([['current',adminPauseLabels[locale].current],['next',adminPauseLabels[locale].next],['',adminPauseLabels[locale].history]] as const).map(([value,label])=><NativeButton key={value} aria-pressed={status===value} variant={status===value?"primary":"secondary"} onClick={()=>changeStatus(value)}>{label}</NativeButton>)}</div>}
      {!denied&&!staff&&<div className={css.stopQueueFilters}>
        <label className={css.control}>{text.filterStatus}<select id="stop-status" value={status} onChange={(event)=>changeStatus(event.target.value)}>
          <>{staff&&<option value="next">{text.nextMonth}</option>}<option value="">{staff?text.history:text.all}</option></>{stopState.options.map((key)=><option key={key} value={key}>{text[key]}</option>)}
        </select></label>
        {student&&<Link className="plain-button" href={root}>{text.allStudents}</Link>}
      </div>}
      {staff&&student&&!denied&&<Link className="plain-button" href={root}>{text.allStudents}</Link>}
      {next&&monthReady&&!!pauseMonth&&!items?.length&&<p className={css.control}><bdi>{monthLabel(pauseMonth,locale)}</bdi></p>}
      <AsyncSurface locale={locale} state={availability}/>
    </>}
  </section>;
}

function VerifiedStopDetail({locale,id,staff,browseRoot,offline,student}:{locale:Locale;id:string;staff:boolean;browseRoot:string;offline:boolean;student?:string}){
  const text=stopCopy[locale];
  const [refresh,setRefresh]=useState(0),[notice,setNotice]=useState("");
  const [confirmationReadStamp,setConfirmationReadStamp]=useState<string>();
  const receiptFocus=useRef<HTMLParagraphElement>(null),detailOwnerHeading=useRef<HTMLHeadingElement>(null);
  const detail=useTimetableRead(`/enrollment-stops/${encodeURIComponent(id)}`,enrollmentStop,refresh);
  const read=detail.value,error=read?.error;
  const exact=read?.data?.id===id&&(!student||read.data.studentId===student)?read.data:undefined;
  const mismatch=!!read?.data&&!exact;
  const detailReady=!!exact&&!detail.pending&&!error&&(!confirmationReadStamp||read?.confirmedAt!==confirmationReadStamp);
  const readyOnce=useRef(false);
  useLayoutEffect(()=>{
    if(!detailReady||readyOnce.current)return;
    readyOnce.current=true;
    detailOwnerHeading.current?.focus({preventScroll:true});
  },[detailReady]);
  useLayoutEffect(()=>{if(notice)receiptFocus.current?.focus({preventScroll:true});},[notice]);
  function refreshDetail(message?:string){
    setConfirmationReadStamp(read?.confirmedAt);
    if(message)setNotice(message);
    setRefresh(n=>n+1);
  }
  const facts=exact?<article className={css.stopDetail} aria-labelledby="stop-detail-student">
    {staff?<><header className={css.stopDetailIdentity}><h2 id="stop-detail-student" tabIndex={-1}><bdi>{exact.studentName}</bdi></h2><small><bdi>{exact.studentNumber}</bdi></small><span className={css.stopQueueStatus}>{pauseStatus(exact,locale)}</span></header>
      <dl className="account-values"><dt>{adminPauseLabels[locale].pause}</dt><dd>{monthLabel(exact.startMonth,locale)}</dd>{resumeFact(exact,locale)&&<><dt>{resumeFact(exact,locale)!.label}</dt><dd><bdi>{resumeFact(exact,locale)!.value}</bdi></dd></>}</dl>
      {exact.state!=="approved"&&<p>{text.reason} · <bdi>{exact.reason}</bdi></p>}</>:<StopFacts locale={locale} item={exact} grouped={!staff}/>}
    {(!staff||exact.state==="pending"&&exact.canDecide)&&<Decision key={exact.id} locale={locale} item={exact} detailReady={detailReady} updated={refreshDetail}/>}
  </article>:null;
  const state=stopDenied(error)||mismatch?{kind:"forbidden" as const}:error?exact&&read?.confirmedAt?
    {kind:"stale" as const,content:facts,lastConfirmed:read.confirmedAt,retry:detail.retry}:
    offline?{kind:"offline" as const,retry:detail.retry}:{kind:"error" as const,message:timetableError(locale,error),retry:detail.retry}:
    !exact?{kind:"initialLoading" as const,shape:"detail" as const}:!detailReady?
    {kind:"refreshing" as const,content:facts,lastConfirmed:read?.confirmedAt}:{kind:"ready" as const,content:facts};
  return <>
    <div className={css.stopTaskHeader}>
      <Link className="plain-button" id="stop-detail-back" href={browseRoot}>{text.back}</Link>
      <h1 ref={detailOwnerHeading} tabIndex={-1}>{staff?text.staffTitle:text.title}</h1>
    </div>
    {notice&&state.kind!=="forbidden"&&<p ref={receiptFocus} tabIndex={-1} role="status">{notice}</p>}
    <AsyncSurface locale={locale} state={state}/>
  </>;
}

type StopDecisionChoice="withdraw"|"approve"|"reject";
const choiceAllowed=(item:EnrollmentStop,choice:StopDecisionChoice)=>item.state==="pending"&&(choice==="withdraw"?item.canWithdraw:item.canDecide);

function Decision({locale,item,detailReady,updated}:{locale:Locale;item:EnrollmentStop;detailReady:boolean;updated:(message?:string)=>void}){
  const text=stopCopy[locale],command=useSchoolCommand(useAccountScope().persona),router=useRouter();
  const [selected,setSelected]=useState<{choice:StopDecisionChoice;revision:number}>();
  const [note,setNote]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
  const [conflict,setConflict]=useState(false),[denied,setDenied]=useState(false),[noteInvalid,setNoteInvalid]=useState(false);
  const [decisionExit,setDecisionExit]=useState<"close"|{href:string}>();
  const flight=useRef(false),active=useRef(true),decisionOrigin=useRef<HTMLElement>(null),discardTrigger=useRef<HTMLElement>(null);
  const discardCommitted=useRef(false),decisionHeading=useRef<HTMLHeadingElement>(null),decisionIssue=useRef<HTMLParagraphElement>(null);
  const restoreOrigin=useRef(false);
  const dirty=!!selected&&note.trim().length>0;
  const changed=!!selected&&selected.revision!==item.revision;
  const startEnabled=detailReady&&!denied;
  const mayConfirm=!!selected&&startEnabled&&!changed&&!conflict&&choiceAllowed(item,selected.choice);
  const issue=conflict||changed?text.stale:error;
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  useLayoutEffect(()=>{
    if(selected)decisionHeading.current?.focus({preventScroll:true});
    else if(restoreOrigin.current){restoreOrigin.current=false;
      const target=decisionOrigin.current;
      (target?.isConnected&&!target.matches(":disabled")?target:document.getElementById("stop-detail-student"))?.focus({preventScroll:true});
    }
  },[selected]);
  useLayoutEffect(()=>{
    if(!issue)return;
    if(noteInvalid)document.getElementById("stop-decision-note")?.focus();
    else decisionIssue.current?.focus();
  },[issue,noteInvalid]);
  function begin(choice:StopDecisionChoice,origin:HTMLElement){
    if(!startEnabled||flight.current||!choiceAllowed(item,choice))return;
    decisionOrigin.current=origin;setSelected({choice,revision:item.revision});setNote("");setError("");setConflict(false);setNoteInvalid(false);
  }
  function close(){
    if(flight.current)return;
    restoreOrigin.current=true;setSelected(undefined);setNote("");setError("");setConflict(false);setNoteInvalid(false);
  }
  function requestClose(origin:HTMLElement){
    if(flight.current)return;
    if(dirty){discardCommitted.current=false;discardTrigger.current=origin;setDecisionExit("close");}else close();
  }
  useEffect(()=>{
    if(!dirty&&!busy)return;
    function unload(event:BeforeUnloadEvent){event.preventDefault();event.returnValue="";}
    function link(event:MouseEvent){
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;
      const target=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!target||target.target&&target.target!=="_self"||target.hasAttribute("download")||target.getAttribute("href")?.startsWith("#"))return;
      const url=new URL(target.href);
      if(url.origin!==window.location.origin||url.href===window.location.href)return;
      event.preventDefault();event.stopPropagation();
      if(flight.current)return;
      discardCommitted.current=false;discardTrigger.current=target;setDecisionExit({href:url.pathname+url.search+url.hash});
    }
    const stopHistory=guardHistoryExit((window as Window&{navigation?:EventTarget}).navigation,()=>{
      if(flight.current)return;
      discardCommitted.current=false;discardTrigger.current=decisionHeading.current;setDecisionExit("close");
    });
    window.addEventListener("beforeunload",unload);
    document.addEventListener("click",link,true);
    return()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",link,true);stopHistory();};
  },[busy,dirty]);
  async function confirm(){
    if(!selected||!mayConfirm||flight.current||selected.revision!==item.revision||!choiceAllowed(item,selected.choice))return;
    const choice=selected.choice;
    const expected={withdraw:"withdrawn",approve:"approved",reject:"rejected"}[choice];
    flight.current=true;setBusy(true);setError("");setNoteInvalid(false);
    try{
      const path=`/enrollment-stops/${item.id}` as const;
      const reply=choice==="withdraw"?
        await command(path,"PATCH",{action:"withdraw",revision:selected.revision},enrollmentStop):
        await command(`${path}/decision`,"POST",{decision:choice,note:note.trim()||undefined,revision:selected.revision},enrollmentStop);
      if(!active.current)return;
      if(reply.id!==item.id||reply.studentId!==item.studentId||reply.state!==expected||reply.revision<=selected.revision)
        throw new Error("Stop decision receipt mismatch");
      setSelected(undefined);setNote("");updated(text[reply.state]);
    }catch(problem){
      if(!active.current)return;
      if(problem instanceof ApiResponseError&&problem.status===409){setConflict(true);updated();}
      else if(stopDenied(problem)){setDenied(true);setError(timetableError(locale,problem));updated();}
      else if(problem instanceof ApiResponseError&&problem.fields?.note){
        setNoteInvalid(true);setError(localizedError(locale,problem.fields.note));
      }else setError(timetableError(locale,problem));
    }finally{flight.current=false;if(active.current)setBusy(false);}
  }
  if(item.state!=="pending"||!selected&&!item.canDecide&&!item.canWithdraw)return null;
  return <div className="auth-form guardian-stop-decision">
    {issue&&<p id="stop-decision-issue" ref={decisionIssue} tabIndex={-1} role="alert">{issue}</p>}
    {selected?<>
      <ActiveTask/>
      <h3 ref={decisionHeading} tabIndex={-1}>{text[selected.choice]}</h3>
      {selected.choice!=="withdraw"&&<label>{text.note}<NativeMultiline id="stop-decision-note" value={note}
        aria-invalid={noteInvalid||undefined} aria-describedby={noteInvalid?"stop-decision-issue":undefined}
        disabled={busy||!mayConfirm} onChange={(event)=>{setNote(event.target.value);setNoteInvalid(false);setError("");}} maxLength={800}/></label>}
      <NativeActionGroup>
        <NativeButton variant={selected.choice==="approve"?"primary":"destructive"} busy={busy} disabled={!mayConfirm}
          busyLabel={text.loading} onClick={()=>void confirm()}>{text.confirm}</NativeButton>
        <NativeButton disabled={busy} onClick={event=>requestClose(event.currentTarget)}>{conflict||changed?text.back:text.edit}</NativeButton>
      </NativeActionGroup>
    </>:<NativeActionGroup>
      {item.canWithdraw&&<NativeButton disabled={!startEnabled} onClick={event=>begin("withdraw",event.currentTarget)}>{text.withdraw}</NativeButton>}
      {item.canDecide&&<><NativeButton variant="primary" disabled={!startEnabled} onClick={event=>begin("approve",event.currentTarget)}>{text.approve}</NativeButton>
        <NativeButton disabled={!startEnabled} onClick={event=>begin("reject",event.currentTarget)}>{text.reject}</NativeButton></>}
    </NativeActionGroup>}
    <NativeOverlay open={!!decisionExit} trigger={discardTrigger} onDismiss={()=>setDecisionExit(undefined)}
      shouldRestoreFocus={()=>!discardCommitted.current} className={css.paymentDiscardConfirmation} aria-label={text.discardEdit}>
      <h2>{text.discardEdit}</h2>
      <NativeActionGroup>
        <NativeButton autoFocus onClick={()=>setDecisionExit(undefined)}>{text.keepEditing}</NativeButton>
        <NativeButton variant="destructive" onClick={()=>{
          const exit=decisionExit;
          if(!exit||flight.current)return;
          discardCommitted.current=true;setDecisionExit(undefined);
          if(exit==="close")close();else router.push(exit.href);
        }}>{text.discardChanges}</NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
  </div>;
}
