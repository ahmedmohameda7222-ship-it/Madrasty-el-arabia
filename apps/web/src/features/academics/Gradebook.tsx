"use client";

import { AsyncRegion,AsyncSurface } from "@/ui/AsyncSurface";
import { NativeActionGroup,NativeButton,NativeScopeSelect,NativeSurface } from "../../ui/NativeControls";
import Link from "next/link";
import {useSearchParams} from "next/navigation";
import {z} from "zod";
import { useCallback,useEffect,useId,useLayoutEffect,useRef,useState,type FormEvent,type RefObject } from "react";
import {
  curriculumOffering,homeworkEntry,homeworkGradeBulkInput,homeworkGradeBulkReceipt,homeworkGradeCorrection,homeworkGradeInput,
  homeworkGradeReceipt,homeworkGradeRow,homeworkGradingItem,homeworkSubmissionReceipt,homeworkSubmissionCounts,
  type CurriculumOffering,type HomeworkEntry,type HomeworkGradeRow,type Locale,
} from "@madrasty/contracts";
import { ApiResponseError,requestApi } from "@/api/client";
import { useSchoolCommand } from "@/api/commands";
import { dictionary,localizedError } from "@/i18n";
import { TimetableRead,timetableError,useTimetableRead } from "@/features/school/timetable/shared";
import { useAccountScope } from "@/ui/AccountScope";
import { ActiveTask } from "@/ui/ScreenMode";
import { ConfirmedAt } from "@/ui/RecordValues";
import { useAcademicBack } from "@/ui/Shell";
import { AcademicPageItems,AcademicReadError,AcademicScopeValue,guardianAcademicDate,offeringText,scoreInput,useAcademicDraftExit,useAcademicPage,type AcademicDraftExitGate } from "./shared";
import {readGradebookContext,writeGradebookContext,type GradebookContext} from "./gradebook-context";
import {nextUnassessedStudent} from "./gradebook-next";
import {gradebookFilterRows,gradebookLoadedCounts,type GradebookFilter} from "./gradebook-roster-filter";

const copy={
  ar:{title:"تصحيح الواجبات",class:"الفصل",all:"كل فصولي",roster:"كشف التصحيح",details:"تفاصيل الواجب",back:"العودة إلى التصحيح",
    score:"الدرجة من ٢٠",pending:"الدرجة غير مسجلة",graded:"طلاب لهم درجة",bulk:"حفظ الدرجات المحددة",
    feedback:"ملاحظات التصحيح",individual:"تصحيح طالب",reason:"سبب التغيير بعد عرض النتيجة للأسرة",
    save:"حفظ",saveNext:"حفظ والانتقال للتالي",cancel:"إلغاء",history:"سجل التصحيحات",refresh:"تحديث الكشف",saved:"حُفظ التصحيح.",
    rebase:"راجع الدرجة الحالية وأعد تطبيق التعديل",unchanged:"لم يُحفظ أي تغيير.",staleDraft:"تغيّرت الدرجة. راجعها قبل الحفظ.",pendingSave:"انتظر حتى يكتمل الحفظ.",before:"القيمة السابقة",after:"القيمة الحالية",emptyFeedback:"بدون ملاحظة"},
  de:{title:"Hausaufgaben korrigieren",class:"Klasse",all:"Alle meine Klassen",roster:"Bewertungsliste",details:"Aufgabe ansehen",back:"Zurück zur Übersicht",
    score:"Punkte von 20",pending:"Noch keine Note erfasst",graded:"Bewertete Schülerinnen und Schüler",bulk:"Ausgewählte Punkte speichern",
    feedback:"Rückmeldung",individual:"Einzelbewertung",reason:"Begründung zur Änderung einer sichtbaren Bewertung",
    save:"Speichern",saveNext:"Speichern und weiter",cancel:"Abbrechen",history:"Korrekturverlauf",refresh:"Liste aktualisieren",saved:"Bewertung gespeichert.",
    rebase:"Aktuelle Punktzahl prüfen und Änderung übernehmen",unchanged:"Keine Änderung gespeichert.",staleDraft:"Die Bewertung wurde geändert. Prüfe sie vor dem Speichern.",pendingSave:"Warte, bis das Speichern abgeschlossen ist.",before:"Vorheriger Wert",after:"Aktueller Wert",emptyFeedback:"Ohne Rückmeldung"},
} as const;
const offerings=curriculumOffering.array(),homework=homeworkGradingItem.array(),roster=homeworkGradeRow.array(),history=homeworkGradeCorrection.array();
type InboxRow=z.infer<typeof homeworkGradingItem>;
type GradebookOrigin={id:string;classId:string;offset:number;keyboard:boolean};
type GradebookSelection={id:string;classId:string;offeringId:string};
const gradebookDenied=(error:unknown)=>error instanceof ApiResponseError&&[401,403,404].includes(error.status);
function gradebookClassScope(offerings:CurriculumOffering[],requested:string){
  const classrooms=[...new Map(offerings.filter(entry=>entry.canGrade).map(entry=>[entry.classId,entry])).values()];
  const picked=classrooms.find(entry=>entry.classId===requested);
  return {classrooms,picked,refused:!!requested&&!picked};
}
function gradebookInboxPath(classId:string,ready:boolean,refused:boolean,correctionsOnly=false):`/${string}`|null{
  if(!ready||refused)return null;
  return `/academics/grading?limit=25${classId?`&classId=${encodeURIComponent(classId)}`:""}${correctionsOnly?"&correctionsOnly=1":""}`;
}
function gradebookInboxRows(input:InboxRow[],scopedClass:string,correctionsOnly=false){
  const accepted=new Map<string,InboxRow>();
  for(const row of input){
    const old=accepted.get(row.homeworkId);
    // The API grades authority on the assignment issue date. "All classes" is not restricted to today's picker catalog.
    if(correctionsOnly&&(!row.workspaceCounts||row.workspaceCounts.toGrade<=0)||scopedClass&&row.classId!==scopedClass||row.graded>row.total||row.issuedOn>row.dueOn||
      old&&(old.classId!==row.classId||old.offeringId!==row.offeringId||old.issuedOn!==row.issuedOn||old.dueOn!==row.dueOn||
        old.title!==row.title||old.graded!==row.graded||old.total!==row.total||old.canEdit!==row.canEdit))return undefined;
    if(!old)accepted.set(row.homeworkId,row);
  }
  return [...accepted.values()];
}

export function Gradebook({locale,initial,homeworkWorkspace=false,correctionsOnly=false,rosterFromAssignment=false}:{locale:Locale;initial?:string;homeworkWorkspace?:boolean;correctionsOnly?:boolean;rosterFromAssignment?:boolean}){
  const text=copy[locale],labels=dictionary(locale),teacher=useAccountScope().persona==="teacher";
  const routeParams=useSearchParams();
  const [id,setId]=useState(initial),[classId,setClassId]=useState(()=>readGradebookContext(routeParams).classId);
  const gradebookRosterGate=useRef<AcademicDraftExitGate|null>(null),gradebookRosterExit=useRef<((origin?:HTMLElement)=>void)|null>(null);
  const lastRosterUrl=useRef<string>(undefined),approvedExit=useRef(false);
  const gradebookBrowseAnchor=useRef<GradebookOrigin|null>(null),heading=useRef<HTMLHeadingElement>(null);
  const gradebookSelection=useRef<GradebookSelection|undefined>(undefined);
  useEffect(()=>{
    const restored=readGradebookContext(routeParams);
    const nextId=z.uuid().safeParse(restored.workId).data;
    const active=gradebookRosterGate.current;
    if(id&&(nextId!==id||restored.classId!==classId)&&lastRosterUrl.current&&!approvedExit.current&&(active?.dirty||active?.pending)){
      const intended=window.location.href;
      window.history.replaceState(null,"",lastRosterUrl.current);
      active.requestExit(()=>{approvedExit.current=true;window.history.replaceState(null,"",intended);});
      return;
    }
    approvedExit.current=false;
    setClassId(restored.classId);setId(nextId);
    if(gradebookSelection.current?.id!==nextId)gradebookSelection.current=undefined;
    lastRosterUrl.current=nextId?window.location.href:undefined;
  },[routeParams]); // Only an actual URL change may replace the active selection.
  function navigate(patch:Partial<GradebookContext>,push=false){
    const next=writeGradebookContext(new URLSearchParams(window.location.search),patch);
    const url=window.location.pathname+(next.size?`?${next}`:"")+window.location.hash;
    if(push)window.history.pushState(null,"",url);
    else window.history.replaceState(null,"",url);
  }
  const [version,setVersion]=useState(0);
  useEffect(()=>{
    const refresh=()=>{if(!gradebookRosterGate.current?.dirty&&!gradebookRosterGate.current?.pending)setVersion(n=>n+1);};
    window.addEventListener("focus",refresh);window.addEventListener("online",refresh);
    return ()=>{window.removeEventListener("focus",refresh);window.removeEventListener("online",refresh);};
  },[]);
  const choices=useTimetableRead(teacher?"/academics/offerings":null,offerings,version);
  const available=choices.value?.data;
  const {classrooms,picked,refused:missingClass}=gradebookClassScope(available??[],classId);
  const classScopeReady=teacher&&classId===readGradebookContext(routeParams).classId&&!!available&&!choices.pending&&!choices.value?.error&&choices.value?.readRevision===version;
  const gradebookScopeRefused=classScopeReady&&missingClass;
  const invalidWork=routeParams.get("work")!==null&&!z.uuid().safeParse(routeParams.get("work")).success;
  const classOffline=!available&&!!choices.value?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!gradebookDenied(choices.value.error);
  const lease=useRef<{classId:string;version:number}|undefined>(undefined);
  if(classScopeReady&&!missingClass&&!invalidWork)lease.current={classId,version};
  const view=lease.current?.classId===classId&&!gradebookScopeRefused&&!invalidWork?lease.current:undefined;
  const path=rosterFromAssignment?null:gradebookInboxPath(classId,!!view,gradebookScopeRefused,correctionsOnly);
  const page=useAcademicPage(path,homework,view?.version??version,true,true);
  const raw=page.visible?.items,rows=raw&&gradebookInboxRows(raw,classId,correctionsOnly);
  const gradebookBrowseCurrent=classScopeReady&&!!rows&&!!path&&page.visible?.refresh===version&&!page.visible.error&&!page.busy&&page.notice===undefined;
  const inboxOffline=!raw&&!!page.visible?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!gradebookDenied(page.visible.error);
  const expected=gradebookSelection.current?.id===id?gradebookSelection.current:undefined;
  const readTask=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<HomeworkEntry>>)=>{
    const {data}=await read(path);
    if(data.id!==id||classId&&data.classId!==classId||expected&&(data.classId!==expected.classId||data.offeringId!==expected.offeringId))
      throw new ApiResponseError(404,"not_found","error.notFound");
    return data;
  },[id,classId,expected]);
  const item=useTimetableRead(id?`/academics/homework/${id}`:null,homeworkEntry,version,readTask,false,!classScopeReady||missingClass||invalidWork);
  const itemCurrent=classScopeReady&&!missingClass&&!invalidWork&&item.value?.data?.id===id&&item.value?.readRevision===version&&!item.pending&&!item.value.error;
  function leaveGradebook(origin?:HTMLElement){
    if(gradebookRosterExit.current){gradebookRosterExit.current(origin);return;}
    const leave=()=>{approvedExit.current=true;
      if(rosterFromAssignment&&id){const url=new URL(window.location.href);url.searchParams.delete("mode");url.searchParams.delete("class");window.history.replaceState(null,"",url);return;}
      setId(undefined);navigate({workId:""});setVersion(n=>n+1);};
    const gate=gradebookRosterGate.current;
    if(gate)gate.requestExit(leave,origin);else leave();
  }
  const backInShell=useAcademicBack(homeworkWorkspace?"homework":"grading",!!id,leaveGradebook);
  function restoreGradebookAnchor(){
    const anchor=gradebookBrowseAnchor.current;
    gradebookBrowseAnchor.current=null;
    if(!anchor||anchor.classId!==classId)return;
    const host=document.getElementById("school-content");
    if(host)host.scrollTop=anchor.offset;
    if(anchor.keyboard){
      const row=document.getElementById(anchor.id);
      (row instanceof HTMLButtonElement&&row.getAttribute("aria-disabled")!=="true"?row:heading.current)?.focus({preventScroll:true});
    }
  }
  useLayoutEffect(()=>{if(!id&&(gradebookBrowseCurrent||page.visible?.error||gradebookScopeRefused))restoreGradebookAnchor();},
    [id,gradebookBrowseCurrent,page.visible?.error,gradebookScopeRefused]);
  const fmt=new Intl.NumberFormat(locale);
  return <>
    <div hidden={!!id}>
      <h1 ref={heading} tabIndex={-1}>{homeworkWorkspace?(locale==="ar"?"الواجبات - التصحيح":"Hausaufgaben · Korrigieren"):text.title}</h1>
      {homeworkWorkspace&&<Link className="plain-button" href={`/${locale}/school/more/homework`}>{locale==="ar"?"كل الواجبات":"Alle Hausaufgaben"}</Link>}
      {!homeworkWorkspace&&<p>{locale==="ar"?"إدخال درجات الأعمال والاختبارات الموجودة. الدرجة صفر تختلف عن درجة لم تسجل.":"Punkte für bestehende Arbeiten und Prüfungen erfassen. Null Punkte sind nicht dasselbe wie fehlende Punkte."}</p>}
      {classOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:choices.retry}}/>:
        <TimetableRead locale={locale} result={choices} shape="roster" showRefresh>{()=> <label className="auth-card academic-course-scope">{text.class}
          <NativeScopeSelect value={classId} disabled={!classScopeReady} onChange={event=>{
            const next=event.target.value;
            if(!classScopeReady||classId===next||next&&!classrooms.some(row=>row.classId===next))return;
            gradebookBrowseAnchor.current=null;setClassId(next);navigate({classId:next});
          }}>
            <option value="">{text.all}</option>
            {missingClass&&<option value={classId}>{labels.choose}</option>}
            {classrooms.map(row=><option key={row.classId} value={row.classId}>{offeringText(row,locale)}</option>)}
          </NativeScopeSelect>
          {!missingClass&&<AcademicScopeValue>{picked?offeringText(picked,locale):text.all}</AcademicScopeValue>}
        </label>}</TimetableRead>}
      {gradebookScopeRefused&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
      {invalidWork&&<>
        <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>
        <NativeButton onClick={()=>navigate({workId:""})}>{text.back}</NativeButton>
      </>}
      {path&&<section className="auth-card" data-gradebook-inbox><AsyncRegion shape="queue">
        {rows&&page.refreshing&&<p role="status">{labels.loading}</p>}
        {!!rows?.length&&!gradebookBrowseCurrent&&<p role="status">{labels.readOnly}</p>}
        {page.notice!==undefined&&page.visible?.confirmedAt&&<ConfirmedAt locale={locale} value={page.visible.confirmedAt}/>}
        {page.notice!==undefined&&!!rows?.length&&<NativeButton onClick={page.retry}>{labels.retry}</NativeButton>}
        {raw&&!rows?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:
          inboxOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:page.retry}}/>:
          rows?.length===0&&!gradebookBrowseCurrent?page.notice!==undefined?<AcademicReadError locale={locale} error={page.notice} retry={page.retry}/>:null:
          <AcademicPageItems locale={locale} page={page} moreDisabled={!gradebookBrowseCurrent} emptyMessage={correctionsOnly?(locale==="ar"?"لا توجد واجبات للتصحيح":"Keine Hausaufgaben zur Korrektur"):undefined}>{()=> <ul className="group-list">{(rows??[]).map(row=>
            <li key={row.homeworkId}><button id={`gradebook-work-${row.homeworkId}`} type="button" className="group-row" aria-disabled={!gradebookBrowseCurrent||undefined}
              onClick={event=>{
                if(!gradebookBrowseCurrent)return;
                gradebookBrowseAnchor.current={id:event.currentTarget.id,classId,offset:document.getElementById("school-content")?.scrollTop??0,keyboard:event.detail===0};
                gradebookSelection.current={id:row.homeworkId,classId:row.classId,offeringId:row.offeringId};
                setId(row.homeworkId);navigate({workId:row.homeworkId},true);
              }}>
              <bdi>{row.title}</bdi><bdi>{row.classCode} · {locale==="ar"?row.subjectNameAr:row.subjectNameDe}</bdi>
              <time dateTime={row.dueOn}><bdi>{guardianAcademicDate(locale,row.dueOn)}</bdi></time>
              <span>{text.graded} · <bdi>{fmt.format(row.graded)} / {fmt.format(row.total)}</bdi></span>
              {row.workspaceCounts&&<small data-homework-workspace-counts>{locale==="ar"?"تم التسليم":"Abgegeben"}: {fmt.format(row.workspaceCounts.submitted)} · {locale==="ar"?"تم التقييم":"Bewertet"}: {fmt.format(row.workspaceCounts.graded)}</small>}
              {row.submissionCounts&&<small>{locale==="ar"?"للتصحيح":"Zu korrigieren"} · {fmt.format(row.submissionCounts.toGrade)} · {locale==="ar"?"لم يُسلّم":"Nicht abgegeben"} · {fmt.format(row.submissionCounts.notReceived)} · {locale==="ar"?"غير مسجل":"Nicht erfasst"} · {fmt.format(row.submissionCounts.unknown)}</small>}
              {!row.canEdit&&<small>{labels.readOnly}</small>}
            </button></li>)}</ul>}</AcademicPageItems>}
      </AsyncRegion></section>}
    </div>
    {id&&<>
      <ActiveTask/>
      <h1>{text.roster}</h1>
      {!backInShell&&<NativeButton onClick={event=>leaveGradebook(event.currentTarget)}>{text.back}</NativeButton>}
      {gradebookScopeRefused?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:
        classOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:choices.retry}}/>:
        choices.value?.error&&!available?<AcademicReadError locale={locale} error={choices.value.error} retry={choices.retry}/>:
        <AsyncRegion shape="roster"><TimetableRead locale={locale} result={item} showRefresh>{value=><GradeSheet key={id} locale={locale}
          item={value} version={version} gate={gradebookRosterGate} nestedExit={gradebookRosterExit} beforeHistoryBack={()=>{approvedExit.current=true;}} current={itemCurrent} correctionsOnly={correctionsOnly}/>}</TimetableRead></AsyncRegion>}
    </>}
  </>;
}

type ScoreDraft={raw:string;studentId:string;rosterId:string;revision:number;previous:number|null;visible:boolean;reason:string};
type IndividualDraft={row:HomeworkGradeRow;grade:ScoreDraft;feedback:string};
type GradeIntent={studentId:string;rosterId:string;revision:number;visible:boolean;changed:boolean};
type GradeReceipt=z.infer<typeof homeworkGradeReceipt>;
type GradeReport=z.infer<typeof homeworkGradeBulkReceipt>;
const draftOf=(row:HomeworkGradeRow):ScoreDraft=>({
  raw:row.score===null?"":String(row.score),studentId:row.studentId,rosterId:row.rosterId,revision:row.revision,
  previous:row.score,visible:row.visible,reason:"",
});
function scoreText(locale:Locale,score:number|null){
  if(score===null)return copy[locale].pending;
  const fmt=new Intl.NumberFormat(locale,{maximumFractionDigits:1});
  return `${fmt.format(score)} / ${fmt.format(20)}`;
}
function gradeDraftMatches(draft:ScoreDraft,row:HomeworkGradeRow|undefined,ready:boolean){
  return ready&&!!row&&row.canEdit&&draft.studentId===row.studentId&&draft.rosterId===row.rosterId&&
    draft.revision===row.revision&&draft.previous===row.score&&draft.visible===row.visible;
}
function rebaseGradeDraft(draft:ScoreDraft,row:HomeworkGradeRow){
  if(draft.studentId!==row.studentId||draft.rosterId!==row.rosterId)return undefined;
  return {...draftOf(row),raw:draft.raw,reason:draft.reason};
}
function verifiedGradeRows(input:HomeworkGradeRow[]){
  const pupils=new Map<string,HomeworkGradeRow>(),targets=new Map<string,string>();
  for(const row of input){
    const prior=pupils.get(row.studentId),target=targets.get(row.rosterId);
    if(target&&target!==row.studentId||prior&&(prior.rosterId!==row.rosterId||prior.revision!==row.revision||prior.score!==row.score||
      prior.feedback!==row.feedback||prior.visible!==row.visible||prior.canEdit!==row.canEdit||prior.joinedOn!==row.joinedOn||prior.corrected!==row.corrected||prior.submission?.state!==row.submission?.state||prior.submission?.revision!==row.submission?.revision))
      return undefined;
    if(!prior){pupils.set(row.studentId,row);targets.set(row.rosterId,row.studentId);}
  }
  return [...pupils.values()];
}
function gradeResultChanged(input:z.infer<typeof homeworkGradeInput>,row:HomeworkGradeRow){
  return input.score!==undefined&&input.score!==row.score||input.feedback!==undefined&&input.feedback!==row.feedback;
}
function gradeIntent(row:HomeworkGradeRow,input:z.infer<typeof homeworkGradeInput>):GradeIntent{
  return {studentId:row.studentId,rosterId:row.rosterId,revision:row.revision,visible:row.visible,changed:gradeResultChanged(input,row)};
}
function matchingHomeworkGradeReceipt(saved:GradeReceipt,intent:GradeIntent){
  return saved.studentId===intent.studentId&&saved.rosterId===intent.rosterId&&saved.changed===intent.changed&&
    saved.revision===intent.revision+(intent.changed?1:0)&&saved.correction===(intent.changed&&intent.visible);
}
function matchingHomeworkGradeBatch(receipt:GradeReport,claims:GradeIntent[]){
  const expected=new Map(claims.map(row=>[row.studentId,row]));
  if(claims.length!==expected.size||receipt.rows.length!==expected.size||receipt.graded>receipt.total||
    receipt.changedCount!==claims.filter(row=>row.changed).length)return false;
  for(const row of receipt.rows){
    const target=expected.get(row.studentId);
    if(!target||!matchingHomeworkGradeReceipt(row,target))return false;
    expected.delete(row.studentId);
  }
  return expected.size===0;
}
function verifiedGradeHistory(rows:z.infer<typeof homeworkGradeCorrection>[],currentRevision:number){
  let previous=currentRevision+1;
  return rows.every(row=>{
    if(row.revision>=previous)return false;
    previous=row.revision;return true;
  });
}

function GradeSheet({locale,item,version,gate,nestedExit,beforeHistoryBack,current,correctionsOnly=false}:{
  locale:Locale;item:HomeworkEntry;version:number;gate:RefObject<AcademicDraftExitGate|null>;
  nestedExit:RefObject<((origin?:HTMLElement)=>void)|null>;beforeHistoryBack:()=>void;current:boolean;correctionsOnly?:boolean;
}){
  const text=copy[locale],labels=dictionary(locale),{persona,accountId,sessionId}=useAccountScope(),command=useSchoolCommand(persona);
  const [updated,setUpdated]=useState(0),[drafts,setDrafts]=useState<Record<string,ScoreDraft>>({});
  const [errors,setErrors]=useState<Record<string,string>>({}),[banner,setBanner]=useState<{message:string;error:boolean}>();
  const [busy,setBusy]=useState(false),[report,setReport]=useState<GradeReport>();
  const [editor,setEditor]=useState<IndividualDraft>(),[issue,setIssue]=useState<string>();
  const [rosterFilter,setRosterFilter]=useState<GradebookFilter>(correctionsOnly?"received":"all");
  const [nextEditor,setNextEditor]=useState<{studentId:string;refresh:number}>();
  const batchFlight=useRef(false),individualFlight=useRef(false),operationFlight=useRef(false);
  const heading=useRef<HTMLHeadingElement>(null),editorField=useRef<HTMLInputElement>(null),status=useRef<HTMLParagraphElement>(null);
  const editorOpener=useRef<string|null>(null),returningEditor=useRef<string|null>(null);
  const lease=useRef<number|undefined>(undefined);
  const versionKey=version+updated,teacher=persona==="teacher";
  const path=`/academics/homework/${item.id}/grades` as const;
  if(current&&teacher)lease.current=versionKey;
  const page=useAcademicPage(lease.current!==undefined?`${path}?limit=35`:null,roster,lease.current??versionKey,true,true);
  const raw=page.visible?.items,rows=raw&&verifiedGradeRows(raw);
  const gradebookRosterCurrent=current&&teacher&&!!rows&&page.visible?.refresh===versionKey&&!page.visible.error&&!page.busy&&page.notice===undefined;
  const currentWritable=gradebookRosterCurrent&&item.canGrade;
  const fullTotalsRead=useTimetableRead(current&&teacher?`/academics/homework/${item.id}/submission/summary`:null,homeworkSubmissionCounts,versionKey);
  const fullTotals=fullTotalsRead.value?.readRevision===versionKey&&!fullTotalsRead.pending&&!fullTotalsRead.value.error?fullTotalsRead.value.data:undefined;
  const actor=`${accountId}:${sessionId}:${persona}`,live=useRef({actor,currentWritable});live.current={actor,currentWritable};
  const dirtyBulk=Object.keys(drafts).length>0,dirtyIndividual=!!editor&&(scoreInput(editor.grade.raw)!==editor.row.score||
    (editor.feedback.trim()||null)!==editor.row.feedback||editor.grade.reason.length>0);
  const {requestExit,dialog,asking}=useAcademicDraftExit({locale,gate,active:true,dirty:dirtyBulk||dirtyIndividual,busy,flight:operationFlight,
    pendingNote:()=>setBanner({message:text.pendingSave,error:false}),beforeHistoryBack});
  const offline=!raw&&!!page.visible?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!gradebookDenied(page.visible.error);
  const activeRow=editor?rows?.find(row=>row.studentId===editor.row.studentId):undefined;
  const readyIndividual=!!editor&&gradeDraftMatches(editor.grade,activeRow,currentWritable)&&editor.row.feedback===activeRow?.feedback;
  const reasonNeeded=!!editor?.row.visible;
  const nextCandidate=editor&&currentWritable?nextUnassessedStudent(rows??[],editor.row.studentId,new Set(Object.keys(drafts))):undefined;
  const loadedCounts=gradebookLoadedCounts(rows??[]);
  const retainedStudents=new Set([...Object.keys(drafts),...(nextEditor?[nextEditor.studentId]:[]),...(editor?[editor.row.studentId]:[])]);
  const visibleRows=gradebookFilterRows(rows??[],rosterFilter,retainedStudents);
  const filterLabels:Record<GradebookFilter,string>=locale==="ar"?{all:"الكل",pending:"بدون درجة",graded:"تم التصحيح",received:"للتصحيح",not_received:"لم يُسلّم",unknown:"حالة غير مسجلة"}:{all:"Alle",pending:"Ohne Punkte",graded:"Bewertet",received:"Zu korrigieren",not_received:"Nicht abgegeben",unknown:"Nicht erfasst"};

  useLayoutEffect(()=>{
    // Receipt success only queues a candidate; require the refreshed roster
    // and current authorization before exposing the next student's editor.
    if(!nextEditor||editor||versionKey<nextEditor.refresh||!page.visible||page.visible.refresh!==versionKey)return;
    if(page.visible.error||page.notice!==undefined){setNextEditor(undefined);return;}
    if(!(currentWritable&&!busy&&!operationFlight.current))return;
    const next=rows?.find(row=>row.studentId===nextEditor.studentId);
    setNextEditor(undefined);
    if(next&&next.canEdit&&next.score===null&&next.submission?.state!=="not_received"&&!drafts[next.studentId]){
      returningEditor.current=null;editorOpener.current=`grade-individual-${next.studentId}`;if(rosterFilter==="graded")setRosterFilter("all");
      setEditor({row:next,grade:draftOf(next),feedback:next.feedback??""});setIssue(undefined);
    }
  },[nextEditor,editor,versionKey,page.visible,page.notice,currentWritable,busy,rows,drafts,rosterFilter]);
  const fmt=new Intl.NumberFormat(locale);
  useLayoutEffect(()=>{heading.current?.focus({preventScroll:true});},[]);
  useLayoutEffect(()=>{if(editor)editorField.current?.focus({preventScroll:true});},[editor?.row.studentId]);
  useLayoutEffect(()=>{
    if(!editor)return;
    const nested=(origin?:HTMLElement)=>leaveIndividual(origin);
    nestedExit.current=nested;
    return ()=>{if(nestedExit.current===nested)nestedExit.current=null;};
  },[editor?.row.studentId,dirtyBulk,dirtyIndividual,requestExit,nestedExit]);
  useLayoutEffect(()=>{
    if(editor||!returningEditor.current||!gradebookRosterCurrent&&!page.visible?.error)return;
    const button=document.getElementById(returningEditor.current);
    returningEditor.current=null;
    (button instanceof HTMLButtonElement&&!button.disabled?button:heading.current)?.focus({preventScroll:true});
  },[!!editor,gradebookRosterCurrent,page.visible?.error]);
  function closeIndividual(){
    returningEditor.current=editorOpener.current;editorOpener.current=null;setEditor(undefined);setIssue(undefined);
  }
  function leaveIndividual(origin?:HTMLElement){
    setNextEditor(undefined);
    if(operationFlight.current){setBanner({message:text.pendingSave,error:false});return;}
    if(dirtyIndividual)requestExit(closeIndividual,origin,true);else closeIndividual();
  }
  function setDraft(row:HomeworkGradeRow,next?:ScoreDraft){
    setDrafts(old=>{
      const values={...old};
      if(next&&scoreInput(next.raw)!==next.previous)values[row.studentId]=next;
      else delete values[row.studentId];
      return values;
    });
    setErrors(old=>{const next={...old};delete next[row.studentId];return next;});
  }
  function reload(keepReport=false){setUpdated(n=>n+1);if(!keepReport)setReport(undefined);}
  function showMessage(message:string,error:boolean){
    setBanner({message,error});
    if(error)requestAnimationFrame(()=>status.current?.focus());
  }
  async function recordSubmission(row:HomeworkGradeRow,state:"received"|"not_received"){
    if(!row.submission||!row.canEdit||dirtyBulk||editor||asking||operationFlight.current||!live.current.currentWritable)return;
    const revision=row.submission.revision,changed=row.submission.state!==state;
    operationFlight.current=true;if(gate.current)gate.current.pending=true;
    setBusy(true);setBanner(undefined);
    try{
      await command(`/academics/homework/${item.id}/submission/${row.studentId}`,"PATCH",{state,revision},
        homeworkSubmissionReceipt.refine(saved=>saved.studentId===row.studentId&&saved.rosterId===row.rosterId&&saved.state===state&&saved.changed===changed&&saved.revision===revision+(changed?1:0)));
      if(live.current.actor===actor){showMessage(text.saved,false);reload();}
    }catch(problem){
      showMessage(timetableError(locale,problem),true);
      if(gradebookDenied(problem)||problem instanceof ApiResponseError&&problem.status===409)reload();
    }finally{operationFlight.current=false;setBusy(false);}
  }
  async function commitBatch(){
    if(!dirtyBulk||editor||batchFlight.current||operationFlight.current||asking||!live.current.currentWritable)return;
    const prepared:z.infer<typeof homeworkGradeBulkInput>["rows"]=[],claims:GradeIntent[]=[],problems:Record<string,string>={};
    for(const [studentId,draft] of Object.entries(drafts)){
      const row=rows?.find(item=>item.studentId===studentId);
      const proof=gradeDraftMatches(draft,row,currentWritable);
      const score=scoreInput(draft.raw);
      const input=homeworkGradeInput.safeParse({revision:draft.revision,score,reasonIfCorrection:draft.reason.trim()||undefined});
      if(!proof||!row){problems[studentId]=text.staleDraft;continue;}
      if(!input.success||draft.visible&&!input.data.reasonIfCorrection){problems[studentId]=labels["error.validation"];continue;}
      prepared.push({studentId,revision:draft.revision,score,reasonIfCorrection:draft.reason.trim()||undefined});
      claims.push(gradeIntent(row,input.data));
    }
    if(Object.keys(problems).length){setErrors(problems);showMessage(labels["error.validation"],true);return;}
    const input=homeworkGradeBulkInput.safeParse({rows:prepared});
    if(!input.success){showMessage(labels["error.validation"],true);return;}
    batchFlight.current=true;operationFlight.current=true;if(gate.current)gate.current.pending=true;
    setBusy(true);setErrors({});setBanner(undefined);
    try{
      const result=await command(`${path}/bulk`,"POST",input.data,homeworkGradeBulkReceipt.refine(response=>matchingHomeworkGradeBatch(response,claims)));
      if(live.current.actor===actor){setDrafts({});setReport(result);showMessage(result.changedCount?text.saved:text.unchanged,false);reload(true);}
    }catch(problem){
      if(problem instanceof ApiResponseError&&problem.fields)setErrors(Object.fromEntries(Object.entries(problem.fields).flatMap(([field,key])=>{
        const match=/^rows\.([^.]+)(?:\.|$)/.exec(field);
        const identity=match?(prepared[Number(match[1])]?.studentId??match[1]):null;
        return identity?[[identity,localizedError(locale,key)]]:[];
      })));
      showMessage(timetableError(locale,problem),true);
      if(gradebookDenied(problem)||problem instanceof ApiResponseError&&problem.status===409)reload();
    }finally{batchFlight.current=false;operationFlight.current=false;setBusy(false);}
  }
  async function commitIndividual(event:FormEvent,advance=false){
    event.preventDefault();
    if(!editor||!readyIndividual||!live.current.currentWritable||individualFlight.current||operationFlight.current||asking)return;
    const score=scoreInput(editor.grade.raw),feedback=editor.feedback.trim()||null;
    const scoreChanged=score!==editor.row.score,feedbackChanged=feedback!==editor.row.feedback;
    if(!scoreChanged&&!feedbackChanged){closeIndividual();return;}
    const response=homeworkGradeInput.safeParse({revision:editor.grade.revision,...(scoreChanged?{score}:{}),...(feedbackChanged?{feedback}:{}),
      reasonIfCorrection:editor.grade.reason.trim()||undefined});
    if(!response.success||reasonNeeded&&!response.data.reasonIfCorrection){setIssue(labels["error.validation"]);return;}
    const claim=gradeIntent(editor.row,response.data);
    const advanceTarget=advance&&nextCandidate?{studentId:nextCandidate,refresh:versionKey+1}:undefined;
    individualFlight.current=true;operationFlight.current=true;if(gate.current)gate.current.pending=true;
    setBusy(true);setIssue(undefined);setBanner(undefined);
    try{
      const saved=await command(`${path}/${editor.row.studentId}`,"PATCH",response.data,
        homeworkGradeReceipt.refine(result=>matchingHomeworkGradeReceipt(result,claim)));
      if(live.current.actor===actor){setDraft(editor.row);closeIndividual();if(advanceTarget)setNextEditor(advanceTarget);showMessage(saved.changed?text.saved:text.unchanged,false);reload();}
    }catch(problem){
      setIssue(timetableError(locale,problem));
      if(gradebookDenied(problem)||problem instanceof ApiResponseError&&problem.status===409)reload();
    }finally{individualFlight.current=false;operationFlight.current=false;setBusy(false);}
  }
  return <section className="auth-card auth-form teacher-gradebook" data-gradebook-roster>
    <h2 ref={heading} tabIndex={-1} dir="auto">{item.title}</h2>
    <p><bdi>{item.classCode} · {locale==="ar"?item.subjectNameAr:item.subjectNameDe}</bdi></p>
    <p><time dateTime={item.issuedOn}><bdi>{guardianAcademicDate(locale,item.issuedOn)}</bdi></time> · <time dateTime={item.dueOn}><bdi>{guardianAcademicDate(locale,item.dueOn)}</bdi></time></p>
    {!currentWritable&&<p role="status">{labels.readOnly}</p>}
    {!editor&&<NativeActionGroup className="header-actions">
      {current&&<Link className="plain-button" href={`/${locale}/school/more/homework?work=${item.id}`}>{text.details}</Link>}
      <NativeButton disabled={busy} onClick={()=>reload()}>{text.refresh}</NativeButton>
    </NativeActionGroup>}
    {banner&&<p ref={status} tabIndex={-1} role={banner.error?"alert":"status"}>{banner.message}</p>}
    {report&&<p role="status">{text.graded} · <bdi>{fmt.format(report.graded)} / {fmt.format(report.total)}</bdi></p>}
    {page.notice!==undefined&&page.visible?.confirmedAt&&<ConfirmedAt locale={locale} value={page.visible.confirmedAt}/>}
    {!editor&&page.notice!==undefined&&!!rows?.length&&<NativeButton onClick={page.retry}>{labels.retry}</NativeButton>}
    {!editor&&gradebookRosterCurrent&&<div className="auth-form"><p>{locale==="ar"?"حالات التسليم والدرجات في الكشف المحمّل":"Abgabe und Punktestand der geladenen Liste"}</p>
      {fullTotals&&<p>{locale==="ar"?"الكشف الكامل: ":"Gesamte Liste: "}{filterLabels.received} · {fmt.format(fullTotals.toGrade)} · {filterLabels.not_received} · {fmt.format(fullTotals.notReceived)} · {filterLabels.graded} · {fmt.format(fullTotals.graded)} · {filterLabels.unknown} · {fmt.format(fullTotals.unknown)}</p>}
      <div className="header-actions" role="group" aria-label={locale==="ar"?"تصفية الطلاب حسب الدرجة":"Nach Punktestand filtern"}>{(["all","received","not_received","graded","unknown","pending"] as const).map(filter=><NativeButton key={filter} aria-pressed={rosterFilter===filter} disabled={busy} onClick={()=>setRosterFilter(filter)}>{filterLabels[filter]} · {fmt.format(loadedCounts[filter])}</NativeButton>)}</div>
      {rosterFilter!=="all"&&dirtyBulk&&<small>{locale==="ar"?"التعديلات غير المحفوظة تبقى ظاهرة.":"Ungespeicherte Änderungen bleiben sichtbar."}</small>}
    </div>}
    <div hidden={!!editor}><AsyncRegion shape="roster">
      {raw&&!rows?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:
        offline?<AsyncSurface locale={locale} state={{kind:"offline",retry:page.retry}}/>:
        rows?.length===0&&!gradebookRosterCurrent?page.notice!==undefined?<AcademicReadError locale={locale} error={page.notice} retry={page.retry}/>:null:
        <AcademicPageItems locale={locale} page={page} moreDisabled={!gradebookRosterCurrent}>{()=> <>{visibleRows.length===0&&!!rows?.length&&<p role="status">{locale==="ar"?"لا توجد نتائج مطابقة في الجزء المحمّل.":"Keine passenden Einträge im geladenen Teil."}</p>}<ul className="group-list">{visibleRows.map(row=>{
          const draft=drafts[row.studentId];
          const isCurrent=!draft||gradeDraftMatches(draft,row,currentWritable);
          const fieldId=`grade-error-${row.studentId}`;
          return <li key={row.rosterId} className="timetable-day gradebook-roster-card">
            <div className="teacher-gradebook-entry">
              <div className="teacher-gradebook-pupil">
                <strong><bdi>{row.studentName}</bdi></strong>
            <p className="grade-submission-status" data-submission-state={row.submission?.state??"unknown"}>{locale==="ar"?"حالة التسليم: ":"Abgabestatus: "}{row.submission?.state==="received"?(locale==="ar"?"تم التسليم":"Abgegeben"):filterLabels[row.submission?.state==="not_received"?"not_received":"unknown"]}</p>
                <p><bdi dir="ltr">{row.officialNumber??row.studentNumber}</bdi> · <bdi>{scoreText(locale,row.score)}</bdi></p>
              </div>
              {row.canEdit&&<label>{text.score}<input aria-label={`${row.studentName} · ${text.score}`} aria-invalid={!!errors[row.studentId]||undefined}
                aria-describedby={errors[row.studentId]?fieldId:undefined} dir="ltr" inputMode="decimal" maxLength={24}
                value={draft?.raw??draftOf(row).raw} disabled={busy||!currentWritable||!isCurrent}
                onChange={event=>setDraft(row,{...(draft??draftOf(row)),raw:event.target.value})}/></label>}
            </div>
            {row.feedback&&<p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{row.feedback}</p>}
            {draft?.visible&&<label>{text.reason}<textarea maxLength={500} value={draft.reason} disabled={busy||!currentWritable||!isCurrent}
              onChange={event=>setDraft(row,{...draft,reason:event.target.value})}/></label>}
            {draft&&!isCurrent&&<p role="status">{text.staleDraft}</p>}
            {draft&&!isCurrent&&currentWritable&&row.canEdit&&<NativeButton disabled={busy} onClick={()=>{
              const next=rebaseGradeDraft(draft,row);if(next)setDraft(row,next);
            }}>{text.rebase}</NativeButton>}
            {draft&&!isCurrent&&<NativeButton disabled={busy} onClick={event=>requestExit(()=>setDraft(row),event.currentTarget,true)}>{text.cancel}</NativeButton>}
            {errors[row.studentId]&&<p id={fieldId} role="alert">{errors[row.studentId]}</p>}
            {row.canEdit&&<NativeButton id={`grade-individual-${row.studentId}`} variant="primary" aria-label={`${text.individual} · ${row.studentName}`} disabled={busy||!currentWritable}
              onClick={event=>{
                if(!live.current.currentWritable||operationFlight.current)return;
                editorOpener.current=event.currentTarget.id;setIssue(undefined);
                setEditor({row,grade:draftOf(row),feedback:row.feedback??""});
              }}>{locale==="ar"?"تقييم":"Bewerten"}</NativeButton>}
            {row.submission&&row.canEdit&&<details className="grade-submission-actions"><summary>{locale==="ar"?"تغيير حالة التسليم":"Abgabestatus ändern"}</summary><NativeActionGroup className="header-actions">
              <NativeButton disabled={busy||!currentWritable||dirtyBulk||row.submission.state==="received"} onClick={()=>void recordSubmission(row,"received")}>{locale==="ar"?"تسجيل التسليم":"Abgabe erfassen"}</NativeButton>
              <NativeButton disabled={busy||!currentWritable||dirtyBulk||row.submission.state==="not_received"} onClick={()=>void recordSubmission(row,"not_received")}>{locale==="ar"?"تسجيل عدم التسليم":"Nichtabgabe erfassen"}</NativeButton>
            </NativeActionGroup></details>}
            {row.corrected&&<GradeHistory locale={locale} path={`${path}/${row.studentId}`} row={row} current={gradebookRosterCurrent}/>}
          </li>;
        })}</ul></>}</AcademicPageItems>}
    </AsyncRegion></div>
    {!editor&&dirtyBulk&&<NativeActionGroup className="header-actions">
      <NativeButton variant="primary" className="teacher-gradebook-save" busy={busy} busyLabel={labels.pending}
        disabled={!currentWritable} onClick={()=>void commitBatch()}>{text.bulk} · {fmt.format(Object.keys(drafts).length)}</NativeButton>
      <NativeButton disabled={busy} onClick={event=>requestExit(()=>{setDrafts({});setErrors({});heading.current?.focus({preventScroll:true});},event.currentTarget,true)}>{text.cancel}</NativeButton>
    </NativeActionGroup>}
    {editor&&<form className="auth-form" onSubmit={event=>void commitIndividual(event)} noValidate>
      <ActiveTask/>
      <h3>{text.individual} · <bdi>{editor.row.studentName}</bdi></h3>
      <p><bdi dir="ltr">{editor.row.officialNumber??editor.row.studentNumber}</bdi> · <bdi>{scoreText(locale,editor.row.score)}</bdi></p>
      {!readyIndividual&&<p role="status">{text.staleDraft}</p>}
      <label>{text.score}<input ref={editorField} inputMode="decimal" dir="ltr" maxLength={24} value={editor.grade.raw} disabled={busy||!readyIndividual}
        onChange={event=>setEditor({...editor,grade:{...editor.grade,raw:event.target.value}})}/></label>
      <label>{text.feedback}<textarea maxLength={3000} dir="auto" value={editor.feedback} disabled={busy||!readyIndividual}
        onChange={event=>setEditor({...editor,feedback:event.target.value})}/></label>
      {reasonNeeded&&<label>{text.reason}<textarea maxLength={500} dir="auto" value={editor.grade.reason} disabled={busy||!readyIndividual}
        onChange={event=>setEditor({...editor,grade:{...editor.grade,reason:event.target.value}})}/></label>}
      {!readyIndividual&&activeRow?.canEdit&&currentWritable&&<NativeButton disabled={busy} onClick={()=>{
        const rebased=rebaseGradeDraft(editor.grade,activeRow);
        if(rebased){setEditor({...editor,row:activeRow,grade:rebased});setIssue(undefined);editorField.current?.focus();}
      }}>{text.rebase}</NativeButton>}
      {issue&&<p role="alert">{issue}</p>}
      <NativeActionGroup className="header-actions">
        <NativeButton type="submit" variant="primary" busy={busy} busyLabel={labels.pending} disabled={!readyIndividual}>{text.save}</NativeButton>
        {nextCandidate&&<NativeButton disabled={busy||!readyIndividual||!dirtyIndividual} onClick={event=>void commitIndividual(event,true)}>{text.saveNext}</NativeButton>}
        <NativeButton disabled={busy} onClick={event=>leaveIndividual(event.currentTarget)}>{text.cancel}</NativeButton>
      </NativeActionGroup>
    </form>}
    {dialog}
  </section>;
}

function GradeHistory({locale,path,row,current}:{locale:Locale;path:`/${string}`;row:HomeworkGradeRow;current:boolean}){
  const text=copy[locale],labels=dictionary(locale),[open,setOpen]=useState(false),historyFocus=useRef<HTMLHeadingElement>(null);
  const id=useId(),date=new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short"});
  const entries=useTimetableRead(open?path:null,history,row.revision,undefined,false,!current);
  useLayoutEffect(()=>{if(open)historyFocus.current?.focus({preventScroll:true});},[open]);
  return <NativeSurface variant="content">
    <NativeButton disabled={!current&&!open} aria-expanded={open} aria-controls={id} onClick={()=>setOpen(value=>!value)}>{text.history}</NativeButton>
    <div id={id} hidden={!open}>{open&&<>
      <h3 ref={historyFocus} tabIndex={-1}>{text.history} · <bdi>{row.studentName}</bdi></h3>
      {!current&&<p role="status">{labels.readOnly}</p>}
      <TimetableRead locale={locale} result={entries} showRefresh>{items=>
        !verifiedGradeHistory(items,row.revision)?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:
        !items.length?<AsyncSurface locale={locale} state={{kind:"empty"}}/>:
        <ul className="group-list">{items.map(entry=><li key={entry.revision} className="timetable-day">
          <p><time dateTime={entry.occurredAt}><bdi>{date.format(new Date(entry.occurredAt))}</bdi></time>{entry.actorName&&<> · <bdi>{entry.actorName}</bdi></>}</p>
          <p>{text.before} · <bdi>{scoreText(locale,entry.previousScore)}</bdi> · <bdi>{entry.previousFeedback??text.emptyFeedback}</bdi></p>
          <p>{text.after} · <bdi>{scoreText(locale,entry.score)}</bdi> · <bdi>{entry.feedback??text.emptyFeedback}</bdi></p>
          <p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{entry.reason}</p>
        </li>)}</ul>}
      </TimetableRead>
    </>}</div>
  </NativeSurface>;
}
