"use client";

import { NativeActionGroup,NativeButton,NativeScopeSelect,NativeSurface } from "../../ui/NativeControls";
import { ActiveTask } from "../../ui/ScreenMode";
import { useCallback,useEffect,useId,useLayoutEffect,useRef,useState,type FormEvent,type RefObject } from "react";
import { useSearchParams } from "next/navigation";
import { z } from "zod";
import {
  examAnnounce,examAnnouncementReceipt,examChange,examCreate,examEntry,examKind,examRoom,schoolDateSchema,lessonReceipt,
  childSummarySchema,curriculumOffering,curriculumSubject,type CurriculumOffering,type ExamEntry,type Locale,
} from "@madrasty/contracts";
import { ApiResponseError,requestApi } from "@/api/client";
import { useSchoolCommand } from "@/api/commands";
import { dictionary } from "@/i18n";
import { TimetableRead,timetableError,useTimetableRead } from "@/features/school/timetable/shared";
import { useAccountScope,useGuardianSelection } from "@/ui/AccountScope";
import { authorizedChild,guardianSelectionLocation } from "@/features/school/guardian-selection";
import { GuardianChildMenu } from "@/features/school/GuardianChildMenu";
import { AsyncRegion,AsyncSurface } from "@/ui/AsyncSurface";
import { ConfirmedAt } from "@/ui/RecordValues";
import { useAcademicBack } from "@/ui/Shell";
import { contextualBack } from "@/ui/contextual-back";
import { AcademicPageItems,AcademicReadError,AcademicScopeValue,offeringText,scoreInput,useAcademicPage,
  loadAcademicGuardianChildren,useAcademicDraftExit,type AcademicDraftExitGate } from "./shared";
import { ExamMarks } from "./ExamMarks";
import { examCopy,examPoints } from "./exam-copy";

const examRows=examEntry.array(),roomRows=examRoom.array();
const roomLabel=(locale:Locale,room?:ExamEntry["room"])=>room?`${room.code} · ${locale==="ar"?room.nameAr:room.nameDe}`:locale==="ar"?"القاعة غير محددة":"Raum nicht festgelegt";
function dateAndTime(date:string,time?:string|null,locale?:Locale){const day=locale?new Intl.DateTimeFormat(locale==="de"?"de-DE":"ar-EG",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(date+"T12:00:00Z")):date;return time?`${day} · ${time}`:day;}
const parentExamGroups=["upcoming","results","pending"] as const;
const groupHeading=(locale:Locale,group:typeof parentExamGroups[number])=>locale==="de"?({upcoming:"Anstehende Prüfungen",results:"Prüfungsergebnisse",pending:"Ergebnis ausstehend"})[group]:({upcoming:"الامتحانات القادمة",results:"نتائج الامتحانات",pending:"بانتظار النتيجة"})[group];
type ExamGroup=typeof parentExamGroups[number];
const children=childSummarySchema.array(),offerings=curriculumOffering.array(),subjectOptions=curriculumSubject.array();
const denied=(problem:unknown)=>problem instanceof ApiResponseError&&[401,403,404].includes(problem.status);
const examOfferingEligible=(item:CurriculumOffering)=>item.canPlan||item.canGrade||item.canPublish;
function examStaffChoice(items:CurriculumOffering[],requested:string){
  const eligible=items.filter(examOfferingEligible);
  return requested?eligible.find(item=>item.id===requested):eligible[0];
}
function examStaffPath(offering?:string):`/${string}`|null{
  return offering?`/academics/exams?limit=25&offeringId=${encodeURIComponent(offering)}`:null;
}
function scopedExamRows(input:ExamEntry[],offering?:string,guardian=false,group?:ExamGroup){
  const rows=new Map<string,ExamEntry>();
  for(const item of input){
    if(offering&&item.offeringId!==offering||guardian&&(!item.announcementId||!item.announcedDate||item.canEdit||item.canAnnounce||item.canReview||item.canMark||item.canPublish)||
      group&&(item.scheduleGroup!==group||Boolean(item.resultId)!==(group==="results")))return undefined;
    const prior=rows.get(item.id);
    if(prior&&(prior.revision!==item.revision||prior.announcementRevision!==item.announcementRevision||prior.resultRevision!==item.resultRevision))return undefined;
    if(!prior)rows.set(item.id,item);
  }
  return [...rows.values()];
}
type OpenExam=(item:ExamEntry,origin:HTMLButtonElement,keyboard:boolean)=>void;
function ExamPageFeedback({locale,page,rows,current,children:render}:{locale:Locale;page:ReturnType<typeof useAcademicPage<ExamEntry>>;
  rows:ExamEntry[]|undefined;current:boolean;children:(rows:ExamEntry[])=>React.ReactNode
}){
  const raw=page.visible?.items,offline=!raw&&!!page.visible?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(page.visible.error);
  return <AsyncRegion shape="roster">
    {rows&&page.refreshing&&<p role="status">{dictionary(locale).loading}</p>}
    {!!rows?.length&&!current&&<p role="status">{dictionary(locale).readOnly}</p>}
    {page.notice!==undefined&&page.visible?.confirmedAt&&<ConfirmedAt locale={locale} value={page.visible.confirmedAt}/>}
    {page.notice!==undefined&&!!rows?.length&&<NativeButton onClick={page.retry}>{dictionary(locale).retry}</NativeButton>}
    {raw&&!rows?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:
      offline?<AsyncSurface locale={locale} state={{kind:"offline",retry:page.retry}}/>:
      rows?.length===0&&!current?page.notice!==undefined?<AcademicReadError locale={locale} error={page.notice} retry={page.retry}/>:null:
      <AcademicPageItems locale={locale} page={page} moreDisabled={!current}>{()=>render(rows??[])}</AcademicPageItems>}
  </AsyncRegion>;
}
function ParentExamGroup({locale,child,group,version,scopeReady,open}:{locale:Locale;child:string;group:ExamGroup;version:number;scopeReady:boolean;open:OpenExam}){
  const lease=useRef<number|undefined>(undefined);
  if(scopeReady)lease.current=version;
  const page=useAcademicPage(lease.current!==undefined?`/academics/exams?limit=25&childId=${encodeURIComponent(child)}&group=${group}`:null,examRows,lease.current??version,true,true);
  const raw=page.visible?.items,rows=raw&&scopedExamRows(raw,undefined,true,group);
  const guardianExamCurrent=scopeReady&&!!rows&&page.visible?.refresh===version&&!page.visible.error&&!page.busy&&page.notice===undefined;
  return <section className="reference-exam-section"><h2>{groupHeading(locale,group)}</h2><ExamPageFeedback locale={locale} page={page} rows={rows} current={guardianExamCurrent}>{items=>{
    const groups=group==="upcoming"?[...new Set(items.map(item=>item.announcedDate!))].map(day=>({day,rows:items.filter(item=>item.announcedDate===day)})):[{day:null,rows:items}];
    return groups.map(({day,rows})=><div key={day??group}>{day&&<h3><time dateTime={day}>{dateAndTime(day,null,locale)}</time></h3>}
      <ul className="reference-exam-group" role="list">{rows.map(item=><li key={item.id}><button type="button" id={`exam-${group}-row-${item.id}`} className="reference-exam-row"
        aria-disabled={!guardianExamCurrent||undefined} onClick={event=>{if(guardianExamCurrent)open(item,event.currentTarget,event.detail===0);}}>
        <span><strong><bdi>{locale==="ar"?item.subjectNameAr:item.subjectNameDe}</bdi></strong><bdi>{item.title}</bdi>
          <small>{group==="upcoming"?<>{item.announcedTime&&<><bdi>{item.announcedTime}</bdi> · </>}{examCopy[locale][item.kind]}</>:
            <><bdi>{dateAndTime(item.resultDate??item.announcedDate!,item.announcedTime,locale)}</bdi> · {examCopy[locale][item.kind]}</>}</small>
          <small><bdi>{roomLabel(locale,item.announcedRoom)}</bdi></small></span>
        {item.resultId&&item.resultMaxScore!==null&&<bdi className="reference-exam-score">{examPoints(locale,item.resultScore,item.resultMaxScore)}</bdi>}
        <span className="reference-exam-chevron" aria-hidden="true">›</span>
      </button></li>)}</ul></div>);
  }}</ExamPageFeedback></section>;
}

export function Exams({locale}:{locale:Locale}){
  const {persona}=useAccountScope(),text=examCopy[locale],guardian=persona==="guardian";
  const route=useSearchParams(),selection=useGuardianSelection(),gate=useRef<AcademicDraftExitGate|null>(null);
  const rawChild=route.get("child"),explicitChild=z.uuid().safeParse(rawChild).data;
  const invalidChild=rawChild!==null&&!explicitChild;
  const directExam=z.uuid().safeParse(route.get("exam")).data;
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    const reload=()=>{if(!gate.current?.pending&&!gate.current?.dirty)setRevision(n=>n+1);};
    window.addEventListener("focus",reload);window.addEventListener("online",reload);
    return ()=>{window.removeEventListener("focus",reload);window.removeEventListener("online",reload);};
  },[]);
  const linked=useTimetableRead(guardian?"/me/children?limit=100":null,children,revision,loadAcademicGuardianChildren);
  const childrenReady=guardian&&selection.ready&&!!linked.value?.data&&!linked.pending&&!linked.value.error&&linked.value.readRevision===revision;
  const active=guardian&&selection.ready&&!invalidChild?(explicitChild?linked.value?.data?.find(item=>item.id===explicitChild):
    authorizedChild(linked.value?.data,undefined,selection.childId)):undefined;
  const childRefused=childrenReady&&(invalidChild||!!explicitChild&&!active);
  useLayoutEffect(()=>{
    if(childrenReady&&active?.id&&selection.childId!==active.id)selection.rememberChild(active.id);
  },[childrenReady,active?.id,selection.childId,selection.rememberChild]);
  function choose(id:string){
    if(!childrenReady||active?.id===id||!linked.value?.data?.some(item=>item.id===id))return;
    const here=window.location.pathname+window.location.search+window.location.hash;
    const next=guardianSelectionLocation(here,id);
    if(next&&next!==here)window.history.replaceState(null,"",next);
  }
  const offline=guardian&&!linked.value?.data&&!!linked.value?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(linked.value.error);
  return <>
    <h1>{text.heading}</h1>
    <p>{locale==="ar"?"مواعيد الاختبارات والإعلانات ونتائجها المنشورة":"Prüfungstermine, Ankündigungen und veröffentlichte Ergebnisse"}</p>
    {guardian?<>
      {offline?<AsyncSurface locale={locale} state={{kind:"offline",retry:linked.retry}}/>:
        <TimetableRead locale={locale} result={linked} shape="roster" showRefresh>{(items)=>items.length?
          <div className="guardian-inline-scope"><GuardianChildMenu locale={locale} choices={items} selected={active} enabled={childrenReady} onSelect={choose}/></div>:
          childrenReady&&!childRefused?<AsyncSurface locale={locale} state={{kind:"empty"}}/>:null}</TimetableRead>}
      {childRefused&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
      {active&&!childRefused&&<ExamList key={active.id} locale={locale} child={active.id} revision={revision}
        initial={directExam} scopeReady={childrenReady} gate={gate}/>}
    </>:persona==="teacher"?<StaffExams locale={locale} revision={revision} initial={directExam} gate={gate}/>:null}
  </>;
}

function StaffExams({locale,revision,initial,gate}:{locale:Locale;revision:number;initial?:string;gate:RefObject<AcademicDraftExitGate|null>}){
  const offeringLabel=locale==="ar"?"المادة والفصل والسنة":"Fach, Klasse und Schuljahr";
  const [selected,setSelected]=useState("");
  const prior=useRef<CurriculumOffering|undefined>(undefined);
  const available=useTimetableRead("/academics/offerings",offerings,revision);
  const subjects=useTimetableRead("/academics/subjects?limit=100",subjectOptions,revision);
  const scoped=available.value?.data?.filter(entry=>examOfferingEligible(entry))??[];
  const staffScopeReady=!!available.value?.data&&!available.value.error&&!available.pending&&available.value.readRevision===revision;
  const requested=selected||prior.current?.id||"";
  const active=examStaffChoice(scoped,requested);
  const retained=active??(gate.current?.dirty||gate.current?.pending?prior.current:undefined);
  useLayoutEffect(()=>{if(staffScopeReady&&active)prior.current=active;},[staffScopeReady,active?.id]);
  const label=(offering:CurriculumOffering)=>{
    const found=subjects.value?.data?.find(entry=>entry.id===offering.subjectId);
    const name=locale==="ar"?offering.subjectNameAr??found?.nameAr:offering.subjectNameDe??found?.nameDe;
    return [name,offeringText(offering,locale)].filter(Boolean).join(" · ");
  };
  const offline=!available.value?.data&&!!available.value?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(available.value.error);
  return <>
    {offline?<AsyncSurface locale={locale} state={{kind:"offline",retry:available.retry}}/>:
      <TimetableRead locale={locale} result={available} shape="roster" showRefresh>{()=>scoped.length?
        <label className="auth-card academic-course-scope">{offeringLabel}
          <NativeScopeSelect value={active?.id??""} disabled={!staffScopeReady} onChange={event=>{
            const id=event.target.value;if(!staffScopeReady||active?.id===id||!scoped.some(value=>value.id===id))return;
            const action=()=>setSelected(id);const guard=gate.current;
            if(guard)guard.requestExit(action,event.currentTarget);else action();
          }}>
            {!active&&<option value="">{dictionary(locale).choose}</option>}
            {scoped.map(item=><option key={item.id} value={item.id}>{label(item)}</option>)}
          </NativeScopeSelect>
          {active&&<AcademicScopeValue>{label(active)}</AcademicScopeValue>}
        </label>:staffScopeReady&&!requested?<AsyncSurface locale={locale} state={{kind:"empty"}}/>:null}
      </TimetableRead>}
    {staffScopeReady&&!!requested&&!active&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
    {(retained||!selected&&initial)&&<ExamList key={retained?.id??"detail"} locale={locale} offering={retained?.id} canPlan={retained?.canPlan}
      initial={selected?undefined:initial} revision={revision} scopeReady={staffScopeReady&&(!retained||active?.id===retained.id)} gate={gate}/>}
  </>;
}

type ExamAnchor={opener:string;offset:number;keyboard:boolean};
function ExamList({locale,revision,initial,child,offering,canPlan,scopeReady,gate}:{
  locale:Locale;revision:number;initial?:string;child?:string;offering?:string;canPlan?:boolean;scopeReady:boolean;gate:RefObject<AcademicDraftExitGate|null>;
}){
  const text=examCopy[locale],teacher=useAccountScope().persona==="teacher";
  const route=useSearchParams();
  const [id,setId]=useState(initial),[examCreateScope,setExamCreateScope]=useState<string>(),[updated,setUpdated]=useState(0),[notice,setNotice]=useState("");
  const lastDirect=useRef(initial);
  useEffect(()=>{
    if(lastDirect.current===initial)return;
    const previous=lastDirect.current;lastDirect.current=initial;
    setId(value=>initial??(value===previous?undefined:value));
  },[initial]);
  const examBrowseAnchor=useRef<ExamAnchor|null>(null),overviewHeading=useRef<HTMLHeadingElement>(null);
  const examDetailExit=useRef<((origin?:HTMLElement)=>void)|null>(null);
  const selectedFrom=useRef<{id:string;offering:string}|undefined>(undefined);
  const version=revision+updated,lease=useRef<number|undefined>(undefined);
  const path=examStaffPath(offering);
  if(scopeReady&&path)lease.current=version;
  const examPath=lease.current!==undefined?path:null;
  const page=useAcademicPage(examPath,examRows,lease.current??version,true,true);
  const raw=page.visible?.items,rows=raw&&scopedExamRows(raw,offering);
  const current=scopeReady&&!!rows&&!!examPath&&page.visible?.refresh===version&&!page.visible.error&&!page.busy&&page.notice===undefined;
  const examCreateReady=teacher&&!!canPlan&&!!offering&&current;
  const expected=selectedFrom.current?.id===id?selectedFrom.current?.offering:undefined;
  const loadExam=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<ExamEntry>>)=>{
    const {data}=await read(path);
    if(data.id!==id||!scopedExamRows([data],expected,!!child))throw new ApiResponseError(404,"not_found","error.notFound");
    return data;
  },[id,expected,child]);
  const detail=useTimetableRead(id?`/academics/exams/${id}${child?`?childId=${encodeURIComponent(child)}`:""}`:null,examEntry,version,loadExam,false,!scopeReady);
  function capture(origin:HTMLButtonElement,keyboard:boolean){
    examBrowseAnchor.current={opener:origin.id,offset:document.getElementById("school-content")?.scrollTop??0,keyboard};
  }
  function restoreExamAnchor(){
    const anchor=examBrowseAnchor.current;
    if(!anchor)return;
    const host=document.getElementById("school-content");
    if(host)host.scrollTop=anchor.offset;
    if(anchor.keyboard){
      const opener=document.getElementById(anchor.opener);
      (opener instanceof HTMLButtonElement&&!opener.disabled&&opener.getAttribute("aria-disabled")!=="true"?opener:overviewHeading.current)?.focus({preventScroll:true});
    }
    examBrowseAnchor.current=null;
  }
  const preserveExamBrowse=!!id||!!examCreateScope;
  useLayoutEffect(()=>{if(!preserveExamBrowse&&(child||current))restoreExamAnchor();},[preserveExamBrowse,child,current]);
  function leaveExam(origin?:HTMLElement){
    if(id&&examDetailExit.current){examDetailExit.current(origin);return;}
    const exit=()=>{
      if(id){
        const url=new URL(window.location.href);
        if(url.searchParams.get("exam")===id){url.searchParams.delete("exam");window.history.replaceState(null,"",url);}
        setId(undefined);selectedFrom.current=undefined;setNotice("");
      }else setExamCreateScope(undefined);
    };
    const guard=gate.current;
    if(guard)guard.requestExit(exit,origin);else exit();
  }
  // A guardian following a source from their report has no in-page exam opener
  // to restore. Keep the existing shell report link rather than claiming Back.
  const reportSourceOwnsBack=!!child&&!!initial&&id===initial&&route.get("returnReportChild")===child&&contextualBack({locale,child},route).kind==="report";
  const backInShell=useAcademicBack("exams",preserveExamBrowse&&!reportSourceOwnsBack,leaveExam);
  const open:OpenExam=(item,origin,keyboard)=>{
    if(!scopeReady)return;
    capture(origin,keyboard);selectedFrom.current={id:item.id,offering:item.offeringId};setId(item.id);setNotice("");
  };
  const examDetailCurrent=scopeReady&&detail.value?.data?.id===id&&detail.value?.readRevision===version&&!detail.pending&&!detail.value?.error;
  const detailOffline=!detail.value?.data&&!!detail.value?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(detail.value.error);
  return <section className={teacher?"auth-card auth-form teacher-academic-work":id?"auth-card auth-form guardian-academic-detail":"auth-card auth-form guardian-academic-list"}>
    {notice&&<p role="status">{notice}</p>}
    {preserveExamBrowse&&!backInShell&&<NativeButton onClick={event=>leaveExam(event.currentTarget)}>{text.back}</NativeButton>}
    <div hidden={preserveExamBrowse}><div className="auth-form">
      <h2 ref={overviewHeading} tabIndex={-1}>{locale==="ar"?"قائمة الامتحانات":"Prüfungsübersicht"}</h2>
      {teacher&&offering&&canPlan&&<NativeButton id="exam-create" variant="primary" className="teacher-academic-create" disabled={!examCreateReady}
        onClick={event=>{if(examCreateReady){capture(event.currentTarget,event.detail===0);setExamCreateScope(offering);setNotice("");}}}>{text.newExam}</NativeButton>}
      {child?parentExamGroups.map(group=><ParentExamGroup key={group} locale={locale} child={child} group={group} version={version} scopeReady={scopeReady} open={open}/>):
        examPath&&<ExamPageFeedback locale={locale} page={page} rows={rows} current={current}>{items=><ul className="group-list">{items.map(item=><li key={item.id}>
          <button id={`exam-row-${item.id}`} className="group-row" type="button" aria-disabled={!current||undefined} onClick={event=>{if(current)open(item,event.currentTarget,event.detail===0);}}>
            <bdi>{item.title}</bdi><span>{text[item.kind]}</span><bdi>{dateAndTime(item.date,item.time,locale)}</bdi>
            <span className="academic-record-state" style={item.announcementId?{color:"var(--success)"}:undefined}><span aria-hidden="true">{item.announcementId?"✓":"○"}</span> {item.announcementId?text.announced:text.draft}</span>
          </button></li>)}</ul>}</ExamPageFeedback>}
    </div></div>
    {examCreateScope&&<ExamForm key={examCreateScope} locale={locale} offering={examCreateScope}
      current={examCreateReady&&examCreateScope===offering} gate={gate} reload={()=>setUpdated(n=>n+1)} cancel={()=>setExamCreateScope(undefined)}
      saved={key=>{selectedFrom.current={id:key,offering:examCreateScope};setExamCreateScope(undefined);setId(key);setNotice(text.saved);setUpdated(n=>n+1);}}/>}
    {id&&<AsyncRegion shape="detail">{detailOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:detail.retry}}/>:
      <TimetableRead locale={locale} result={detail} showRefresh>{item=><ExamDetails key={item.id} locale={locale} item={item}
        guardian={!!child} version={version} current={examDetailCurrent} exitGate={gate} detailExit={examDetailExit}
        changed={message=>{if(message)setNotice(message);setUpdated(n=>n+1);}}/>}</TimetableRead>}</AsyncRegion>}
  </section>;
}
function examDetailEditCurrent(baseline:ExamEntry,item:ExamEntry,current:boolean,action:"edit"|"announce"){
  return current&&baseline.id===item.id&&baseline.offeringId===item.offeringId&&baseline.revision===item.revision&&
    (action==="edit"?item.canEdit:item.canAnnounce&&item.announcementId===baseline.announcementId);
}
type ExamNestedBack=(origin?:HTMLElement)=>void;
function ExamDetails({locale,item,guardian,version,changed,current,exitGate,detailExit}:{
  locale:Locale;item:ExamEntry;guardian:boolean;version:number;current:boolean;exitGate:RefObject<AcademicDraftExitGate|null>;
  detailExit:RefObject<ExamNestedBack|null>;changed:(message?:string)=>void;
}){
  const text=examCopy[locale],labels=dictionary(locale),actor=useAccountScope();
  const [task,setTask]=useState<{kind:"edit"|"announce";baseline:ExamEntry}>();
  const [roster,setRoster]=useState(false);
  const examDetailHeading=useRef<HTMLHeadingElement>(null),opener=useRef<string|null>(null);
  const rosterExit=useRef<ExamNestedBack|null>(null);
  useLayoutEffect(()=>{examDetailHeading.current?.focus({preventScroll:true});},[]);
  function restore(){
    const id=opener.current;
    requestAnimationFrame(()=>{const node=id?document.getElementById(id):null;const target=node instanceof HTMLButtonElement&&!node.disabled?node:examDetailHeading.current;target?.focus({preventScroll:true});});
  }
  function closeTask(){setTask(undefined);restore();}
  function closeRoster(){setRoster(false);restore();}
  useLayoutEffect(()=>{
    if(!task&&!roster)return;
    const close:ExamNestedBack=(origin)=>{
      if(roster&&rosterExit.current){rosterExit.current(origin);return;}
      const action=task?closeTask:closeRoster,guard=exitGate.current;
      if(guard)guard.requestExit(action,origin);else action();
    };
    detailExit.current=close;
    return ()=>{if(detailExit.current===close)detailExit.current=null;};
  },[!!task,roster,exitGate,detailExit]);
  const teacher=!guardian&&actor.persona==="teacher";
  const publishedExamDate=item.announcedDate;
  return <>
    <NativeSurface variant="content" className="auth-form" data-exam-detail>
      <h2 ref={examDetailHeading} tabIndex={-1} dir="auto">{item.title}</h2>
      <p>{!guardian&&<><bdi>{item.classCode}</bdi> · </>}<bdi>{locale==="ar"?item.subjectNameAr:item.subjectNameDe}</bdi> · {text[item.kind]}</p>
      {!current&&<p role="status">{labels.readOnly}</p>}
      {!guardian&&<>
        <p>{text.date} · <time dateTime={item.date}><bdi>{dateAndTime(item.date,item.time,locale)}</bdi></time></p>
        <p><bdi>{roomLabel(locale,item.room)}</bdi></p>
      </>}
      {publishedExamDate?<div>
        <p>{guardian&&item.scheduleGroup==="upcoming"?groupHeading(locale,"upcoming"):text.announced} · <time dateTime={publishedExamDate}><bdi>{dateAndTime(publishedExamDate,item.announcedTime,locale)}</bdi></time></p>
        <p><bdi>{roomLabel(locale,item.announcedRoom)}</bdi></p>
      </div>:!guardian&&<p>{text.draft}</p>}
      {!guardian&&item.announcementPending&&<p>{text.unannounced}</p>}
      {!guardian&&<p>{text.maximum} · <bdi>{new Intl.NumberFormat(locale,{maximumFractionDigits:4}).format(item.maxScore)}</bdi></p>}
    </NativeSurface>
    {guardian&&item.scheduleGroup!=="upcoming"&&<NativeSurface data-exam-result className="exam-result-facts">
      <h3>{text.result}</h3>
      {item.resultId&&item.resultMaxScore!==null?<>
        <p><bdi>{examPoints(locale,item.resultScore,item.resultMaxScore)}</bdi></p>
        {item.resultDate&&<p><time dateTime={item.resultDate}><bdi>{dateAndTime(item.resultDate,null,locale)}</bdi></time></p>}
        {item.resultPublishedAt&&<p>{locale==="ar"?"تاريخ نشر النتيجة":"Ergebnis veröffentlicht am"} · <time dateTime={item.resultPublishedAt}>
          <bdi>{new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short"}).format(new Date(item.resultPublishedAt))}</bdi></time></p>}
        {item.resultFeedback&&<><h4>{text.feedback}</h4><p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{item.resultFeedback}</p></>}
      </>:<p>{text.pending}</p>}
    </NativeSurface>}
    {teacher&&!task&&!roster&&<NativeActionGroup className="header-actions">
      {item.canEdit&&<NativeButton id="exam-detail-edit" disabled={!current} onClick={event=>{opener.current=event.currentTarget.id;setTask({kind:"edit",baseline:item});}}>{text.edit}</NativeButton>}
      {item.canAnnounce&&<NativeButton id="exam-detail-announce" disabled={!current} onClick={event=>{opener.current=event.currentTarget.id;setTask({kind:"announce",baseline:item});}}>
        {item.announcementId?text.reschedule:text.announce}</NativeButton>}
      {item.canReview&&<NativeButton id="exam-detail-marks" disabled={!current} aria-expanded={roster} onClick={event=>{opener.current=event.currentTarget.id;setRoster(true);}}>{text.marks}</NativeButton>}
    </NativeActionGroup>}
    {teacher&&task?.kind==="edit"&&<ExamForm locale={locale} offering={task.baseline.offeringId} item={task.baseline}
      current={examDetailEditCurrent(task.baseline,item,current,"edit")} gate={exitGate} reload={()=>changed()}
      cancel={closeTask} saved={()=>{closeTask();changed(text.saved);}}/>}
    {teacher&&task?.kind==="announce"&&<ScheduleReview locale={locale} item={task.baseline} cancel={closeTask} version={version}
      current={examDetailEditCurrent(task.baseline,item,current,"announce")} gate={exitGate}
      saved={()=>{closeTask();changed(text.published);}} refresh={()=>changed()}/>}
    {teacher&&roster&&<ExamMarks locale={locale} exam={item} version={version} current={current&&item.canReview} gate={exitGate}
      leaveTask={rosterExit} close={closeRoster} changed={changed}/>}
    {teacher&&!task&&!roster&&<NativeButton disabled={!current} onClick={()=>changed()}>{text.refresh}</NativeButton>}
  </>;
}
function examReceiptMatches(value:z.infer<typeof lessonReceipt>,item?:ExamEntry){
  return item?value.id===item.id&&value.revision===item.revision+1:value.revision===1;
}
function examRoomAllowed(id:string,original:string,rooms:readonly z.infer<typeof examRoom>[]|undefined,current:boolean){
  return !id||id===original||current&&!!rooms?.some(room=>room.id===id);
}
function ExamForm({locale,offering,item,cancel,saved,current=true,gate:externalGate,reload=()=>{}}:{
  locale:Locale;offering:string;item?:ExamEntry;cancel:()=>void;saved:(id:string)=>void;
  current?:boolean;gate?:RefObject<AcademicDraftExitGate|null>;reload?:()=>void
}){
  const text=examCopy[locale],labels=dictionary(locale),{persona,accountId,sessionId}=useAccountScope(),command=useSchoolCommand(persona);
  const [baseline]=useState(item),[initial]=useState({title:item?.title??"",date:item?.date??"",time:item?.time??"",kind:item?.kind??"written",
    maxScore:item?String(item.maxScore):"",roomId:item?.roomId??""});
  const [draft,setDraft]=useState(initial),[busy,setBusy]=useState(false),[error,setError]=useState(""),[fieldError,setFieldError]=useState<string>();
  const localGate=useRef<AcademicDraftExitGate|null>(null),gate=externalGate??localGate;
  const examFormFlight=useRef(false),form=useRef<HTMLFormElement>(null),title=useRef<HTMLInputElement>(null),message=useRef<HTMLParagraphElement>(null),messageId=useId();
  const actor=`${accountId}:${sessionId}:${persona}`,latest=useRef({actor,current});latest.current={actor,current};
  const dirty=(Object.keys(initial) as (keyof typeof initial)[]).some(name=>initial[name]!==draft[name]);
  const {requestExit,dialog,asking}=useAcademicDraftExit({locale,gate,active:true,dirty,busy,flight:examFormFlight,pendingNote:()=>setError(labels.pending)});
  const validDay=schoolDateSchema.safeParse(draft.date).success;
  const roomPath=validDay?`/academics/exams/rooms?offeringId=${encodeURIComponent(offering)}&date=${draft.date}` as const:null;
  const rooms=useTimetableRead(roomPath,roomRows,0,undefined,false,!current);
  const roomCurrent=current&&!rooms.pending&&!rooms.value?.error&&!!rooms.value?.data;
  const originalRoom=draft.date===initial.date?initial.roomId:"";
  const roomAllowed=examRoomAllowed(draft.roomId,originalRoom,rooms.value?.data,roomCurrent);
  useLayoutEffect(()=>{title.current?.focus({preventScroll:true});},[]);
  function fail(text:string,name?:string){
    setError(text);setFieldError(name);
    requestAnimationFrame(()=>{const field=name?form.current?.elements.namedItem(name):undefined;(field instanceof HTMLElement?field:message.current)?.focus();});
  }
  async function save(event:FormEvent){
    event.preventDefault();
    if(examFormFlight.current||asking||!latest.current.current||persona!=="teacher")return;
    const input={title:draft.title,date:draft.date,time:draft.time||null,kind:draft.kind,maxScore:scoreInput(draft.maxScore),roomId:draft.roomId||null};
    const data=baseline?examChange.safeParse({...input,revision:baseline.revision}):examCreate.safeParse({...input,offeringId:offering});
    if(!data.success){fail(labels["error.validation"],String(data.error.issues[0]?.path[0]??"")||undefined);return;}
    if(!roomAllowed){fail(labels["error.validation"],"roomId");return;}
    examFormFlight.current=true;if(gate.current)gate.current.pending=true;
    setBusy(true);setError("");setFieldError(undefined);
    try{
      const result=await command(baseline?`/academics/exams/${baseline.id}`:"/academics/exams",baseline?"PATCH":"POST",data.data,
        lessonReceipt.refine(receipt=>examReceiptMatches(receipt,baseline)));
      if(latest.current.actor===actor)saved(result.id);
    }catch(problem){
      const name=problem instanceof ApiResponseError?Object.keys(problem.fields??{}).find(key=>key in initial):undefined;
      fail(timetableError(locale,problem),name);
      if(denied(problem)||problem instanceof ApiResponseError&&problem.status===409)reload();
    }finally{examFormFlight.current=false;setBusy(false);}
  }
  function attrs(key:keyof typeof initial){return {name:key,disabled:busy,"aria-invalid":fieldError===key||undefined,"aria-describedby":fieldError===key?messageId:undefined};}
  return <form className="auth-form" onSubmit={save} ref={form} noValidate>
    <ActiveTask/>
    <h3>{baseline?text.edit:text.newExam}</h3>
    <label>{text.title}<input {...attrs("title")} ref={title} required maxLength={200} dir="auto" value={draft.title}
      onChange={event=>setDraft({...draft,title:event.target.value})}/></label>
    <label>{text.date}<input {...attrs("date")} type="date" required value={draft.date} onChange={event=>setDraft({...draft,date:event.target.value})}/></label>
    <label>{text.time}<input {...attrs("time")} type="time" value={draft.time} onChange={event=>setDraft({...draft,time:event.target.value})}/></label>
    {validDay&&<>
      <label>{locale==="ar"?"القاعة":"Raum"}<NativeScopeSelect {...attrs("roomId")} value={draft.roomId} onChange={event=>{
        const roomId=event.target.value;if(examRoomAllowed(roomId,originalRoom,rooms.value?.data,roomCurrent))setDraft({...draft,roomId});
      }}>
        <option value="">{roomLabel(locale)}</option>
        {draft.roomId&&!rooms.value?.data?.some(room=>room.id===draft.roomId)&&<option value={draft.roomId}>{draft.roomId===baseline?.roomId&&baseline.room?roomLabel(locale,baseline.room):locale==="ar"?"القاعة المختارة غير متاحة":"Ausgewählter Raum nicht verfügbar"}</option>}
        {rooms.value?.data?.map(room=><option key={room.id} value={room.id} disabled={!roomCurrent}>{roomLabel(locale,room)}</option>)}
      </NativeScopeSelect></label>
      {current&&<TimetableRead locale={locale} result={rooms} showRefresh>{()=>null}</TimetableRead>}
    </>}
    <label>{text.kind}<NativeScopeSelect {...attrs("kind")} value={draft.kind} onChange={event=>setDraft({...draft,kind:examKind.parse(event.target.value)})}>
      {examKind.options.map(kind=><option value={kind} key={kind}>{text[kind]}</option>)}
    </NativeScopeSelect></label>
    <label>{text.maximum}<input {...attrs("maxScore")} inputMode="decimal" required maxLength={24} value={draft.maxScore}
      onChange={event=>setDraft({...draft,maxScore:event.target.value})}/></label>
    {!current&&<p role="status">{labels.readOnly}</p>}
    {error&&<p id={messageId} ref={message} tabIndex={-1} role="alert">{error}</p>}
    <NativeActionGroup className="header-actions">
      <NativeButton type="submit" variant="primary" disabled={!current||!roomAllowed} busy={busy} busyLabel={labels.pending}>{text.save}</NativeButton>
      <NativeButton disabled={busy} onClick={event=>requestExit(cancel,event.currentTarget)}>{text.cancel}</NativeButton>
    </NativeActionGroup>
    {dialog}
  </form>;
}
type ScheduleIntent=z.infer<typeof examAnnounce>;
function matchExamScheduleReceipt(receipt:z.infer<typeof examAnnouncementReceipt>,item:ExamEntry,input:ScheduleIntent){
  return receipt.announcementId!==item.announcementId&&receipt.revision===input.revision+1&&receipt.date===input.date&&
    receipt.time===(input.time??null)&&receipt.change===(item.announcementId?"reschedule":"initial");
}
function scheduleReviewCurrent(review:ScheduleIntent,input:ScheduleIntent){
  return review.revision===input.revision&&review.date===input.date&&review.time===input.time&&review.roomId===input.roomId;
}
function ScheduleReview({locale,item,cancel,saved,refresh,version,current,gate}:{
  locale:Locale;item:ExamEntry;cancel:()=>void;saved:()=>void;refresh:()=>void;version:number;current:boolean;gate:RefObject<AcademicDraftExitGate|null>;
}){
  const text=examCopy[locale],labels=dictionary(locale),{persona,accountId,sessionId}=useAccountScope(),command=useSchoolCommand(persona);
  const [initial]=useState({date:item.date,time:item.time??"",roomId:item.roomId??""});
  const [draft,setDraft]=useState(initial),[scheduleReviewSnapshot,setReview]=useState<{intent:ScheduleIntent;room:ExamEntry["room"]}>();
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[invalid,setInvalid]=useState<string>();
  const scheduleFlight=useRef(false),heading=useRef<HTMLHeadingElement>(null),form=useRef<HTMLFormElement>(null),status=useRef<HTMLParagraphElement>(null);
  const errorId=useId(),actor=`${accountId}:${sessionId}:${persona}`,latest=useRef({actor,current});latest.current={actor,current};
  const dirty=!!scheduleReviewSnapshot||draft.date!==initial.date||draft.time!==initial.time||draft.roomId!==initial.roomId;
  const {requestExit,dialog,asking}=useAcademicDraftExit({locale,gate,active:true,dirty,busy,flight:scheduleFlight,pendingNote:()=>setError(labels.pending)});
  const validDate=schoolDateSchema.safeParse(draft.date).success;
  const rooms=useTimetableRead(validDate?`/academics/exams/rooms?offeringId=${encodeURIComponent(item.offeringId)}&date=${draft.date}`:null,
    roomRows,version,undefined,false,!current);
  const roomCurrent=current&&rooms.value?.readRevision===version&&!rooms.pending&&!rooms.value?.error&&!!rooms.value?.data;
  const original=draft.date===initial.date?initial.roomId:"";
  const validRoom=examRoomAllowed(draft.roomId,original,rooms.value?.data,roomCurrent);
  useLayoutEffect(()=>{heading.current?.focus({preventScroll:true});},[!!scheduleReviewSnapshot]);
  function fail(message:string,key?:string){
    setError(message);setInvalid(key);
    requestAnimationFrame(()=>{const f=key?form.current?.elements.namedItem(key):undefined;(f instanceof HTMLElement?f:status.current)?.focus();});
  }
  function attrs(key:keyof typeof initial){return {name:key,disabled:busy,"aria-invalid":invalid===key||undefined,"aria-describedby":invalid===key?errorId:undefined};}
  async function submit(event:FormEvent){
    event.preventDefault();
    if(!latest.current.current||persona!=="teacher"||scheduleFlight.current||asking)return;
    const input=examAnnounce.safeParse({revision:item.revision,date:draft.date,time:draft.time||null,roomId:draft.roomId||null});
    if(!input.success){fail(labels["error.validation"],String(input.error.issues[0]?.path[0]??"")||undefined);return;}
    if(!validRoom){fail(labels["error.validation"],"roomId");return;}
    if(!scheduleReviewSnapshot){
      const room=draft.roomId?rooms.value?.data?.find(r=>r.id===draft.roomId)??(original===draft.roomId?item.room:undefined):undefined;
      if(draft.roomId&&!room){fail(labels["error.validation"],"roomId");return;}
      setReview({intent:input.data,room});setError("");setInvalid(undefined);return;
    }
    const reviewed=scheduleReviewSnapshot.intent;
    if(!scheduleReviewCurrent(reviewed,input.data))return;
    scheduleFlight.current=true;if(gate.current)gate.current.pending=true;
    setBusy(true);setError("");setInvalid(undefined);
    try{
      await command(`/academics/exams/${item.id}/announce`,"POST",reviewed,
        examAnnouncementReceipt.refine(receipt=>matchExamScheduleReceipt(receipt,item,reviewed)));
      if(latest.current.actor===actor)saved();
    }catch(problem){
      fail(timetableError(locale,problem));
      if(denied(problem)||problem instanceof ApiResponseError&&problem.status===409)refresh();
    }finally{scheduleFlight.current=false;setBusy(false);}
  }
  return <form className="auth-form" onSubmit={submit} ref={form} noValidate>
    <ActiveTask/>
    <h3 ref={heading} tabIndex={-1}>{text.reviewSchedule}</h3>
    {scheduleReviewSnapshot?<NativeSurface variant="content">
      <p><bdi>{item.title}</bdi> · {text[item.kind]}</p>
      <p><time dateTime={scheduleReviewSnapshot.intent.date}><bdi>{dateAndTime(scheduleReviewSnapshot.intent.date,scheduleReviewSnapshot.intent.time,locale)}</bdi></time></p>
      <p><bdi>{roomLabel(locale,scheduleReviewSnapshot.room)}</bdi></p>
      <p>{text.maximum} · <bdi>{new Intl.NumberFormat(locale,{maximumFractionDigits:4}).format(item.maxScore)}</bdi></p>
    </NativeSurface>:<>
      <label>{text.date}<input {...attrs("date")} type="date" required value={draft.date} onChange={event=>setDraft({...draft,date:event.target.value})}/></label>
      <label>{text.time}<input {...attrs("time")} type="time" value={draft.time} onChange={event=>setDraft({...draft,time:event.target.value})}/></label>
      {validDate&&<>
        <label>{locale==="ar"?"القاعة":"Raum"}<NativeScopeSelect {...attrs("roomId")} value={draft.roomId} onChange={event=>{
          const roomId=event.target.value;if(examRoomAllowed(roomId,original,rooms.value?.data,roomCurrent))setDraft({...draft,roomId});
        }}>
          <option value="">{roomLabel(locale)}</option>
          {draft.roomId&&!rooms.value?.data?.some(room=>room.id===draft.roomId)&&<option value={draft.roomId}>{draft.roomId===item.roomId&&item.room?roomLabel(locale,item.room):labels.choose}</option>}
          {rooms.value?.data?.map(room=><option key={room.id} value={room.id} disabled={!roomCurrent}>{roomLabel(locale,room)}</option>)}
        </NativeScopeSelect></label>
        {current&&<TimetableRead locale={locale} result={rooms} showRefresh>{()=>null}</TimetableRead>}
      </>}
    </>}
    {!current&&<p role="status">{labels.readOnly}</p>}
    {error&&<p role="alert" ref={status} tabIndex={-1} id={errorId}>{error}</p>}
    <NativeActionGroup className="header-actions">
      <NativeButton type="submit" variant="primary" busy={busy} busyLabel={labels.pending} disabled={!current||!validRoom}>
        {scheduleReviewSnapshot?text.confirmSchedule:text.reviewSchedule}</NativeButton>
      {scheduleReviewSnapshot&&<NativeButton disabled={busy} onClick={()=>setReview(undefined)}>{text.edit}</NativeButton>}
      <NativeButton disabled={busy} onClick={event=>requestExit(cancel,event.currentTarget)}>{text.cancel}</NativeButton>
    </NativeActionGroup>
    {dialog}
  </form>;
}
