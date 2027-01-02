"use client";
import {useEffect,useLayoutEffect,useRef,useState,type RefObject} from "react";
import {evaluationEntry,evaluationPeriodPupil,evaluationPeriodPublish,evaluationPeriodReceipt,evaluationPublication,evaluationCorrect,evaluationPublicationReceipt,schoolDateSchema,type EvaluationEntry,type Locale} from "@madrasty/contracts";
import {z} from "zod";
import {ApiResponseError} from "@/api/client";
import {useSchoolCommand} from "@/api/commands";
import {useAccountScope} from "@/ui/AccountScope";
import {NativeButton,NativeActionGroup,NativeSurface} from "@/ui/NativeControls";
import {AsyncRegion,AsyncSurface} from "@/ui/AsyncSurface";
import {useAcademicBack} from "@/ui/Shell";
import {dictionary} from "@/i18n";
import {TimetableRead,useTimetableRead,timetableError} from "@/features/school/timetable/shared";
import {AcademicPageItems,guardianAcademicPeriod,useAcademicDraftExit,useAcademicPage,type AcademicDraftExitGate} from "./shared";
import type {AssessmentContext} from "./AssessmentScope";

const rowsSchema=evaluationPeriodPupil.array(),historySchema=evaluationPublication.array(),dimensions=["participation","understanding","preparation"] as const;
type Row=z.infer<typeof evaluationPeriodPupil>;
type Fields=Pick<EvaluationEntry,"participation"|"understanding"|"preparation"|"strengths"|"improvements">;
type Period={periodStart:string;periodEnd:string};
const blank:Fields={participation:null,understanding:null,preparation:null,strengths:"",improvements:""};
const words={
 de:{from:"Zeitraum von",to:"bis",show:"Zeitraum anzeigen",open:"Noch offen",published:"Veröffentlicht",choose:"Schülerinnen und Schüler",empty:"Keine Schülerinnen oder Schüler für diesen Zeitraum.",participation:"Mitarbeit",understanding:"Verständnis",preparation:"Vorbereitung",strengths:"Stärken (optional)",improvements:"Entwicklungsmöglichkeiten (optional)",unassessed:"Nicht bewertet",publish:"Beurteilung veröffentlichen",correct:"Beurteilung korrigieren",confirm:"Veröffentlichung bestätigen",confirmCorrection:"Korrektur bestätigen",review:"Veröffentlichung prüfen",reason:"Begründung der Korrektur",back:"Zurück zur Liste",edit:"Weiter bearbeiten",done:"Beurteilung veröffentlicht.",updated:"Korrektur veröffentlicht.",unchanged:"Ändere die Beurteilung vor der Korrektur."},
 ar:{from:"الفترة من",to:"إلى",show:"عرض الفترة",open:"لم يُنشر بعد",published:"منشور",choose:"الطلاب",empty:"لا يوجد طلاب مؤهلون لهذه الفترة.",participation:"المشاركة",understanding:"الفهم",preparation:"التحضير",strengths:"نقاط القوة (اختياري)",improvements:"نقاط التحسين (اختياري)",unassessed:"لم يُقيّم",publish:"نشر التقييم",correct:"تصحيح التقييم",confirm:"تأكيد النشر",confirmCorrection:"تأكيد التصحيح",review:"مراجعة التقييم للنشر",reason:"سبب التصحيح",back:"العودة إلى القائمة",edit:"متابعة التعديل",done:"نُشر التقييم.",updated:"نُشر التصحيح.",unchanged:"غيّر التقييم قبل اعتماد التصحيح."}
} as const;
function verifiedRows(rows:Row[]){
 const ids=new Map<string,Row>();
 for(const row of rows){const old=ids.get(row.studentId);if(old&&JSON.stringify(old)!==JSON.stringify(row))return undefined;if(!old)ids.set(row.studentId,row);}
 return [...ids.values()];
}
const validPeriod=(value:Period)=>schoolDateSchema.safeParse(value.periodStart).success&&schoolDateSchema.safeParse(value.periodEnd).success&&value.periodStart<=value.periodEnd;

export function TeacherPeriodEvaluations({locale,scope,gate}:{locale:Locale;scope:AssessmentContext;gate:RefObject<AcademicDraftExitGate|null>}){
 const t=words[locale],labels=dictionary(locale),offering=scope.offering;
 const initial=scope.initialEvaluation;
 const initialPeriod=initial?{periodStart:initial.periodStart,periodEnd:initial.periodEnd}:undefined;
 const [input,setInput]=useState<Period>(initialPeriod??{periodStart:"",periodEnd:""}),[period,setPeriod]=useState(initialPeriod);
 const [selected,setSelected]=useState<Row>(),[notice,setNotice]=useState(""),[revision,setRevision]=useState(0);
 const direct=useRef(initial?.id),opener=useRef<string|null>(null),offset=useRef(0);
 const scopeRevision=scope.version+revision,available=scope.scopeReady&&!!offering;
 const path=available&&period?(`/academics/evaluations/period?offeringId=${encodeURIComponent(offering.id)}&periodStart=${period.periodStart}&periodEnd=${period.periodEnd}&limit=50` as const):null;
 const page=useAcademicPage(path,rowsSchema,scopeRevision,true,true);
 const rows=page.visible?.items&&verifiedRows(page.visible.items);
 const current=!!path&&available&&!!rows&&page.visible?.refresh===scopeRevision&&!page.visible.error&&!page.busy&&!page.notice;
 useEffect(()=>{
   if(!current||!direct.current||selected)return;
   const match=rows?.find(row=>row.evaluationId===direct.current&&row.studentId===initial?.studentId);
   if(match){direct.current=undefined;setSelected(match);}
   else if(page.visible?.cursor)void page.more();
   else {direct.current=undefined;setNotice(labels["error.notFound"]);}
 },[current,rows,selected,initial?.studentId,page.visible?.cursor,page.more]);
 function clearSelection(){
     setSelected(undefined);
     if(initial?.id){const url=new URL(location.href);if(url.searchParams.get("evaluation")===initial.id){url.searchParams.delete("evaluation");history.replaceState(null,"",url);}}
 }
 function close(){if(gate.current)gate.current.requestExit(clearSelection);else clearSelection();}
 const backInShell=useAcademicBack("evaluations",!!selected,close);
 useLayoutEffect(()=>{if(!selected&&current&&opener.current){const host=document.getElementById("school-content");if(host)host.scrollTop=offset.current;document.getElementById(opener.current)?.focus({preventScroll:true});opener.current=null;}},[selected,current]);
 if(!offering)return null;
 const latest=rows?.find(row=>row.studentId===selected?.studentId);
 const selectedCurrent=current&&!!latest&&!!selected&&JSON.stringify(latest)===JSON.stringify(selected);
 return <section className="auth-card auth-form teacher-academic-work teacher-period-evaluations">
  {notice&&<p role="status">{notice}</p>}
  {selected&&period?<>{!backInShell&&<NativeButton onClick={close}>{t.back}</NativeButton>}
   <TeacherPeriodEditor key={selected.studentId} locale={locale} row={selected} offering={offering.id} period={period} current={selectedCurrent} refresh={scopeRevision} gate={gate}
      saved={message=>{setNotice(message);setSelected(undefined);setRevision(n=>n+1);}}
      retry={()=>setRevision(n=>n+1)} cancel={clearSelection}/>
  </>:<>
   <form className="auth-form" onSubmit={event=>{event.preventDefault();if(available&&validPeriod(input)){setPeriod({...input});setNotice("");}}}>
    <label>{t.from}<input type="date" required min={offering.yearStart} max={offering.yearEnd} value={input.periodStart} onChange={event=>setInput({...input,periodStart:event.target.value})}/></label>
    <label>{t.to}<input type="date" required min={input.periodStart||offering.yearStart} max={offering.yearEnd} value={input.periodEnd} onChange={event=>setInput({...input,periodEnd:event.target.value})}/></label>
    <NativeButton type="submit" variant="primary" disabled={!available||!validPeriod(input)}>{t.show}</NativeButton>
   </form>
   {path&&period&&<AsyncRegion shape="roster">
      <h2>{t.choose}</h2><p><bdi>{guardianAcademicPeriod(locale,period.periodStart,period.periodEnd)}</bdi></p>
      {page.visible?.items&&!rows?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:<AcademicPageItems locale={locale} page={page} emptyMessage={t.empty} moreDisabled={!current}>{()=>(
       <ul className="group-list">{rows?.map(row=><li key={row.studentId}><button className="group-row" id={`teacher-period-pupil-${row.studentId}`} type="button" disabled={!current||!row.canPublish&&!row.canCorrect}
        onClick={event=>{if(!current)return;opener.current=event.currentTarget.id;offset.current=document.getElementById("school-content")?.scrollTop??0;setSelected(row);setNotice("");}}>
        <bdi>{row.studentName}</bdi><small><bdi>{row.officialNumber??row.studentNumber}</bdi></small>
        <span className="academic-record-state" style={row.publishedId?{color:"var(--success)"}:undefined}>{row.publishedId?t.published:t.open}</span></button></li>)}</ul>
      )}</AcademicPageItems>}
   </AsyncRegion>}
  </>}
 </section>;
}
function TeacherPeriodEditor({locale,row,offering,period,current,refresh,gate,saved,retry,cancel}:{locale:Locale;row:Row;offering:string;period:Period;current:boolean;refresh:number;gate:RefObject<AcademicDraftExitGate|null>;saved:(message:string)=>void;retry:()=>void;cancel:()=>void}){
 const detail=useTimetableRead(row.evaluationId?`/academics/evaluations/${row.evaluationId}`:null,evaluationEntry,refresh);
 const data=detail.value?.data,matching=!!data&&data.id===row.evaluationId&&data.studentId===row.studentId&&data.offeringId===offering&&data.periodStart===period.periodStart&&data.periodEnd===period.periodEnd&&data.revision===row.revision&&data.publishedId===row.publishedId;
 const live=current&&matching&&detail.value?.readRevision===refresh&&!detail.value.error&&!detail.pending;
 const history=useTimetableRead(row.publishedId&&matching?`/academics/evaluations/${row.evaluationId}/history`:null,historySchema,refresh);
 const versions=history.value?.data,prior=versions?.[0],verifiedHistory=!!prior&&prior.id===row.publishedId&&prior.revision===data?.publishedRevision&&
   !!versions&&new Set(versions.map(entry=>entry.id)).size===versions.length&&versions.every((entry,index)=>!index||entry.revision<versions[index-1]!.revision);
 const publishedCurrent=live&&verifiedHistory&&history.value?.readRevision===refresh&&!history.value.error&&!history.pending;
 if(!row.evaluationId)return <TeacherPeriodForm locale={locale} row={row} offering={offering} period={period} current={current&&row.canPublish} initial={blank} gate={gate} saved={saved} retry={retry} cancel={cancel}/>;
 return <TimetableRead locale={locale} result={detail} showRefresh>{value=>matching?(row.publishedId?<TimetableRead locale={locale} result={history} showRefresh>{()=>prior&&verifiedHistory?
 <TeacherPeriodForm locale={locale} row={row} offering={offering} period={period} current={publishedCurrent&&row.canCorrect} initial={prior} title={prior.title} gate={gate} saved={saved} retry={retry} cancel={cancel}/>:<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}</TimetableRead>:
 <TeacherPeriodForm locale={locale} row={row} offering={offering} period={period} current={live&&row.canPublish} initial={value} gate={gate} saved={saved} retry={retry} cancel={cancel}/>):
 <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}</TimetableRead>;
}
function TeacherPeriodForm({locale,row,offering,period,current,initial,title,gate,saved,retry,cancel}:{locale:Locale;row:Row;offering:string;period:Period;current:boolean;initial:Fields;title?:string;gate:RefObject<AcademicDraftExitGate|null>;saved:(message:string)=>void;retry:()=>void;cancel:()=>void}){
 const t=words[locale],labels=dictionary(locale),{persona,accountId,sessionId}=useAccountScope(),command=useSchoolCommand(persona),number=new Intl.NumberFormat(locale);
 const correction=!!row.publishedId;
 const [original]=useState<Fields>(()=>({participation:initial.participation,understanding:initial.understanding,preparation:initial.preparation,strengths:initial.strengths,improvements:initial.improvements}));
 const [value,setValue]=useState(original),[reason,setReason]=useState(""),[review,setReview]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const flight=useRef(false),heading=useRef<HTMLHeadingElement>(null),latest=useRef({accountId,sessionId,persona,current});latest.current={accountId,sessionId,persona,current};
 const dirty=JSON.stringify(original)!==JSON.stringify(value)||reason!==""||review;
 const {requestExit,dialog,asking}=useAcademicDraftExit({locale,gate,active:true,dirty,busy,flight,pendingNote:()=>setError(labels.pending)});
 useLayoutEffect(()=>{heading.current?.focus({preventScroll:true});},[review]);
 async function submit(){
  if(!current||flight.current||asking)return;
  const parsed=correction?evaluationCorrect.safeParse({revision:row.revision,changes:{...value,title},reason}):evaluationPeriodPublish.safeParse({
    offeringId:offering,studentId:row.studentId,enrollmentId:row.enrollmentId,...period,evaluationId:row.evaluationId,revision:row.revision,...value});
  if(!parsed.success){setError(labels["error.validation"]);return;}
  if(correction&&JSON.stringify(value)===JSON.stringify(original)){setError(t.unchanged);return;}
  if(!review){setReview(true);setError("");return;}
  flight.current=true;setBusy(true);setError("");if(gate.current)gate.current.pending=true;
  const actor={accountId,sessionId,persona};
  try{
   if(correction){await command(`/academics/evaluations/${row.evaluationId}/correct`,"POST",parsed.data,evaluationPublicationReceipt.refine(result=>result.revision===row.revision!+1&&result.publicationId!==row.publishedId));}
   else await command("/academics/evaluations/period","POST",parsed.data,evaluationPeriodReceipt.refine(result=>(!row.evaluationId||result.evaluationId===row.evaluationId)&&result.revision===(row.revision===null?1:row.revision+1)));
   if(latest.current.accountId===actor.accountId&&latest.current.sessionId===actor.sessionId&&latest.current.persona===actor.persona)saved(correction?t.updated:t.done);
  }catch(problem){setError(timetableError(locale,problem));if(problem instanceof ApiResponseError&&[401,403,404,409].includes(problem.status))retry();}
  finally{flight.current=false;setBusy(false);}
 }
 return <NativeSurface variant="content" className="auth-form teacher-evaluation-editor">
   <h2 ref={heading} tabIndex={-1}>{review?t.review:row.studentName}</h2>
   {review&&<strong><bdi>{row.studentName}</bdi></strong>}
   <p><bdi>{guardianAcademicPeriod(locale,period.periodStart,period.periodEnd)}</bdi></p>
   {dimensions.map(key=><fieldset key={key} className="teacher-evaluation-scale" disabled={busy||!current}>
      <legend>{t[key]}</legend>
      {review?<strong>{value[key]===null?t.unassessed:<bdi>{number.format(value[key])} / {number.format(5)}</bdi>}</strong>:
      <div className="teacher-evaluation-tokens">{[1,2,3,4,5,null].map(score=><button type="button" key={String(score)} aria-pressed={value[key]===score} onClick={()=>setValue({...value,[key]:score})}>{score===null?t.unassessed:number.format(score)}</button>)}</div>}
   </fieldset>)}
   {(["strengths","improvements"] as const).map(key=>review?value[key]&&<div key={key}><strong>{t[key]}</strong><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}} dir="auto">{value[key]}</p></div>:
     <label key={key}>{t[key]}<textarea value={value[key]} rows={3} maxLength={6000} disabled={busy||!current} onChange={event=>setValue({...value,[key]:event.target.value})}/></label>)}
   {correction&&(review?<p><strong>{t.reason}</strong><br/>{reason}</p>:<label>{t.reason}<textarea required maxLength={500} value={reason} disabled={busy||!current} onChange={event=>setReason(event.target.value)}/></label>)}
   {error&&<p role="alert">{error}</p>}{!current&&<p role="status">{labels.readOnly}</p>}
   <NativeActionGroup>
    <NativeButton variant="primary" onClick={()=>void submit()} disabled={!current||busy} busy={busy} busyLabel={labels.pending}>{review?(correction?t.confirmCorrection:t.confirm):(correction?t.correct:t.publish)}</NativeButton>
    {review&&<NativeButton disabled={busy} onClick={()=>setReview(false)}>{t.edit}</NativeButton>}
    <NativeButton disabled={busy} onClick={event=>requestExit(cancel,event.currentTarget)}>{t.back}</NativeButton>
   </NativeActionGroup>{dialog}
 </NativeSurface>;
}
