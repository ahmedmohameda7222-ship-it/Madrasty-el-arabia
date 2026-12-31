"use client";
import {LessonWrapUp} from "./LessonWrapUp";

import { NativeActionGroup,NativeButton,NativeScopeSelect } from "../../ui/NativeControls";
import { useAcademicBack } from "../../ui/Shell";
import { ActiveTask } from "../../ui/ScreenMode";
import { useCallback,useEffect,useId,useLayoutEffect,useRef,useState,type FormEvent,type RefObject } from "react";
import {
  activityCreate,activityEntry,activityHistoryRow,activityMarkInput,activityMarkReceipt,activityRosterRow,
  childSummarySchema,curriculumLesson,curriculumOffering,curriculumSubject,lessonReceipt,schoolDateSchema,
  teachingAssignmentChoice,teachingEntry,teachingLogChange,teachingLogCreate,
  type ActivityEntry,type ActivityRosterRow,type CurriculumOffering,type Locale,type TeachingEntry,type HomeTeachingContext,
} from "@madrasty/contracts";
import { useSchoolCommand } from "@/api/commands";
import { ApiResponseError,requestApi } from "@/api/client";
import { NativeOverlay } from "@/ui/NativeOverlays";
import { guardHistoryExit } from "@/ui/history-exit";
import { dictionary } from "@/i18n";
import { useAccountScope, useGuardianSelection } from "@/ui/AccountScope";
import { useSearchParams } from "next/navigation";
import { z } from "zod";
import { guardianSelectionLocation } from "@/features/school/guardian-selection";
import { AsyncSurface } from "@/ui/AsyncSurface";
import { TimetableRead,timetableError,useTimetableRead } from "@/features/school/timetable/shared";
import { AcademicPageItems, AcademicOfferingScope,offeringText,scoreInput,useAcademicPage,guardianAcademicDate,groupAcademicRows } from "./shared";
import { GuardianChildMenu } from "@/features/school/GuardianChildMenu";
import { Icon } from "@/ui/Icon";
import Link from "next/link";
import { ConfirmedAt } from "@/ui/RecordValues";

const copy={
  ar:{title:"الشرح والأنشطة",teaching:"سجل الشرح",activity:"الأنشطة والتقييم",child:"الطفل",context:"المادة والفصل والسنة",
    newLog:"تسجيل شرح",addActivity:"إضافة نشاط",date:"التاريخ الفعلي",notes:"محتوى الشرح الفعلي",teacher:"تكليف المدرس",
    plan:"خطة الدرس",planDate:"التاريخ المخطّط",planned:"الخطة الحالية",published:"النسخة المنشورة",none:"بدون درس مرتبط",
    edit:"تعديل",save:"حفظ",cancel:"إلغاء",back:"عودة",name:"اسم النشاط",maximum:"الدرجة القصوى",score:"الدرجة",
    pending:"الدرجة غير مسجلة",correction:"سبب تصحيح الدرجة المعروضة للأسرة",history:"التصحيحات السابقة",
    more:"عرض المزيد",unchanged:"لم تتغيّر الدرجة.",saved:"حُفظت التغييرات.",token:"اختر التكليف المناسب",refresh:"تحديث",classRoster:"كشف درجات النشاط"},
  de:{title:"Unterricht und Aktivitäten",teaching:"Unterrichtsdokumentation",activity:"Bewertete Aktivitäten",child:"Kind",context:"Fach, Klasse und Schuljahr",
    newLog:"Unterricht dokumentieren",addActivity:"Aktivität anlegen",date:"Tatsächliches Datum",notes:"Tatsächlich unterrichteter Inhalt",teacher:"Lehrauftrag",
    plan:"Unterrichtsplan",planDate:"Geplanter Termin",planned:"Aktueller Plan",published:"Veröffentlichte Fassung",none:"Ohne zugeordnete Stunde",
    edit:"Bearbeiten",save:"Speichern",cancel:"Abbrechen",back:"Zurück",name:"Name der Aktivität",maximum:"Höchstpunktzahl",score:"Punkte",
    pending:"Noch keine Punktzahl erfasst",correction:"Begründung zur Korrektur der veröffentlichten Punktzahl",history:"Bisherige Korrekturen",
    more:"Weitere anzeigen",unchanged:"Die Punktzahl wurde nicht geändert.",saved:"Änderungen gespeichert.",token:"Lehrauftrag auswählen",refresh:"Aktualisieren",classRoster:"Punkteliste der Klasse"},
} as const;
// Only offer the legitimate compound boundary. The localized visible
// spelling and accessible names remain the approved string.
function TeachingLabel({locale}:{locale:Locale}) {
  return locale==="de" ? <>Unterrichts<wbr/>dokumentation</> : copy[locale].teaching;
}

const children=childSummarySchema.array(),offeringOptions=curriculumOffering.array(),subjectOptions=curriculumSubject.array();
const logs=teachingEntry.array(),activities=activityEntry.array(),roster=activityRosterRow.array();
const assignments=teachingAssignmentChoice.array(),lessonOptions=curriculumLesson.array(),corrections=activityHistoryRow.array();

type LogEditorGate={dirty:boolean;pending:boolean;requestExit:(action:()=>void,trigger?:HTMLElement|null)=>void};
function teachingScope(items:readonly CurriculumOffering[],requested:string){
  const eligible=items.filter(item=>item.canLog);
  return requested?eligible.find(item=>item.id===requested):eligible[0];
}
function teachingRows(items:readonly TeachingEntry[],offering:string){
  return items.some(item=>item.offeringId!==offering)||new Set(items.map(item=>item.id)).size!==items.length?undefined:items;
}
function teachingAssignment(items:ReadonlyArray<ReturnType<typeof teachingAssignmentChoice.parse>>,requested:string){
  if(requested&&!items.some(item=>item.id===requested))return;
  return requested|| (items.length===1?items[0]?.id:undefined);
}
function teachingReceipt(receipt:ReturnType<typeof lessonReceipt.parse>,item?:TeachingEntry){
  if(item&&(receipt.id!==item.id||receipt.revision<=item.revision))throw new ApiResponseError(422,"unavailable","error.unavailable");
  return receipt;
}

type ActivityChildren=ReturnType<typeof children.parse>;
function resolveActivityChild(items:ActivityChildren,requested?:string){
  return requested?items.find(item=>item.id===requested):items[0];
}
function activityLogOffering(items:readonly CurriculumOffering[],requested:string){
  return requested?items.find(item=>item.id===requested&&item.canGrade):items.find(item=>item.canGrade);
}
function activityRowScope(rows:readonly ActivityEntry[],offering?:string){
  if(offering&&rows.some(row=>row.offeringId!==offering))return undefined;
  return [...new Map(rows.map(row=>[row.id,row])).values()];
}
function activityCreationReceipt(value:ActivityEntry,input:ReturnType<typeof activityCreate.parse>){
  return value.offeringId===input.offeringId&&value.date===input.date&&value.title===input.title&&value.maxScore===input.maxScore;
}

export function TeachingActivity({locale,initialChild,initialActivity,initialContext}:{locale:Locale;initialChild?:string;initialActivity?:string;initialContext?:HomeTeachingContext}){
  const {persona,accountId,sessionId}=useAccountScope(),guardian=persona==="guardian",text=copy[locale];
  const shared=useGuardianSelection();
  const [refresh,setRefresh]=useState(0);
  const logGuard=useRef<LogEditorGate|null>(null);
  const [requested,setRequested]=useState<{route?:string;child:string}>();
  const previous=useRef<{lease:string;child:ActivityChildren[number]}|undefined>(undefined);
  const activityChildLease=JSON.stringify([accountId,sessionId,persona]);
  useEffect(()=>{
    const reload=()=>{if(!logGuard.current?.dirty&&!logGuard.current?.pending)setRefresh((n)=>n+1);};
    window.addEventListener("focus",reload);window.addEventListener("online",reload);
    return ()=>{window.removeEventListener("focus",reload);window.removeEventListener("online",reload);};
  },[]);
  const loadActivityChildren=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<ActivityChildren>>)=>{
    const ids=new Set<string>(),cursors=new Set<string>(),values:ActivityChildren=[];
    let next:`/${string}`|undefined=path;
    while(next){
      const {data,meta}=await read(next);
      for(const child of data){
        if(ids.has(child.id))throw new ApiResponseError(422,"unavailable","error.unavailable");
        ids.add(child.id);values.push(child);
      }
      const cursor=meta?.nextCursor;
      if(cursor&&cursors.has(cursor))throw new ApiResponseError(422,"unavailable","error.unavailable");
      if(cursor)cursors.add(cursor);
      next=cursor?`/me/children?limit=100&cursor=${encodeURIComponent(cursor)}`:undefined;
    }
    return values;
  },[]);
  const childRead=useTimetableRead(guardian?"/me/children?limit=100":null,children,refresh,loadActivityChildren);
  const childOptionsReady=guardian&&shared.ready&&!!childRead.value?.data&&!childRead.value.error&&!childRead.pending
    &&childRead.value.readRevision===refresh;
  const chosen=requested&&requested.route===initialChild?requested.child:initialChild??shared.childId;
  const error=childRead.value?.error;
  const revoked=error instanceof ApiResponseError&&[401,403,404].includes(error.status);
  const linked=childOptionsReady?resolveActivityChild(childRead.value?.data??[],chosen)
    :!revoked&&previous.current?.lease===activityChildLease&&previous.current?.child.id===chosen?previous.current?.child:undefined;
  useLayoutEffect(()=>{
    if(!childOptionsReady)return;
    previous.current=linked?{lease:activityChildLease,child:linked}:undefined;
    if(linked&&shared.childId!==linked.id)shared.rememberChild(linked.id);
  },[childOptionsReady,linked?.id,activityChildLease,shared.childId,shared.rememberChild]);
  function chooseChild(id:string){
    if(!childOptionsReady||id===linked?.id||!childRead.value?.data?.some(child=>child.id===id))return;
    setRequested({route:initialChild,child:id});shared.rememberChild(id);
    const url=window.location.pathname+window.location.search+window.location.hash;
    const next=guardianSelectionLocation(url,id);
    if(next&&next!==url)window.history.replaceState(null,"",next);
  }
  return <>
    <h1>{guardian?text.activity:text.title}</h1>
    {guardian?<><TimetableRead locale={locale} result={childRead} showRefresh shape="roster">{(options)=>options.length?
      <div className="guardian-inline-scope"><GuardianChildMenu locale={locale} choices={options} selected={linked} enabled={childOptionsReady} onSelect={chooseChild}/></div>
      :!chosen?<AsyncSurface locale={locale} state={{kind:"empty"}}/>:null}</TimetableRead>
      {childOptionsReady&&chosen&&!linked&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
      {linked&&<ActivitiesPanel key={linked.id} locale={locale} refresh={childRead.value?.readRevision??0} child={linked.id} scopeReady={childOptionsReady}
        logGuard={logGuard} initial={!requested&&(!initialChild||initialChild===linked.id)?initialActivity:undefined}/>}
    </>:<StaffWork key={JSON.stringify([accountId,sessionId,persona,initialContext])} polished={persona==="teacher"} locale={locale} refresh={refresh} initialActivity={initialActivity} initialContext={persona==="teacher"?initialContext:undefined} logGuard={logGuard}/>}
  </>;
}

function StaffWork({locale,refresh,initialActivity,initialContext,polished,logGuard}:{
  locale:Locale;refresh:number;initialActivity?:string;initialContext?:HomeTeachingContext;polished:boolean;logGuard:RefObject<LogEditorGate|null>;
}){
  const text=copy[locale];
  const options=useTimetableRead("/academics/offerings",offeringOptions,refresh);
  const subjects=useTimetableRead("/academics/subjects?limit=100",subjectOptions,refresh);
  const [type,setType]=useState<"teaching"|"activity">(initialActivity?"activity":"teaching");
  const [offering,setOffering]=useState("");
  const [logOffering,setLogOffering]=useState(initialContext?.offeringId??"");
  const [context,setContext]=useState(initialContext);
  const [contextConfirmed,setContextConfirmed]=useState(false);
  const [summaryRevision,setSummaryRevision]=useState(0);
  const source=options.value?.data??[];
  const usable=source.filter(item=>type==="teaching"?item.canLog:item.canGrade);
  const baseScopeReady=!!options.value?.data&&!options.value?.error&&!options.pending&&options.value.readRevision===refresh;
  const candidate=teachingScope(source,logOffering);
  const contextOffering=!!context&&!!candidate&&candidate.id===context.offeringId&&candidate.classId===context.classId&&context.date>=candidate.yearStart&&context.date<candidate.yearEnd;
  const contextual=type==="teaching"&&!!context;
  const datedRead=useTimetableRead(contextual&&contextOffering&&baseScopeReady?`/academics/teaching-log/assignments?offeringId=${context!.offeringId}&date=${context!.date}`:null,assignments,refresh);
  const datedCurrent=!!datedRead.value?.data&&!datedRead.value.error&&!datedRead.pending&&datedRead.value.readRevision===refresh;
  const contextCurrent=contextual&&contextOffering&&baseScopeReady&&datedCurrent&&datedRead.value!.data!.filter(row=>row.id===context!.assignmentId).length===1;
  const contextDenied=contextual&&(baseScopeReady&&!contextOffering||datedCurrent&&!contextCurrent||datedRead.value?.error instanceof ApiResponseError&&[401,403,404].includes(datedRead.value.error.status));
  useLayoutEffect(()=>{if(contextCurrent)setContextConfirmed(true);else if(contextDenied)setContextConfirmed(false);},[contextCurrent,contextDenied]);
  const scopeReady=baseScopeReady&&(!contextual||!!contextCurrent);
  const currentTeachingOffering=contextual?contextOffering&&!contextDenied&&(contextCurrent||contextConfirmed)?candidate:undefined:candidate;
  const currentActivityScope=activityLogOffering(source,offering);
  const selected=type==="teaching"?currentTeachingOffering:currentActivityScope;
  useLayoutEffect(()=>{
    if(type==="teaching"&&scopeReady&&!logOffering&&currentTeachingOffering)setLogOffering(currentTeachingOffering.id);
  },[type,scopeReady,logOffering,currentTeachingOffering]);
  useLayoutEffect(()=>{
    if(type==="activity"&&scopeReady&&!offering&&currentActivityScope&&!initialActivity)setOffering(currentActivityScope.id);
  },[type,scopeReady,offering,currentActivityScope,initialActivity]);
  function change(action:()=>void,origin:HTMLElement){
    const guard=logGuard.current;
    if(guard)guard.requestExit(action,origin);else action();
  }
  function enter(kind:"teaching"|"activity",origin:HTMLElement){
    if(kind===type)return;
    change(()=>{
      if(kind==="activity"&&!offering&&currentTeachingOffering?.canGrade)setOffering(currentTeachingOffering.id);
      setType(kind);
    },origin);
  }
  function beginLessonActivity(origin:HTMLElement){
    if(type!=="teaching"||!scopeReady||!selected?.canGrade)return;
    const exactOffering=selected.id;
    change(()=>{setOffering(exactOffering);setType("activity");},origin);
  }
  const subjectName=(option:CurriculumOffering)=>{
    const subject=subjects.value?.data?.find(item=>item.id===option.subjectId);
    return locale==="ar"?option.subjectNameAr??subject?.nameAr??"":option.subjectNameDe??subject?.nameDe??"";
  };
  return <>
    <div className={polished?"header-actions teacher-academic-switch":"header-actions"} role="group" aria-label={text.title}>
      <NativeButton aria-label={polished?text.teaching:undefined} aria-pressed={type==="teaching"} onClick={event=>enter("teaching",event.currentTarget)}>
        {polished?<span className="teacher-teaching-label"><TeachingLabel locale={locale}/></span>:text.teaching}
      </NativeButton>
      <NativeButton aria-pressed={type==="activity"} onClick={event=>enter("activity",event.currentTarget)}>{text.activity}</NativeButton>
    </div>
    <TimetableRead result={options} locale={locale} shape="roster" showRefresh>{()=>usable.length?<label className={polished?"auth-card academic-course-scope":"auth-card"}>{text.context}
      <NativeScopeSelect value={selected?.id??""} disabled={!baseScopeReady} onChange={event=>{
        const id=event.target.value;
        if(type==="teaching"){
          if(baseScopeReady&&usable.some(item=>item.id===id))change(()=>{setContext(undefined);setContextConfirmed(false);setLogOffering(id);},event.currentTarget);
        }else if(scopeReady&&usable.some(item=>item.id===id))change(()=>setOffering(id),event.currentTarget);
      }}>
        {!selected&&<option value="">{text.token}</option>}
        {usable.map(option=><option key={option.id} value={option.id}>{[subjectName(option),offeringText(option,locale)].filter(Boolean).join(" · ")}</option>)}
      </NativeScopeSelect>
      {polished&&selected&&<AcademicOfferingScope offering={selected} locale={locale} subject={subjectName(selected)}/>}
    </label>:<AsyncSurface locale={locale} state={{kind:"empty"}}/>}</TimetableRead>
    {contextual&&contextDenied&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
    {contextual&&!contextDenied&&!contextCurrent&&<TimetableRead result={datedRead} locale={locale} shape="detail" showRefresh>{()=>null}</TimetableRead>}
    {!contextual&&type==="teaching"&&scopeReady&&logOffering&&!currentTeachingOffering&&usable.length>0&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
    {type==="teaching"&&scopeReady&&selected&&<section className="auth-card auth-form">
      <LessonWrapUp key={selected.id+":"+(context?.date??"")} locale={locale} offering={selected} initialDate={contextCurrent?context?.date:undefined} scopeReady={scopeReady} revision={refresh+summaryRevision} blocked={!!logGuard.current?.pending||!!logGuard.current?.dirty}/>
      {selected.canGrade&&<NativeButton onClick={event=>beginLessonActivity(event.currentTarget)}>{locale==="ar"?"أنشطة نفس الفصل والمادة":"Aktivitäten für diese Klasse und dieses Fach"}</NativeButton>}
    </section>}
    {type==="teaching"&&selected&&<TeachingPanel key={selected.id} locale={locale} offering={selected.id}
      scopeReady={scopeReady} refresh={options.value?.readRevision??0} logGuard={logGuard} canPlan={selected.canPlan} initialContext={context} onConfirmed={()=>setSummaryRevision(n=>n+1)}/>}
    {type==="activity"&&scopeReady&&offering&&!currentActivityScope&&usable.length>0&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
    {type==="activity"&&(selected||initialActivity&&!offering)&&<ActivitiesPanel key={selected?.id??"detail"} locale={locale} offering={selected?.id}
      refresh={options.value?.readRevision??0} initial={!offering?initialActivity:undefined} scopeReady={scopeReady} logGuard={logGuard}/>}
  </>;
}

function TeachingPanel({locale,offering,refresh,scopeReady,logGuard,canPlan,initialContext,onConfirmed}:{
  locale:Locale;offering:string;refresh:number;scopeReady:boolean;logGuard:RefObject<LogEditorGate|null>;canPlan:boolean;initialContext?:HomeTeachingContext;onConfirmed?:()=>void;
}){
  const text=copy[locale],teacher=useAccountScope().persona==="teacher";
  const [changed,setChanged]=useState(0),[confirmed,setConfirmed]=useState(false);
  const [editing,setEditing]=useState<TeachingEntry|"new">();
  const openFrom=useRef<string|undefined>(undefined),heading=useRef<HTMLHeadingElement>(null);
  const readVersion=refresh+changed;
  const list=useAcademicPage(`/academics/teaching-log?offeringId=${offering}&limit=25`,logs,readVersion,true,true);
  const raw=list.visible?.items,listed=raw&&teachingRows(raw,offering);
  const accessLost=!!raw&&!listed;
  const current=scopeReady&&!accessLost&&!!listed&&list.visible?.refresh===readVersion&&list.notice===undefined&&!list.visible.error&&!list.busy;
  const activeLog=editing&&editing!=="new"?listed?.find(record=>record.id===editing.id):undefined;
  const sourceCurrent=current&&(editing==="new"||!!activeLog&&activeLog.canEdit&&editing!==undefined&&editing.revision===activeLog.revision);
  function start(next:TeachingEntry|"new",trigger:HTMLElement){
    if(!current||editing)return;
    openFrom.current=trigger.id;setEditing(next);setConfirmed(false);
  }
  function finish(saved:boolean){
    const target=openFrom.current;
    setEditing(undefined);openFrom.current=undefined;
    if(saved){setChanged(value=>value+1);setConfirmed(true);onConfirmed?.();}
    requestAnimationFrame(()=>{
      const control=target&&document.getElementById(target);
      (control instanceof HTMLButtonElement&&control.isConnected&&!control.disabled?control:heading.current)?.focus({preventScroll:true});
    });
  }
  return <section className={teacher?"auth-card auth-form teacher-academic-panel teacher-academic-work":"auth-card auth-form"} data-teaching-log>
    <h2 ref={heading} tabIndex={-1} aria-label={teacher?text.teaching:undefined}>{teacher?<span className="teacher-teaching-label"><TeachingLabel locale={locale}/></span>:text.teaching}</h2>
    {!editing&&<NativeButton id="log-opener-new" variant={teacher?"primary":"secondary"} className={teacher?"teacher-academic-create":undefined}
      disabled={!current} onClick={event=>start("new",event.currentTarget)}>{text.newLog}</NativeButton>}
    {!editing&&current&&canPlan&&teacher&&<Link className="plain-button native-button" href={`/${locale}/school/more/homework?offering=${offering}&create=1`}>
      {locale==="ar"?"إضافة واجب":"Hausaufgabe anlegen"}</Link>}
    <p role="status" className={confirmed?"notice":"screen-reader-only"}>{confirmed?text.saved:""}</p>
    {editing&&<TeachingForm key={editing==="new"?"new":editing.id} locale={locale} offering={offering}
      sourceCurrent={sourceCurrent} readVersion={readVersion} logGuard={logGuard} initialContext={editing==="new"?initialContext:undefined} item={editing==="new"?undefined:editing}
      cancel={()=>finish(false)} saved={()=>finish(true)} refresh={()=>setChanged(n=>n+1)}/>}
    {!editing&&(accessLost?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:
      <AcademicPageItems locale={locale} page={list}>{()=> <ul className="group-list">{listed?.map(entry=><li key={entry.id} className="timetable-day">
        <strong>{text.date} · <bdi>{guardianAcademicDate(locale,entry.actualDate)}</bdi></strong>
        {entry.recordedByName&&<p><bdi>{entry.recordedByName}</bdi></p>}
        {(entry.planTitleAr||entry.planTitleDe)&&<p>{text.plan} · <bdi>{locale==="ar"?(entry.planTitleAr||entry.planTitleDe):(entry.planTitleDe||entry.planTitleAr)}</bdi></p>}
        {entry.plannedDate&&<p>{text.planDate} · <bdi>{guardianAcademicDate(locale,entry.plannedDate)}</bdi></p>}
        <p dir="auto" className="teaching-log-notes">{entry.deliveredNotes}</p>
        {entry.canEdit&&<NativeButton id={`log-opener-${entry.id}`} disabled={!current}
          onClick={event=>start(entry,event.currentTarget)}>{text.edit}</NativeButton>}
      </li>)}</ul>}</AcademicPageItems>)}
  </section>;
}

function TeachingForm({locale,offering,item,cancel,saved,refresh,sourceCurrent,readVersion,logGuard,initialContext}:{
  locale:Locale;offering:string;item?:TeachingEntry;initialContext?:HomeTeachingContext;cancel:()=>void;saved:()=>void;refresh:()=>void;
  sourceCurrent:boolean;readVersion:number;logGuard:RefObject<LogEditorGate|null>;
}){
  const text=copy[locale],{persona}=useAccountScope(),command=useSchoolCommand(persona);
  const initialDate=item?.actualDate??(initialContext?.offeringId===offering?initialContext.date:"");
  const initialTeacher=item?.assignmentId??(initialContext?.offeringId===offering?initialContext.assignmentId:"");
  const [date,setDate]=useState(initialDate),[teacher,setTeacher]=useState(initialTeacher);
  const [notes,setNotes]=useState(item?.deliveredNotes??""),[lesson,setLesson]=useState(item?.lessonId??"");
  const [version,setVersion]=useState(item?.lessonVersionId??"");
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [asking,setAsking]=useState<{action:()=>void}>();
  const exitTrigger=useRef<HTMLElement|null>(null),inFlight=useRef(false),exiting=useRef(false),dateFocus=useRef<HTMLInputElement>(null);
  const detachGuard=useRef<(() => void)|null>(null);
  const guardTitle=useId();
  const validDate=schoolDateSchema.safeParse(date).success;
  const dirty=date!==initialDate||teacher!==initialTeacher||notes!==(item?.deliveredNotes??"")
    ||lesson!==(item?.lessonId??"")||version!==(item?.lessonVersionId??"");
  const assignmentPath=validDate&&sourceCurrent?`/academics/teaching-log/assignments?offeringId=${offering}&date=${date}` as const:null;
  const choices=useTimetableRead(assignmentPath,assignments,readVersion);
  const assignmentReady=validDate&&!!choices.value?.data&&!choices.value.error&&!choices.pending&&choices.value.readRevision===readVersion;
  const assignmentId=assignmentReady?teachingAssignment(choices.value?.data??[],teacher):undefined;
  const planPage=useAcademicPage(sourceCurrent?`/academics/lessons?offeringId=${offering}&limit=30`:null,lessonOptions,readVersion,true,true);
  const plans=planPage.visible?.items?.filter(candidate=>candidate.offeringId===offering)??[];
  const currentPlan=plans.find(plan=>plan.id===lesson);
  const validatePlan=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<ReturnType<typeof curriculumLesson.parse>>>)=>{
    const {data:lesson}=await read(path);
    if(lesson.offeringId!==offering||lesson.id!==path.split("/").at(-1))throw new ApiResponseError(404,"not_found","error.notFound");
    return lesson;
  },[offering]);
  const planRead=useTimetableRead(sourceCurrent&&lesson&&!currentPlan?`/academics/lessons/${lesson}`:null,curriculumLesson,readVersion,validatePlan);
  const picked=currentPlan??planRead.value?.data;
  const planReady=!lesson||!!picked&&(currentPlan
    ?planPage.visible?.refresh===readVersion&&planPage.notice===undefined&&!planPage.busy&&!planPage.visible?.error
    :planRead.value?.readRevision===readVersion&&!planRead.pending&&!planRead.value?.error);
  const currentPlanVersion=picked?.publicationId;
  const originalPlanTitle=locale==="ar"?item?.planTitleAr||item?.planTitleDe:item?.planTitleDe||item?.planTitleAr;
  const canUseVersion=!version||!!lesson&&(version===currentPlanVersion||item?.lessonId===lesson&&item.lessonVersionId===version);
  const submitting=sourceCurrent&&!!assignmentId&&planReady&&canUseVersion&&!!notes.trim()&&(dirty||!item);
  const live=useRef({sourceCurrent,submitting,assignmentId});
  live.current={sourceCurrent,submitting,assignmentId};
  useLayoutEffect(()=>{dateFocus.current?.focus({preventScroll:true});},[]);
  const requestExit=useCallback((action:()=>void,trigger?:HTMLElement|null)=>{
    if(inFlight.current){setError(locale==="ar"?"لا يزال الحفظ جاريًا.":"Speichern läuft noch.");return;}
    if(!dirty){action();return;}
    exitTrigger.current=trigger??(document.activeElement instanceof HTMLElement?document.activeElement:null);
    setAsking({action});
  },[dirty,locale]);
  useLayoutEffect(()=>{
    const gate:LogEditorGate={dirty,pending:busy,requestExit};
    logGuard.current=gate;
    return()=>{if(logGuard.current===gate)logGuard.current=null;};
  },[dirty,busy,requestExit,logGuard]);
  useEffect(()=>{
    if(!dirty&&!busy)return;
    const unload=(event:BeforeUnloadEvent)=>{if(!exiting.current){event.preventDefault();event.returnValue="";}};
    const close=guardHistoryExit((window as Window&{navigation?:EventTarget}).navigation,()=>{
      if(!exiting.current)requestExit(()=>window.history.back());
    });
    detachGuard.current=close;
    const click=(event:MouseEvent)=>{
      if(exiting.current||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;
      const link=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!link||link.target==="_blank"||link.hasAttribute("download")||link.getAttribute("href")?.startsWith("#"))return;
      event.preventDefault();event.stopPropagation();
      requestExit(()=>link.isConnected?link.click():window.location.assign(link.href),link);
    };
    window.addEventListener("beforeunload",unload);document.addEventListener("click",click,true);
    return()=>{close();if(detachGuard.current===close)detachGuard.current=null;window.removeEventListener("beforeunload",unload);document.removeEventListener("click",click,true);};
  },[dirty,busy,requestExit]);
  async function submit(event:FormEvent){
    event.preventDefault();
    if(inFlight.current||!live.current.sourceCurrent||!live.current.submitting||!live.current.assignmentId)return;
    const body={assignmentId:live.current.assignmentId,lessonId:lesson||null,lessonVersionId:version||null,actualDate:date,deliveredNotes:notes};
    const input=item?teachingLogChange.safeParse({...body,revision:item.revision}):teachingLogCreate.safeParse({...body,offeringId:offering});
    if(!input.success){setError(dictionary(locale)["error.validation"]);return;}
    inFlight.current=true;if(logGuard.current)logGuard.current.pending=true;setBusy(true);setError("");
    try{
      const receipt=await command(item?`/academics/teaching-log/${item.id}`:"/academics/teaching-log",item?"PATCH":"POST",input.data,lessonReceipt);
      teachingReceipt(receipt,item);saved();
    }catch(problem){
      setError(timetableError(locale,problem));
      if(problem instanceof ApiResponseError&&[401,403,404,409].includes(problem.status))refresh();
    }finally{inFlight.current=false;setBusy(false);}
  }
  const planProblem=planRead.value?.error??planPage.visible?.error??planPage.notice;
  const planRetry=planRead.value?.error!==undefined?planRead.retry:planPage.retry;
  const unavailable=sourceCurrent&&!!lesson&&!planReady&&!planProblem;
  return <form className="auth-form teaching-log-form" onSubmit={submit}>
    <ActiveTask/>
    <h3>{item?text.edit:text.newLog}</h3>
    <label>{text.date}<input ref={dateFocus} type="date" required disabled={busy} value={date}
      onChange={event=>{setDate(event.target.value);setTeacher("");}}/></label>
    {validDate&&<TimetableRead locale={locale} result={choices} showRefresh>{items=>items.length?<label>{text.teacher}
      <NativeScopeSelect value={teachingAssignment(items,teacher)??""} disabled={!assignmentReady||busy} required onChange={event=>setTeacher(event.target.value)}>
        <option value="">{text.token}</option>{items.map(option=><option key={option.id} value={option.id}>{option.teacherName}</option>)}
      </NativeScopeSelect>
    </label>:<AsyncSurface locale={locale} state={{kind:"empty",message:text.token}}/>}</TimetableRead>}
    <label>{text.plan}<NativeScopeSelect value={lesson} disabled={busy} onChange={event=>{setLesson(event.target.value);setVersion("");}}>
      <option value="">{text.none}</option>
      {lesson&&!currentPlan&&<option value={lesson}>{picked?(locale==="ar"?picked.titleAr||picked.titleDe:picked.titleDe||picked.titleAr):originalPlanTitle||text.plan}</option>}
      {plans.map(plan=><option value={plan.id} key={plan.id}>{locale==="ar"?(plan.titleAr||plan.titleDe):(plan.titleDe||plan.titleAr)}</option>)}
    </NativeScopeSelect></label>
    {planPage.visible?.cursor&&<NativeButton type="button" disabled={busy} busy={planPage.busy} busyLabel={dictionary(locale).loading} onClick={()=>void planPage.more()}>{text.more}</NativeButton>}
    {planProblem!==undefined&&<AsyncSurface locale={locale} state={planProblem instanceof ApiResponseError&&[401,403,404].includes(planProblem.status)
      ?{kind:"forbidden"}:{kind:"error",message:timetableError(locale,planProblem),retry:planRetry}}/>}
    {unavailable&&<p role="status">{dictionary(locale).loading}</p>}
    {(currentPlanVersion||version)&&<label>{text.plan}<NativeScopeSelect value={version} disabled={busy||!planReady} onChange={event=>setVersion(event.target.value)}>
      <option value="">{text.planned}</option>
      {version&&version!==currentPlanVersion&&<option value={version}>{text.published}</option>}
      {currentPlanVersion&&<option value={currentPlanVersion}>{text.published}</option>}
    </NativeScopeSelect></label>}
    <label>{text.notes}<textarea required disabled={busy} maxLength={12000} rows={5} dir="auto" value={notes} onChange={event=>setNotes(event.target.value)}/></label>
    {!sourceCurrent&&<p role="status">{locale==="ar"?"راجع السجل الحالي قبل الحفظ.":"Prüfen Sie vor dem Speichern den aktuellen Eintrag."}</p>}
    {error&&<p role="alert">{error}</p>}
    <NativeActionGroup>
      <NativeButton type="submit" variant="primary" busy={busy} busyLabel={dictionary(locale).pending} disabled={!submitting}>{text.save}</NativeButton>
      <NativeButton disabled={busy} onClick={event=>requestExit(cancel,event.currentTarget)}>{text.cancel}</NativeButton>
    </NativeActionGroup>
    <NativeOverlay open={!!asking} trigger={exitTrigger} restoreFallback role="alertdialog" aria-labelledby={guardTitle} onDismiss={()=>setAsking(undefined)}>
      <h3 id={guardTitle}>{locale==="ar"?"هل تريد تجاهل التغييرات غير المحفوظة؟":"Ungespeicherte Änderungen verwerfen?"}</h3>
      <NativeActionGroup>
        <NativeButton autoFocus onClick={()=>setAsking(undefined)}>{locale==="ar"?"متابعة التعديل":"Weiter bearbeiten"}</NativeButton>
        <NativeButton variant="destructive" onClick={()=>{const action=asking?.action;exiting.current=true;detachGuard.current?.();setAsking(undefined);action?.();}}>
          {locale==="ar"?"تجاهل التغييرات":"Änderungen verwerfen"}
        </NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
  </form>;
}

function activityDetailScope(value:ActivityEntry,id?:string,offering?:string){
  return value.id===id&&(!offering||value.offeringId===offering);
}

function ActivitiesPanel({locale,offering,child,refresh,initial,scopeReady,logGuard}:{
  locale:Locale;offering?:string;child?:string;refresh:number;initial?:string;scopeReady:boolean;
  logGuard:RefObject<LogEditorGate|null>;
}){
  const text=copy[locale],teacher=useAccountScope().persona==="teacher";
  const routeParams=useSearchParams();
  const [id,setId]=useState(initial),[creating,setCreating]=useState(false),[updated,setUpdated]=useState(0);
  const backInShell=useAcademicBack("activity",!!id,goBack);
  const activityOrigin=useRef<{id:string;opener:string;offset:number;keyboard:boolean}|null>(null);
  const browseHeading=useRef<HTMLElement>(null),detailHeading=useRef<HTMLHeadingElement>(null);
  const detailFocus=useRef<string|undefined>(undefined);
  const canBrowse=!!child||!!offering;
  const scopeKey=child?`child:${child}`:`offering:${offering??""}`;
  const listing=(child?`&childId=${encodeURIComponent(child)}`:offering?`&offeringId=${encodeURIComponent(offering)}`:"");
  const listPath=canBrowse?`/academics/activities?limit=30${listing}` as const:null;
  const version=refresh+updated;
  const page=useAcademicPage(listPath,activities,version,true,true);
  const data=page.visible?.items;
  const listed=data&&activityRowScope(data,child?undefined:offering);
  const listScopeReady=scopeReady&&canBrowse&&!!listed;
  const currentList=listScopeReady&&page.visible?.refresh===version&&page.notice===undefined&&!page.visible.error&&!page.busy;
  const fromScope=!!id&&(activityOrigin.current?.id===id
    ||typeof window!=="undefined"&&window.history.state?.assessedActivityScope===scopeKey);
  const scopedOffering=offering&&fromScope?offering:undefined;
  const loadActivity=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<ActivityEntry>>)=>{
    const {data}=await read(path);
    if(!activityDetailScope(data,id,scopedOffering))throw new ApiResponseError(404,"not_found","error.notFound");
    return data;
  },[id,scopedOffering]);
  const selected=useTimetableRead(id?`/academics/activities/${id}${child?`?childId=${child}`:""}`:null,activityEntry,version,loadActivity,false,!scopeReady);
  const routeActivity=z.uuid().safeParse(routeParams.get("activity")).data;
  useEffect(()=>{
    if(!routeActivity){setId(undefined);return;}
    if(routeActivity===initial||activityOrigin.current?.id===routeActivity||window.history.state?.assessedActivityScope===scopeKey)setId(routeActivity);
  },[routeActivity,initial,scopeKey]);
  function setActivityLocation(value?:string,push=false){
    const url=new URL(window.location.href);
    if(value)url.searchParams.set("activity",value);else url.searchParams.delete("activity");
    // Pass only app metadata; Next copies its own state and updates search params.
    const next={assessedActivityScope:value?scopeKey:undefined};
    if(push)window.history.pushState(next,"",url);
    else window.history.replaceState(next,"",url);
    setId(value);
  }
  function returnFromDetail(){
    if(activityOrigin.current?.id===id&&window.history.state?.assessedActivityScope===scopeKey){
      window.history.back();return;
    }
    setActivityLocation();
  }
  function goBack(origin:HTMLElement){
    const guard=logGuard.current;
    if(guard)guard.requestExit(returnFromDetail,origin);
    else returnFromDetail();
  }
  function restoreActivityAnchor(){
    const old=activityOrigin.current;
    if(!old)return;
    const host=document.getElementById("school-content");
    if(host)host.scrollTop=old.offset;
    if(old.keyboard){
      const opener=document.getElementById(old.opener);
      (opener instanceof HTMLButtonElement&&!opener.disabled?opener:browseHeading.current)?.focus({preventScroll:true});
    }
    activityOrigin.current=null;
  }
  useLayoutEffect(()=>{if(!id&&!creating&&currentList)restoreActivityAnchor();},[id,creating,currentList]);
  function openActivity(key:string,opener:string,keyboard:boolean){
    activityOrigin.current={id:key,opener,keyboard,offset:document.getElementById("school-content")?.scrollTop??0};
    setActivityLocation(key,true);
  }
  const detailCurrent=scopeReady&&selected.value?.data?.id===id&&selected.value?.readRevision===version
    &&!selected.pending&&!selected.value?.error;
  useLayoutEffect(()=>{
    if(!id){detailFocus.current=undefined;return;}
    if(detailCurrent&&detailFocus.current!==id){detailHeading.current?.focus({preventScroll:true});detailFocus.current=id;}
  },[id,detailCurrent]);
  const detailOffline=!selected.value?.data&&!!selected.value?.error&&typeof navigator!=="undefined"&&!navigator.onLine
    &&!(selected.value.error instanceof ApiResponseError);
  if(id)return <section data-assessed-detail className={teacher?"auth-card auth-form teacher-academic-panel teacher-academic-work":child?"auth-card auth-form guardian-academic-detail":"auth-card auth-form"}>
    {!backInShell&&<NativeButton onClick={event=>goBack(event.currentTarget)}>{text.back}</NativeButton>}
    {detailOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:selected.retry}}/>:
    <TimetableRead locale={locale} result={selected} shape="detail" showRefresh>{(value)=><>
      <h2 ref={detailHeading} tabIndex={-1} dir="auto">{value.title}</h2>
      <p><bdi>{value.classCode}</bdi> · <bdi>{locale==="ar"?value.subjectNameAr:value.subjectNameDe}</bdi> · <bdi>{guardianAcademicDate(locale,value.date)}</bdi></p>
      {child?<p><bdi className="reference-assessment-score">{scoreLabel(locale,value.score,value.maxScore)}</bdi></p>:
        <ActivityRoster key={value.id} locale={locale} activity={value} refresh={version} detailCurrent={detailCurrent} logGuard={logGuard}
          reverifyDetail={()=>setUpdated(n=>n+1)}/>}
    </>}</TimetableRead>}
  </section>;
  return <section className={teacher?"auth-card auth-form teacher-academic-panel teacher-academic-work":child?"auth-card auth-form guardian-academic-list":"auth-card auth-form"}
      data-assessed-list tabIndex={-1} ref={browseHeading} aria-label={text.activity}>
    {!child&&<h2>{text.activity}</h2>}
    {offering&&!child&&teacher&&!creating&&<NativeButton id="activity-create-opener" variant="primary" className="teacher-academic-create"
      disabled={!currentList} onClick={()=>setCreating(true)}>{text.addActivity}</NativeButton>}
    {offering&&!child&&teacher&&creating&&<NewActivity locale={locale} offering={offering} current={currentList}
      logGuard={logGuard} cancel={()=>{setCreating(false);requestAnimationFrame(()=>document.getElementById("activity-create-opener")?.focus({preventScroll:true}));}}
      saved={key=>{setCreating(false);openActivity(key,"activity-create-opener",true);setUpdated(n=>n+1);}}/>}
    {!creating&&canBrowse&&(data&&!listed?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:
      <AcademicPageItems locale={locale} page={page}>{()=>child?<div className="reference-assessment">{groupAcademicRows(listed??[],item=>item.offeringId).map(([offeringId,group])=>{
        const first=group[0],name=locale==="ar"?first.subjectNameAr:first.subjectNameDe;
        const duplicate=listed?.some(item=>item.offeringId!==offeringId&&(locale==="ar"?item.subjectNameAr:item.subjectNameDe)===name);
        return <section className="reference-assessment-section" key={offeringId}>
          <h2><bdi>{name}</bdi>{duplicate&&<> · <bdi>{first.classCode}</bdi></>}</h2><div className="reference-assessment-group">{group.map(item=>
            <button id={`assessed-row-${item.id}`} type="button" className="reference-assessment-row" key={item.id}
              aria-disabled={!currentList||undefined} onClick={event=>{if(currentList)openActivity(item.id,event.currentTarget.id,event.detail===0);}}>
              <span><bdi>{item.title}</bdi><small><bdi>{guardianAcademicDate(locale,item.date)}</bdi></small></span>
              <bdi className="reference-assessment-score">{scoreLabel(locale,item.score,item.maxScore)}</bdi><Icon name="chevron"/>
            </button>)}</div></section>;
      })}</div>:<ul className="group-list">{listed?.map(item=><li key={item.id}>
        <button id={`assessed-row-${item.id}`} type="button" className="group-row" aria-disabled={!currentList||undefined}
          onClick={event=>{if(currentList)openActivity(item.id,event.currentTarget.id,event.detail===0);}}>
          <bdi>{item.title}</bdi><bdi>{guardianAcademicDate(locale,item.date)}</bdi>
        </button>
      </li>)}</ul>}</AcademicPageItems>)}
  </section>;
}

function scoreLabel(locale:Locale,score:number|null,maximum:number){
  const format=new Intl.NumberFormat(locale,{maximumFractionDigits:4});
  return score===null?copy[locale].pending:`${format.format(score)} / ${format.format(maximum)}`;
}

function NewActivity({locale,offering,current,cancel,saved,logGuard}:{
  locale:Locale;offering:string;current:boolean;cancel:()=>void;saved:(id:string)=>void;logGuard:RefObject<LogEditorGate|null>;
}){
  const text=copy[locale],{persona}=useAccountScope(),command=useSchoolCommand(persona);
  const [date,setDate]=useState(""),[title,setTitle]=useState(""),[max,setMax]=useState("");
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [ask,setAsk]=useState<(() => void)>();
  const activityCreateInFlight=useRef(false),exiting=useRef(false),detach=useRef<(() => void)|null>(null);
  const titleFocus=useRef<HTMLInputElement>(null),trigger=useRef<HTMLElement|null>(null);
  const guardId=useId();
  const input=activityCreate.safeParse({offeringId:offering,date,title,maxScore:scoreInput(max)});
  const dirty=!!(date||title||max);
  useLayoutEffect(()=>{titleFocus.current?.focus({preventScroll:true});},[]);
  const requestExit=useCallback((action:()=>void,origin?:HTMLElement|null)=>{
    if(activityCreateInFlight.current){setError(dictionary(locale).pending);return;}
    if(!dirty){action();return;}
    trigger.current=origin??(document.activeElement instanceof HTMLElement?document.activeElement:null);
    setAsk(()=>action);
  },[dirty,locale]);
  useLayoutEffect(()=>{
    const gate={dirty,pending:busy,requestExit};logGuard.current=gate;
    return()=>{if(logGuard.current===gate)logGuard.current=null;};
  },[dirty,busy,requestExit,logGuard]);
  useEffect(()=>{
    if(!dirty&&!busy)return;
    const unload=(event:BeforeUnloadEvent)=>{if(!exiting.current){event.preventDefault();event.returnValue="";}};
    const release=guardHistoryExit((window as Window&{navigation?:EventTarget}).navigation,()=>requestExit(()=>window.history.back()));
    detach.current=release;
    const click=(event:MouseEvent)=>{
      if(exiting.current||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;
      const link=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!link||link.target==="_blank"||link.hasAttribute("download")||link.getAttribute("href")?.startsWith("#"))return;
      event.preventDefault();event.stopPropagation();
      requestExit(()=>link.isConnected?link.click():window.location.assign(link.href),link);
    };
    window.addEventListener("beforeunload",unload);document.addEventListener("click",click,true);
    return()=>{release();detach.current=null;window.removeEventListener("beforeunload",unload);document.removeEventListener("click",click,true);};
  },[dirty,busy,requestExit]);
  async function submit(event:FormEvent){
    event.preventDefault();
    if(activityCreateInFlight.current||!current||persona!=="teacher")return;
    if(!input.success){setError(dictionary(locale)["error.validation"]);return;}
    activityCreateInFlight.current=true;if(logGuard.current)logGuard.current.pending=true;setBusy(true);setError("");
    try{
      const value=await command("/academics/activities","POST",input.data,activityEntry.refine(receipt=>activityCreationReceipt(receipt,input.data)));
      saved(value.id);
    }catch(problem){setError(timetableError(locale,problem));}
    finally{activityCreateInFlight.current=false;setBusy(false);}
  }
  return <form className="auth-form" onSubmit={submit}>
    <ActiveTask/>
    <h3>{text.addActivity}</h3>
    <label>{text.name}<input ref={titleFocus} required maxLength={200} disabled={busy} dir="auto" value={title} onChange={event=>setTitle(event.target.value)}/></label>
    <label>{text.date}<input type="date" required disabled={busy} value={date} onChange={event=>setDate(event.target.value)}/></label>
    <label>{text.maximum}<input inputMode="decimal" required disabled={busy} value={max} onChange={event=>setMax(event.target.value)}/></label>
    {!current&&<p role="status">{locale==="ar"?"انتظر تأكيد الفصل قبل الحفظ.":"Warten Sie vor dem Speichern auf die Bestätigung der Klasse."}</p>}
    {error&&<p role="alert">{error}</p>}
    <NativeActionGroup>
      <NativeButton type="submit" variant="primary" busy={busy} busyLabel={dictionary(locale).pending} disabled={!current||!input.success}>{text.save}</NativeButton>
      <NativeButton disabled={busy} onClick={event=>requestExit(cancel,event.currentTarget)}>{text.cancel}</NativeButton>
    </NativeActionGroup>
    <NativeOverlay open={!!ask} trigger={trigger} restoreFallback role="alertdialog" aria-labelledby={guardId} onDismiss={()=>setAsk(undefined)}>
      <h3 id={guardId}>{locale==="ar"?"هل تريد تجاهل التغييرات غير المحفوظة؟":"Ungespeicherte Änderungen verwerfen?"}</h3>
      <NativeActionGroup>
        <NativeButton autoFocus onClick={()=>setAsk(undefined)}>{locale==="ar"?"متابعة التعديل":"Weiter bearbeiten"}</NativeButton>
        <NativeButton variant="destructive" onClick={()=>{const action=ask;exiting.current=true;detach.current?.();setAsk(undefined);action?.();}}>
          {locale==="ar"?"تجاهل التغييرات":"Änderungen verwerfen"}
        </NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
  </form>;
}

type ActivityMarkDraft={score:string;baseline:ActivityRosterRow;reason:string};

function activityMarkScore(raw:string,maximum:number):number|null|undefined {
  if(!raw.trim())return null;
  const score=scoreInput(raw);
  return score!==null&&Number.isFinite(score)&&score>=0&&score<=maximum?score:undefined;
}

function matchingActivityMark(receipt:z.infer<typeof activityMarkReceipt>,baseline:ActivityRosterRow,expected:number|null){
  if(receipt.score!==expected)return false;
  if(expected===baseline.score)return !receipt.changed&&!receipt.correction&&receipt.revision===baseline.revision&&receipt.markId===baseline.markId;
  return receipt.changed&&receipt.correction===(baseline.markId!==null)&&receipt.revision===baseline.revision+1
    &&receipt.markId!==null&&(baseline.markId===null||receipt.markId===baseline.markId);
}

function ActivityRoster({locale,activity,refresh,detailCurrent,logGuard,reverifyDetail}:{
  locale:Locale;activity:ActivityEntry;refresh:number;detailCurrent:boolean;logGuard:RefObject<LogEditorGate|null>;reverifyDetail:()=>void;
}){
  const [updated,setUpdated]=useState(0),[activeMark,setActiveMark]=useState<ActivityRosterRow>(),[markPending,setMarkPending]=useState(false);
  const [notice,setNotice]=useState(""),text=copy[locale],heading=useRef<HTMLHeadingElement>(null);
  const returnFocus=useRef<string|undefined>(undefined);
  const confirmedDetail=useRef<number|undefined>(undefined);
  if(detailCurrent)confirmedDetail.current=refresh;
  const revision=(confirmedDetail.current??refresh)+updated;
  const list=useAcademicPage(confirmedDetail.current!==undefined?`/academics/activities/${activity.id}/marks?limit=30`:null,roster,revision,true,true);
  const rows=list.visible?.items;
  const validRows=!!rows&&new Set(rows.map(row=>row.studentId)).size===rows.length;
  const rosterCurrent=detailCurrent&&validRows&&list.visible?.refresh===revision&&list.notice===undefined&&!list.visible.error&&!list.busy;
  const deny=list.visible?.error instanceof ApiResponseError&&[401,403,404].includes(list.visible.error.status);
  const offline=!rows&&!!list.visible?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!(list.visible.error instanceof ApiResponseError);
  const visibleRow=activeMark&&rows?.find(row=>row.studentId===activeMark.studentId);
  const markCurrent=!!visibleRow&&!!activeMark&&rosterCurrent&&activity.canEdit&&visibleRow.revision===activeMark.revision
    &&visibleRow.markId===activeMark.markId&&visibleRow.score===activeMark.score&&visibleRow.visible===activeMark.visible;
  useLayoutEffect(()=>{
    const key=returnFocus.current;
    if(!key||activeMark||!rosterCurrent)return;
    const control=document.getElementById("mark-opener-"+key);
    (control instanceof HTMLButtonElement&&!control.disabled?control:heading.current)?.focus({preventScroll:true});
    returnFocus.current=undefined;
  },[activeMark,rosterCurrent,rows]);
  useLayoutEffect(()=>{
    if(deny){returnFocus.current=undefined;setActiveMark(undefined);setMarkPending(false);}
  },[deny]);
  function endMark(){
    returnFocus.current=activeMark?.studentId;
    setActiveMark(undefined);setMarkPending(false);
  }
  function refreshRoster(){if(!logGuard.current?.pending)setUpdated(n=>n+1);}
  return <>
    <h3 ref={heading} tabIndex={-1}>{text.classRoster}</h3>
    <NativeButton disabled={!detailCurrent||markPending||list.refreshing} onClick={refreshRoster}>{text.refresh}</NativeButton>
    {notice&&<p role="status">{notice}</p>}
    {list.refreshing&&rows&&<p role="status">{dictionary(locale).loading}</p>}
    {rows&&(!detailCurrent||list.notice!==undefined)&&<p role="status">{dictionary(locale).readOnly}</p>}
    {list.notice!==undefined&&list.visible?.confirmedAt&&<ConfirmedAt locale={locale} value={list.visible.confirmedAt}/>}
    {offline?<AsyncSurface locale={locale} state={{kind:"offline",retry:list.retry}}/>:
    rows&&!validRows?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:
    <AcademicPageItems locale={locale} page={list} moreDisabled={!rosterCurrent||!!activeMark}>{(items)=><ul className="group-list">
      {items.map(row=><li key={row.studentId} className="timetable-day">
        <strong><bdi>{row.studentName}</bdi></strong> · <bdi dir="ltr">{row.officialNumber??row.studentNumber}</bdi>
        <p><bdi>{scoreLabel(locale,row.score,activity.maxScore)}</bdi></p>
        {activity.canEdit&&!activeMark&&<NativeButton id={`mark-opener-${row.studentId}`} disabled={!rosterCurrent}
          onClick={()=>{if(rosterCurrent){setNotice("");setActiveMark(row);}}}>{text.edit}</NativeButton>}
        <ActivityMarkHistory locale={locale} activity={activity} row={row} current={rosterCurrent&&!activeMark}/>
      </li>)}
    </ul>}</AcademicPageItems>}
    {activeMark&&!deny&&!(rows&&!validRows)&&<ActivityMark key={activeMark.studentId} locale={locale} activity={activity} row={activeMark}
      current={markCurrent} logGuard={logGuard} cancel={endMark} onPending={setMarkPending}
      reverify={()=>{setUpdated(n=>n+1);reverifyDetail();}}
      changed={changed=>{endMark();setNotice(changed?text.saved:text.unchanged);setUpdated(n=>n+1);}}/>}
  </>;
}

function ActivityMark({locale,activity,row,current,logGuard,cancel,onPending,reverify,changed}:{
  locale:Locale;activity:ActivityEntry;row:ActivityRosterRow;current:boolean;logGuard:RefObject<LogEditorGate|null>;
  cancel:()=>void;onPending:(pending:boolean)=>void;reverify:()=>void;changed:(changed:boolean)=>void;
}){
  const [draft,setDraft]=useState<ActivityMarkDraft>(()=>({score:row.score===null?"":String(row.score),baseline:row,reason:""}));
  const [busy,setBusy]=useState(false),[asking,setAsking]=useState<(() => void)>(),[error,setError]=useState("");
  const text=copy[locale],{persona,accountId,sessionId}=useAccountScope(),command=useSchoolCommand(persona);
  const path=`/academics/activities/${activity.id}/marks/${row.studentId}` as const;
  const activityMarkPending=useRef(false),exiting=useRef(false),detach=useRef<(() => void)|null>(null);
  const field=useRef<HTMLInputElement>(null),trigger=useRef<HTMLElement|null>(null);
  const detailMarkGuard=useId(),scoreHelp=useId(),errorId=useId();
  const proposed=activityMarkScore(draft.score,activity.maxScore);
  const correction=proposed!==undefined&&proposed!==draft.baseline.score&&(draft.baseline.visible||draft.baseline.markId!==null);
  const dirty=draft.score!==(draft.baseline.score===null?"":String(draft.baseline.score))||!!draft.reason;
  const actor=`${accountId}:${sessionId}:${persona}`;
  const scope=useRef({actor,current});
  scope.current={actor,current};
  useLayoutEffect(()=>{field.current?.focus({preventScroll:true});},[]);
  const requestExit=useCallback((action:()=>void,origin?:HTMLElement|null)=>{
    if(activityMarkPending.current){setError(dictionary(locale).pending);return;}
    if(!dirty){action();return;}
    trigger.current=origin??(document.activeElement instanceof HTMLElement?document.activeElement:null);
    setAsking(()=>action);
  },[dirty,locale]);
  useLayoutEffect(()=>{
    const gate={dirty,pending:busy,requestExit};logGuard.current=gate;
    return()=>{if(logGuard.current===gate)logGuard.current=null;};
  },[dirty,busy,logGuard,requestExit]);
  useEffect(()=>{
    if(!dirty&&!busy)return;
    const before=(event:BeforeUnloadEvent)=>{if(!exiting.current){event.preventDefault();event.returnValue="";}};
    const release=guardHistoryExit((window as Window&{navigation?:EventTarget}).navigation,()=>requestExit(()=>window.history.back()));
    detach.current=release;
    const click=(event:MouseEvent)=>{
      if(exiting.current||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;
      const link=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!link||link.target==="_blank"||link.hasAttribute("download")||link.getAttribute("href")?.startsWith("#"))return;
      event.preventDefault();event.stopPropagation();
      requestExit(()=>link.isConnected?link.click():window.location.assign(link.href),link);
    };
    window.addEventListener("beforeunload",before);document.addEventListener("click",click,true);
    return()=>{release();if(detach.current===release)detach.current=null;window.removeEventListener("beforeunload",before);document.removeEventListener("click",click,true);};
  },[dirty,busy,requestExit]);
  async function submit(event:FormEvent){
    event.preventDefault();
    if(activityMarkPending.current||!scope.current.current||persona!=="teacher"||asking)return;
    const input=activityMarkInput.safeParse({revision:draft.baseline.revision,score:proposed,reasonIfCorrection:correction?draft.reason.trim()||undefined:undefined});
    if(proposed===undefined||!input.success||correction&&!input.data.reasonIfCorrection){
      setError(dictionary(locale)["error.validation"]);return;
    }
    activityMarkPending.current=true;if(logGuard.current)logGuard.current.pending=true;
    setBusy(true);onPending(true);setError("");
    try{
      const receipt=await command(path,"PUT",input.data,activityMarkReceipt.refine(value=>matchingActivityMark(value,draft.baseline,proposed)));
      if(scope.current.actor===actor)changed(receipt.changed);
    }catch(problem){
      setError(timetableError(locale,problem));
      if(problem instanceof ApiResponseError&&[401,403,404,409].includes(problem.status))reverify();
    }finally{activityMarkPending.current=false;setBusy(false);onPending(false);}
  }
  return <form className="auth-form" onSubmit={submit}>
    <ActiveTask/>
    <h4>{text.edit} · <bdi>{row.studentName}</bdi></h4>
    <label>{text.score}<input ref={field} inputMode="decimal" dir="ltr" maxLength={24} value={draft.score}
      aria-invalid={proposed===undefined||undefined} aria-describedby={`${scoreHelp}${error?" "+errorId:""}`}
      disabled={busy} onChange={event=>setDraft({...draft,score:event.target.value})}/></label>
    <p id={scoreHelp}>{text.maximum} · <bdi>{new Intl.NumberFormat(locale,{maximumFractionDigits:4}).format(activity.maxScore)}</bdi></p>
    {correction&&<label>{text.correction}<textarea required maxLength={500} dir="auto" disabled={busy} value={draft.reason}
      onChange={event=>setDraft({...draft,reason:event.target.value})}/></label>}
    {!current&&<p role="status">{dictionary(locale).readOnly}</p>}
    {error&&<p id={errorId} role="alert">{error}</p>}
    <NativeActionGroup>
      <NativeButton type="submit" variant="primary" busy={busy} busyLabel={dictionary(locale).pending}
        disabled={!current||proposed===undefined||correction&&!draft.reason.trim()}>{text.save}</NativeButton>
      <NativeButton disabled={busy} onClick={event=>requestExit(cancel,event.currentTarget)}>{text.cancel}</NativeButton>
    </NativeActionGroup>
    <NativeOverlay open={!!asking} trigger={trigger} restoreFallback role="alertdialog" aria-labelledby={detailMarkGuard} onDismiss={()=>setAsking(undefined)}>
      <h3 id={detailMarkGuard}>{locale==="ar"?"هل تريد تجاهل التغييرات غير المحفوظة؟":"Ungespeicherte Änderungen verwerfen?"}</h3>
      <NativeActionGroup>
        <NativeButton autoFocus onClick={()=>setAsking(undefined)}>{locale==="ar"?"متابعة التعديل":"Weiter bearbeiten"}</NativeButton>
        <NativeButton variant="destructive" onClick={()=>{const action=asking;exiting.current=true;detach.current?.();setAsking(undefined);action?.();}}>
          {locale==="ar"?"تجاهل التغييرات":"Änderungen verwerfen"}
        </NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
  </form>;
}

function ActivityMarkHistory({locale,activity,row,current}:{locale:Locale;activity:ActivityEntry;row:ActivityRosterRow;current:boolean}){
  const [showHistory,setShowHistory]=useState(false),detailMarkHistory=useId(),text=copy[locale];
  const path=`/academics/activities/${activity.id}/marks/${row.studentId}` as const;
  const history=useTimetableRead(showHistory&&row.revision>2?path:null,corrections,row.revision,undefined,false,!current);
  if(row.revision<=2)return null;
  return <>
    <NativeButton aria-expanded={showHistory} aria-controls={showHistory?detailMarkHistory:undefined} disabled={!current}
      onClick={()=>setShowHistory(visible=>!visible)}>{text.history}</NativeButton>
    {showHistory&&<div id={detailMarkHistory}><TimetableRead locale={locale} result={history} shape="records" showRefresh>{(records)=>records.length?
      <ul className="group-list">{records.map(record=><li key={record.revision} className="timetable-day">
        <p><bdi>{scoreLabel(locale,record.previousScore,activity.maxScore)}</bdi> → <bdi>{scoreLabel(locale,record.score,activity.maxScore)}</bdi></p>
        <p><time dateTime={record.occurredAt}><bdi>{new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short"}).format(new Date(record.occurredAt))}</bdi></time>
          {record.actorName&&<> · <bdi>{record.actorName}</bdi></>}</p>
        <p dir="auto">{record.reason}</p>
      </li>)}</ul>:<AsyncSurface locale={locale} state={{kind:"empty"}}/>}</TimetableRead></div>}
  </>;
}
