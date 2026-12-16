"use client";

import { NativeActionGroup,NativeButton,NativeScopeSelect } from "../../ui/NativeControls";
import { useAcademicBack } from "../../ui/Shell";
import { ConfirmedAt } from "@/ui/RecordValues";
import { ActiveTask } from "../../ui/ScreenMode";
import { useCallback,useEffect,useId,useLayoutEffect,useRef,useState, type FormEvent,type RefObject } from "react";
import { AcademicPageItems, AcademicReadError, AcademicOfferingScope, AcademicScopeValue,offeringText,useAcademicPage,
  loadAcademicGuardianChildren as loadCurriculumChildren,useAcademicDraftExit as useLessonExit,type AcademicDraftExitGate as LessonExitGate } from "./shared";
import {
  childSummarySchema,curriculumLesson,curriculumOffering,curriculumSubject,curriculumSubjectChange,curriculumSubjectCreate,
  lessonChange,lessonCreate,lessonPublished,lessonReceipt,
  type CurriculumLesson,type CurriculumOffering,type CurriculumSubject,type Locale,
} from "@madrasty/contracts";
import { ApiResponseError,requestApi } from "@/api/client";
import { useSchoolCommand } from "@/api/commands";
import { TimetableRead,timetableError,useTimetableRead } from "@/features/school/timetable/shared";
import { dictionary } from "@/i18n";
import { useAccountScope,useGuardianSelection } from "@/ui/AccountScope";
import { authorizedChild,guardianSelectionLocation } from "@/features/school/guardian-selection";
import { GuardianChildMenu } from "@/features/school/GuardianChildMenu";
import { AsyncSurface } from "@/ui/AsyncSurface";
import { Icon } from "@/ui/Icon";
import { NativeOverlay } from "@/ui/NativeOverlays";
import { useSearchParams } from "next/navigation";
import { z } from "zod";

const words={
  ar:{title:"المواد والدروس",child:"الطفل",subject:"المادة",newSubject:"إضافة مادة",editSubject:"تعديل المادة",archived:"مؤرشفة",
    archive:"أرشفة المادة",code:"رمز المادة",nameAr:"الاسم بالعربية",nameDe:"الاسم بالألمانية",descAr:"الوصف بالعربية",descDe:"الوصف بالألمانية",
    offering:"الفصل والسنة",lessons:"الدروس",newLesson:"خطة درس جديدة",editLesson:"تعديل المسودة",back:"العودة إلى الدروس",
    noSubject:"لا توجد مواد متاحة.",noLatest:"لم يُسجّل أي درس بعد.",noUpcoming:"لم يُعلن عن أي درس قادم.",noLessons:"لا توجد دروس في هذا الفصل.",noOfferings:"لا توجد فصول متاحة للمادة دي.",
    planDay:"تاريخ الدرس المخطّط",published:"تاريخ النشر",draft:"مسودة",draftChanges:"مسودة فيها تعديلات بانتظار النشر",
    delivered:"آخر شرح مسجّل",deliveryPending:"لم يُسجَّل شرح للدرس",source:"لغة النص الأصلي",arabic:"العربية",german:"الألمانية",
    titleAr:"عنوان الدرس بالعربية",bodyAr:"نص الدرس بالعربية",titleDe:"عنوان الدرس بالألمانية",bodyDe:"نص الدرس بالألمانية",
    save:"حفظ",cancel:"إلغاء",saved:"اتحفظت التغييرات.",unit:"وحدة الدرس",newUnit:"وحدة جديدة",order:"الترتيب داخل الخطة",
    preview:"معاينة النشر",previewLanguage:"لغة المعاينة",confirm:"انشر الدرس",live:"نُشر الدرس.",more:"عرض المزيد",refresh:"تحديث",
    originalAr:"النص الأصلي بالعربية",originalDe:"النص الأصلي بالألمانية"},
  de:{title:"Fächer und Unterricht",child:"Kind",subject:"Fach",newSubject:"Fach anlegen",editSubject:"Fach bearbeiten",archived:"Archiviert",
    archive:"Fach archivieren",code:"Fachkürzel",nameAr:"Name auf Arabisch",nameDe:"Name auf Deutsch",descAr:"Beschreibung auf Arabisch",descDe:"Beschreibung auf Deutsch",
    offering:"Klasse und Schuljahr",lessons:"Unterrichtsstunden",newLesson:"Unterricht planen",editLesson:"Entwurf bearbeiten",back:"Zurück zum Unterricht",
    noSubject:"Es sind keine Fächer verfügbar.",noLatest:"Noch kein gehaltener Unterricht erfasst.",noUpcoming:"Keine kommende Stunde veröffentlicht.",noLessons:"Für diese Klasse sind keine Stunden verfügbar.",noOfferings:"Für dieses Fach sind keine Klassen verfügbar.",
    planDay:"Geplanter Unterrichtstag",published:"Veröffentlicht am",draft:"Entwurf",draftChanges:"Entwurf mit unveröffentlichten Änderungen",
    delivered:"Zuletzt unterrichtet am",deliveryPending:"Unterrichtsdurchführung noch nicht erfasst",source:"Sprache des Originals",arabic:"Arabisch",german:"Deutsch",
    titleAr:"Titel auf Arabisch",bodyAr:"Unterrichtstext auf Arabisch",titleDe:"Titel auf Deutsch",bodyDe:"Unterrichtstext auf Deutsch",
    save:"Speichern",cancel:"Abbrechen",saved:"Änderungen gespeichert.",unit:"Unterrichtseinheit",newUnit:"Neue Einheit",order:"Reihenfolge im Plan",
    preview:"Veröffentlichung prüfen",previewLanguage:"Sprache der Vorschau",confirm:"Unterricht veröffentlichen",live:"Unterricht veröffentlicht.",more:"Weitere anzeigen",refresh:"Aktualisieren",
    originalAr:"Original auf Arabisch",originalDe:"Original auf Deutsch"},
} as const;

const children=childSummarySchema.array(),offerings=curriculumOffering.array(),subjects=curriculumSubject.array(),lessons=curriculumLesson.array();
const denied=(error:unknown)=>error instanceof ApiResponseError&&[401,403,404].includes(error.status);
const subjectName=(subject:CurriculumSubject,locale:Locale)=>locale==="ar"?subject.nameAr:subject.nameDe;
const guardianDate=(value:string,locale:Locale)=>new Intl.DateTimeFormat(locale==="de"?"de-DE":"ar-EG",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(value+"T12:00:00Z"));
const lessonLocationLabel=(locale:Locale,location?:CurriculumLesson["plannedLocation"])=>{if(!location)return locale==="ar"?"القاعة غير معروفة":"Raum nicht bekannt";const time=(minute:number)=>`${String(Math.floor(minute/60)).padStart(2,"0")}:${String(minute%60).padStart(2,"0")}`;return `${location.room.code} · ${locale==="ar"?location.room.nameAr:location.room.nameDe} · ${time(location.start)}–${time(location.end)} (${locale==="ar"?"حسب الجدول":"laut Stundenplan"})`;};
type LessonText=Pick<CurriculumLesson,"sourceLanguage"|"titleAr"|"bodyAr"|"titleDe"|"bodyDe">;

function localLesson(value:LessonText,locale:Locale){
  const localized=locale==="ar"?value.titleAr:value.titleDe;
  const language=localized?locale:value.sourceLanguage;
  return {language,title:language==="ar"?value.titleAr:value.titleDe,body:language==="ar"?value.bodyAr:value.bodyDe};
}

type GuardianCurriculumGroup={key:string;className:CurriculumOffering;current:boolean;subjects:CurriculumOffering[]};
type CurriculumAnchor={opener:string;offset:number;keyboard:boolean;scope?:string};

function guardianCurriculumGroups(items:CurriculumOffering[]):GuardianCurriculumGroup[]{
  const groups=new Map<string,GuardianCurriculumGroup>(),seen=new Set<string>();
  for(const item of items){
    if(seen.has(item.id)||typeof item.currentEnrollment!=="boolean"||item.canPlan||item.canPublish||item.canLog||item.canGrade)
      throw new ApiResponseError(422,"unavailable","error.unavailable");
    seen.add(item.id);
    const key=`${item.yearId}/${item.classId}`;
    const previous=groups.get(key);
    if(previous){
      const {className}=previous;
      if(item.yearStart!==className.yearStart||item.yearEnd!==className.yearEnd||item.classCode!==className.classCode)
        throw new ApiResponseError(422,"unavailable","error.unavailable");
      previous.current||=item.currentEnrollment;previous.subjects.push(item);
    }else groups.set(key,{key,className:item,current:item.currentEnrollment,subjects:[item]});
  }
  return [...groups.values()];
}

function guardianCurriculumGroup(groups:GuardianCurriculumGroup[],selected:string){
  return selected?groups.find(group=>group.key===selected):groups.find(group=>group.current)??groups[0];
}

async function loadGuardianCurriculum(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<CurriculumOffering[]>>){
  const {data}=await read(path);
  guardianCurriculumGroups(data);
  return data;
}

function localPreview(value:NonNullable<CurriculumOffering["lastTaught"]>,locale:Locale){
  const language=(locale==="ar"?value.titleAr:value.titleDe)?locale:value.sourceLanguage;
  return {language,title:language==="ar"?value.titleAr:value.titleDe};
}

function guardianHistoryRows(rows:CurriculumLesson[],offering:string){
  const current=new Map<string,CurriculumLesson>();
  for(const row of rows){
    if(row.offeringId!==offering||!row.publicationId||!row.publishedAt||row.publishedRevision===null||row.canEdit||row.canPublish)
      return undefined;
    const previous=current.get(row.id);
    if(previous&&(previous.publicationId!==row.publicationId||previous.publishedRevision!==row.publishedRevision))return undefined;
    if(!previous)current.set(row.id,row);
  }
  return [...current.values()];
}

type TeacherCreateScope={offering:string;subject:string;units:CurriculumLesson[]};
type TeacherProgramLease={offering:string;subject:string;revision:number};

function exactTeacherCurriculumChoice<T extends {id:string}>(items:T[],requested:string){
  return requested?items.find(item=>item.id===requested):items[0];
}

function teacherCurriculumRows(rows:CurriculumLesson[],offering:string){
  const seen=new Map<string,CurriculumLesson>();
  for(const item of rows){
    if(item.offeringId!==offering)return undefined;
    const previous=seen.get(item.id);
    if(previous&&previous.revision!==item.revision)return undefined;
    if(!previous)seen.set(item.id,item);
  }
  return [...seen.values()];
}

export function Curriculum({locale}:{
  locale:Locale;initialChild?:string;initialLesson?:string;
}){
  const {persona}=useAccountScope(),text=words[locale],guardian=persona==="guardian";
  const route=useSearchParams(),guardianSelection=useGuardianSelection();
  const requestedChild=route.get("child");
  const explicitChild=z.uuid().safeParse(requestedChild).data;
  const invalidChild=requestedChild!==null&&!explicitChild;
  const routeLesson=z.uuid().safeParse(route.get("lesson")).data;
  const [revision,setRevision]=useState(0);
  const childOptions=useTimetableRead(guardian?"/me/children?limit=100":null,children,revision,loadCurriculumChildren);
  useEffect(()=>{
    const refresh=()=>setRevision((n)=>n+1);
    window.addEventListener("focus",refresh);window.addEventListener("online",refresh);
    return ()=>{window.removeEventListener("focus",refresh);window.removeEventListener("online",refresh);};
  },[]);
  const linked=childOptions.value?.data;
  const childReady=guardian&&guardianSelection.ready&&!!linked&&!childOptions.pending&&!childOptions.value?.error&&childOptions.value?.readRevision===revision;
  const selected=guardian&&guardianSelection.ready&&!invalidChild?(explicitChild?linked?.find(item=>item.id===explicitChild):
    authorizedChild(linked,undefined,guardianSelection.childId)):undefined;
  const childRefused=childReady&&(invalidChild||!!explicitChild&&!selected);
  useLayoutEffect(()=>{
    if(childReady&&selected?.id&&guardianSelection.childId!==selected.id)guardianSelection.rememberChild(selected.id);
  },[childReady,selected?.id,guardianSelection.childId,guardianSelection.rememberChild]);
  function chooseCurriculumChild(id:string){
    if(!childReady||selected?.id===id||!linked?.some(item=>item.id===id))return;
    const here=window.location.pathname+window.location.search+window.location.hash;
    const next=guardianSelectionLocation(here,id);
    if(next&&next!==here)window.history.replaceState(null,"",next);
  }
  const offline=guardian&&!childOptions.value?.data&&!!childOptions.value?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(childOptions.value.error);
  return <>
    <h1>{text.title}</h1>
    {guardian&&(offline?<AsyncSurface locale={locale} state={{kind:"offline",retry:childOptions.retry}}/>:
      <TimetableRead result={childOptions} locale={locale} shape="roster" showRefresh>{(items)=>items.length?
        <div className="guardian-inline-scope"><GuardianChildMenu locale={locale} choices={items} selected={selected}
          enabled={childReady} onSelect={chooseCurriculumChild}/></div>:
        !childRefused&&childReady?<AsyncSurface locale={locale} state={{kind:"empty"}}/>:null}</TimetableRead>)}
    {childRefused&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
    {(!guardian||selected&&!childRefused)&&<CurriculumCatalog key={selected?.id??persona} locale={locale} revision={revision}
      child={selected?.id} scopeReady={childReady}
      initialLesson={routeLesson}/>}
  </>;
}

function CurriculumCatalog({locale,child,revision,initialLesson,scopeReady}:{locale:Locale;child?:string;revision:number;initialLesson?:string;scopeReady:boolean}){
  const text=words[locale],{persona}=useAccountScope();
  const childFilter=child?`&childId=${child}`:"",childQuery=child?`?childId=${child}`:"";
  const [changed,setChanged]=useState(0);
  const [subject,setSubject]=useState("");
  const [editSubject,setEditSubject]=useState<"new"|"current">();
  const [lesson,setLesson]=useState(initialLesson);
  const [createLesson,setCreateLesson]=useState(false);
  const [teacherCreateScope,setTeacherCreateScope]=useState<TeacherCreateScope>();
  const [createBusy,setCreateBusy]=useState(false);
  const [teacherProgramLease,setTeacherProgramLease]=useState<TeacherProgramLease>();
  const teacherCurriculumAnchor=useRef<CurriculumAnchor|null>(null),teacherLessonHeading=useRef<HTMLHeadingElement>(null);
  const teacherCatalog=!child&&persona==="teacher";
  const [offering,setOffering]=useState("");
  const [enrollment,setEnrollment]=useState("");
  const guardianCurriculumAnchor=useRef<CurriculumAnchor|null>(null);
  const guardianBrowse=useRef<HTMLElement>(null);
  const historyHeading=useRef<HTMLHeadingElement>(null),historyFocused=useRef<string|undefined>(undefined);
  const historyOrigin=useRef<CurriculumAnchor|null>(null);
  const [guardianHistoryLease,setGuardianHistoryLease]=useState<{offering:string;revision:number}>();
  const overviewDetail=useRef<{id:string;offering:string}|undefined>(undefined);
  const lessonExit=useRef<LessonExitGate|null>(null);
  const lastDirect=useRef(initialLesson);
  useEffect(()=>{
    if(lastDirect.current===initialLesson)return;
    const prior=lastDirect.current;
    lastDirect.current=initialLesson;
    setLesson(value=>initialLesson??(value===prior?undefined:value));
  },[initialLesson]);
  const refresh=revision+changed;
  const catalog=useAcademicPage(child?null:`/academics/subjects?limit=100${childFilter}`,subjects,refresh,teacherCatalog,teacherCatalog);
  const available=useTimetableRead(`/academics/offerings${childQuery}`,offerings,refresh,
    child?loadGuardianCurriculum:undefined,false,!!child&&!scopeReady);
  const guardianOfferingsCurrent=!!child&&scopeReady&&!!available.value?.data&&!available.pending&&!available.value.error
    &&available.value.readRevision===refresh;
  const options=catalog.visible?.items??[];
  const selected=teacherCatalog?exactTeacherCurriculumChoice(options,subject):subject?options.find(item=>item.id===subject):child?undefined:options[0];
  const picked=selected?.id;
  const loadTeacherSubject=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<CurriculumSubject>>)=>{
    const {data}=await read(path);
    if(data.id!==picked)throw new ApiResponseError(404,"not_found","error.notFound");
    return data;
  },[picked]);
  const current=useTimetableRead(picked?`/academics/subjects/${picked}${childQuery}`:null,curriculumSubject,refresh,teacherCatalog?loadTeacherSubject:undefined);
  const validOfferings=available.value?.data?.filter(value=>value.subjectId===picked)??[];
  const chosen=child?available.value?.data?.find(value=>value.id===offering):teacherCatalog?
    exactTeacherCurriculumChoice(validOfferings,offering):validOfferings.find(value=>value.id===offering)??validOfferings[0];
  const teacherCatalogReady=teacherCatalog&&!!catalog.visible?.items&&catalog.visible.refresh===refresh&&
    !catalog.visible.error&&catalog.notice===undefined&&!catalog.busy;
  const teacherSubjectCurrent=teacherCatalogReady&&!!picked&&current.value?.data?.id===picked&&
    current.value?.readRevision===refresh&&!current.pending&&!current.value.error;
  const teacherOfferingCurrent=teacherSubjectCurrent&&!!available.value?.data&&!available.pending&&!available.value.error&&available.value.readRevision===refresh;
  const teacherPlanScope=teacherOfferingCurrent&&!!chosen?.canPlan&&!current.value?.data?.archived;
  const timelyTeacherProgram=teacherOfferingCurrent&&!!chosen&&!!picked;
  useLayoutEffect(()=>{
    if(timelyTeacherProgram&&chosen&&picked)setTeacherProgramLease(last=>last?.offering===chosen.id&&last.subject===picked&&last.revision===refresh?
      last:{offering:chosen.id,subject:picked,revision:refresh});
  },[timelyTeacherProgram,chosen?.id,picked,refresh]);
  const staffLease=timelyTeacherProgram&&chosen&&picked?{offering:chosen.id,subject:picked,revision:refresh}:
    teacherProgramLease?.offering===chosen?.id&&teacherProgramLease?.subject===picked?teacherProgramLease:undefined;
  const historyRevoked=!!child&&!!offering&&(denied(available.value?.error)||guardianOfferingsCurrent&&!chosen);
  const allowedHistory=!!child&&!!chosen&&guardianOfferingsCurrent;
  useLayoutEffect(()=>{
    if(allowedHistory&&chosen)setGuardianHistoryLease(previous=>previous?.offering===chosen.id&&previous.revision===refresh?previous:{offering:chosen.id,revision:refresh});
  },[allowedHistory,chosen?.id,refresh]);
  const historyLease=allowedHistory&&chosen?{offering:chosen.id,revision:refresh}:
    guardianHistoryLease?.offering===offering?guardianHistoryLease:undefined;
  const programScope=child?(historyRevoked?undefined:historyLease?.offering):teacherCatalog?staffLease?.offering:chosen?.id;
  const programPath=programScope?`/academics/lessons?limit=25&offeringId=${encodeURIComponent(programScope)}${childFilter}` as const:null;
  const programVersion=child?historyLease?.revision??refresh:teacherCatalog?staffLease?.revision??refresh:refresh;
  const program=useAcademicPage(programPath,lessons,programVersion,!!child||teacherCatalog,!!child||teacherCatalog);
  const teacherRows=teacherCatalog&&program.visible?.items&&programScope?teacherCurriculumRows(program.visible.items,programScope):undefined;
  const teacherLessonCurrent=timelyTeacherProgram&&!!teacherRows&&program.visible?.refresh===refresh&&!program.visible.error&&
    program.notice===undefined&&!program.busy;
  const teacherCanPlan=teacherPlanScope&&teacherLessonCurrent;
  const teacherScopeKey=teacherCatalog&&picked&&chosen?`${picked}:${chosen.id}`:undefined;
  const historyRows=child&&program.visible?.items&&programScope?guardianHistoryRows(program.visible.items,programScope):undefined;
  const historyCurrent=allowedHistory&&!historyRevoked&&!!historyRows&&program.visible?.refresh===refresh
    &&!program.visible.error&&program.notice===undefined&&!program.busy;
  const previewOffering=overviewDetail.current?.id===lesson?overviewDetail.current?.offering:undefined;
  const loadExactLesson=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<CurriculumLesson>>)=>{
    const {data}=await read(path);
    if(data.id!==lesson||previewOffering&&data.offeringId!==previewOffering||child&&!guardianLessonPublished(data))
      throw new ApiResponseError(404,"not_found","error.notFound");
    return data;
  },[child,lesson,previewOffering]);
  const detail=useTimetableRead(lesson?`/academics/lessons/${lesson}${childQuery}`:null,curriculumLesson,refresh,loadExactLesson,false,!!child&&!scopeReady);
  const inc=()=>setChanged((n)=>n+1);

  function restoreCurriculumAnchor(){
    const anchor=guardianCurriculumAnchor.current;
    if(!anchor)return;
    const host=document.getElementById("school-content");
    if(host)host.scrollTop=anchor.offset;
    if(anchor.keyboard){
      const trigger=document.getElementById(anchor.opener);
      (trigger instanceof HTMLButtonElement&&trigger.getAttribute("aria-disabled")!=="true"?trigger:guardianBrowse.current)?.focus({preventScroll:true});
    }
    guardianCurriculumAnchor.current=null;
  }
  useLayoutEffect(()=>{if(guardianOfferingsCurrent&&!lesson&&!offering)restoreCurriculumAnchor();},[guardianOfferingsCurrent,lesson,offering]);
  function openGuardian(value:string,kind:"lesson"|"history",origin:HTMLButtonElement,keyboard:boolean,sourceOffering:string){
    if(!guardianOfferingsCurrent)return;
    guardianCurriculumAnchor.current={opener:origin.id,offset:document.getElementById("school-content")?.scrollTop??0,keyboard};
    if(kind==="history")setOffering(value);
    else{overviewDetail.current={id:value,offering:sourceOffering};setLesson(value);}
  }

  function requestCurriculumExit(action:()=>void,origin?:HTMLElement){
    if(lessonExit.current)lessonExit.current.requestExit(action,origin);else action();
  }
  function returnCurriculum(origin?:HTMLElement){
    requestCurriculumExit(()=>{
      if(lesson){
        const url=new URL(window.location.href);
        if(url.searchParams.get("lesson")===lesson){url.searchParams.delete("lesson");window.history.replaceState(null,"",url);}
        overviewDetail.current=undefined;setLesson(undefined);return;
      }
      setOffering("");historyOrigin.current=null;historyFocused.current=undefined;
    },origin);
  }
  const backInShell=useAcademicBack("curriculum",!!lesson||!!child&&!!offering,returnCurriculum);
  function restoreHistoryAnchor(){
    const anchor=historyOrigin.current;
    if(!anchor)return;
    const host=document.getElementById("school-content");
    if(host)host.scrollTop=anchor.offset;
    if(anchor.keyboard){
      const trigger=document.getElementById(anchor.opener);
      (trigger instanceof HTMLButtonElement&&trigger.getAttribute("aria-disabled")!=="true"?trigger:historyHeading.current)?.focus({preventScroll:true});
    }
    historyOrigin.current=null;
  }
  useLayoutEffect(()=>{
    if(!offering){historyFocused.current=undefined;return;}
    if(lesson||!historyCurrent)return;
    if(historyOrigin.current)restoreHistoryAnchor();
    else if(historyFocused.current!==offering){historyHeading.current?.focus({preventScroll:true});}
    historyFocused.current=offering;
  },[offering,lesson,historyCurrent]);
  function restoreTeacherCurriculum(){
    const anchor=teacherCurriculumAnchor.current;
    if(!anchor)return;
    if(!teacherScopeKey||anchor.scope!==teacherScopeKey){teacherCurriculumAnchor.current=null;return;}
    const host=document.getElementById("school-content");
    if(host)host.scrollTop=anchor.offset;
    if(anchor.keyboard){
      const trigger=document.getElementById(anchor.opener);
      (trigger instanceof HTMLButtonElement&&!trigger.disabled&&trigger.getAttribute("aria-disabled")!=="true"?trigger:teacherLessonHeading.current)?.focus({preventScroll:true});
    }
    teacherCurriculumAnchor.current=null;
  }
  useLayoutEffect(()=>{if(teacherCatalog&&!lesson&&!teacherCreateScope&&teacherLessonCurrent)restoreTeacherCurriculum();},
    [teacherCatalog,lesson,teacherCreateScope,teacherLessonCurrent,teacherScopeKey]);
  function captureTeacherCurriculum(trigger:HTMLButtonElement,keyboard:boolean){
    if(teacherScopeKey)teacherCurriculumAnchor.current={opener:trigger.id,offset:document.getElementById("school-content")?.scrollTop??0,keyboard,scope:teacherScopeKey};
  }
  const detailCurrent=!!lesson&&(!child||scopeReady)&&detail.value?.data?.id===lesson
    &&detail.value.readRevision===refresh&&!detail.pending&&!detail.value.error&&!historyRevoked;
  const detailOffline=!detail.value?.data&&!!detail.value?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(detail.value.error);
  if(lesson)return <>
    {!backInShell&&<NativeButton onClick={event=>returnCurriculum(event.currentTarget)}>{text.back}</NativeButton>}
    {historyRevoked?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:
    detailOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:detail.retry}}/>:
    <TimetableRead locale={locale} result={detail} shape="detail" showRefresh>{(value)=><LessonDetails locale={locale} key={value.id}
      context={available.value?.data?.find((item)=>item.id===value.offeringId)} value={value} current={detailCurrent}
      changed={inc} gate={lessonExit}/>}</TimetableRead>}
  </>;

  if(child&&offering){
    const availabilityError=!program.visible?.items?available.value?.error:undefined;
    const coldError=program.visible?.error??availabilityError;
    const offline=!program.visible?.items&&!!coldError&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(coldError);
    const mismatch=!!program.visible?.items&&!historyRows;
    const subject=locale==="ar"?chosen?.subjectNameAr??chosen?.subjectNameDe:chosen?.subjectNameDe??chosen?.subjectNameAr;
    return <section className="auth-card auth-form guardian-academic-list" data-curriculum-history>
      {!backInShell&&<NativeButton onClick={event=>returnCurriculum(event.currentTarget)}>{locale==="ar"?"كل المواد":"Alle Fächer"}</NativeButton>}
      <h2 ref={historyHeading} tabIndex={-1}><bdi>{subject??text.lessons}</bdi></h2>
      {chosen&&<p><bdi>{offeringText(chosen,locale)}</bdi></p>}
      {allowedHistory&&!historyRevoked&&<NativeButton disabled={program.busy} onClick={inc}>{text.refresh}</NativeButton>}
      {program.refreshing&&program.visible?.items&&<p role="status">{dictionary(locale).loading}</p>}
      {historyRows&&!historyCurrent&&<p role="status">{dictionary(locale).readOnly}</p>}
      {program.notice!==undefined&&program.visible?.confirmedAt&&<ConfirmedAt locale={locale} value={program.visible.confirmedAt}/>}
      {historyRevoked||mismatch?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:
        offline?<AsyncSurface locale={locale} state={{kind:"offline",retry:availabilityError?available.retry:program.retry}}/>:
        availabilityError?<AcademicReadError locale={locale} error={availabilityError} retry={available.retry}/>:
        !allowedHistory&&!program.visible?.items?<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"list"}}/>:
        historyRows?.length===0&&!historyCurrent?
          program.notice!==undefined?<AcademicReadError locale={locale} error={program.notice} retry={program.retry}/>:null:
        <AcademicPageItems locale={locale} page={program} emptyMessage={text.noLessons} moreDisabled={!historyCurrent}>{()=>
          <ul className="group-list">{historyRows?.map(value=>{
            const local=localLesson(value,locale);
            const rowId=`curriculum-history-row-${value.id}`;
            return <li key={value.id}>
              <button type="button" id={rowId} className="reference-curriculum-row"
                aria-disabled={!historyCurrent||undefined} onClick={event=>{
                  if(!historyCurrent)return;
                  historyOrigin.current={opener:rowId,offset:document.getElementById("school-content")?.scrollTop??0,keyboard:event.detail===0};
                  overviewDetail.current={id:value.id,offering:value.offeringId};setLesson(value.id);
                }}>
                <span><strong><bdi lang={local.language} dir="auto">{local.title}</bdi></strong>
                  {value.plannedDate&&<small>{text.planDay} · <bdi>{guardianDate(value.plannedDate,locale)}</bdi></small>}
                  {value.latestDeliveryDate?<small>{text.delivered} · <bdi>{guardianDate(value.latestDeliveryDate,locale)}</bdi></small>:
                    <small>{text.deliveryPending}</small>}
                  <small><bdi>{lessonLocationLabel(locale,value.latestDeliveryDate?value.deliveryLocation:value.plannedLocation)}</bdi></small>
                </span><Icon name="chevron"/>
              </button>
            </li>;
          })}</ul>}
        </AcademicPageItems>}
    </section>;
  }

  const guardianOfferingsOffline=!!child&&!available.value?.data&&!!available.value?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(available.value.error);
  if(child)return guardianOfferingsOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:available.retry}}/>:
     <TimetableRead locale={locale} result={available} shape="roster" showRefresh>{items=>{
    const groups=guardianCurriculumGroups(items);
    const active=guardianCurriculumGroup(groups,enrollment);
    const date=(value:string)=>guardianDate(value,locale);
    const groupScopeReady=guardianOfferingsCurrent&&!!active;
    const previewRow=(label:string,value:CurriculumOffering["lastTaught"],sourceOffering:string,kind:"last"|"next")=>{
      const bound= value?localPreview(value,locale):undefined;
      const content=<span><strong>{label}</strong>{value&&bound?<><bdi lang={bound.language} dir="auto">{bound.title}</bdi>
        <small><bdi>{date(value.date)}</bdi> · <bdi>{lessonLocationLabel(locale,value.location)}</bdi></small></>:
        <small>{kind==="last"?text.noLatest:text.noUpcoming}</small>}</span>;
      return value?<button type="button" id={`curriculum-${sourceOffering}-${kind}`} className="reference-curriculum-row"
        aria-disabled={!groupScopeReady||undefined} onClick={event=>{if(groupScopeReady)openGuardian(value.id,"lesson",event.currentTarget,event.detail===0,sourceOffering);}}>
        {content}<Icon name="chevron"/></button>:<div className="reference-curriculum-row">{content}</div>;
    };
    return <section className="reference-curriculum" ref={guardianBrowse} tabIndex={-1} aria-label={text.title}>
      {groups.length>0&&(groups.length>1||!active)&&<label>{text.offering}<NativeScopeSelect value={active?.key??""} disabled={!guardianOfferingsCurrent}
        onChange={event=>{const value=event.target.value;if(guardianOfferingsCurrent&&groups.some(item=>item.key===value))setEnrollment(value);}}>
        {!active&&<option value="">{dictionary(locale).choose}</option>}
        {groups.map(({key,className:item})=><option key={key} value={key}>
          {[locale==="ar"?item.classNameAr:item.classNameDe,item.classCode,`${item.yearStart.slice(0,4)}–${item.yearEnd.slice(0,4)}`].join(" · ")}
        </option>)}
      </NativeScopeSelect></label>}
      {!guardianOfferingsCurrent&&items.length>0&&<p role="status">{dictionary(locale).readOnly}</p>}
      {!active?(guardianOfferingsCurrent?(!enrollment?<AsyncSurface locale={locale} state={{kind:"empty",message:text.noSubject}}/>:
        <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>):null):active.subjects.map(item=>{
        const subject=locale==="ar"?item.subjectNameAr??item.subjectNameDe:item.subjectNameDe??item.subjectNameAr;
        return <section key={item.id}><h2><bdi>{subject??item.classCode}</bdi></h2><div className="reference-curriculum-group">
          {previewRow(locale==="ar"?"آخر درس":"Zuletzt unterrichtet",item.lastTaught,item.id,"last")}
          {previewRow(locale==="ar"?"الدرس القادم":"Nächste Stunde",item.nextPlanned,item.id,"next")}
          <button type="button" id={`curriculum-${item.id}-history`} className="reference-curriculum-row"
            aria-disabled={!groupScopeReady||undefined} onClick={event=>{if(groupScopeReady)openGuardian(item.id,"history",event.currentTarget,event.detail===0,item.id);}}>
            <span>{locale==="ar"?"سجل الدروس":"Unterrichtsverlauf"}</span><Icon name="chevron"/></button>
        </div></section>;
      })}
    </section>;
  }}</TimetableRead>;
  if(teacherCatalog){
    const subjectLost=teacherCatalogReady&&!!subject&&!selected;
    const offeringLost=teacherOfferingCurrent&&!!offering&&!chosen;
    const catalogOffline=!catalog.visible?.items&&!!catalog.visible?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(catalog.visible.error);
    const programOffline=!program.visible?.items&&!!program.visible?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(program.visible.error);
    const offeringOffline=!available.value?.data&&!!available.value?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&!denied(available.value.error);
    return <>
      <section className="auth-card auth-form teacher-academic-panel" data-teacher-curriculum>
        <h2>{text.subject}</h2>
        {catalogOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:catalog.retry}}/>:
          catalog.visible?.error?<AcademicReadError locale={locale} error={catalog.visible.error} retry={catalog.retry}/>:
          !catalog.visible?.items?<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"roster"}}/>:
          options.length>0?<label className="academic-course-scope">{text.subject}
            <NativeScopeSelect value={picked??""} disabled={!teacherCatalogReady||createBusy} onChange={event=>{
              const id=event.target.value;
              if(!teacherCatalogReady||!options.some(item=>item.id===id))return;
              requestCurriculumExit(()=>{setSubject(id);setOffering("");setTeacherCreateScope(undefined);},event.currentTarget);
            }}>
              {!picked&&<option value="">{dictionary(locale).choose}</option>}
              {[...new Map(options.map(item=>[item.id,item])).values()].map(item=><option key={item.id} value={item.id}>{subjectName(item,locale)}</option>)}
            </NativeScopeSelect>
            <AcademicScopeValue>{selected?subjectName(selected,locale):dictionary(locale).choose}</AcademicScopeValue>
          </label>:teacherCatalogReady?<AsyncSurface locale={locale} state={{kind:"empty",message:text.noSubject}}/>:null}
        {catalog.notice!==undefined&&<AcademicReadError locale={locale} error={catalog.notice} retry={catalog.retry}/>}
        {catalog.notice!==undefined&&catalog.visible?.confirmedAt&&<ConfirmedAt locale={locale} value={catalog.visible.confirmedAt}/>}
        {catalog.visible?.cursor&&<NativeButton disabled={!teacherCatalogReady||createBusy} busy={catalog.busy} busyLabel={dictionary(locale).loading}
          onClick={()=>void catalog.more()}>{text.more}</NativeButton>}
        {subjectLost&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
        {picked&&<TimetableRead locale={locale} result={current} shape="detail" showRefresh>{value=><>
          <h3><bdi>{subjectName(value,locale)}</bdi>{value.archived&&<> · <small>{text.archived}</small></>}</h3>
          <p dir="auto">{locale==="ar"?value.descriptionAr:value.descriptionDe}</p>
        </>}</TimetableRead>}
      </section>
      {(picked||teacherCreateScope)&&<section className="auth-card auth-form teacher-academic-panel teacher-academic-work">
        <h2 ref={teacherLessonHeading} tabIndex={-1}>{text.lessons}</h2>
        {picked&&(offeringOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:available.retry}}/>:
          <TimetableRead locale={locale} result={available} shape="roster" showRefresh>{()=>validOfferings.length>0?
            <label className="academic-course-scope">{text.offering}
              <NativeScopeSelect value={chosen?.id??""} disabled={!teacherOfferingCurrent||createBusy} onChange={event=>{
                const id=event.target.value;
                if(!teacherOfferingCurrent||!validOfferings.some(item=>item.id===id))return;
                requestCurriculumExit(()=>{setOffering(id);setTeacherCreateScope(undefined);},event.currentTarget);
              }}>
                {!chosen&&<option value="">{dictionary(locale).choose}</option>}
                {validOfferings.map(option=><option value={option.id} key={option.id}>{offeringText(option,locale)}</option>)}
              </NativeScopeSelect>
              {chosen&&<AcademicOfferingScope offering={chosen} locale={locale}/>}
            </label>:teacherOfferingCurrent?<AsyncSurface locale={locale} state={{kind:"empty",message:text.noOfferings}}/>:null}
          </TimetableRead>)}
        {offeringLost&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
        {teacherCreateScope?<LessonEditor key={teacherCreateScope.offering} locale={locale} offering={teacherCreateScope.offering}
          units={teacherCreateScope.units} current={teacherCanPlan&&chosen?.id===teacherCreateScope.offering&&picked===teacherCreateScope.subject}
          gate={lessonExit} reload={inc} cancel={()=>setTeacherCreateScope(undefined)} onPending={setCreateBusy}
          saved={id=>{overviewDetail.current={id,offering:teacherCreateScope.offering};setTeacherCreateScope(undefined);setLesson(id);inc();}}/>:
        chosen&&<>
          {chosen.canPlan&&<NativeButton id="teacher-curriculum-create" className="teacher-academic-create" variant="primary" disabled={!teacherCanPlan}
            onClick={event=>{
              if(!teacherCanPlan||!picked)return;
              captureTeacherCurriculum(event.currentTarget,event.detail===0);
              setTeacherCreateScope({offering:chosen.id,subject:picked,units:teacherRows??[]});
            }}>{text.newLesson}</NativeButton>}
          {teacherRows&&!teacherLessonCurrent&&<p role="status">{dictionary(locale).readOnly}</p>}
          {program.notice!==undefined&&program.visible?.confirmedAt&&<ConfirmedAt locale={locale} value={program.visible.confirmedAt}/>}
          {program.refreshing&&teacherRows&&<p role="status">{dictionary(locale).loading}</p>}
          {program.visible?.items&&!teacherRows?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:
            programOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:program.retry}}/>:
            teacherRows?.length===0&&!teacherLessonCurrent?
              program.notice!==undefined?<AcademicReadError locale={locale} error={program.notice} retry={program.retry}/>:null:
            <AcademicPageItems locale={locale} page={program} emptyMessage={text.noLessons} moreDisabled={!teacherLessonCurrent}>{()=>
              <ul className="group-list">{teacherRows?.map(value=>{
                const local=localLesson(value,locale);
                return <li key={value.id}><button type="button" className="group-row" id={`teacher-curriculum-lesson-${value.id}`}
                  aria-disabled={!teacherLessonCurrent||undefined} onClick={event=>{
                    if(!teacherLessonCurrent)return;
                    captureTeacherCurriculum(event.currentTarget,event.detail===0);
                    overviewDetail.current={id:value.id,offering:chosen.id};setLesson(value.id);
                  }}>
                  <bdi lang={local.language} dir="auto">{local.title}</bdi>
                  {value.plannedDate&&<small><bdi>{guardianDate(value.plannedDate,locale)}</bdi></small>}
                  <small>{!value.publishedAt?text.draft:value.publishedRevision!==value.revision?text.draftChanges:text.published}</small>
                </button></li>;
              })}</ul>}
            </AcademicPageItems>}
        </>}
      </section>}
    </>;
  }
  return <>
    <section className={persona==="teacher" ? "auth-card auth-form teacher-academic-panel" : "auth-card auth-form"}>
      <h2>{text.subject}</h2>
      {catalog.visible?.error?<AcademicReadError locale={locale} error={catalog.visible.error} retry={catalog.retry}/>:
        !catalog.visible?.items?<AsyncSurface locale={locale} state={{kind:"initialLoading"}}/>:
        options.length?<label className={persona !== "admin" ? "academic-course-scope" : undefined}>{text.subject}<select value={picked??""} onChange={(event)=>{
          const id=event.target.value;
          requestCurriculumExit(()=>{setSubject(id);setOffering("");setEditSubject(undefined);setCreateLesson(false);},event.currentTarget);
        }}>
          {!picked&&<option value="">{dictionary(locale).choose}</option>}
          {options.map((value)=><option key={value.id} value={value.id}>{subjectName(value,locale)}</option>)}
        </select>
        {persona !== "admin" && <AcademicScopeValue>{selected ? subjectName(selected, locale) : dictionary(locale).choose}</AcademicScopeValue>}
        </label>:<p>{text.noSubject}</p>}
      {catalog.visible?.cursor&&<NativeButton type="button" busy={catalog.busy} busyLabel={dictionary(locale).loading} onClick={()=>void catalog.more()}>{text.more}</NativeButton>}
      {catalog.notice!==undefined&&<p role="alert">{timetableError(locale,catalog.notice)}</p>}
      {picked&&<TimetableRead locale={locale} result={current}>{(value)=><>
        <h3><bdi>{subjectName(value,locale)}</bdi> {value.archived&&<small>{text.archived}</small>}</h3>
        <p>{locale==="ar"?value.descriptionAr:value.descriptionDe}</p>
        {persona==="admin"&&<button className="plain-button" onClick={()=>setEditSubject("current")}>{text.editSubject}</button>}
      </>}</TimetableRead>}
      {persona==="admin"&&<button className="plain-button" onClick={()=>setEditSubject("new")}>{text.newSubject}</button>}
      {editSubject&&(editSubject==="new"||current.value?.data)&&<SubjectEditor locale={locale} key={editSubject==="new"?"new":picked}
        item={editSubject==="current"?current.value?.data:undefined} cancel={()=>setEditSubject(undefined)}
        saved={(id)=>{setSubject(id);setEditSubject(undefined);inc();}}/>}
    </section>
    {picked&&<section className={persona==="teacher" ? "auth-card auth-form teacher-academic-panel teacher-academic-work" : "auth-card auth-form"}>
      <h2>{text.lessons}</h2>
      <TimetableRead locale={locale} result={available}>{()=>validOfferings.length?<label className={persona !== "admin" ? "academic-course-scope" : undefined}>{text.offering}<select value={chosen?.id??""} onChange={(event)=>{
        const id=event.target.value;
        requestCurriculumExit(()=>{setOffering(id);setCreateLesson(false);},event.currentTarget);
      }}>
        {validOfferings.map((option)=><option value={option.id} key={option.id}>{offeringText(option,locale)}</option>)}
      </select>
      {persona !== "admin" && chosen && <AcademicOfferingScope offering={chosen} locale={locale}/>}
      </label>:<p>{text.noOfferings}</p>}</TimetableRead>
      {chosen&&(program.visible?.error?<AcademicReadError locale={locale} error={program.visible.error} retry={program.retry}/>:
        !program.visible?.items?<AsyncSurface locale={locale} state={{kind:"initialLoading"}}/>:<>
          {program.visible.items.length?<ul className="group-list">{program.visible.items.map((value)=><li key={value.id}>
            <button className="group-row" onClick={()=>{overviewDetail.current={id:value.id,offering:chosen.id};setLesson(value.id);}}><bdi>{localLesson(value,locale).title}</bdi>
              {value.plannedDate&&<bdi dir="ltr">{value.plannedDate}</bdi>}
            </button>
          </li>)}</ul>:<p>{text.noLessons}</p>}
          {program.visible.cursor&&<NativeButton type="button" busy={program.busy} busyLabel={dictionary(locale).loading} onClick={()=>void program.more()}>{text.more}</NativeButton>}
          {program.notice!==undefined&&<p role="alert">{timetableError(locale,program.notice)}</p>}
        </>)}
      {chosen?.canPlan&&(persona!=="teacher"||!createLesson)&&<button className={persona==="teacher"?"primary-button teacher-academic-create":"plain-button"} onClick={()=>setCreateLesson(true)}>{text.newLesson}</button>}
      {chosen?.canPlan&&createLesson&&<LessonEditor key={chosen.id} locale={locale} offering={chosen.id}
        units={program.visible?.items??[]} current={!!chosen.canPlan&&!available.pending&&!available.value?.error&&available.value?.readRevision===refresh}
        gate={lessonExit} reload={inc} cancel={()=>setCreateLesson(false)} saved={(id)=>{overviewDetail.current={id,offering:chosen.id};setCreateLesson(false);setLesson(id);inc();}}/>}
    </section>}
  </>;
}

function SubjectEditor({locale,item,cancel,saved}:{locale:Locale;item?:CurriculumSubject;cancel:()=>void;saved:(id:string)=>void}){
  const text=words[locale],command=useSchoolCommand("admin");
  const [base]=useState(item?.revision);
  const [value,setValue]=useState(item??{code:"",nameAr:"",nameDe:"",descriptionAr:"",descriptionDe:"",archived:false});
  const [busy,setBusy]=useState(false),[message,setMessage]=useState("");
  async function save(event:FormEvent){
    event.preventDefault();
    const input=item?curriculumSubjectChange.safeParse({...value,revision:base}):curriculumSubjectCreate.safeParse(value);
    if(!input.success){setMessage(dictionary(locale)["error.validation"]);return;}
    setBusy(true);setMessage("");
    try{
      const result=await command(item?`/academics/subjects/${item.id}`:"/academics/subjects",item?"PATCH":"POST",input.data,curriculumSubject);
      saved(result.id);
    }catch(error){setMessage(timetableError(locale,error));}
    finally{setBusy(false);}
  }
  return <form className="auth-form" onSubmit={save}>
    <ActiveTask/>
    {!item&&<label>{text.code}<input value={value.code} required maxLength={24} dir="ltr" onChange={(event)=>setValue({...value,code:event.target.value.toUpperCase()})}/></label>}
    {(["nameAr","nameDe"] as const).map((key)=><label key={key}>{text[key]}<input value={value[key]} required maxLength={160} dir={key.endsWith("Ar")?"rtl":"ltr"}
      onChange={(event)=>setValue({...value,[key]:event.target.value})}/></label>)}
    {(["descriptionAr","descriptionDe"] as const).map((key)=><label key={key}>{key.endsWith("Ar")?text.descAr:text.descDe}
      <textarea value={value[key]} maxLength={3000} dir={key.endsWith("Ar")?"rtl":"ltr"} onChange={(event)=>setValue({...value,[key]:event.target.value})}/>
    </label>)}
    {item&&<label><input type="checkbox" checked={value.archived} onChange={(event)=>setValue({...value,archived:event.target.checked})}/>{text.archive}</label>}
    {message&&<p role="alert">{message}</p>}
    <div className="header-actions">
      <NativeButton type="submit" variant="primary" busy={busy} busyLabel={locale==="ar"?"جارٍ الحفظ":"Wird gespeichert"}>{text.save}</NativeButton>
      <button type="button" className="plain-button" disabled={busy} onClick={cancel}>{text.cancel}</button>
    </div>
  </form>;
}

type LessonEditorValue={unitId:string;sortOrder:string;plannedDate:string;sourceLanguage:Locale;titleAr:string;bodyAr:string;titleDe:string;bodyDe:string};

function guardianLessonPublished(value:CurriculumLesson){
  return !!value.publicationId&&!!value.publishedAt&&value.publishedRevision!==null&&value.publishedRevision===value.revision
    &&!value.canEdit&&!value.canPublish;
}

function curriculumDraftReceipt(value:z.infer<typeof lessonReceipt>,id?:string,revision?:number){
  return id?value.id===id&&revision!==undefined&&value.revision===revision+1:value.revision===1;
}

function curriculumPublishReceipt(value:z.infer<typeof lessonPublished>,draft:CurriculumLesson){
  return value.revision===draft.revision&&value.publicationId!==draft.publicationId&&Number.isFinite(Date.parse(value.publishedAt));
}

function curriculumReviewCurrent(review:CurriculumLesson,live:CurriculumLesson,current:boolean,teacher:boolean){
  return teacher&&current&&review.id===live.id&&review.offeringId===live.offeringId&&review.revision===live.revision
    &&review.publicationId===live.publicationId&&live.canPublish&&live.publishedRevision!==live.revision;
}

function editorSeed(locale:Locale,item?:CurriculumLesson):LessonEditorValue{
  return {unitId:item?.unitId??"",sortOrder:String(item?.sortOrder??0),plannedDate:item?.plannedDate??"",
    sourceLanguage:item?.sourceLanguage??locale,titleAr:item?.titleAr??"",bodyAr:item?.bodyAr??"",
    titleDe:item?.titleDe??"",bodyDe:item?.bodyDe??""};
}

function LessonEditor({locale,offering,item,units,current,gate,reload,cancel,saved,onPending}:{
  locale:Locale;offering:string;item?:CurriculumLesson;units:CurriculumLesson[];current:boolean;gate:RefObject<LessonExitGate|null>;
  reload:()=>void;cancel:()=>void;saved:(id:string)=>void;onPending?:(pending:boolean)=>void;
}){
  const text=words[locale],{persona,accountId,sessionId}=useAccountScope(),command=useSchoolCommand(persona);
  const [draftRevision]=useState(item?.revision),[initial]=useState(()=>editorSeed(locale,item)),[value,setValue]=useState(initial);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[invalid,setInvalid]=useState<string>();
  const lessonEditorFlight=useRef(false),firstField=useRef<HTMLInputElement>(null);
  const errorId=useId(),formRef=useRef<HTMLFormElement>(null),messageRef=useRef<HTMLParagraphElement>(null);
  const dirty=(Object.keys(initial) as (keyof LessonEditorValue)[]).some(key=>initial[key]!==value[key]);
  const scope=`${accountId}:${sessionId}:${persona}`;
  const latest=useRef({scope,current});latest.current={scope,current};
  const exit=useLessonExit({locale,gate,active:true,dirty,busy,flight:lessonEditorFlight,pendingNote:()=>setMessage(dictionary(locale).pending)});
  useLayoutEffect(()=>{firstField.current?.focus({preventScroll:true});},[]);
  function validation(label:string,field?:string){
    setMessage(label);setInvalid(field);
    requestAnimationFrame(()=>{
      const input=field?formRef.current?.elements.namedItem(field):undefined;
      (input instanceof HTMLElement?input:messageRef.current)?.focus({preventScroll:false});
    });
  }
  async function save(event:FormEvent){
    event.preventDefault();
    if(lessonEditorFlight.current||exit.asking||!latest.current.current||persona!=="teacher")return;
    const order=/^\d+$/.test(value.sortOrder.trim())?Number(value.sortOrder):Number.NaN;
    const draft={...value,sortOrder:order,unitId:value.unitId||null,plannedDate:value.plannedDate||null};
    const input=item?lessonChange.safeParse({...draft,revision:draftRevision}):lessonCreate.safeParse({...draft,offeringId:offering});
    if(!input.success){validation(dictionary(locale)["error.validation"],String(input.error.issues[0]?.path[0]??"")||undefined);return;}
    lessonEditorFlight.current=true;if(gate.current)gate.current.pending=true;
    setBusy(true);onPending?.(true);setMessage("");setInvalid(undefined);
    try{
      const result=await command(item?`/academics/lessons/${item.id}`:"/academics/lessons",item?"PATCH":"POST",input.data,
        lessonReceipt.refine(receipt=>curriculumDraftReceipt(receipt,item?.id,draftRevision)));
      if(latest.current.scope===scope)saved(result.id);
    }catch(error){
      const field=error instanceof ApiResponseError?Object.keys(error.fields??{}).find(key=>key in initial):undefined;
      validation(timetableError(locale,error),field);
      if(denied(error)||error instanceof ApiResponseError&&error.status===409)reload();
    }finally{lessonEditorFlight.current=false;setBusy(false);onPending?.(false);}
  }
  function fieldAttrs(name:keyof LessonEditorValue){
    return {name,disabled:busy,"aria-invalid":invalid===name||undefined,"aria-describedby":invalid===name?errorId:undefined};
  }
  const unitOptions=[...new Map(units.filter(record=>record.offeringId===offering).map(record=>[record.unitId,record])).values()];
  return <form ref={formRef} className="auth-form" onSubmit={save} noValidate>
    <ActiveTask/>
    <h3>{item?text.editLesson:text.newLesson}</h3>
    {!item&&<label>{text.unit}<NativeScopeSelect {...fieldAttrs("unitId")} value={value.unitId} onChange={event=>setValue({...value,unitId:event.target.value})}>
      <option value="">{text.newUnit}</option>{unitOptions.map(record=><option key={record.unitId} value={record.unitId}>{localLesson(record,locale).title}</option>)}
    </NativeScopeSelect></label>}
    <label>{text.order}<input {...fieldAttrs("sortOrder")} ref={firstField} dir="ltr" type="number" required min={0} max={10000} step={1} value={value.sortOrder}
      onChange={event=>setValue({...value,sortOrder:event.target.value})}/></label>
    <label>{text.planDay}<input {...fieldAttrs("plannedDate")} type="date" value={value.plannedDate} onChange={event=>setValue({...value,plannedDate:event.target.value})}/></label>
    <label>{text.source}<NativeScopeSelect {...fieldAttrs("sourceLanguage")} value={value.sourceLanguage} onChange={event=>setValue({...value,sourceLanguage:event.target.value==="de"?"de":"ar"})}>
      <option value="ar">{text.arabic}</option><option value="de">{text.german}</option>
    </NativeScopeSelect></label>
    {(["Ar","De"] as const).map(language=>{
      const title=`title${language}` as const,body=`body${language}` as const,languageCode=language==="Ar"?"ar":"de";
      const dir=languageCode==="ar"?"rtl":"ltr",required=languageCode===value.sourceLanguage;
      return <div key={language} className="auth-form">
        <label>{text[title]}<input {...fieldAttrs(title)} lang={languageCode} dir={dir} required={required} maxLength={200} value={value[title]}
          onChange={event=>setValue({...value,[title]:event.target.value})}/></label>
        <label>{text[body]}<textarea {...fieldAttrs(body)} lang={languageCode} dir={dir} required={required} maxLength={12000} rows={5} value={value[body]}
          onChange={event=>setValue({...value,[body]:event.target.value})}/></label>
      </div>;
    })}
    {!current&&<p role="status">{dictionary(locale).readOnly}</p>}
    {message&&<p id={errorId} ref={messageRef} tabIndex={-1} role="alert">{message}</p>}
    <NativeActionGroup>
      <NativeButton type="submit" variant="primary" disabled={!current} busy={busy} busyLabel={dictionary(locale).pending}>{text.save}</NativeButton>
      <NativeButton disabled={busy} onClick={event=>exit.requestExit(cancel,event.currentTarget)}>{text.cancel}</NativeButton>
    </NativeActionGroup>
    {exit.dialog}
  </form>;
}

function LessonBody({value,locale,heading}:{value:LessonText;locale:Locale;heading?:RefObject<HTMLHeadingElement|null>}){
  const content=localLesson(value,locale),text=words[locale];
  return <>
    {content.language!==locale&&<p>{content.language==="ar"?text.originalAr:text.originalDe}</p>}
    <h2 ref={heading} tabIndex={heading?-1:undefined} lang={content.language} dir={content.language==="ar"?"rtl":"ltr"}>{content.title}</h2>
    <p lang={content.language} dir={content.language==="ar"?"rtl":"ltr"} style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{content.body}</p>
  </>;
}

function LessonDetails({locale,context,value,current,changed,gate}:{
  locale:Locale;context?:CurriculumOffering;value:CurriculumLesson;current:boolean;changed:()=>void;gate:RefObject<LessonExitGate|null>;
}){
  const text=words[locale],{persona,accountId,sessionId}=useAccountScope(),command=useSchoolCommand(persona);
  const teacher=persona==="teacher";
  const [editing,setEditing]=useState<CurriculumLesson>(),[reviewBaseline,setReviewBaseline]=useState<CurriculumLesson>();
  const [language,setLanguage]=useState(locale),[busy,setBusy]=useState(false);
  const [notice,setNotice]=useState<{message:string;error:boolean}>();
  const [reviewNotice,setReviewNotice]=useState("");
  const heading=useRef<HTMLHeadingElement>(null),publishTrigger=useRef<HTMLButtonElement>(null);
  const publicationInFlight=useRef(false),focusedId=useRef<string|undefined>(undefined);
  const previewTitle=useId(),editOpener=useId(),scope=`${accountId}:${sessionId}:${persona}`;
  const reviewCurrent=!!reviewBaseline&&curriculumReviewCurrent(reviewBaseline,value,current,teacher);
  const ready=useRef({scope,reviewCurrent});ready.current={scope,reviewCurrent};
  const previewGuard=useLessonExit({locale,gate,active:!!reviewBaseline,dirty:false,busy,flight:publicationInFlight,
    pendingNote:()=>setReviewNotice(dictionary(locale).pending)});
  useLayoutEffect(()=>{
    if(current&&focusedId.current!==value.id){heading.current?.focus({preventScroll:true});focusedId.current=value.id;}
  },[current,value.id]);
  function closeEditor(){
    setEditing(undefined);
    requestAnimationFrame(()=>{
      const opener=document.getElementById(editOpener);
      (opener instanceof HTMLButtonElement&&!opener.disabled?opener:heading.current)?.focus({preventScroll:true});
    });
  }
  function dismissReview(){
    if(!publicationInFlight.current){setReviewBaseline(undefined);setReviewNotice("");}
  }
  async function publish(){
    if(!reviewBaseline||publicationInFlight.current||!ready.current.reviewCurrent)return;
    const baseline=reviewBaseline;
    publicationInFlight.current=true;if(gate.current)gate.current.pending=true;
    setBusy(true);setReviewNotice("");
    try{
      await command(`/academics/lessons/${baseline.id}/publish`,"POST",{revision:baseline.revision},
        lessonPublished.refine(receipt=>curriculumPublishReceipt(receipt,baseline)));
      if(ready.current.scope===scope){setReviewBaseline(undefined);setNotice({message:text.live,error:false});changed();}
    }catch(error){
      setReviewNotice(timetableError(locale,error));
      if(denied(error)||error instanceof ApiResponseError&&error.status===409)changed();
    }finally{publicationInFlight.current=false;setBusy(false);}
  }
  const editCurrent=!!editing&&teacher&&current&&value.canEdit&&value.id===editing.id&&value.revision===editing.revision
    &&value.offeringId===editing.offeringId;
  return <section className="auth-card auth-form" data-curriculum-lesson>
    {context&&<p><bdi>{offeringText(context,locale)}</bdi></p>}
    <LessonBody value={value} locale={locale} heading={heading}/>
    {value.plannedDate&&<p>{text.planDay} · <bdi>{guardianDate(value.plannedDate,locale)}</bdi> · <bdi>{lessonLocationLabel(locale,value.plannedLocation)}</bdi></p>}
    {value.publishedAt&&<p>{text.published} · <time dateTime={value.publishedAt}><bdi>{new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeStyle:"short"}).format(new Date(value.publishedAt))}</bdi></time></p>}
    {teacher&&!value.publishedAt&&<p>{text.draft}</p>}
    {teacher&&value.publishedRevision!==null&&value.publishedRevision!==value.revision&&<p>{text.draftChanges}</p>}
    <p>{value.latestDeliveryDate?<>{text.delivered} · <bdi>{guardianDate(value.latestDeliveryDate,locale)}</bdi> · <bdi>{lessonLocationLabel(locale,value.deliveryLocation)}</bdi></>:text.deliveryPending}</p>
    {!current&&<p role="status">{dictionary(locale).readOnly}</p>}
    {teacher&&value.canEdit&&!editing&&<NativeButton id={editOpener} disabled={!current||busy} onClick={()=>{
      if(current&&!publicationInFlight.current){setEditing(value);setNotice(undefined);}
    }}>{text.editLesson}</NativeButton>}
    {teacher&&editing&&<LessonEditor locale={locale} offering={editing.offeringId} item={editing} units={[]} current={editCurrent} gate={gate}
      reload={changed} cancel={closeEditor} saved={()=>{closeEditor();setNotice({message:text.saved,error:false});changed();}}/>}
    {teacher&&value.canPublish&&value.publishedRevision!==value.revision&&!editing&&<NativeButton
      disabled={!current||busy} onClick={event=>{if(current&&!publicationInFlight.current){
        publishTrigger.current=event.currentTarget;setLanguage(locale);setNotice(undefined);setReviewNotice("");setReviewBaseline(value);
      }}}>{text.preview}</NativeButton>}
    {notice&&<p role={notice.error?"alert":"status"}>{notice.message}</p>}
    <NativeButton disabled={busy} onClick={()=>{if(!gate.current?.pending)changed();}}>{text.refresh}</NativeButton>
    <NativeOverlay open={!!reviewBaseline} trigger={publishTrigger} restoreFallback role="dialog" aria-labelledby={previewTitle} onDismiss={dismissReview}>
      {reviewBaseline&&<>
        <ActiveTask/>
        <h3 id={previewTitle}>{text.preview}</h3>
        <label>{text.previewLanguage}<NativeScopeSelect autoFocus value={language} disabled={busy} onChange={event=>setLanguage(event.target.value==="ar"?"ar":"de")}>
          <option value="ar">{text.arabic}</option><option value="de">{text.german}</option>
        </NativeScopeSelect></label>
        <LessonBody value={reviewBaseline} locale={language}/>
        {reviewBaseline.plannedDate&&<p>{text.planDay} · <bdi>{guardianDate(reviewBaseline.plannedDate,locale)}</bdi></p>}
        {!reviewCurrent&&<p role="status">{dictionary(locale).readOnly}</p>}
        {reviewNotice&&<p role="alert">{reviewNotice}</p>}
        <NativeActionGroup>
          <NativeButton type="button" variant="primary" busy={busy} disabled={!reviewCurrent} busyLabel={dictionary(locale).pending} onClick={()=>void publish()}>{text.confirm}</NativeButton>
          <NativeButton disabled={busy} onClick={event=>previewGuard.requestExit(dismissReview,event.currentTarget)}>{text.cancel}</NativeButton>
        </NativeActionGroup>
      </>}
    </NativeOverlay>
    {previewGuard.dialog}
  </section>;
}
