"use client";

import { AsyncRegion,AsyncSurface } from "../../ui/AsyncSurface";
import { NativeActionGroup,NativeButton,NativeSurface } from "../../ui/NativeControls";
import { ActiveTask } from "../../ui/ScreenMode";
import { ConfirmedAt } from "../../ui/RecordValues";
import { useId,useLayoutEffect,useRef,useState,type FormEvent,type RefObject } from "react";
import {
  examMarkInput,examMarkReceipt,examResultBatchReceipt,examResultCorrect,examResultCorrectionReceipt,
  examResultHistory,examResultPublish,examRosterRow,type ExamEntry,type ExamRosterRow,type Locale,
} from "@madrasty/contracts";
import { ApiResponseError } from "@/api/client";
import { useSchoolCommand } from "@/api/commands";
import { dictionary } from "@/i18n";
import { TimetableRead,timetableError,useTimetableRead } from "@/features/school/timetable/shared";
import { useAccountScope } from "@/ui/AccountScope";
import { AcademicPageItems,AcademicReadError,scoreInput,useAcademicDraftExit,useAcademicPage,type AcademicDraftExitGate } from "./shared";
import { examCopy,examPoints } from "./exam-copy";
import type { z } from "zod";

const roster=examRosterRow.array(),history=examResultHistory.array();
type Chosen={studentId:string;name:string;revision:number;score:number;resultId:string;enrollmentId:string};
type Reviewed={examId:string;revision:number;maximum:number;rows:Chosen[]};
type ExamMarkDraft={row:ExamRosterRow;examId:string;examRevision:number;maximum:number};
type NestedBack=(origin?:HTMLElement)=>void;
const denied=(problem:unknown)=>problem instanceof ApiResponseError&&[401,403,404].includes(problem.status);
const invalidates=(problem:unknown)=>denied(problem)||problem instanceof ApiResponseError&&problem.status===409;

function sameExamRosterRow(a:ExamRosterRow,b:ExamRosterRow){
  return a.studentId===b.studentId&&a.enrollmentId===b.enrollmentId&&a.revision===b.revision&&a.resultId===b.resultId&&
    a.score===b.score&&a.feedback===b.feedback&&a.publishedId===b.publishedId&&a.publishedRevision===b.publishedRevision&&
    a.publishedScore===b.publishedScore&&a.publishedMaxScore===b.publishedMaxScore&&a.canMark===b.canMark&&a.canCorrect===b.canCorrect&&
    a.eligible===b.eligible&&a.readyToPublish===b.readyToPublish;
}
function scopedExamRoster(raw:ExamRosterRow[]){
  const rows=new Map<string,ExamRosterRow>();
  for(const row of raw){
    const old=rows.get(row.studentId);
    if(old&&!sameExamRosterRow(old,row)||row.readyToPublish&&(!row.resultId||row.publishedId||row.score===null)||
      row.publishedId&&(!row.resultId||row.publishedRevision===null||row.publishedMaxScore===null))return undefined;
    if(!old)rows.set(row.studentId,row);
  }
  return [...rows.values()];
}
function examBatchCurrent(review:Reviewed,exam:ExamEntry,rows:ExamRosterRow[],ready:boolean){
  return ready&&exam.canPublish&&review.examId===exam.id&&review.revision===exam.revision&&review.maximum===exam.maxScore&&
    review.rows.length>0&&review.rows.every(pick=>rows.some(row=>row.studentId===pick.studentId&&row.readyToPublish&&!row.publishedId&&
      row.enrollmentId===pick.enrollmentId&&row.resultId===pick.resultId&&row.revision===pick.revision&&row.score===pick.score));
}
function matchesExamBatch(receipt:z.infer<typeof examResultBatchReceipt>,review:Reviewed){
  const expected=new Map(review.rows.map(row=>[row.studentId,row]));
  if(expected.size!==review.rows.length||receipt.rows.length!==expected.size)return false;
  const publications=new Set<string>();
  for(const row of receipt.rows){
    const pick=expected.get(row.studentId);
    if(!pick||row.resultId!==pick.resultId||row.revision!==pick.revision+1||publications.has(row.publicationId))return false;
    publications.add(row.publicationId);expected.delete(row.studentId);
  }
  return expected.size===0;
}
function examMarkCurrent(edit:ExamMarkDraft,exam:ExamEntry,row:ExamRosterRow|undefined,ready:boolean){
  return ready&&!!row&&exam.id===edit.examId&&exam.revision===edit.examRevision&&exam.maxScore===edit.maximum&&
    sameExamRosterRow(row,edit.row)&&(row.publishedId?row.canCorrect:row.canMark);
}
function matchesExamMark(receipt:z.infer<typeof examMarkReceipt>,baseline:ExamRosterRow){
  return receipt.revision===baseline.revision+1&&(!baseline.resultId||receipt.resultId===baseline.resultId);
}
function matchesExamCorrection(receipt:z.infer<typeof examResultCorrectionReceipt>,baseline:ExamRosterRow){
  return !!baseline.resultId&&!!baseline.publishedId&&receipt.studentId===baseline.studentId&&receipt.resultId===baseline.resultId&&
    receipt.publicationId!==baseline.publishedId&&receipt.revision===baseline.revision+1;
}

export function ExamMarks({locale,exam,version,current,gate,leaveTask,close,changed}:{
  locale:Locale;exam:ExamEntry;version:number;current:boolean;gate:RefObject<AcademicDraftExitGate|null>;
  leaveTask:RefObject<NestedBack|null>;close:()=>void;changed:(message?:string)=>void;
}){
  const {persona}=useAccountScope(),text=examCopy[locale],labels=dictionary(locale);
  const [selected,setSelected]=useState<Record<string,Chosen>>({}),[review,setReview]=useState<Reviewed>(),[editing,setEditing]=useState<ExamMarkDraft>();
  const [localVersion,reload]=useState(0),heading=useRef<HTMLHeadingElement>(null);
  const taskOpener=useRef<string|null>(null),lease=useRef<number|undefined>(undefined);
  const revision=version+localVersion,teacher=persona==="teacher";
  if(current&&teacher)lease.current=revision;
  const path=lease.current!==undefined?`/academics/exams/${exam.id}/marks?limit=30` as const:null;
  const page=useAcademicPage(path,roster,lease.current??revision,true,true);
  const raw=page.visible?.items,verified=raw&&scopedExamRoster(raw),rows=verified??[];
  const examRosterCurrent=teacher&&current&&!!verified&&page.visible?.refresh===revision&&!page.visible.error&&!page.busy&&page.notice===undefined;
  const offline=!raw&&!!page.visible?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(page.visible.error);
  const entries=Object.values(selected),planned={examId:exam.id,revision:exam.revision,maximum:exam.maxScore,rows:entries};
  const batchAllowed=!!review&&examBatchCurrent(review,exam,rows,examRosterCurrent);
  const nestedClose=useRef<NestedBack|null>(null);
  function restore(){
    const id=taskOpener.current;
    requestAnimationFrame(()=>{const node=id?document.getElementById(id):null;(node instanceof HTMLButtonElement&&!node.disabled?node:heading.current)?.focus({preventScroll:true});});
  }
  function discardReview(){setReview(undefined);restore();}
  function finishEdit(){setEditing(undefined);restore();}
  useLayoutEffect(()=>{heading.current?.focus({preventScroll:true});},[]);
  useLayoutEffect(()=>{
    if(!editing&&!review)return;
    const handler:NestedBack=(origin)=>{
      if(nestedClose.current){nestedClose.current(origin);return;}
      const action=editing?finishEdit:discardReview;
      const active=gate.current;
      if(active)active.requestExit(action,origin);else action();
    };
    leaveTask.current=handler;
    return ()=>{if(leaveTask.current===handler)leaveTask.current=null;};
  },[!!editing,!!review,gate,leaveTask]);
  function pick(row:ExamRosterRow,include:boolean){
    if(!examRosterCurrent||!row.readyToPublish||!row.resultId||row.score===null||editing||review)return;
    const choice={studentId:row.studentId,name:row.studentName,revision:row.revision,score:row.score,resultId:row.resultId,enrollmentId:row.enrollmentId};
    setSelected(old=>{
      const result={...old};
      if(include)result[row.studentId]=choice;else delete result[row.studentId];
      return result;
    });
  }
  function refresh(){reload(n=>n+1);changed();}
  const breakdown=new Intl.NumberFormat(locale);
  const enabledReview=examBatchCurrent(planned,exam,rows,examRosterCurrent);
  const checkedIds=new Set(entries.map(choice=>choice.studentId));
  return <section className="auth-form" data-exam-marks>
    <ActiveTask/>
    <h3 ref={heading} tabIndex={-1}>{text.marks}</h3>
    {!editing&&!review&&<>
      <NativeActionGroup className="header-actions">
        <NativeButton onClick={close}>{locale==="ar"?"العودة إلى تفاصيل الامتحان":"Zurück zur Prüfung"}</NativeButton>
        {entries.length>0&&<NativeButton id="exam-batch-review" disabled={!enabledReview} onClick={event=>{if(enabledReview){taskOpener.current=event.currentTarget.id;setReview(planned);}}}>
          {text.batchReview} · {breakdown.format(entries.length)}</NativeButton>}
        {entries.length>0&&!enabledReview&&<NativeButton onClick={()=>setSelected({})}>{text.cancel}</NativeButton>}
      </NativeActionGroup>
      {!examRosterCurrent&&!!raw?.length&&<p role="status">{labels.readOnly}</p>}
      {page.notice!==undefined&&page.visible?.confirmedAt&&<ConfirmedAt locale={locale} value={page.visible.confirmedAt}/>}
      {page.notice!==undefined&&rows.length>0&&<NativeButton onClick={page.retry}>{labels.retry}</NativeButton>}
      <AsyncRegion shape="roster">{raw&&!verified?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:
        offline?<AsyncSurface locale={locale} state={{kind:"offline",retry:page.retry}}/>:
        verified?.length===0&&!examRosterCurrent?page.notice!==undefined?<AcademicReadError locale={locale} error={page.notice} retry={page.retry}/>:null:
        <AcademicPageItems locale={locale} page={page} moreDisabled={!examRosterCurrent}>{()=> <ul className="group-list">{rows.map(row=><li key={row.studentId} className="timetable-day">
          <strong><bdi>{row.studentName}</bdi></strong> · <bdi dir="ltr">{row.officialNumber??row.studentNumber}</bdi>
          <p>{row.publishedId?text.result:text.pending} · <bdi>{examPoints(locale,row.publishedId?row.publishedScore:row.score,row.publishedMaxScore??exam.maxScore)}</bdi></p>
          {row.feedback&&<p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{row.feedback}</p>}
          {row.score!==null&&!row.publishedId&&!row.readyToPublish&&<p>{text.rescheduleMark}</p>}
          {exam.canPublish&&row.readyToPublish&&<label>
            <input type="checkbox" checked={checkedIds.has(row.studentId)&&selected[row.studentId]?.revision===row.revision} disabled={!examRosterCurrent}
              onChange={event=>pick(row,event.target.checked)}/>{text.reviewed} · <bdi>{row.studentName}</bdi>
          </label>}
          <NativeActionGroup className="header-actions">
            {(row.publishedId?row.canCorrect:row.canMark)&&<NativeButton id={`exam-mark-${row.studentId}`} disabled={!examRosterCurrent} onClick={event=>{
              if(examRosterCurrent){
                taskOpener.current=event.currentTarget.id;setEditing({row,examId:exam.id,examRevision:exam.revision,maximum:exam.maxScore});
              }
            }}>{row.publishedId?text.correction:text.mark}</NativeButton>}
            {row.publishedId&&<ExamHistory locale={locale} exam={exam} row={row} current={examRosterCurrent}/>}
          </NativeActionGroup>
        </li>)}</ul>}</AcademicPageItems>}</AsyncRegion>
    </>}
    {review&&<ExamBatchReview locale={locale} review={review} allowed={batchAllowed} gate={gate} nestedClose={nestedClose}
      refresh={refresh} cancel={discardReview} saved={()=>{setSelected({});discardReview();changed(text.batchDone);}}/>}
    {editing&&<ExamMark key={editing.row.studentId} locale={locale} baseline={editing}
      current={examMarkCurrent(editing,exam,rows.find(row=>row.studentId===editing.row.studentId),examRosterCurrent)}
      gate={gate} nestedClose={nestedClose} cancel={finishEdit} saved={message=>{
        setSelected(old=>{const copy={...old};delete copy[editing.row.studentId];return copy;});
        finishEdit();changed(message);
      }} refresh={refresh}/>}
  </section>;
}

function ExamBatchReview({locale,review,allowed,gate,nestedClose,refresh,cancel,saved}:{
  locale:Locale;review:Reviewed;allowed:boolean;gate:RefObject<AcademicDraftExitGate|null>;
  nestedClose:RefObject<NestedBack|null>;refresh:()=>void;cancel:()=>void;saved:()=>void;
}){
  const {persona,accountId,sessionId}=useAccountScope(),text=examCopy[locale],labels=dictionary(locale),command=useSchoolCommand(persona);
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
  const markFlight=useRef(false),heading=useRef<HTMLHeadingElement>(null),summary=useRef<HTMLParagraphElement>(null);
  const actor=`${accountId}:${sessionId}:${persona}`,live=useRef({actor,allowed});live.current={actor,allowed};
  const {requestExit,dialog,asking}=useAcademicDraftExit({locale,gate,active:true,dirty:true,busy,flight:markFlight,pendingNote:()=>setNotice(labels.pending)});
  useLayoutEffect(()=>{heading.current?.focus({preventScroll:true});},[]);
  useLayoutEffect(()=>{
    const exit:NestedBack=origin=>requestExit(cancel,origin);
    nestedClose.current=exit;
    return ()=>{if(nestedClose.current===exit)nestedClose.current=null;};
  },[requestExit,cancel,nestedClose]);
  async function publish(){
    if(!live.current.allowed||markFlight.current||asking||persona!=="teacher")return;
    const input=examResultPublish.safeParse({revision:review.revision,reviewedRows:review.rows.map(({studentId,revision})=>({studentId,revision}))});
    if(!input.success){setNotice(labels["error.validation"]);return;}
    markFlight.current=true;if(gate.current)gate.current.pending=true;
    setBusy(true);setNotice("");
    try{
      await command(`/academics/exams/${review.examId}/results/publish`,"POST",input.data,examResultBatchReceipt.refine(receipt=>matchesExamBatch(receipt,review)));
      if(live.current.actor===actor)saved();
    }catch(problem){
      setNotice(timetableError(locale,problem));requestAnimationFrame(()=>summary.current?.focus());
      if(invalidates(problem))refresh();
    }finally{markFlight.current=false;setBusy(false);}
  }
  return <NativeSurface variant="content" className="auth-form">
    <h4 ref={heading} tabIndex={-1}>{text.batchReview}</h4>
    <ul className="group-list">{review.rows.map(row=><li className="group-row" key={row.studentId}>
      <bdi>{row.name}</bdi><bdi>{examPoints(locale,row.score,review.maximum)}</bdi>
    </li>)}</ul>
    {!allowed&&<p role="status">{labels.readOnly}</p>}
    {notice&&<p role="alert" tabIndex={-1} ref={summary}>{notice}</p>}
    <NativeActionGroup className="header-actions">
      <NativeButton variant="primary" busy={busy} busyLabel={labels.pending} disabled={!allowed} onClick={()=>void publish()}>{text.batchConfirm}</NativeButton>
      <NativeButton disabled={busy} onClick={event=>requestExit(cancel,event.currentTarget)}>{text.cancel}</NativeButton>
    </NativeActionGroup>
    {dialog}
  </NativeSurface>;
}

function ExamMark({locale,baseline,current,gate,nestedClose,cancel,saved,refresh}:{
  locale:Locale;baseline:ExamMarkDraft;current:boolean;gate:RefObject<AcademicDraftExitGate|null>;
  nestedClose:RefObject<NestedBack|null>;cancel:()=>void;saved:(message:string)=>void;refresh:()=>void;
}){
  const {persona,accountId,sessionId}=useAccountScope(),text=examCopy[locale],labels=dictionary(locale),command=useSchoolCommand(persona);
  const row=baseline.row,published=!!row.publishedId;
  const [initial]=useState({raw:row.score===null?"":String(row.score),feedback:row.feedback??"",reason:""});
  const [draft,setDraft]=useState(initial),[review,setReview]=useState<z.infer<typeof examResultCorrect>>();
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[invalid,setInvalid]=useState<string>();
  const markFlight=useRef(false),field=useRef<HTMLInputElement>(null),heading=useRef<HTMLHeadingElement>(null);
  const form=useRef<HTMLFormElement>(null),message=useRef<HTMLParagraphElement>(null),messageId=useId();
  const actor=`${accountId}:${sessionId}:${persona}`,latest=useRef({actor,current});latest.current={actor,current};
  const dirty=!!review||draft.raw!==initial.raw||draft.feedback!==initial.feedback||draft.reason!==initial.reason;
  const {requestExit,dialog,asking}=useAcademicDraftExit({locale,gate,active:true,dirty,busy,flight:markFlight,pendingNote:()=>setNotice(labels.pending)});
  useLayoutEffect(()=>{if(review)heading.current?.focus({preventScroll:true});else field.current?.focus({preventScroll:true});},[!!review]);
  useLayoutEffect(()=>{
    const exit:NestedBack=origin=>requestExit(cancel,origin);
    nestedClose.current=exit;
    return ()=>{if(nestedClose.current===exit)nestedClose.current=null;};
  },[requestExit,cancel,nestedClose]);
  function fail(messageText:string,key?:string){
    setNotice(messageText);setInvalid(key);
    requestAnimationFrame(()=>{const input=key?form.current?.elements.namedItem(key):undefined;(input instanceof HTMLElement?input:message.current)?.focus();});
  }
  function attrs(name:string){return {name,disabled:busy,"aria-invalid":invalid===name||undefined,"aria-describedby":invalid===name?messageId:undefined};}
  async function save(event:FormEvent){
    event.preventDefault();
    if(markFlight.current||!latest.current.current||persona!=="teacher"||asking)return;
    const score=scoreInput(draft.raw),body={score,feedback:draft.feedback.trim()||null,revision:row.revision};
    const mark=examMarkInput.safeParse(body);
    const correction=published?examResultCorrect.safeParse({...body,reason:draft.reason,examRevision:baseline.examRevision}):undefined;
    if(!mark.success||score!==null&&score>baseline.maximum){
      fail(labels["error.validation"],mark.success?"score":String(mark.error.issues[0]?.path[0]??"")||undefined);return;
    }
    if(published&&(!correction?.success||correction.data.score===row.publishedScore&&correction.data.feedback===row.feedback&&baseline.maximum===row.publishedMaxScore)){
      fail(labels["error.validation"],correction?.success?"score":String(correction?.error.issues[0]?.path[0]??"")||undefined);return;
    }
    if(correction?.success&&!review){setReview(correction.data);setNotice("");setInvalid(undefined);return;}
    if(review&&(!correction?.success||JSON.stringify(review)!==JSON.stringify(correction.data)))return;
    const root=`/academics/exams/${baseline.examId}` as const;
    markFlight.current=true;if(gate.current)gate.current.pending=true;
    setBusy(true);setNotice("");setInvalid(undefined);
    try{
      if(published&&review)await command(`${root}/results/${row.studentId}/correct`,"POST",review,
        examResultCorrectionReceipt.refine(receipt=>matchesExamCorrection(receipt,row)));
      else await command(`${root}/marks/${row.studentId}`,"PUT",mark.data,examMarkReceipt.refine(receipt=>matchesExamMark(receipt,row)));
      if(latest.current.actor===actor)saved(published?text.corrected:text.markSaved);
    }catch(problem){
      const key=problem instanceof ApiResponseError?Object.keys(problem.fields??{}).find(k=>["score","feedback","reason"].includes(k)):undefined;
      fail(timetableError(locale,problem),review?undefined:key);
      if(invalidates(problem))refresh();
    }finally{markFlight.current=false;setBusy(false);}
  }
  return <form className="auth-form" ref={form} noValidate onSubmit={save}>
    <h4 ref={heading} tabIndex={-1}>{published?text.reviewCorrection:text.mark} · <bdi>{row.studentName}</bdi></h4>
    {review?<NativeSurface variant="content">
      <p><bdi>{examPoints(locale,review.score,baseline.maximum)}</bdi></p>
      {review.feedback&&<p dir="auto">{review.feedback}</p>}<p dir="auto">{review.reason}</p>
    </NativeSurface>:<>
      <label>{text.score} · <bdi>{new Intl.NumberFormat(locale,{maximumFractionDigits:4}).format(baseline.maximum)}</bdi>
        <input {...attrs("score")} ref={field} inputMode="decimal" dir="ltr" maxLength={24} value={draft.raw} onChange={event=>setDraft({...draft,raw:event.target.value})}/></label>
      <label>{text.feedback}<textarea {...attrs("feedback")} rows={3} maxLength={3000} dir="auto" value={draft.feedback} onChange={event=>setDraft({...draft,feedback:event.target.value})}/></label>
      {published&&<label>{text.reason}<textarea {...attrs("reason")} rows={3} required maxLength={500} dir="auto" value={draft.reason} onChange={event=>setDraft({...draft,reason:event.target.value})}/></label>}
    </>}
    {!current&&<p role="status">{labels.readOnly}</p>}
    {notice&&<p id={messageId} ref={message} role="alert" tabIndex={-1}>{notice}</p>}
    <NativeActionGroup className="header-actions">
      <NativeButton type="submit" variant="primary" busy={busy} busyLabel={labels.pending} disabled={!current}>
        {published?(review?text.confirmCorrection:text.reviewCorrection):text.save}</NativeButton>
      {review&&<NativeButton disabled={busy} onClick={()=>setReview(undefined)}>{text.edit}</NativeButton>}
      <NativeButton disabled={busy} onClick={event=>requestExit(cancel,event.currentTarget)}>{text.cancel}</NativeButton>
    </NativeActionGroup>
    {dialog}
  </form>;
}

function ExamHistory({locale,exam,row,current}:{locale:Locale;exam:ExamEntry;row:ExamRosterRow;current:boolean}){
  const text=examCopy[locale],labels=dictionary(locale),[open,setOpen]=useState(false),heading=useRef<HTMLHeadingElement>(null);
  const historyId=useId(),start=open&&current&&!!row.publishedId;
  const records=useTimetableRead(open?`/academics/exams/${exam.id}/results/${row.studentId}/history`:null,history,row.revision,undefined,false,!start);
  const date=new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short"});
  useLayoutEffect(()=>{if(open)heading.current?.focus({preventScroll:true});},[open]);
  return <div className="auth-form">
    <NativeButton disabled={!current&&!open} aria-expanded={open} aria-controls={historyId} onClick={()=>setOpen(!open)}>{text.history}</NativeButton>
    <div id={historyId} hidden={!open}>{open&&<>
      <h4 ref={heading} tabIndex={-1}>{text.history} · <bdi>{row.studentName}</bdi></h4>
      {!start&&<p role="status">{labels.readOnly}</p>}
      <TimetableRead locale={locale} result={records} showRefresh>{versions=>{
        if(!versions.length)return <AsyncSurface locale={locale} state={{kind:"empty"}}/>;
        if(new Set(versions.map(entry=>entry.publicationId)).size!==versions.length||
          records.value?.readRevision===row.revision&&(versions[0]?.publicationId!==row.publishedId||versions[0]?.revision!==row.publishedRevision))
          return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
        return <ul className="group-list">{versions.map(entry=><li className="timetable-day" key={entry.publicationId}>
          <bdi>{examPoints(locale,entry.score,entry.maxScore)}</bdi>
          <p><time dateTime={entry.occurredAt}><bdi>{date.format(new Date(entry.occurredAt))}</bdi></time>{entry.actorName&&<> · <bdi>{entry.actorName}</bdi></>}</p>
          {entry.feedback&&<p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{entry.feedback}</p>}
          {entry.reason&&<p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{entry.reason}</p>}
        </li>)}</ul>;
      }}</TimetableRead>
    </>}</div>
  </div>;
}
