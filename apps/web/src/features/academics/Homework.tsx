"use client";

import { AsyncRegion } from "@/ui/AsyncSurface";
import { NativeActionGroup,NativeButton,NativeScopeSelect,NativeSurface } from "../../ui/NativeControls";
import Link from "next/link";
import { useCallback,useEffect,useId,useLayoutEffect,useRef,useState,type FormEvent,type RefObject } from "react";
import {
  childSummarySchema,curriculumLesson,curriculumOffering,curriculumSubject,homeworkChange,homeworkCreate,homeworkEntry,timetableTodaySchema,
  type CurriculumLesson,type CurriculumOffering,type HomeworkEntry,type Locale,
} from "@madrasty/contracts";
import {SelectScopedAttachment,ScopedAttachmentDownload,stageSelectedDocument,type SelectedDocument} from "@/features/documents/ScopedAttachment";
import { Gradebook } from "./Gradebook";
import { HomeworkConversation } from "@/features/comms/StartConversation";
import { useSchoolCommand } from "@/api/commands";
import { dictionary } from "@/i18n";
import { useAccountScope,useGuardianSelection } from "@/ui/AccountScope";
import { authorizedChild,guardianSelectionLocation } from "@/features/school/guardian-selection";
import { ApiResponseError,requestApi } from "@/api/client";
import { useSearchParams } from "next/navigation";
import { z } from "zod";
import { ActiveTask } from "@/ui/ScreenMode";
import { useAcademicBack } from "@/ui/Shell";
import { ConfirmedAt } from "@/ui/RecordValues";
import { GuardianChildMenu } from "@/features/school/GuardianChildMenu";
import { AsyncSurface } from "@/ui/AsyncSurface";
import { TimetableRead,timetableError,useTimetableRead } from "@/features/school/timetable/shared";
import { AcademicPageItems,AcademicReadError,AcademicScopeValue,guardianAcademicDate,offeringText,useAcademicPage,
  loadAcademicGuardianChildren,useAcademicDraftExit,type AcademicDraftExitGate } from "./shared";
import {guardianHomeworkRows,guardianHomeworkEmpty,type GuardianHomeworkView} from "./homework-priority";
import {homeworkDateSuggestion} from "./homework-date-suggestion";
import {homeworkDueStatus} from "./homework-date-status";

const copy={
  ar:{title:"الواجبات",child:"الطفل",offering:"المادة والفصل والسنة",newWork:"إضافة واجب",edit:"تعديل الواجب",
    titleLabel:"عنوان الواجب",instructions:"التعليمات",issue:"تاريخ التكليف",due:"موعد التسليم",reference:"الدرس المرتبط",
    noLesson:"بدون درس مرتبط",back:"العودة إلى الواجبات",save:"حفظ الواجب",cancel:"إلغاء",saved:"حُفظ الواجب.",unchanged:"لم يتغيّر الواجب.",
    enrolled:"تاريخ الانضمام للفصل",addedLater:"اتضاف الواجب بعد انضمام الطالب للفصل",
    score:"الدرجة من ٢٠",pending:"لم تُسجَّل الدرجة بعد",feedback:"ملاحظات التصحيح",roster:"عدد الطلاب في الكشف",
    openLesson:"عرض الدرس",refresh:"تحديث",more:"عرض المزيد"},
  de:{title:"Hausaufgaben",child:"Kind",offering:"Fach, Klasse und Schuljahr",newWork:"Hausaufgabe anlegen",edit:"Hausaufgabe bearbeiten",
    titleLabel:"Titel der Hausaufgabe",instructions:"Aufgabenstellung",issue:"Aufgegeben am",due:"Fällig am",reference:"Zugeordnete Unterrichtsstunde",
    noLesson:"Ohne zugeordnete Stunde",back:"Zurück zu den Hausaufgaben",save:"Hausaufgabe speichern",cancel:"Abbrechen",saved:"Hausaufgabe gespeichert.",unchanged:"An der Hausaufgabe wurde nichts geändert.",
    enrolled:"Eintritt in die Klasse",addedLater:"Die Hausaufgabe wurde nach dem Klasseneintritt zugewiesen",
    score:"Punkte von 20",pending:"Noch keine Note erfasst",feedback:"Rückmeldung",roster:"Schülerinnen und Schüler auf der Liste",
    openLesson:"Unterrichtsstunde ansehen",refresh:"Aktualisieren",more:"Weitere anzeigen"},
} as const;
function submissionLabel(locale:Locale,state?:string){
 return locale==="ar"?(state==="received"?"تم التسليم":state==="not_received"?"لم يُسلّم":"حالة التسليم غير مسجلة"):
  (state==="received"?"Abgegeben":state==="not_received"?"Nicht abgegeben":"Abgabestatus nicht erfasst");
}
const children=childSummarySchema.array(),offerings=curriculumOffering.array(),subjectOptions=curriculumSubject.array();
const work=homeworkEntry.array(),lessonOptions=curriculumLesson.array();

const denied=(error:unknown)=>error instanceof ApiResponseError&&[401,403,404].includes(error.status);
type HomeworkAnchor={opener:string;offset:number;keyboard:boolean};

function homeworkStaffChoice(items:CurriculumOffering[],requested:string){
  const eligible=items.filter(item=>item.canPlan||item.canGrade);
  return requested?eligible.find(item=>item.id===requested):eligible[0];
}

function homeworkScopePath(child?:string,offering?:string):`/${string}`|null{
  if(child&&!offering)return `/academics/homework?limit=25&childId=${encodeURIComponent(child)}`;
  if(offering&&!child)return `/academics/homework?limit=25&offeringId=${encodeURIComponent(offering)}`;
  return null;
}

function homeworkScopedRows(input:HomeworkEntry[],offering?:string,guardian=false){
  const result=new Map<string,HomeworkEntry>();
  for(const item of input){
    if(offering&&item.offeringId!==offering||guardian&&(item.canEdit||item.canGrade||item.rosterCount!==null||!!item.workspaceCounts))return undefined;
    const previous=result.get(item.id);
    if(previous&&(previous.revision!==item.revision||guardian&&(previous.score!==item.score||previous.submission?.state!==item.submission?.state||previous.submission?.revision!==item.submission?.revision)))return undefined;
    if(!previous)result.set(item.id,item);
  }
  return [...result.values()];
}

export function Homework({locale}:{locale:Locale}){
  const {persona}=useAccountScope(),route=useSearchParams(),mode=route.get("mode");
  if(persona==="teacher"&&(mode==="corrections"||mode==="roster"))return <Gradebook locale={locale} initial={z.uuid().safeParse(route.get("work")).data} homeworkWorkspace correctionsOnly={mode==="corrections"} rosterFromAssignment={mode==="roster"}/>;
  return <HomeworkWorkspace locale={locale}/>;
}
function HomeworkWorkspace({locale}:{locale:Locale}){
  const {persona}=useAccountScope(),text=copy[locale],guardian=persona==="guardian";
  const route=useSearchParams(),selection=useGuardianSelection(),gate=useRef<AcademicDraftExitGate|null>(null);
  const rawChild=route.get("child"),explicitChild=z.uuid().safeParse(rawChild).data;
  const invalidChild=rawChild!==null&&!explicitChild;
  const directWork=z.uuid().safeParse(route.get("work")).data;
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
    if(next&&next!==here){const url=new URL(next,window.location.origin);url.searchParams.delete("homeworkView");window.history.replaceState(null,"",url);}
  }
  const offline=guardian&&!linked.value?.data&&!!linked.value?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(linked.value.error);
  return <>
    <h1>{text.title}</h1>
    {!guardian&&persona==="teacher"&&!directWork&&<Link className="plain-button" href={`/${locale}/school/more/homework?mode=corrections`}>{locale==="ar"?"التصحيح":"Korrigieren"}</Link>}
    {guardian?<>
      {offline?<AsyncSurface locale={locale} state={{kind:"offline",retry:linked.retry}}/>:
        <TimetableRead locale={locale} result={linked} shape="roster" showRefresh>{(items)=>items.length?
          <div className="guardian-inline-scope"><GuardianChildMenu locale={locale} choices={items} selected={active} enabled={childrenReady} onSelect={choose}/></div>:
          childrenReady&&!childRefused?<AsyncSurface locale={locale} state={{kind:"empty"}}/>:null}</TimetableRead>}
      {childRefused&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
      {active&&!childRefused&&<WorkList key={active.id} locale={locale} child={active.id} revision={revision}
        initial={directWork} scopeReady={childrenReady} gate={gate}/>}
    </>:<StaffHomework locale={locale} revision={revision} initial={directWork} gate={gate}/>}
  </>;
}

function StaffHomework({locale,revision,initial,gate}:{locale:Locale;revision:number;initial?:string;gate:RefObject<AcademicDraftExitGate|null>}){
  const text=copy[locale],route=useSearchParams();
  const requestedOffering=z.uuid().safeParse(route.get("offering")).data??"";
  const requestedCreate=route.get("create")==="1"&&!!requestedOffering&&!initial;
  const requestedLesson=requestedCreate?z.uuid().safeParse(route.get("lesson")).data:undefined;
  const [selected,setSelected]=useState(requestedOffering);
  const prior=useRef<CurriculumOffering|undefined>(undefined);
  const available=useTimetableRead("/academics/offerings",offerings,revision);
  const subjects=useTimetableRead("/academics/subjects?limit=100",subjectOptions,revision);
  const scoped=available.value?.data?.filter(entry=>entry.canPlan||entry.canGrade)??[];
  const staffScopeReady=!!available.value?.data&&!available.value.error&&!available.pending&&available.value.readRevision===revision;
  const active=homeworkStaffChoice(scoped,selected);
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
        <label className="auth-card academic-course-scope">{text.offering}
          <NativeScopeSelect value={active?.id??""} disabled={!staffScopeReady} onChange={event=>{
            const id=event.target.value;if(!staffScopeReady||active?.id===id||!scoped.some(value=>value.id===id))return;
            const action=()=>{
              setSelected(id);
              const target=new URL(window.location.href);
              target.searchParams.set("offering",id);target.searchParams.delete("create");window.history.replaceState(null,"",target);
            };const guard=gate.current;
            if(guard)guard.requestExit(action,event.currentTarget);else action();
          }}>
            {!active&&<option value="">{dictionary(locale).choose}</option>}
            {scoped.map(item=><option key={item.id} value={item.id}>{label(item)}</option>)}
          </NativeScopeSelect>
          <AcademicScopeValue>{active?label(active):dictionary(locale).choose}</AcademicScopeValue>
        </label>:staffScopeReady&&!selected?<AsyncSurface locale={locale} state={{kind:"empty",message:locale==="ar"
          ?"لم تُعيَّن لك مادة لتسجيل الواجبات أو تقييمها بعد. تواصل مع إدارة المدرسة."
          :"Ihnen ist noch kein Fach zur Hausaufgabenerfassung oder Benotung zugewiesen. Wenden Sie sich an die Schulverwaltung."}}/>:null}
      </TimetableRead>}
    {staffScopeReady&&((!!selected&&!active)||(requestedCreate&&!active?.canPlan))&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
    {(retained||!selected&&initial)&&<WorkList key={retained?.id??"detail"} locale={locale} offering={retained?.id} canPlan={retained?.canPlan}
      initial={selected?undefined:initial} revision={revision} scopeReady={staffScopeReady&&(!retained||active?.id===retained.id)} gate={gate}
      requestedCreate={requestedCreate&&retained?.id===requestedOffering} requestedLesson={requestedLesson} offeringLabel={retained?label(retained):undefined}/>}
  </>;
}

function WorkList({locale,revision,initial,child,offering,canPlan,scopeReady,gate,requestedCreate=false,offeringLabel,requestedLesson}:{
  locale:Locale;revision:number;initial?:string;child?:string;offering?:string;canPlan?:boolean;scopeReady:boolean;gate:RefObject<AcademicDraftExitGate|null>;
  requestedCreate?:boolean;offeringLabel?:string;requestedLesson?:string;
}){
  const text=copy[locale],teacher=useAccountScope().persona==="teacher";
  const [id,setId]=useState(initial),[homeworkCreateScope,setHomeworkCreateScope]=useState<string>(),[createLesson,setCreateLesson]=useState<string>();
  const lastDirect=useRef(initial);
  useEffect(()=>{
    if(lastDirect.current===initial)return;
    const previous=lastDirect.current;lastDirect.current=initial;
    setId(value=>initial??(value===previous?undefined:value));
  },[initial]);
  const browseRoute=useSearchParams();
  const guardianView:GuardianHomeworkView=browseRoute.get("homeworkView")==="completed"?"completed":"open";
  function chooseGuardianView(view:GuardianHomeworkView){
    if(!child||view===guardianView)return;
    const url=new URL(window.location.href);if(view==="completed")url.searchParams.set("homeworkView",view);else url.searchParams.delete("homeworkView");
    window.history.replaceState(null,"",url);
  }
  const [subjectFilter,setSubjectFilter]=useState("");
  const [changes,setChanges]=useState(0),[notice,setNotice]=useState("");
  const homeworkBrowseAnchor=useRef<HomeworkAnchor|null>(null),overviewHeading=useRef<HTMLHeadingElement>(null);
  const selectedFrom=useRef<{id:string;offering:string}|undefined>(undefined);
  const workRevision=revision+changes;
  const knownWorkPath=homeworkScopePath(child,offering);
  const scopeLease=useRef<number|undefined>(undefined);
  if(scopeReady&&knownWorkPath)scopeLease.current=workRevision;
  const workScopePath=scopeLease.current!==undefined?knownWorkPath:null;
  const page=useAcademicPage(workScopePath,work,scopeLease.current??workRevision,true,true);
  const raw=page.visible?.items,scoped=raw&&homeworkScopedRows(raw,child?undefined:offering,!!child);
  const workScopeReady=scopeReady&&!!scoped&&!!workScopePath;
  const workCurrent=workScopeReady&&page.visible?.refresh===workRevision&&!page.visible.error&&page.notice===undefined&&!page.busy;
  const homeworkCreateReady=teacher&&!!offering&&!!canPlan&&workCurrent;
  const guardianRows=child?guardianHomeworkRows(scoped??[],guardianView,subjectFilter):[];
  const guardianEmpty=guardianHomeworkEmpty(guardianRows,workCurrent,page.visible?.cursor);
  const guardianEmptyMessage=(locale==="ar"?(guardianView==="open"?"لا توجد واجبات مفتوحة":"لا توجد واجبات مكتملة"):(guardianView==="open"?"Keine offenen Hausaufgaben":"Keine abgeschlossenen Hausaufgaben"))+(subjectFilter?(locale==="ar"?" في هذه المادة":" in diesem Fach"):"");
  const guardianIncompleteMessage=page.visible?.cursor?(locale==="ar"?"حمّل المزيد للتحقق من جميع الواجبات.":"Weitere Aufgaben laden, um die Liste vollständig zu prüfen."):(locale==="ar"?"تعذر التحقق من جميع الواجبات حاليًا.":"Die Liste ist derzeit nicht vollständig bestätigt.");
  const schoolDay=useTimetableRead(child&&scopeReady?`/school/timetable?view=today&childId=${encodeURIComponent(child)}`:null,timetableTodaySchema,workRevision);
  const knownSchoolDay=scopeReady&&!schoolDay.pending&&!schoolDay.value?.error&&schoolDay.value?.readRevision===workRevision?schoolDay.value?.data?.date??null:null;
  function dueContext(item:HomeworkEntry){
    const status=homeworkDueStatus(item,knownSchoolDay);
    if(status==="passed")return locale==="ar"?"موعد التسليم مضى":"Abgabetermin vorbei";
    if(status==="today")return locale==="ar"?"موعد التسليم اليوم":"Heute fällig";
    return undefined;
  }

  const initialCreateConsumed=useRef(false);
  useEffect(()=>{
    if(requestedCreate&&homeworkCreateReady&&!initialCreateConsumed.current&&!id&&offering){
      initialCreateConsumed.current=true;
      const target=new URL(window.location.href);target.searchParams.delete("create");target.searchParams.delete("lesson");window.history.replaceState(null,"",target);
      setCreateLesson(requestedLesson);setHomeworkCreateScope(offering);setNotice("");
    }
  },[requestedCreate,requestedLesson,homeworkCreateReady,id,offering]);
  const expectedOffering=selectedFrom.current?.id===id?selectedFrom.current?.offering:undefined;
  const loadWork=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<HomeworkEntry>>)=>{
    const {data}=await read(path);
    if(data.id!==id||!homeworkScopedRows([data],expectedOffering,!!child))
      throw new ApiResponseError(404,"not_found","error.notFound");
    return data;
  },[id,expectedOffering,child]);
  const detail=useTimetableRead(id?`/academics/homework/${id}${child?`?childId=${encodeURIComponent(child)}`:""}`:null,homeworkEntry,workRevision,loadWork,false,!scopeReady);
  const detailCurrent=scopeReady&&!!id&&detail.value?.data?.id===id&&detail.value.readRevision===workRevision&&!detail.pending&&!detail.value.error;
  function capture(opener:HTMLButtonElement,keyboard:boolean){
    homeworkBrowseAnchor.current={opener:opener.id,offset:document.getElementById("school-content")?.scrollTop??0,keyboard};
  }
  function restoreHomeworkAnchor(){
    const anchor=homeworkBrowseAnchor.current;
    if(!anchor)return;
    const host=document.getElementById("school-content");
    if(host)host.scrollTop=anchor.offset;
    if(anchor.keyboard){
      const element=document.getElementById(anchor.opener);
      (element instanceof HTMLButtonElement&&!element.disabled&&element.getAttribute("aria-disabled")!=="true"?element:overviewHeading.current)?.focus({preventScroll:true});
    }
    homeworkBrowseAnchor.current=null;
  }
  useLayoutEffect(()=>{if(!id&&!homeworkCreateScope&&workCurrent)restoreHomeworkAnchor();},[id,homeworkCreateScope,workCurrent]);
  function leaveWork(origin?:HTMLElement){
    const action=()=>{
      if(id){
        const url=new URL(window.location.href);
        if(url.searchParams.get("work")===id){url.searchParams.delete("work");window.history.replaceState(null,"",url);}
        setId(undefined);selectedFrom.current=undefined;setNotice("");
      }else setHomeworkCreateScope(undefined);
    };
    const guard=gate.current;
    if(guard)guard.requestExit(action,origin);else action();
  }
  const backInShell=useAcademicBack("homework",!!id||!!homeworkCreateScope,leaveWork);
  function openWork(item:HomeworkEntry,origin:HTMLButtonElement,keyboard:boolean){
    if(!workCurrent)return;
    capture(origin,keyboard);
    selectedFrom.current={id:item.id,offering:item.offeringId};setId(item.id);setNotice("");
  }
  const saved=(key:string,changed=true)=>{
    setChanges(n=>n+1);setId(key);setHomeworkCreateScope(undefined);setNotice(changed?text.saved:text.unchanged);
    if(offering)selectedFrom.current={id:key,offering};
  };
  const listingOffline=!raw&&!!page.visible?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(page.visible.error);
  const detailOffline=!detail.value?.data&&!!detail.value?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(detail.value.error);
  return <section className={teacher?"auth-card auth-form teacher-academic-work":child?(id?"auth-card auth-form guardian-academic-detail":"auth-card auth-form guardian-academic-list"):"auth-card auth-form"}>
    {notice&&<p role="status">{notice}</p>}
    {id?<>
      {!backInShell&&<NativeButton onClick={event=>leaveWork(event.currentTarget)}>{text.back}</NativeButton>}
      {detailOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:detail.retry}}/>:
      <AsyncRegion shape="detail"><TimetableRead locale={locale} result={detail} showRefresh>{value=><HomeworkDetails key={value.id} locale={locale} value={value} child={child}
        saved={saved} current={detailCurrent} gate={gate} refresh={()=>setChanges(n=>n+1)}/>}</TimetableRead></AsyncRegion>}
    </>:<>
      <h2 ref={overviewHeading} tabIndex={-1} className={child?"homework-overview-focus":undefined}>{child?(guardianView==="open"?(locale==="ar"?"الواجبات المفتوحة":"Offene Hausaufgaben"):(locale==="ar"?"الواجبات المكتملة":"Abgeschlossene Hausaufgaben")):(locale==="ar"?"الواجبات المسجلة":"Aufgabenübersicht")}</h2>
      {child&&<div className="guardian-homework-tabs" role="group" aria-label={locale==="ar"?"عرض الواجبات":"Hausaufgabenansicht"}>
        <NativeButton variant={guardianView==="open"?"primary":"secondary"} aria-pressed={guardianView==="open"} onClick={()=>chooseGuardianView("open")}>{locale==="ar"?"مفتوحة":"Offen"}</NativeButton>
        <NativeButton variant={guardianView==="completed"?"primary":"secondary"} aria-pressed={guardianView==="completed"} onClick={()=>chooseGuardianView("completed")}>{locale==="ar"?"مكتملة":"Abgeschlossen"}</NativeButton>
      </div>}
      {offering&&canPlan&&teacher&&!homeworkCreateScope&&<NativeButton id="homework-create" variant="primary" className="teacher-academic-create"
        disabled={!homeworkCreateReady} onClick={event=>{
          if(!homeworkCreateReady)return;
          capture(event.currentTarget,event.detail===0);setCreateLesson(undefined);setHomeworkCreateScope(offering);setNotice("");
        }}><span aria-hidden="true">+ </span>{text.newWork}</NativeButton>}
      {homeworkCreateScope&&<HomeworkForm key={homeworkCreateScope} locale={locale} offering={homeworkCreateScope}
        current={homeworkCreateReady&&offering===homeworkCreateScope} gate={gate} reload={()=>setChanges(n=>n+1)} offeringLabel={offeringLabel} requestedLesson={createLesson}
        saved={saved} cancel={()=>setHomeworkCreateScope(undefined)}/>}
      {!homeworkCreateScope&&workScopePath&&<>
        {page.refreshing&&raw&&<p role="status">{dictionary(locale).loading}</p>}
        {scoped&&!workCurrent&&<p role="status">{dictionary(locale).readOnly}</p>}
        {page.notice!==undefined&&page.visible?.confirmedAt&&<ConfirmedAt locale={locale} value={page.visible.confirmedAt}/>}
        {child&&page.notice!==undefined&&!!scoped?.length&&<NativeButton onClick={page.retry}>{dictionary(locale).retry}</NativeButton>}
        {raw&&!scoped?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:
          listingOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:page.retry}}/>:
          scoped?.length===0&&!workCurrent?page.notice!==undefined?<AcademicReadError locale={locale} error={page.notice} retry={page.retry}/>:null:
          <AcademicPageItems locale={locale} page={page} moreDisabled={!workCurrent} emptyMessage={child
            ?(guardianEmpty==="empty"?guardianEmptyMessage:guardianIncompleteMessage)
            :(locale==="ar"?"لم يتم تسجيل واجبات لهذا الفصل حتى الآن.":"Für diese Klasse sind noch keine Hausaufgaben eingetragen.")}>{()=>child?
            <div className="auth-form" data-guardian-homework-view={guardianView}>
              {!!scoped?.length&&<label className="homework-subject-filter">{locale==="ar"?"المادة":"Fach"}<select aria-label={locale==="ar"?"المادة":"Fach"} value={subjectFilter} onChange={event=>setSubjectFilter(event.target.value)}><option value="">{locale==="ar"?"كل المواد":"Alle Fächer"}</option>{[...new Map((scoped??[]).map(row=>[row.subjectId,row])).values()].map(row=><option key={row.subjectId} value={row.subjectId}>{locale==="ar"?row.subjectNameAr:row.subjectNameDe}</option>)}</select></label>}
              {guardianEmpty==="empty"?<p role="status">{guardianEmptyMessage}</p>:guardianEmpty==="incomplete"?<p role="status">{guardianIncompleteMessage}</p>:<ul className="group-list guardian-homework-rows">{guardianRows.map(item=><li key={item.id}>
                <button className="group-row" id={`homework-row-${item.id}`} type="button" aria-disabled={!workCurrent||undefined} onClick={event=>openWork(item,event.currentTarget,event.detail===0)}>
                  <span><bdi>{item.title}</bdi><small><bdi>{locale==="ar"?item.subjectNameAr:item.subjectNameDe}</bdi> · <bdi>{guardianAcademicDate(locale,item.dueOn)}</bdi>{dueContext(item)&&<> · {dueContext(item)}</>}</small>
                    <small>{guardianView==="completed"&&item.score!==null?(locale==="ar"?"تم التقييم":"Bewertet"):submissionLabel(locale,item.submission?.state)}</small></span>
                  {item.score!==null&&<bdi className="reference-homework-score">{new Intl.NumberFormat(locale).format(item.score)} / {new Intl.NumberFormat(locale).format(20)}</bdi>}
                  <span aria-hidden="true" className="guardian-homework-chevron">›</span>
                </button>
              </li>)}</ul>}
            </div>:<ul className="group-list">{scoped?.map(item=><li key={item.id}>
              <button className="group-row" id={`homework-row-${item.id}`} type="button" aria-disabled={!workCurrent||undefined}
                onClick={event=>openWork(item,event.currentTarget,event.detail===0)}>
                <bdi>{item.title}</bdi><bdi>{locale==="ar"?item.subjectNameAr:item.subjectNameDe}</bdi>
                <small>{text.due} · <bdi>{guardianAcademicDate(locale,item.dueOn)}</bdi></small>
                {item.workspaceCounts&&<small data-homework-workspace-counts>{locale==="ar"?"تم التسليم":"Abgegeben"}: <bdi>{new Intl.NumberFormat(locale).format(item.workspaceCounts.submitted)}</bdi> · {locale==="ar"?"تم التقييم":"Bewertet"}: <bdi>{new Intl.NumberFormat(locale).format(item.workspaceCounts.graded)}</bdi></small>}
              </button>
            </li>)}</ul>}</AcademicPageItems>}
      </>}
    </>}
  </section>;
}

function homeworkDetailActions(value:HomeworkEntry,child:string|undefined,teacher:boolean,current:boolean){
  return {
    lesson:current&&!!value.lessonId,
    conversation:current&&!!child&&!teacher,
    grade:current&&!child&&teacher&&value.canGrade,
    edit:current&&!child&&teacher&&value.canEdit,
  };
}

function homeworkEditCurrent(baseline:HomeworkEntry,value:HomeworkEntry,teacher:boolean,current:boolean){
  return teacher&&current&&value.canEdit&&value.id===baseline.id&&value.offeringId===baseline.offeringId&&value.revision===baseline.revision;
}

function HomeworkDetails({locale,value,child,saved,refresh,current,gate}:{
  locale:Locale;value:HomeworkEntry;child?:string;saved:(key:string,changed?:boolean)=>void;refresh:()=>void;
  current:boolean;gate:RefObject<AcademicDraftExitGate|null>;
}) {
  const text=copy[locale],number=new Intl.NumberFormat(locale,{maximumFractionDigits:1});
  const teacher=useAccountScope().persona==="teacher";
  const [editBaseline,setEditBaseline]=useState<HomeworkEntry>();
  const [contactPending,setContactPending]=useState(false);
  const heading=useRef<HTMLHeadingElement>(null),focused=useRef(false),contactGate=useRef<AcademicDraftExitGate|undefined>(undefined);
  const editOpener=useId();
  const actionable=homeworkDetailActions(value,child,teacher,current&&!contactPending);
  useLayoutEffect(()=>{
    if(current&&!focused.current){heading.current?.focus({preventScroll:true});focused.current=true;}
    return ()=>{};
  },[current]);
  useLayoutEffect(()=>()=>{if(gate.current===contactGate.current)gate.current=null;},[gate]);
  function conversationPending(pending:boolean){
    setContactPending(pending);
    if(pending){
      const lock:AcademicDraftExitGate={pending:true,dirty:false,requestExit:()=>{}};
      contactGate.current=lock;gate.current=lock;
    }else{
      if(gate.current===contactGate.current)gate.current=null;
      contactGate.current=undefined;
    }
  }
  function closeEdit(){
    setEditBaseline(undefined);
    requestAnimationFrame(()=>{
      const origin=document.getElementById(editOpener);
      (origin instanceof HTMLButtonElement&&!origin.disabled?origin:heading.current)?.focus({preventScroll:true});
    });
  }
  const date=(day:string)=>guardianAcademicDate(locale,day);
  return <div className="auth-form" data-homework-detail>
    {contactPending&&<ActiveTask/>}
    <NativeSurface variant="content">
      <h2 ref={heading} tabIndex={-1} dir="auto">{value.title}</h2>
      <p><bdi>{locale==="ar"?value.subjectNameAr:value.subjectNameDe}</bdi> · {!child&&<><bdi>{value.classCode}</bdi> · </>}
        <bdi>{locale==="ar"?value.classNameAr:value.classNameDe}</bdi> · <bdi>{date(value.yearStart)} – {date(value.yearEnd)}</bdi></p>
      <p>{text.issue} · <time dateTime={value.issuedOn}><bdi>{date(value.issuedOn)}</bdi></time></p>
      <p>{text.due} · <time dateTime={value.dueOn}><bdi>{date(value.dueOn)}</bdi></time></p>
      <h3>{text.instructions}</h3>
      <p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{value.instructions}</p>
      {value.document&&current&&<ScopedAttachmentDownload locale={locale} namespace="homework" entity={value.id} child={child} document={value.document}/>}
    </NativeSurface>
    {!current&&<p role="status">{dictionary(locale).readOnly}</p>}
    {actionable.lesson&&<Link className="plain-button" href={`/${locale}/school/more/curriculum?lesson=${value.lessonId}${child?`&child=${child}`:""}`}>{text.openLesson}</Link>}
    {child?<NativeSurface variant="content">
      {value.joinedOn&&<p>{text.enrolled} · <time dateTime={value.joinedOn}><bdi>{date(value.joinedOn)}</bdi></time></p>}
      {value.addedLater&&<p>{text.addedLater}</p>}
      <p>{submissionLabel(locale,value.submission?.state)}</p>
      <p>{value.score===null?text.pending:<>{text.score} · <bdi>{number.format(value.score)}</bdi></>}</p>
      {value.feedback&&<><h3>{text.feedback}</h3><p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{value.feedback}</p></>}
      {(actionable.conversation||current&&contactPending)&&<HomeworkConversation key={`${child}:${value.id}`} locale={locale} homework={value.id} onPending={conversationPending}/>}
    </NativeSurface>:value.rosterCount!==null&&<p>{text.roster} · <bdi>{number.format(value.rosterCount)}</bdi></p>}
    {actionable.grade&&<Link className="plain-button" href={`/${locale}/school/more/homework?mode=roster&work=${value.id}`}>{locale==="ar"?"كشف التصحيح":"Bewertungsliste"}</Link>}
    {teacher&&value.canEdit&&!editBaseline&&<NativeButton id={editOpener} disabled={!actionable.edit}
      onClick={()=>{if(actionable.edit)setEditBaseline(value);}}>{text.edit}</NativeButton>}
    {teacher&&editBaseline&&<HomeworkForm locale={locale} offering={editBaseline.offeringId} item={editBaseline}
      current={homeworkEditCurrent(editBaseline,value,teacher,current)} gate={gate} reload={refresh}
      cancel={closeEdit} saved={(key,changed)=>{closeEdit();saved(key,changed);}}/>}
    <NativeButton disabled={contactPending} onClick={()=>{if(!gate.current?.pending)refresh();}}>{text.refresh}</NativeButton>
  </div>;
}
function lessonLabel(item:CurriculumLesson,locale:Locale){
  return locale==="ar"?(item.titleAr||item.titleDe):(item.titleDe||item.titleAr);
}
type HomeworkFields={title:string;instructions:string;issuedOn:string;dueOn:string;lessonId:string|null;documentId?:string|null};

function homeworkFieldsMatch(receipt:HomeworkFields,intent:HomeworkFields){
  return receipt.title===intent.title&&receipt.instructions===intent.instructions&&receipt.issuedOn===intent.issuedOn&&
    receipt.dueOn===intent.dueOn&&receipt.lessonId===intent.lessonId;
}
function homeworkReceiptMatches(entry:HomeworkEntry,intent:HomeworkFields,offering:string,original?:HomeworkEntry){
  if(entry.offeringId!==offering||!homeworkFieldsMatch(entry,intent)||intent.documentId!==undefined&&(entry.document?.id??null)!==intent.documentId)return false;
  if(!original)return entry.revision===1;
  return entry.id===original.id&&entry.revision===original.revision+(homeworkFieldsMatch(original,intent)&&intent.documentId===undefined?0:1);
}

function HomeworkForm({locale,offering,item,saved,cancel,current,gate,reload,offeringLabel,requestedLesson}:{
  locale:Locale;offering:string;item?:HomeworkEntry;saved:(id:string,changed?:boolean)=>void;cancel:()=>void;
  current:boolean;gate:RefObject<AcademicDraftExitGate|null>;reload:()=>void;offeringLabel?:string;requestedLesson?:string;
}){
  const text=copy[locale],{persona,accountId,sessionId}=useAccountScope(),command=useSchoolCommand(persona);
  const [baseline]=useState(item);
  const [initial,setInitial]=useState({title:baseline?.title??"",instructions:baseline?.instructions??"",issuedOn:baseline?.issuedOn??"",
    dueOn:baseline?.dueOn??"",lessonId:baseline?.lessonId??""});
  const [draft,setDraft]=useState(initial);
  const [selectedDocument,setSelectedDocument]=useState<SelectedDocument>(),[removeDocument,setRemoveDocument]=useState(false);
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[fieldError,setFieldError]=useState<string>();
  const homeworkFormFlight=useRef(false),dateEdited=useRef(false),form=useRef<HTMLFormElement>(null),titleFocus=useRef<HTMLInputElement>(null);
  const messageFocus=useRef<HTMLParagraphElement>(null),messageId=useId();
  const scope=`${accountId}:${sessionId}:${persona}`,latest=useRef({scope,current});latest.current={scope,current};
  const dirty=(Object.keys(initial) as (keyof typeof initial)[]).some(name=>initial[name]!==draft[name])||!!selectedDocument||removeDocument;
  const {requestExit,dialog,asking}=useAcademicDraftExit({locale,gate,active:true,dirty,busy,flight:homeworkFormFlight,pendingNote:()=>setNotice(dictionary(locale).pending)});
  const links=useAcademicPage(`/academics/lessons?offeringId=${encodeURIComponent(offering)}&limit=30`,lessonOptions,0,true,true);
  const rows=links.visible?.items;
  const validLinks=!!rows&&rows.every(row=>row.offeringId===offering);
  const directLesson=useTimetableRead(!baseline&&requestedLesson&&current?`/academics/lessons/${encodeURIComponent(requestedLesson)}`:null,curriculumLesson);
  const exactLesson=!directLesson.pending&&!directLesson.value?.error&&directLesson.value?.data?.id===requestedLesson&&directLesson.value?.data?.offeringId===offering?directLesson.value.data:undefined;
  const lessonEdited=useRef(false);
  const options=[...new Map([...(validLinks?rows:[]),...(exactLesson?[exactLesson]:[])].map(row=>[row.id,row])).values()];
  useEffect(()=>{if(!baseline&&exactLesson&&!lessonEdited.current){setDraft(old=>({...old,lessonId:exactLesson.id}));setInitial(old=>({...old,lessonId:exactLesson.id}));}},[baseline,exactLesson?.id]);
  const linksCurrent=validLinks&&!links.busy&&!links.visible?.error&&links.notice===undefined;
  const schoolDay=useTimetableRead(!baseline&&current?"/school/timetable?view=today":null,timetableTodaySchema);
  const knownDay=!schoolDay.pending&&!schoolDay.value?.error?schoolDay.value?.data?.date??null:null;
  const suggested=homeworkDateSuggestion(knownDay,offering,options,linksCurrent&&!links.visible?.cursor);
  useEffect(()=>{
    if(baseline||dateEdited.current||!current||!suggested.issuedOn)return;
    const issuedOn=suggested.issuedOn;
    const dueOn=suggested.dueOn;
    // Prefill only untouched dates, with the same initial draft baseline
    // so opening a suggested date is not itself an unsaved user edit.
    setDraft(old=>({...old,issuedOn:old.issuedOn||issuedOn,dueOn:old.dueOn||dueOn||""}));
    setInitial(old=>({...old,issuedOn:old.issuedOn||issuedOn,dueOn:old.dueOn||dueOn||""}));
  },[baseline,current,suggested.issuedOn,suggested.dueOn]);
  const linkAllowed=(!requestedLesson||lessonEdited.current||!!exactLesson&&draft.lessonId===exactLesson.id||!!directLesson.value&&!directLesson.pending&&!exactLesson)&&(!draft.lessonId||draft.lessonId===baseline?.lessonId||exactLesson?.id===draft.lessonId||linksCurrent&&options.some(option=>option.id===draft.lessonId));
  useLayoutEffect(()=>{titleFocus.current?.focus({preventScroll:true});},[]);
  function validation(label:string,name?:string){
    setNotice(label);setFieldError(name);
    requestAnimationFrame(()=>{
      const target=name?form.current?.elements.namedItem(name):undefined;
      (target instanceof HTMLElement?target:messageFocus.current)?.focus({preventScroll:false});
    });
  }
  async function save(event:FormEvent){
    event.preventDefault();
    if(homeworkFormFlight.current||asking||!latest.current.current||persona!=="teacher")return;
    const body={...draft,lessonId:draft.lessonId||null};
    const input=baseline?homeworkChange.safeParse({...body,revision:baseline.revision}):homeworkCreate.safeParse({...body,offeringId:offering});
    if(!input.success){validation(dictionary(locale)["error.validation"],String(input.error.issues[0]?.path[0]??"")||undefined);return;}
    if(!linkAllowed){validation(dictionary(locale)["error.validation"],"lessonId");return;}
    homeworkFormFlight.current=true;if(gate.current)gate.current.pending=true;
    setBusy(true);setNotice("");setFieldError(undefined);
    try{
      const documentId=selectedDocument?await stageSelectedDocument("homework",offering,input.data.issuedOn,selectedDocument,command):removeDocument?null:undefined;
      const intent={...input.data,...(documentId!==undefined?{documentId}:{})};
      if(latest.current.scope!==scope||!latest.current.current)return;
      const value=await command(baseline?`/academics/homework/${baseline.id}`:"/academics/homework",baseline?"PATCH":"POST",intent,
        homeworkEntry.refine(receipt=>homeworkReceiptMatches(receipt,intent,offering,baseline)));
      if(latest.current.scope===scope)saved(value.id,!baseline||value.revision!==baseline.revision);
    }catch(error){
      const field=error instanceof ApiResponseError?Object.keys(error.fields??{}).find(key=>key in initial):undefined;
      validation(timetableError(locale,error),field);
      if(denied(error)||error instanceof ApiResponseError&&error.status===409)reload();
    }finally{homeworkFormFlight.current=false;setBusy(false);}
  }
  function attrs(key:keyof typeof initial){return {name:key,disabled:busy,"aria-invalid":fieldError===key||undefined,"aria-describedby":fieldError===key?messageId:undefined};}
  return <form className="auth-form" onSubmit={save} ref={form} noValidate>
    <ActiveTask/>
    <h3>{baseline?text.edit:text.newWork}</h3>
    {!baseline&&offeringLabel&&<p><bdi>{offeringLabel}</bdi></p>}
    <label>{text.titleLabel}<input {...attrs("title")} ref={titleFocus} required value={draft.title} maxLength={200} dir="auto"
      onChange={event=>setDraft({...draft,title:event.target.value})}/></label>
    <label>{text.instructions}<textarea {...attrs("instructions")} aria-label={text.instructions} required value={draft.instructions} maxLength={12000} rows={5} dir="auto"
      onChange={event=>setDraft({...draft,instructions:event.target.value})}/></label>
    <details data-homework-issue-disclosure open={baseline!==undefined||!draft.issuedOn||undefined}><summary>{locale==="ar"?"موعد النشر":"Ausgabe planen"} {draft.issuedOn&&<bdi>· {guardianAcademicDate(locale,draft.issuedOn)}</bdi>}</summary>
      <label>{text.issue}<input {...attrs("issuedOn")} type="date" required value={draft.issuedOn} onChange={event=>{dateEdited.current=true;setDraft({...draft,issuedOn:event.target.value});}}/></label></details>
    <label>{text.due}<input {...attrs("dueOn")} type="date" required min={draft.issuedOn||undefined} value={draft.dueOn}
      onChange={event=>{dateEdited.current=true;setDraft({...draft,dueOn:event.target.value});}}/></label>
    {z.iso.date().safeParse(draft.issuedOn).success&&<p data-homework-family-preview><strong>{locale==="ar"?"الظهور للأسرة":"Sichtbarkeit für die Familie"}</strong> · <bdi>{guardianAcademicDate(locale,draft.issuedOn)}</bdi><br/>{locale==="ar"?"بعد الحفظ الناجح يظهر الواجب للأسر المخوّلة على الفور إذا حان تاريخ التكليف، وإلا من منتصف الليل (٠٠:٠٠) بتوقيت المدرسة في تاريخ التكليف، أو عند انضمام الطالب لاحقًا. لا يضمن هذا إرسال إشعار في وقت محدد.":"Nach erfolgreichem Speichern sehen berechtigte Familien die Aufgabe sofort, wenn das Ausgabedatum erreicht ist, sonst ab 00:00 Uhr Schulzeit am Ausgabedatum, bei späterem Eintritt ab Eintritt. Ein Benachrichtigungszeitpunkt wird damit nicht zugesichert."}</p>}
    {!baseline&&suggested.issuedOn&&<small>{locale==="ar"?"يمكن تعديل التاريخين المقترحين.":"Die vorgeschlagenen Daten können geändert werden."}</small>}
    <label>{text.reference}<NativeScopeSelect {...attrs("lessonId")} value={draft.lessonId} onChange={event=>{
      const id=event.target.value;if(!id||exactLesson?.id===id||linksCurrent&&options.some(option=>option.id===id)){lessonEdited.current=true;setDraft({...draft,lessonId:id});}
    }}>
      <option value="">{text.noLesson}</option>
      {draft.lessonId&&!options.some(value=>value.id===draft.lessonId)&&<option value={draft.lessonId}>{text.reference}</option>}
      {options.map(value=><option key={value.id} value={value.id} disabled={!linksCurrent&&exactLesson?.id!==value.id}>{lessonLabel(value,locale)}</option>)}
    </NativeScopeSelect></label>
    {requestedLesson&&directLesson.value&&!directLesson.pending&&!exactLesson&&<p role="status">{locale==="ar"?"تعذر تأكيد الدرس المرتبط؛ اختره إن كان متاحًا.":"Die zugeordnete Stunde konnte nicht bestätigt werden. Wählen Sie sie bei Bedarf aus."}</p>}
    {links.visible?.error!==undefined&&<AcademicReadError locale={locale} error={links.visible.error} retry={links.retry}/>}
    {links.visible?.cursor&&<NativeButton onClick={()=>void links.more()} disabled={!linksCurrent||busy}>{text.more}</NativeButton>}
    <SelectScopedAttachment locale={locale} selected={selectedDocument} existing={removeDocument?null:baseline?.document} disabled={busy||!current} onSelect={setSelectedDocument} onRemove={()=>setRemoveDocument(!!baseline?.document)}/>
    {!current&&<p role="status">{dictionary(locale).readOnly}</p>}
    {notice&&<p id={messageId} ref={messageFocus} tabIndex={-1} role="alert">{notice}</p>}
    <NativeActionGroup className="header-actions">
      <NativeButton variant="primary" type="submit" disabled={!current||!linkAllowed} busy={busy} busyLabel={dictionary(locale).pending}>{text.save}</NativeButton>
      <NativeButton disabled={busy} onClick={event=>requestExit(cancel,event.currentTarget)}>{text.cancel}</NativeButton>
    </NativeActionGroup>
    {dialog}
  </form>;
}
