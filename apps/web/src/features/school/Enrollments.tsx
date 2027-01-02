"use client";

import {ActiveTask} from "@/ui/ScreenMode";
import {NativeActionGroup,NativeButton,NativeChoiceRow,NativeIconButton} from "@/ui/NativeControls";
import {NativeOverlay} from "@/ui/NativeOverlays";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {useClassBrowse,type ClassBrowseAnchor,type ClassRosterAnchor} from "@/ui/Shell";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { z } from "zod";
import {
  enrollmentSchema, rosterRowSchema, rolloverInput, rolloverPreviewSchema, schoolClassSchema,
  studentSchema, yearSchema, type Locale, type SchoolClass, type SchoolYear, type Enrollment,
} from "@madrasty/contracts";
import { ApiResponseError, requestApi } from "@/api/client";
import { useAdminCommand } from "@/api/commands";
import { dictionary, localizedError } from "@/i18n";
import { AsyncSurface } from "@/ui/AsyncSurface";
import {Icon} from "@/ui/Icon";
import { ClassTeachersPanel } from "./ClassTeachersPanel";
import {useAccountScope} from "@/ui/AccountScope";
import {countTransferSeats,transferSeatPageLimit,type TransferSeats} from "./transfer-seats";

const labels = {
  ar: {
    title: "الفصول وقيد الطلبة", year: "السنة الدراسية", choose: "اختر سنة", classes: "الفصول",
    newClass: "إضافة فصل", code: "كود الفصل", ar: "الاسم بالعربية", de: "الاسم بالألمانية", capacity: "عدد المقاعد",
    roster: "كشف القيد", date: "التاريخ", open: "فتح الكشف", closed: "يوم بلا تدريس", place: "تسكين الطلبة",
    from: "تاريخ السريان", query: "ابحث عن طالب بالاسم أو الرقم", search: "بحث", selected: "الطلبة المختارون",
    move: "نقل", withdraw: "إنهاء القيد", destination: "الفصل الجديد", reason: "السبب",
    save: "حفظ", history: "سجل القيد", voided: "أُلغي القيد", rollover: "ترحيل السنة",
    targetYear: "السنة المستهدفة", preview: "معاينة الترحيل", confirm: "اعتماد الترحيل وإغلاق السنة",
    changes: "تسكين", conflicts: "تعارضات", noPlacement: "بدون تسكين", override: "استثناء الطالب",
    default: "حسب الفصل", repeat: "إعادة السنة", skip: "تخطي", target: "اختيار فصل مختلف", more: "عرض المزيد",
    already_enrolled: "له قيد في السنة المستهدفة", student_inactive: "الطالب غير نشط", target_missing: "الفصل المستهدف غير محدد", class_full: "الفصل ممتلئ",
  },
  de: {
    title: "Klassen und Einschreibungen", year: "Schuljahr", choose: "Jahr auswählen", classes: "Klassen",
    newClass: "Klasse hinzufügen", code: "Klassencode", ar: "Name auf Arabisch", de: "Name auf Deutsch", capacity: "Plätze",
    roster: "Klassenliste", date: "Datum", open: "Liste öffnen", closed: "Unterrichtsfrei", place: "Schüler zuweisen",
    from: "Gültig ab", query: "Nach Name oder Schülernummer suchen", search: "Suchen", selected: "Ausgewählte Schüler",
    move: "Versetzen", withdraw: "Einschreibung beenden", destination: "Zielklasse", reason: "Grund",
    save: "Speichern", history: "Einschreibungsverlauf", voided: "Zuordnung storniert", rollover: "Schuljahreswechsel",
    targetYear: "Zielschuljahr", preview: "Übernahme prüfen", confirm: "Übernahme bestätigen und Schuljahr abschließen",
    changes: "Zuordnungen", conflicts: "Konflikte", noPlacement: "Ohne Zuordnung", override: "Ausnahme für Schüler",
    default: "Nach Klasse", repeat: "Jahr wiederholen", skip: "Überspringen", target: "Andere Klasse", more: "Weitere anzeigen",
    already_enrolled: "Bereits im Zieljahr eingeschrieben", student_inactive: "Schüler inaktiv", target_missing: "Zielklasse fehlt", class_full: "Klasse ausgelastet",
  },
} as const;

const classesSchema = schoolClassSchema.array();
const yearsSchema = yearSchema.array();
const rosterSchema = z.object({ schoolClass: schoolClassSchema, rows: rosterRowSchema.array(), date: z.string(), teachingDay: z.boolean() });
const resultSchema = z.object({ schoolClass: schoolClassSchema, enrollments: enrollmentSchema.array() });
const moveSchema = z.object({ ended: enrollmentSchema, next: enrollmentSchema.nullable() });
const historySchema = enrollmentSchema.array();
const studentsSchema = studentSchema.array();
type Preview = z.infer<typeof rolloverPreviewSchema>;
type Configuration = z.infer<typeof rolloverInput>;

function requestProblem(locale: Locale, error: unknown) {
  return error instanceof ApiResponseError ? localizedError(locale, error.messageKey) : dictionary(locale)["error.unavailable"];
}
function useAction(locale: Locale) {
  const [operation,setOperation]=useState<string>();
  const pendingRef=useRef(false);
  const pending=operation!==undefined;
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [denied,setDenied]=useState(false);
  type ReadRetry={run:()=>Promise<void>;operation:string;message:string};
  const [readRetry,setReadRetry]=useState<ReadRetry>();
  const readOperation=(id:string)=>id==="roster"||id==="page"||id==="search"||id.startsWith("history:");
  const run=async(action:()=>Promise<void>,{announceSuccess=true,operation:operationId = "write"}={},retryingRead=false)=>{
    if(pendingRef.current)return;
    pendingRef.current=true;setOperation(operationId);setMessage("");setFailed(false);setDenied(false);
    if(!retryingRead)setReadRetry(undefined);
    try { await action();setReadRetry(undefined);if(announceSuccess)setMessage(dictionary(locale).saved);return true; }
    catch (error) {
      const message=requestProblem(locale,error);const forbidden=error instanceof ApiResponseError&&[401,403].includes(error.status);
      setMessage(message);setFailed(true);setDenied(error instanceof ApiResponseError&&[401,403].includes(error.status));
      if(!forbidden&&readOperation(operationId))setReadRetry({run:action,operation:operationId,message});else setReadRetry(undefined);return false;
    }
    finally { pendingRef.current=false;setOperation(undefined); }
  };
  return { pending, operation, message, failed, denied, run: run,readRetry,retryRead:()=>{if(readRetry)void run(readRetry.run,{operation:readRetry.operation,announceSuccess:false},true).then(success=>{requestAnimationFrame(()=>{const owner=success?(readRetry.operation.startsWith("history:")?"classes-history-heading":readRetry.operation==="search"?"classes-student-search":"classes-roster-heading"):"classes-read-action-retry";document.getElementById(owner)?.focus({preventScroll:true});});});} };
}
const name = (item: SchoolClass, locale: Locale) => `${item.code} · ${locale === "ar" ? item.nameAr : item.nameDe}`;
const period = (year: SchoolYear) => `${year.startsOn} – ${year.endsExclusive}`;
const classCount=(item:SchoolClass,locale:Locale)=>item.enrolledCount==null?(locale==="ar"?"العدد غير مؤكد":"Anzahl nicht bestätigt"):`${item.enrolledCount} ${locale==="ar"?"طالب":"Schüler"}`;
const classTitle=(item:SchoolClass,locale:Locale)=>locale==="ar"?item.nameAr:item.nameDe;

const routeId = z.uuid();
export type ClassExitStatus="clean"|"dirty"|"pending";
export type ClassExitState=RefObject<(()=>ClassExitStatus)|null>;
type RolloverExitState=ClassExitState;
type ClassHistoryEvent=Event&{navigationType?:string;destination?:{sameDocument?:boolean;key?:string}};
type ClassNavigation=EventTarget&{traverseTo:(key:string)=>{committed:Promise<unknown>;finished:Promise<unknown>}};
function denied(error:unknown){return error instanceof ApiResponseError&&[401,403].includes(error.status);}
function ClassFieldError({locale,id,show}:{locale:Locale;id:string;show:boolean}){
  return show?<span id={id} role="alert">{dictionary(locale)["error.validation"]}</span>:null;
}
function ClassReadRetry({locale,problem,busy,retry,id,disabled=false}:{locale:Locale;problem:unknown;busy:boolean;retry:()=>void;id:string;disabled?:boolean}){
  return <div className="notice" data-async-state="error"><p role="alert">{requestProblem(locale,problem)}</p>
    <NativeButton id={id} busy={busy} disabled={disabled} busyLabel={dictionary(locale).pending} onClick={retry}>{locale==="ar"?"إعادة المحاولة":"Erneut versuchen"}</NativeButton></div>;
}

export function ClassWorkspace({ locale, manageClasses, manageEnrollment, manageTeachers = false, canMonitor = false, student }: {
  locale: Locale; manageClasses: boolean; manageEnrollment: boolean; manageTeachers?: boolean;
  canMonitor?: boolean; student?: string;
}) {
  const text = labels[locale],router=useRouter(),browse=useClassBrowse();
  const [initialBrowse]=useState<ClassBrowseAnchor|undefined>(()=>browse?.peek());
  const resumeBrowse=useRef(initialBrowse);
  const manualYearSelection=useRef(false);
  const [years, setYears] = useState<SchoolYear[]>();
  const params = useSearchParams();
  const yearId = routeId.safeParse(params.get("year")).data ?? "";
  const [loadedClasses,setClasses] = useState<SchoolClass[]>();
  const [loadedClassYear,setLoadedClassYear]=useState<string>();
  const classes=loadedClassYear===yearId?loadedClasses:undefined;
  const [classFailure,setClassFailure]=useState<{year:string;cause:unknown}>();
  const classId = routeId.safeParse(params.get("class")).data ?? "";
  const [failure, setFailure] = useState<unknown>();
  const problem=failure??(classFailure?.year===yearId?classFailure.cause:undefined);
  const [reload, setReload] = useState(0);
  const [yearReading,setYearReading]=useState(true),[classReading,setClassReading]=useState(false);
  const [retrying,setRetrying]=useState(false);
  const retryFocus=useRef(false);
  const rosterExitState=useRef<(()=>ClassExitStatus)|null>(null),teacherExitState=useRef<(()=>ClassExitStatus)|null>(null);
  const [rosterStatus,setRosterStatus]=useState<ClassExitStatus>("clean"),[teacherStatus,setTeacherStatus]=useState<ClassExitStatus>("clean"),[rolloverStatus,setRolloverStatus]=useState<ClassExitStatus>("clean");
  const detachExitGuard=useRef<(()=>void)|null>(null);
  const [rollover, showRollover] = useState(false);
  const [showOptions,setShowOptions]=useState(false),[addingClass,setAddingClass]=useState(false);
  const rolloverExitState=useRef<(()=>"clean"|"dirty"|"pending")|null>(null);
  const rolloverTrigger=useRef<HTMLButtonElement|null>(null);
  const [confirmRolloverClose,setConfirmRolloverClose]=useState(false);
  const rolloverCloseTitle=locale==="ar"?"تجاهل التغييرات غير المحفوظة؟":"Nicht gespeicherte Änderungen verwerfen?";
  const [classDirty,setClassDirty]=useState(false);
  const [classBusy,setClassBusy]=useState(false);
  const [classExit,setClassExit]=useState<{commit:()=>void;leave:boolean}>();
  const classExitOrigin=useRef<HTMLElement|null>(null);
  const pending=classBusy||[rosterStatus,teacherStatus,rolloverStatus].includes("pending");
  const anyDirty=classDirty||[rosterStatus,teacherStatus,rolloverStatus].includes("dirty");
  function inspectExit(affected:"all"|"class"|"scope"="all"):ClassExitStatus {
    const roster=rosterExitState.current?.(),teacher=teacherExitState.current?.(),roll=rolloverExitState.current?.();
    if(classBusy||[roster,teacher,roll].includes("pending"))return "pending";
    return classDirty||affected!=="class"&&(roster==="dirty"||teacher==="dirty")||affected==="all"&&roll==="dirty"?"dirty":"clean";
  }
  function guardClassChange(commit:()=>void,origin:HTMLElement,affected:"all"|"class"|"scope"="all",leave=false) {
    const status=inspectExit(affected);
    if(status==="pending")return;
    if(status==="clean"){commit();return;}
    classExitOrigin.current=origin;
    setClassExit(current=>current??{commit,leave});
  }
  useLayoutEffect(()=>{
    const unload=(event:BeforeUnloadEvent)=>{if(inspectExit()!=="clean"){event.preventDefault();event.returnValue="";}};
    const link=(event:MouseEvent)=>{
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;
      const anchor=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download")||anchor.getAttribute("href")?.startsWith("#"))return;
      const target=new URL(anchor.href);
      if(target.origin!==window.location.origin||target.href===window.location.href)return;
      const status=inspectExit();if(status==="clean")return;
      // The existing teacher advanced link owns its own local confirmation when no other owner has a draft.
      if(status!=="pending"&&anchor.dataset.classTeacherExit!==undefined&&!classDirty&&rosterExitState.current?.()!=="dirty"&&rolloverExitState.current?.()!=="dirty")return;
      event.preventDefault();event.stopPropagation();
      if(status==="pending")return;
      const href=target.pathname+target.search+target.hash;
      guardClassChange(()=>{if(anchor.classList.contains("more-back-link"))router.replace(href);else router.push(href);},anchor,"all",true);
    };
    const navigation=(window as Window&{navigation?:ClassNavigation}).navigation;
    const traverse=(event:Event)=>{
      const {navigationType,destination}=event as ClassHistoryEvent;
      if(!navigation||!event.cancelable||navigationType!=="traverse"||!destination?.sameDocument||!destination.key||inspectExit()==="clean")return;
      event.preventDefault();if(inspectExit()==="pending")return;
      const key=destination.key,origin=document.activeElement instanceof HTMLElement?document.activeElement:document.getElementById("classes-heading")!;
      guardClassChange(()=>{const {committed,finished}=navigation.traverseTo(key);void Promise.all([committed,finished]).catch(()=>{});},origin,"all",true);
    };
    navigation?.addEventListener("navigate",traverse);window.addEventListener("beforeunload",unload);document.addEventListener("click",link,true);
    const detach=()=>{navigation?.removeEventListener("navigate",traverse);window.removeEventListener("beforeunload",unload);document.removeEventListener("click",link,true);};
    detachExitGuard.current=detach;return()=>{detach();detachExitGuard.current=null;};
  },[classDirty,classBusy,router]); // child owners are live refs, not stale render snapshots
  function choose(year: string, schoolClass = "") {
    const url = new URL(window.location.href);
    for (const [key,value] of [["year",year],["class",schoolClass]]) {
      if (value) url.searchParams.set(key,value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(null,"",url);
  }

  useEffect(() => {
    const request = new AbortController();setYearReading(true);
    requestApi("/school/years", yearsSchema, { signal: request.signal }).then(({ data }) => {if(!request.signal.aborted){setYears(data);setFailure(undefined);}})
      .catch((error) => { if (!request.signal.aborted) setFailure(error); }).finally(()=>{if(!request.signal.aborted)setYearReading(false);});
    return () => request.abort();
  }, [reload]);
  useEffect(() => {
    if (!yearId||!years?.some(row=>row.id===yearId)){setClassReading(false);return;}
    const request = new AbortController();setClassReading(true);
    void (async()=>{
      const data:SchoolClass[]=[];let cursor:string|undefined;const seen=new Set<string>();
      do{const page=await requestApi(`/school/classes?yearId=${yearId}&limit=100${cursor?`&cursor=${cursor}`:""}`,classesSchema,{signal:request.signal});
        if(page.data.some(row=>row.yearId!==yearId||seen.has(row.id)))throw new ApiResponseError(409,"conflict","error.conflict");
        for(const row of page.data){seen.add(row.id);data.push(row);}
        const next=page.meta?.nextCursor;if(next&&next===cursor)throw new ApiResponseError(409,"conflict","error.conflict");cursor=next;
      }while(cursor&&!request.signal.aborted);
      if(!request.signal.aborted){setLoadedClassYear(yearId);setClasses(data);setClassFailure(undefined);}
    })().catch((error) => {
        if (!request.signal.aborted) setClassFailure({year:yearId,cause:error});
      }).finally(()=>{if(!request.signal.aborted)setClassReading(false);});
    return () => request.abort();
  }, [yearId, reload,!!years?.some(row=>row.id===yearId)]);
  useEffect(()=>{
    if(yearId||params.has("year")||yearReading||failure||manualYearSelection.current||inspectExit()!=="clean")return;
    const activeYears=years?.filter(row=>row.state==="active");
    if(activeYears?.length===1)choose(activeYears[0].id,classId);
  },[student,yearId,yearReading,failure,years,classId,params]);
  const [editingClass,setEditingClass]=useState<string>();
  const [classReceipt,setClassReceipt]=useState<string>();
  const year = years?.find((row) => row.id === yearId);
  const current = classes?.find((row) => row.id === classId);
  const ready=!!years&&(!year||!!classes)&&!problem;
  const resumeRoster=resumeBrowse.current?.yearId===year?.id&&resumeBrowse.current?.classId===current?.id&&resumeBrowse.current?.student===student?resumeBrowse.current?.roster:undefined;
  const [rosterRestoring,setRosterRestoring]=useState(!!initialBrowse?.roster);
  useLayoutEffect(()=>{if(retrying&&!yearReading&&!classReading){setRetrying(false);if(retryFocus.current){retryFocus.current=false;requestAnimationFrame(()=>document.getElementById(problem?"classes-read-retry":"classes-heading")?.focus({preventScroll:true}));}}},[retrying,yearReading,classReading,problem]);
  useLayoutEffect(()=>{if(denied(problem)||(ready||problem)&&(!current||!manageEnrollment||!resumeRoster))setRosterRestoring(false);},[ready,problem,current,manageEnrollment,resumeRoster]);
  useLayoutEffect(()=>{if(problem||anyDirty||pending){if(!rosterRestoring)browse?.forget();return;}if(ready&&!rosterRestoring&&(!current||!manageEnrollment))browse?.remember({yearId:year?.id??"",classId:current?.id??"",student});},[problem,anyDirty,pending,ready,rosterRestoring,current,manageEnrollment,year?.id,browse,student]);
  let content: ReactNode = null;
  if (years) content = <>
    <section className="auth-card class-year-panel enrollment-surface">
      <div className="class-directory-top">
        <div>{year?<><strong>{text.year}</strong><p><bdi>{period(year)}</bdi> · {year.state==="closed"?(locale==="ar"?"مغلق":"Abgeschlossen"):year.state==="active"?(locale==="ar"?"نشط":"Aktiv"):(locale==="ar"?"مسودة":"Geplant")}</p></>:!yearReading&&<p role="status">{locale==="ar"?"لم يتم تأكيد سنة دراسية نشطة":"Kein aktives Schuljahr bestätigt"}</p>}</div>
        <NativeButton id="classes-directory-options" aria-expanded={showOptions||!year} onClick={()=>setShowOptions(value=>!value)} disabled={pending}>{locale==="ar"?"الخيارات":"Optionen"}</NativeButton>
      </div>
      <div className="class-directory-options auth-form" hidden={!showOptions&&!!year}>
      <label className="auth-form">{text.year}<select id="classes-year" value={year?.id??""} disabled={pending} onChange={(event) => {
        const next=event.currentTarget.value;
        guardClassChange(()=>{manualYearSelection.current=true;browse?.forget();resumeBrowse.current=undefined;setRosterRestoring(false);setClassReceipt(undefined);setEditingClass(undefined);setAddingClass(false);choose(next);setClasses(undefined);showRollover(false);setShowOptions(false);},event.currentTarget);
      }}>
        <option value="">{text.choose}</option>{years.map((row) => <option value={row.id} key={row.id}>{period(row)}</option>)}
      </select></label>
      {year && classes && <>
        <label>{text.classes}<select id="classes-class" value={current?.id??""} disabled={pending} onChange={(event) => {
          const next=event.currentTarget.value;
          guardClassChange(()=>{browse?.forget();resumeBrowse.current=undefined;setRosterRestoring(false);setClassReceipt(undefined);setEditingClass(undefined);setAddingClass(false);choose(yearId,next);setShowOptions(false);},event.currentTarget,"scope");
        }}>
          <option value="">{manageClasses && year.state !== "closed" ? text.newClass : text.classes}</option>
          {classes.map((row) => <option value={row.id} key={row.id}>{name(row, locale)}</option>)}
        </select></label>
        </>}
      {manageEnrollment && year && year.state!=="closed" && <button id="classes-rollover" className="plain-button" disabled={pending} onClick={event=>{
        if(!rollover){showRollover(true);return;}const exit=rolloverExitState.current?.();if(exit==="pending")return;
        if(exit==="dirty"){rolloverTrigger.current=event.currentTarget;setConfirmRolloverClose(true);}else showRollover(false);
      }}>{text.rollover}</button>}
      </div>
      {year && classes===undefined && !problem && <AsyncSurface locale={locale} state={{kind:"initialLoading"}}/>}
      {year&&classes&&<div className="auth-form">
        {classId&&!current&&<p role="alert">{locale==="ar"?"لم يتم تأكيد الفصل المطلوب":"Gewählte Klasse nicht bestätigt"}</p>}
        {!current&&!addingClass&&<>
          <div className="class-directory-top"><h2>{text.classes}</h2>{manageClasses&&year.state!=="closed"&&<NativeButton id="classes-add" variant="primary" disabled={pending} onClick={()=>{setAddingClass(true);setClassReceipt(undefined);}}>+ {locale==="ar"?"فصل":"Klasse"}</NativeButton>}</div>
          {classes.length===0?<p role="status">{dictionary(locale).empty}</p>:<ul className="class-directory-list group-list">{classes.map(row=><li key={row.id}><button type="button" className="class-directory-row" disabled={pending||!!problem} onClick={event=>guardClassChange(()=>{browse?.forget();resumeBrowse.current=undefined;setRosterRestoring(false);setClassReceipt(undefined);setEditingClass(undefined);setAddingClass(false);setShowOptions(false);choose(yearId,row.id);},event.currentTarget,"scope")}><span><strong><bdi>{classTitle(row,locale)}</bdi></strong><small><bdi dir="ltr">{row.code}</bdi>{manageEnrollment&&<> · {classCount(row,locale)}</>}</small></span><Icon name="chevron"/></button></li>)}</ul>}
        </>}
        {current&&<div className="class-detail-heading"><NativeButton disabled={pending} onClick={event=>guardClassChange(()=>{browse?.forget();resumeBrowse.current=undefined;setRosterRestoring(false);setEditingClass(undefined);setClassReceipt(undefined);choose(yearId);setShowOptions(false);},event.currentTarget,"scope")}><Icon name="back"/>{text.classes}</NativeButton><small><bdi dir="ltr">{current.code}</bdi>{manageEnrollment&&<> · {classCount(current,locale)}{current.rosterDate&&<> · <bdi>{current.rosterDate}</bdi></>}</>}</small></div>}
        {manageClasses && year.state !== "closed" && (current||addingClass)&&<details key={current?.id??"new"} className="class-settings-toggle" open={current?editingClass===current.id:addingClass}>
          <summary id="classes-settings-toggle" data-class-disclosure={current ? "settings" : undefined} aria-disabled={pending||undefined} onClick={event=>{
            if(pending){event.preventDefault();return;}
            if(!current){event.preventDefault();guardClassChange(()=>{setAddingClass(false);setClassDirty(false);},event.currentTarget,"class");return;}
            event.preventDefault();
            if(editingClass===current.id)guardClassChange(()=>{setEditingClass(undefined);setClassDirty(false);},event.currentTarget,"class");
            else{setClassReceipt(undefined);setEditingClass(current.id);}
          }}>{current ? (locale === "ar" ? "تعديل بيانات الفصل" : "Klassendaten bearbeiten")
            : (locale === "ar" ? "إنشاء فصل جديد" : "Neue Klasse hinzufügen")}</summary>
          {(addingClass&&!current||current&&editingClass===current.id)&&<><ActiveTask/><ClassForm key={current?.id ?? "new"} locale={locale} initial={current} yearId={year.id}
            onDraftChange={setClassDirty} onPendingChange={setClassBusy}
            saved={(value) => {
              setClassDirty(false);setClassReceipt(value.id);
              setEditingClass(undefined);setAddingClass(false);choose(yearId,value.id);setReload(v=>v+1);
              setClasses((rows) => [value, ...(rows ?? []).filter((row) => row.id !== value.id)]);
              requestAnimationFrame(()=>document.getElementById("classes-settings-toggle")?.focus({preventScroll:true}));
            }} /></>}
        </details>}
        {current&&classReceipt===current.id&&<p id="class-receipt" role="status">{dictionary(locale).saved}</p>}
        {year.state==="closed"&&<p className="notice" role="status">{dictionary(locale).readOnly}</p>}
        {current && manageClasses && <Link className="plain-button" href={`/${locale}/school/more/timetable?year=${yearId}&class=${current.id}&returnToClass=1${current.rosterDate?`&weekOf=${current.rosterDate}`:""}`}>
          {locale === "ar" ? "افتح جدول الفصل" : "Wochenplan der Klasse öffnen"}
        </Link>}
        {current && canMonitor && <Link className="plain-button" href={`/${locale}/school/more/oversight?year=${yearId}&class=${current.id}`}
          aria-disabled={pending||rosterRestoring||undefined} aria-busy={pending||rosterRestoring||undefined}
          style={pending||rosterRestoring?{background:"var(--disabled-container)",color:"var(--on-disabled)",cursor:"default"}:undefined}
          onClick={event=>{if(pending||rosterRestoring)event.preventDefault();}}>
          {locale==="ar"?"التدريس والنتائج":"Unterricht & Leistungen"}
        </Link>}
      </div>}
    </section>
    {current && year && manageTeachers && <ClassTeachersPanel key={`${year.id}:${current.id}`} locale={locale} schoolClass={current} year={year} exitState={teacherExitState} onExitStatus={setTeacherStatus}/>}
    {current && classes && manageEnrollment && <Roster key={`${current.id}:${student ?? ""}`} locale={locale} schoolClass={current} classes={classes}
      editable={year?.state !== "closed"} student={student} onEnrollmentChanged={()=>setReload(value=>value+1)} exitState={rosterExitState} onExitStatus={setRosterStatus}
      resumeRoster={resumeRoster} onRestoring={setRosterRestoring} onBrowse={anchor=>{if(!anyDirty&&!pending&&year&&current)browse?.remember({yearId:year.id,classId:current.id,student,roster:anchor});}} />}
    {rollover && year && classes && <><ActiveTask/><Rollover key={year.id} locale={locale} source={year} years={years}
      classes={classes} confirmable={manageClasses} exitState={rolloverExitState} onExitStatus={setRolloverStatus} onConfirmed={() => setReload(value=>value+1)} /></>}
    <NativeOverlay open={confirmRolloverClose&&rollover} trigger={rolloverTrigger} restoreFallback className="scope-sheet auth-form"
      aria-label={rolloverCloseTitle} onDismiss={()=>setConfirmRolloverClose(false)}>
      <h2>{rolloverCloseTitle}</h2>
      <NativeActionGroup>
        <NativeButton autoFocus onClick={()=>setConfirmRolloverClose(false)}>{locale==="ar"?"إلغاء":"Abbrechen"}</NativeButton>
        <NativeButton variant="destructive" onClick={()=>{
          if(rolloverExitState.current?.()==="pending")return;
          setConfirmRolloverClose(false);
          showRollover(false);
        }}>{locale==="ar"?"تجاهل التغييرات":"Änderungen verwerfen"}</NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
  </>;
  return <>
    <h1 id="classes-heading" tabIndex={-1} data-classes-ready={(ready||!!problem)&&!rosterRestoring?"true":undefined}>{current?classTitle(current,locale):text.title}</h1>
    {denied(problem)?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:<>
      {problem!=null&&<ClassReadRetry locale={locale} id="classes-read-retry" problem={problem} busy={retrying} retry={()=>{if(retrying)return;retryFocus.current=true;setRetrying(true);setYearReading(true);setClassReading(!!year);setReload(value=>value+1);}}/>}
      {content?<AsyncSurface locale={locale} state={(yearReading||classReading)&&!problem?{kind:"refreshing",content}:{kind:"ready",content}}/>:!problem&&<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"roster"}}/>}
    </>}
    <NativeOverlay open={!!classExit&&!problem} trigger={classExitOrigin} restoreFallback onDismiss={()=>setClassExit(undefined)}
      className="scope-sheet auth-form" aria-label={locale==="ar"?"تجاهل التغييرات غير المحفوظة؟":"Nicht gespeicherte Änderungen verwerfen?"}>
      <h2>{rolloverCloseTitle}</h2><p>{locale==="ar"?"لم تُحفَظ التعديلات بعد.":"Die Änderungen sind noch nicht gespeichert."}</p>
      <NativeActionGroup>
        <NativeButton autoFocus onClick={()=>setClassExit(undefined)}>{locale==="ar"?"إلغاء":"Abbrechen"}</NativeButton>
        <NativeButton variant="destructive" onClick={()=>{
          const exit=classExit;
          if(!exit||inspectExit()==="pending")return;
          if(exit.leave){detachExitGuard.current?.();browse?.forget();}
          setClassExit(undefined);setClassDirty(false);exit.commit();
        }}>{locale==="ar"?"تجاهل التغييرات":"Änderungen verwerfen"}</NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
  </>;
}

function ClassForm({ locale, initial, yearId, saved, onDraftChange, onPendingChange }: {
  locale: Locale; initial?: SchoolClass; yearId: string; saved: (value: SchoolClass) => void;
  onDraftChange:(dirty:boolean)=>void; onPendingChange:(pending:boolean)=>void;
}) {
  const text = labels[locale], action = useAction(locale), command = useAdminCommand();
  const [invalid,setInvalid]=useState<string>();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();setInvalid(undefined);
    const form = new FormData(event.currentTarget);
    void action.run(async () => {
      onPendingChange(true);
      try {
        const raw = { nameAr: form.get("ar"), nameDe: form.get("de"), capacity: form.get("cap") ? Number(form.get("cap")) : null };
        saved(await command(initial ? `/school/classes/${initial.id}` : "/school/classes", initial ? "PATCH" : "POST",
          { ...raw, ...(initial ? { revision: initial.revision } : { yearId, code: form.get("code") }) }, schoolClassSchema));
      } finally { onPendingChange(false); }
    });
  };
  useEffect(()=>{if(action.denied)onDraftChange(false);},[action.denied,onDraftChange]);
  if(action.denied)return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
  return <form className="auth-form" onSubmit={submit} aria-busy={action.pending} onInvalid={event=>{if(event.target instanceof HTMLInputElement){const name=event.target.name;setInvalid(previous=>previous??name);}}} onChange={event=>{
    if(event.target instanceof HTMLInputElement&&event.target.validity.valid&&event.target.name===invalid)setInvalid(undefined);
    const form=new FormData(event.currentTarget);
    const savedValues={code:initial?.code??"",ar:initial?.nameAr??"",de:initial?.nameDe??"",cap:String(initial?.capacity??"")};
    onDraftChange(Object.entries(savedValues).some(([key,value])=>form.get(key)!==value));
  }}>
    <label>{text.code}<input dir="ltr" name="code" defaultValue={initial?.code} pattern="[A-Z0-9][A-Z0-9_\-]{0,23}" required readOnly={Boolean(initial)} disabled={action.pending} aria-invalid={invalid==="code"||undefined} aria-describedby={invalid==="code"?"classes-class-code-error":undefined} id="classes-class-code" /><ClassFieldError locale={locale} id="classes-class-code-error" show={invalid==="code"}/></label>
    <label>{text.ar}<input name="ar" dir="rtl" defaultValue={initial?.nameAr} required maxLength={120} disabled={action.pending} aria-invalid={invalid==="ar"||undefined} aria-describedby={invalid==="ar"?"classes-class-ar-error":undefined} id="classes-class-ar" /><ClassFieldError locale={locale} id="classes-class-ar-error" show={invalid==="ar"}/></label>
    <label>{text.de}<input name="de" dir="ltr" defaultValue={initial?.nameDe} required maxLength={120} disabled={action.pending} aria-invalid={invalid==="de"||undefined} aria-describedby={invalid==="de"?"classes-class-de-error":undefined} id="classes-class-de" /><ClassFieldError locale={locale} id="classes-class-de-error" show={invalid==="de"}/></label>
    <label>{text.capacity}<input name="cap" type="number" dir="ltr" min={1} max={1000} defaultValue={initial?.capacity ?? ""} disabled={action.pending} aria-invalid={invalid==="cap"||undefined} aria-describedby={invalid==="cap"?"classes-class-cap-error":undefined} id="classes-class-cap" /><ClassFieldError locale={locale} id="classes-class-cap-error" show={invalid==="cap"}/></label>
    <NativeButton type="submit" variant="primary" busy={action.pending} busyLabel={dictionary(locale).pending}>{text.save}</NativeButton><Feedback action={action} locale={locale} />
  </form>;
}

// Read only the chosen class and date; a role/date/class switch hides the old
// result immediately. The authoritative transfer command remains unchanged.
function TransferSeatAvailability({locale,target,date,source}:{locale:Locale;target:SchoolClass;date:string;source:Enrollment}){
  const actor=useAccountScope(),ar=locale==="ar";
  const [attempt,retry]=useState(0);
  const scope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,source.id,target.id,target.yearId,date,attempt]);
  const [read,setRead]=useState<{scope:string;seats?:TransferSeats;failed?:boolean}>();
  const current=read?.scope===scope?read:undefined;
  useEffect(()=>{
    if(actor.persona!=="admin")return;
    const controller=new AbortController();
    void countTransferSeats({classId:target.id,yearId:target.yearId,date},async cursor=>{
      const result=await requestApi(`/school/classes/${target.id}/roster?date=${encodeURIComponent(date)}&limit=${transferSeatPageLimit}${cursor?"&cursor="+encodeURIComponent(cursor):""}`,rosterSchema,{signal:controller.signal,headers:{"X-School-Persona":actor.persona}});
      return {data:result.data,nextCursor:result.meta?.nextCursor};
    },controller.signal).then(seats=>{if(!controller.signal.aborted)setRead({scope,seats});}).catch(()=>{if(!controller.signal.aborted)setRead({scope,failed:true});});
    return()=>controller.abort();
  },[scope]);
  if(actor.persona!=="admin")return null;
  const seats=current?.seats;
  return <section aria-label={ar?"المقاعد في التاريخ المحدد":"Plätze am gewählten Datum"} data-transfer-seat-state={current?.failed?"unknown":seats?"ready":"loading"}>
    <p role="status">{!current?ar?"جارٍ التحقق من المقاعد…":"Plätze werden geprüft…":current.failed?ar?"تعذّر تأكيد عدد المقاعد.":"Platzanzahl nicht bestätigt.":seats?.capacity===null?ar?"لا يوجد حد سعة محدد للفصل.":"Für diese Klasse ist keine Kapazität festgelegt.":<>{ar?"المقاعد المتاحة في":"Freie Plätze am"} <bdi>{date}</bdi>: <bdi>{seats?.available}</bdi> {ar?"من":"von"} <bdi>{seats?.capacity}</bdi>.</>}</p>
    {current?.failed&&<NativeButton type="button" onClick={()=>retry(n=>n+1)}>{dictionary(locale).retry}</NativeButton>}
    {seats&&<p>{ar?"هذه قراءة للتاريخ المحدد فقط. يُتحقق من السعة طوال فترة النقل عند الحفظ.":"Diese Angabe gilt nur für das gewählte Datum. Beim Speichern wird die Kapazität für den gesamten Zeitraum geprüft."}</p>}
  </section>;
}

type RosterMove={record:Enrollment;action:"transfer"|"withdraw"};

function Roster({ locale, schoolClass, classes, editable, student,exitState,onExitStatus,resumeRoster,onRestoring,onBrowse,onEnrollmentChanged }: {
  locale: Locale; schoolClass: SchoolClass; classes: SchoolClass[]; editable: boolean; student?: string;
  exitState:ClassExitState;onExitStatus:(status:ClassExitStatus)=>void;resumeRoster?:ClassRosterAnchor;onRestoring:(restoring:boolean)=>void;onBrowse:(anchor:ClassRosterAnchor|undefined)=>void;onEnrollmentChanged:()=>void;
}) {
  const text = labels[locale];
  const [date, setDate] = useState(resumeRoster?.date??schoolClass.rosterDate??"");
  const [placementOpen,setPlacementOpen]=useState(!!student||resumeRoster?.search!==undefined);
  const autoRoster=useRef(false);
  const [pageCount,setPageCount]=useState(0);
  const [historyStudent,setHistoryStudent]=useState<string>();
  const [committedSearch,setCommittedSearch]=useState<string>();
  const [restoring,setRestoring]=useState(!!resumeRoster);
  const [restoreProblem,setRestoreProblem]=useState<unknown>();
  const [restoreAttempt,setRestoreAttempt]=useState(0);
  const originalResume=useRef(resumeRoster),restoreRetryFocus=useRef(false);
  const [roster, setRoster] = useState<z.infer<typeof rosterSchema>>();
  const [cursor, setCursor] = useState<string>();
  const [rosterRefreshProblem,setRosterRefreshProblem]=useState<{day:string;cause:unknown}>();
  const [query, setQuery] = useState(resumeRoster?.search??"");
  const [students, setStudents] = useState<z.infer<typeof studentsSchema>>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [move,setMove]=useState<RosterMove>();
  const [moveReview,setMoveReview]=useState<{target:string;date:string;reason:string}>({target:"",date:"",reason:""});
  const [moveExit,setMoveExit]=useState<{next:RosterMove|undefined}>();
  useEffect(()=>setMoveReview({target:"",date:"",reason:""}),[move?.record.id,move?.action]);
  const moveForm=useRef<HTMLFormElement>(null);
  const placementForm=useRef<HTMLFormElement>(null);
  const [moveDirty,setMoveDirty]=useState(false);
  const [placementFrom,setPlacementFrom]=useState("");
  const [confirmedFrom,setConfirmedFrom]=useState("");
  const placementDirty=picked.length>0||placementFrom!==confirmedFrom;
  const [invalid,setInvalid]=useState<string>();
  const moveOpener=useRef<HTMLButtonElement|null>(null);
  const historyHeading=useRef<HTMLHeadingElement>(null);
  const moveExitOrigin=useRef<HTMLButtonElement|null>(null);
  const moveExitAccepted=useRef(false);
  const discardMovePrompt=locale==="ar"?"تجاهل التغييرات غير المحفوظة؟":"Nicht gespeicherte Änderungen verwerfen?";
  const [history, setHistory] = useState<Enrollment[]>([]);
  const action = useAction(locale), command = useAdminCommand();
  const [studentError,setStudentError] = useState<unknown>();
  const [studentReload,setStudentReload]=useState(0),[studentReading,setStudentReading]=useState(!!student&&editable);
  const [placementInvalid,setPlacementInvalid]=useState(false);
  useLayoutEffect(()=>{const inspect=()=>action.pending||restoring?"pending" as const:moveDirty||placementDirty?"dirty" as const:"clean" as const;exitState.current=inspect;onExitStatus(inspect());return()=>{if(exitState.current===inspect)exitState.current=null;};},[action.pending,restoring,moveDirty,placementDirty,exitState,onExitStatus]);
  useEffect(()=>()=>onExitStatus("clean"),[onExitStatus]);
  useLayoutEffect(()=>{setMoveDirty(false);if(move)document.getElementById("classes-move-from")?.focus({preventScroll:true});else moveOpener.current?.focus({preventScroll:true});},[move?.record.id,move?.action]);
  useLayoutEffect(()=>{onRestoring(restoring);},[restoring,onRestoring]);
  useLayoutEffect(()=>{if(action.denied||denied(restoreProblem)||denied(rosterRefreshProblem?.cause)){onBrowse(undefined);return;}if(!restoring&&!action.pending&&!action.denied&&!moveDirty&&!placementDirty&&!rosterRefreshProblem&&!restoreProblem)onBrowse(roster||committedSearch!==undefined?{date:roster?.date??"",pages:pageCount,historyStudent,search:committedSearch}:undefined);},[restoring,action.pending,action.denied,moveDirty,placementDirty,rosterRefreshProblem,restoreProblem,roster,pageCount,historyStudent,committedSearch,onBrowse]);
  useEffect(()=>{
    const resumeRoster=originalResume.current;
    if(!resumeRoster){setRestoring(false);return;}
    const controller=new AbortController();setRestoring(true);
    void (async()=>{
      try{
        let restored: z.infer<typeof rosterSchema>|undefined;let next:string|undefined;let count=0;
        if(/^\d{4}-\d{2}-\d{2}$/.test(resumeRoster.date))do{
          const page=await requestApi(`/school/classes/${schoolClass.id}/roster?date=${resumeRoster.date}${next?`&cursor=${next}`:""}`,rosterSchema,{signal:controller.signal});
          if(controller.signal.aborted)return;
          restored=restored?{...page.data,rows:[...restored.rows,...page.data.rows]}:page.data;next=page.meta?.nextCursor;count++;
        }while(next&&count<Math.max(1,resumeRoster.pages));
        if(controller.signal.aborted)return;
        setRoster(restored);setCursor(next);setPageCount(count);
        if(resumeRoster.historyStudent&&restored?.rows.some(row=>row.enrollment.studentId===resumeRoster.historyStudent)){
          const result=await requestApi(`/school/students/${resumeRoster.historyStudent}/enrollments`,historySchema,{signal:controller.signal});if(controller.signal.aborted)return;setHistory(result.data);setHistoryStudent(resumeRoster.historyStudent);
        }
        if(editable&&resumeRoster.search!==undefined){const result=await requestApi(`/school/students?query=${encodeURIComponent(resumeRoster.search)}&limit=100`,studentsSchema,{signal:controller.signal});if(controller.signal.aborted)return;setStudents(result.data);setCommittedSearch(resumeRoster.search);}
        setRestoreProblem(undefined);
      }catch(error){if(!controller.signal.aborted)setRestoreProblem(error);}
      finally{if(!controller.signal.aborted){setRestoring(false);if(restoreRetryFocus.current){restoreRetryFocus.current=false;requestAnimationFrame(()=>{const retry=document.getElementById("classes-roster-restore-retry");(retry??document.getElementById("classes-roster-heading"))?.focus({preventScroll:true});});}}}
    })();
    return()=>controller.abort();
  },[restoreAttempt]); // one scoped remount; retry uses the same validated browse anchor
  function requestMove(next:RosterMove|undefined,origin:HTMLButtonElement){
    if(action.pending||restoring||moveExit)return;
    if(!move){moveOpener.current=origin;setMove(next);return;}
    if(next&&next.record.id===move.record.id&&next.action===move.action)return;
    const owner=moveForm.current;
    if(!owner)return;
    const draft=new FormData(owner);
    if(["date","class","reason"].some(field=>!!draft.get(field))){
      moveExitAccepted.current=false;moveExitOrigin.current=origin;
      setMoveExit({next});
    }else {if(next)moveOpener.current=origin;setMove(next);}
  }
  useEffect(() => {
    if (!student || !editable) return;
    const controller = new AbortController();setStudentReading(true);
    requestApi(`/school/students/${student}`,studentSchema,{signal:controller.signal}).then(({data}) => {
      if (controller.signal.aborted) return;
      setStudentError(undefined);if(data.state!=="active")return;
      setStudents([data]);
      if(data.currentClass===null)setPicked([data.id]);
    }).catch(error => { if (!controller.signal.aborted){setStudentError(error);if(denied(error)){setStudents([]);setPicked([]);}} }).finally(()=>{if(!controller.signal.aborted)setStudentReading(false);});
    return () => controller.abort();
  }, [student,editable,studentReload]);

  useEffect(()=>{if(autoRoster.current||resumeRoster||!schoolClass.rosterDate)return;autoRoster.current=true;setDate(schoolClass.rosterDate);void action.run(()=>load(schoolClass.rosterDate!),{operation:"roster",announceSuccess:false});},[schoolClass.rosterDate]);
  async function load(day: string, nextCursor?: string) {
    const page = await requestApi(`/school/classes/${schoolClass.id}/roster?date=${day}${nextCursor ? `&cursor=${nextCursor}` : ""}`, rosterSchema);
    if(page.data.schoolClass.id!==schoolClass.id||page.data.schoolClass.yearId!==schoolClass.yearId||page.data.date!==day||page.data.rows.some(row=>row.enrollment.classId!==schoolClass.id||row.enrollment.yearId!==schoolClass.yearId))throw new ApiResponseError(409,"conflict","error.conflict");
    setRoster(nextCursor && roster ? { ...page.data, rows: [...roster.rows, ...page.data.rows] } : page.data);
    setCursor(page.meta?.nextCursor);setPageCount(count=>nextCursor?count+1:1);
    if(!nextCursor){setHistory([]);setHistoryStudent(undefined);}
    setRosterRefreshProblem(undefined);
  }
  async function refreshAfterWrite(day:string) {
    try { await load(day); }
    catch(error){setRosterRefreshProblem({day,cause:error});}
  }
  const runSubmit = (event: FormEvent<HTMLFormElement>, options:{operation:string;announceSuccess?:boolean}, callback: (form: FormData) => Promise<void>) => {
    event.preventDefault();
    if(restoring||options.operation==="roster"&&moveDirty)return;
    const form = new FormData(event.currentTarget);
    void action.run(() => callback(form),options);
  };

  const refreshDenied=rosterRefreshProblem?.cause instanceof ApiResponseError&&[401,403].includes(rosterRefreshProblem.cause.status);
  if(denied(restoreProblem))return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
  if(action.denied||refreshDenied)return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
  return <section className="auth-card enrollment-surface" data-classes-restoring={restoring?"true":undefined}>
    <div className="class-directory-top"><h2 id="classes-roster-heading" tabIndex={-1}>{text.roster}</h2>{editable&&!placementOpen&&<NativeButton id="classes-placement-open" variant="primary" disabled={action.pending||restoring||!!move} onClick={()=>setPlacementOpen(true)}>+ {locale==="ar"?"طالب":"Schüler"}</NativeButton>}</div>
    {(moveDirty||placementDirty||action.pending)&&<ActiveTask/>}
    {restoreProblem!=null&&<ClassReadRetry locale={locale} problem={restoreProblem} id="classes-roster-restore-retry" busy={restoring} disabled={moveDirty||placementDirty||action.pending} retry={()=>{if(!restoring&&!moveDirty&&!placementDirty&&!action.pending){restoreRetryFocus.current=true;setRestoring(true);setRestoreAttempt(v=>v+1);}}}/>}
    {restoring&&!restoreProblem&&<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"roster"}}/>}
    <fieldset disabled={restoring} className="class-roster-controls" aria-label={text.roster}>
    <form className="auth-form" onSubmit={(event) => runSubmit(event, {operation:"roster",announceSuccess:false}, async () => {await load(date);setMove(undefined);setMoveDirty(false);})}>
      <label>{text.date}<input id="classes-roster-date" type="date" dir="ltr" value={date} required disabled={action.pending} onChange={(event) => setDate(event.target.value)} /></label>
      <NativeButton id="classes-open-roster" type="submit" disabled={action.pending||moveDirty} busy={action.operation==="roster"} busyLabel={dictionary(locale).pending}>{text.open}</NativeButton>
    </form>
    {rosterRefreshProblem&&<div role="group"><p role="alert">{requestProblem(locale,rosterRefreshProblem.cause)}</p>
      <NativeButton id="classes-roster-refresh-retry" disabled={action.pending} busy={action.operation==="refresh"} busyLabel={dictionary(locale).pending} onClick={()=>void action.run(()=>load(rosterRefreshProblem.day),{operation:"refresh",announceSuccess:false})}>{locale==="ar"?"إعادة المحاولة":"Erneut versuchen"}</NativeButton></div>}
    {action.operation==="roster"&&!roster&&<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"roster"}}/>}
    {roster && <>
      <p><bdi>{roster.date}</bdi>{!roster.teachingDay && <> · {text.closed}</>}</p>
      {roster.rows.length === 0 && <p>{dictionary(locale).empty}</p>}
      <ul className="group-list">
        {roster.rows.map(({ displayName, studentNumber, officialNumber, enrollment }) => <li className="class-roster-row" key={enrollment.id}>
          <div className="class-roster-identity"><Link href={`/${locale}/school/students?student=${enrollment.studentId}`}><strong><bdi>{displayName}</bdi></strong><Icon name="chevron"/></Link><bdi dir="ltr">{officialNumber??studentNumber}</bdi></div>
          <div className="class-roster-actions"><NativeButton id={`classes-history-${enrollment.id}`} disabled={action.pending} busy={action.operation==="history:"+enrollment.id} busyLabel={dictionary(locale).pending} onClick={() => void action.run(async () => {
            setHistory((await requestApi(`/school/students/${enrollment.studentId}/enrollments`, historySchema)).data);setHistoryStudent(enrollment.studentId);
            requestAnimationFrame(()=>historyHeading.current?.focus({preventScroll:true}));
          },{operation:"history:"+enrollment.id,announceSuccess:false})}>{text.history}</NativeButton>
          {editable && <><button id={`classes-transfer-${enrollment.id}`} type="button" className="plain-button" disabled={action.pending}
            onClick={event=>requestMove({record:enrollment,action:"transfer"},event.currentTarget)}>{text.move}</button>
            <button id={`classes-withdraw-${enrollment.id}`} type="button" className="plain-button" disabled={action.pending}
              onClick={event=>requestMove({record:enrollment,action:"withdraw"},event.currentTarget)}>{text.withdraw}</button></>}</div>
        </li>)}
      </ul>
      {cursor && <NativeButton id="classes-roster-more" disabled={action.pending} busy={action.operation==="page"} busyLabel={dictionary(locale).pending} onClick={() => void action.run(() => load(roster.date, cursor),{operation:"page",announceSuccess:false})}>{text.more}</NativeButton>}
    </>}
    {action.operation?.startsWith("history:")&&!historyStudent&&<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"records"}}/>}
    {historyStudent&&<><h3 ref={historyHeading} id="classes-history-heading" tabIndex={-1}>{text.history}</h3>{history.length===0&&<p role="status">{dictionary(locale).empty}</p>}<ul className="group-list">
      {history.map((row) => <li className="class-roster-row" key={row.id}>
        <bdi>{row.effectiveFrom} – {row.effectiveUntil}</bdi>
        {" · "}{classes.find((item) => item.id === row.classId)?.code ?? ""}
        {row.voided && <> · {text.voided}</>}{row.endingReason && <> · <bdi>{row.endingReason}</bdi></>}
      </li>)}
    </ul></>}
    {move && <form key={move.record.id + move.action} ref={moveForm} className="auth-form" onChange={event=>{const values=new FormData(event.currentTarget);setMoveDirty(["date","class","reason"].some(field=>!!values.get(field)));setMoveReview({target:String(values.get("class")??""),date:String(values.get("date")??""),reason:String(values.get("reason")??"")});if((event.target instanceof HTMLInputElement||event.target instanceof HTMLSelectElement)&&event.target.validity.valid&&event.target.name===invalid)setInvalid(undefined);}} onInvalid={event=>{if(event.target instanceof HTMLInputElement||event.target instanceof HTMLSelectElement){const name=event.target.name;setInvalid(previous=>previous??name);}}} onSubmit={(event) => runSubmit(event, {operation:"move"}, async (form) => {
      await command(`/school/enrollments/${move.record.id}/${move.action}`, "POST", {
        effectiveDate: form.get("date"), reason: form.get("reason"), revision: move.record.revision,
        ...(move.action === "transfer" && { toClassId: form.get("class") }),
      }, moveSchema);
      setMove(undefined);setMoveDirty(false);
      if (roster) await refreshAfterWrite(roster.date);onEnrollmentChanged();
    })}>
      <ActiveTask/>
      <h3>{move.action === "transfer" ? text.move : text.withdraw}</h3>
      <p><strong><bdi>{roster?.rows.find(row=>row.enrollment.id===move.record.id)?.displayName}</bdi></strong> · <bdi>{name(schoolClass,locale)}</bdi></p>
      <label>{text.from}<input id="classes-move-from" name="date" type="date" dir="ltr" aria-invalid={invalid==="date"||undefined} aria-describedby={invalid==="date"?"classes-move-date-error":undefined} required disabled={action.pending} /><ClassFieldError locale={locale} id="classes-move-date-error" show={invalid==="date"}/></label>
      {move.action === "transfer" && <label>{text.destination}<select id="classes-move-target" name="class" aria-invalid={invalid==="class"||undefined} aria-describedby={invalid==="class"?"classes-move-class-error":undefined} required disabled={action.pending}>
        <option value="">{text.destination}</option>{classes.filter((value) => value.id !== schoolClass.id).map((value) =>
          <option value={value.id} key={value.id}>{name(value, locale)}{value.capacity!==null?` · ${text.capacity}: ${value.capacity}`:""}</option>)}
      </select><ClassFieldError locale={locale} id="classes-move-class-error" show={invalid==="class"}/></label>}
      <label>{text.reason}<input id="classes-move-reason" name="reason" dir="auto" aria-invalid={invalid==="reason"||undefined} aria-describedby={invalid==="reason"?"classes-move-reason-error":undefined} required maxLength={400} disabled={action.pending} /><ClassFieldError locale={locale} id="classes-move-reason-error" show={invalid==="reason"}/></label>
      {move.action==="transfer"&&moveReview.date>=move.record.effectiveFrom&&moveReview.date<move.record.effectiveUntil&&/^\d{4}-\d{2}-\d{2}$/.test(moveReview.date)&&classes.find(item=>item.id===moveReview.target)&&
        <TransferSeatAvailability key={move.record.id} locale={locale} target={classes.find(item=>item.id===moveReview.target)!} date={moveReview.date} source={move.record}/>}
      {move.action==="transfer"&&moveReview.target&&moveReview.date&&moveReview.reason.trim()&&<p role="status">{locale==="ar"?"راجع النقل قبل الحفظ:":"Wechsel vor dem Speichern prüfen:"} <bdi>{name(schoolClass,locale)}</bdi> → <bdi>{classes.find(item=>item.id===moveReview.target)?.code}</bdi> · <bdi>{moveReview.date}</bdi></p>}
      <NativeActionGroup><NativeButton type="submit" variant="primary" busy={action.operation==="move"} disabled={action.pending} busyLabel={dictionary(locale).pending}>{text.save}</NativeButton>
      <NativeButton disabled={action.pending} onClick={event=>requestMove(undefined,event.currentTarget)}>{dictionary(locale).close}</NativeButton></NativeActionGroup>
    </form>}
    <NativeOverlay open={!!moveExit&&!!move} trigger={moveExitOrigin} restoreFallback shouldRestoreFocus={()=>!moveExitAccepted.current} onDismiss={()=>setMoveExit(undefined)}
      className="scope-sheet auth-form" aria-label={discardMovePrompt}>
      <h2>{discardMovePrompt}</h2>
      <NativeActionGroup>
        <NativeButton autoFocus onClick={()=>setMoveExit(undefined)}>{locale==="ar"?"إلغاء":"Abbrechen"}</NativeButton>
        <NativeButton variant="destructive" disabled={action.pending} onClick={()=>{
          if(action.pending||!moveExit)return;
          moveExitAccepted.current=true;if(moveExit.next)moveOpener.current=moveExitOrigin.current;
          setMove(moveExit.next);setMoveDirty(false);
          setMoveExit(undefined);
        }}>{locale==="ar"?"تجاهل التغييرات":"Änderungen verwerfen"}</NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
    {editable && placementOpen && <>
      <div className="class-directory-top"><h3>{text.place}</h3><NativeButton disabled={action.pending||placementDirty} onClick={()=>setPlacementOpen(false)}>{dictionary(locale).close}</NativeButton></div>
      {studentReading&&!studentError&&<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"roster"}}/>}
      {studentError!=null&& (denied(studentError)?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:<ClassReadRetry locale={locale} id="classes-student-retry" problem={studentError} busy={studentReading} disabled={placementDirty||action.pending} retry={()=>{if(!studentReading&&!placementDirty&&!action.pending){setStudentReading(true);setStudentReload(v=>v+1);}}}/>)}
      <form className="auth-form" onSubmit={(event) => runSubmit(event, {operation:"search",announceSuccess:false}, async () => {
        setStudents((await requestApi(`/school/students?query=${encodeURIComponent(query)}&limit=100`, studentsSchema)).data);setCommittedSearch(query);
      })}>
        <label htmlFor="classes-student-search">{text.query}</label><div className="native-search-field"><Icon name="search"/><input id="classes-student-search" type="search" value={query} dir="auto" disabled={action.pending} onChange={(event) => setQuery(event.target.value)} />{query&&<NativeIconButton id="classes-student-search-clear" aria-label={locale==="ar"?"مسح البحث":"Suche leeren"} disabled={action.pending} onMouseDown={event=>event.preventDefault()} onClick={()=>{setQuery("");document.getElementById("classes-student-search")?.focus({preventScroll:true});}}><Icon name="close"/></NativeIconButton>}</div>
        <NativeButton type="submit" disabled={action.pending} busy={action.operation==="search"} busyLabel={dictionary(locale).pending}>{text.search}</NativeButton>
      </form>
      {action.operation==="search"&&committedSearch===undefined&&<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"roster"}}/>}
      {committedSearch!==undefined&&students.every(row=>row.state!=="active")&&<AsyncSurface locale={locale} state={{kind:"empty",filtered:!!committedSearch}}/>}
      {students.filter((row) => row.state === "active").map((row) => <NativeChoiceRow className="access-check" key={row.id} disabled={action.pending} checked={picked.includes(row.id)} onChange={(event) => setPicked(event.target.checked ? [...picked, row.id] : picked.filter((id) => id !== row.id))}>
        <bdi>{row.displayName}</bdi> · <bdi dir="ltr">{row.officialNumber??row.studentNumber}</bdi>
      </NativeChoiceRow>)}
      <form ref={placementForm} className="auth-form" onInvalid={()=>setPlacementInvalid(true)} onSubmit={(event) => runSubmit(event, {operation:"placement"}, async (form) => {
        await command(`/school/classes/${schoolClass.id}/enrollments`, "POST", {
          studentIds: picked, from: form.get("from"), revision: schoolClass.revision,
        }, resultSchema);
        setPicked([]);setConfirmedFrom(placementFrom);setPlacementOpen(false);
        if (roster) await refreshAfterWrite(roster.date);onEnrollmentChanged();
      })}>
        <p>{text.selected} · {picked.length}</p>
        <label>{text.from}<input id="classes-placement-from" name="from" type="date" dir="ltr" value={placementFrom} onChange={event=>{setPlacementFrom(event.target.value);setPlacementInvalid(false);}} aria-invalid={placementInvalid||undefined} aria-describedby={placementInvalid?"classes-placement-error":undefined} required disabled={action.pending} /><ClassFieldError locale={locale} id="classes-placement-error" show={placementInvalid}/></label>
        <NativeButton type="submit" variant="primary" disabled={action.pending || picked.length === 0 || picked.length > 100} busy={action.operation==="placement"} busyLabel={dictionary(locale).pending}>{text.place}</NativeButton>
      </form>
    </>}
    <Feedback action={action} locale={locale} retryDisabled={action.readRetry?.operation==="roster"&&moveDirty} />
    </fieldset>
  </section>;
}

function Rollover({ locale, source, years, classes, confirmable, exitState, onExitStatus,onConfirmed }: {
  locale: Locale; source: SchoolYear; years: SchoolYear[]; classes: SchoolClass[]; confirmable: boolean; exitState:RolloverExitState; onExitStatus:(status:ClassExitStatus)=>void; onConfirmed: () => void;
}) {
  const text = labels[locale], action = useAction(locale), command = useAdminCommand();
  const [target, setTarget] = useState("");
  const [targetClasses, setTargetClasses] = useState<SchoolClass[]>([]);
  const [loadedTarget,setLoadedTarget]=useState<string>();
  const [targetReadFailed,setTargetReadFailed]=useState(false);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [exceptions, setExceptions] = useState<Configuration["exceptions"]>([]);
  const [preview, setPreview] = useState<Preview>();
  const [dirty, setDirty] = useState(true);
  // A selected target is a real uncommitted configuration even before
  // Preview. Preserve dirty's existing confirm/preview revision semantics.
  const hasDraft=!action.denied&&!!target&&(!preview?.confirmed||dirty);
  useLayoutEffect(()=>{
    const inspect=()=>action.pending?"pending" as const:hasDraft?"dirty" as const:"clean" as const;
    exitState.current=inspect;onExitStatus(inspect());
    return ()=>{if(exitState.current===inspect)exitState.current=null;};
  },[action.pending,exitState,hasDraft,onExitStatus]);
  useEffect(()=>()=>onExitStatus("clean"),[onExitStatus]);

  const [targetExit,setTargetExit]=useState<{next:string}>();
  const targetOrigin=useRef<HTMLSelectElement|null>(null);
  function chooseTarget(id: string) {
    setTarget(id); setMapping({}); setExceptions([]); setPreview(undefined); setDirty(true);
    setTargetReadFailed(false);setTargetClasses([]);setLoadedTarget(undefined);
    if (id) readTarget(id);
  }
  function readTarget(id: string) {
    void action.run(async () => {
      try {setTargetClasses((await requestApi(`/school/classes?yearId=${id}&limit=100`, classesSchema)).data);setLoadedTarget(id);setTargetReadFailed(false);}
      catch(error){setTargetReadFailed(true);throw error;}
    },{operation:"target",announceSuccess:false});
  }
  function modifyException(studentId: string, choice: "repeat" | "withdraw" | "skip" | "target" | "default", targetClass?: string) {
    const filtered = exceptions.filter((row) => row.studentId !== studentId);
    setExceptions(choice === "default" ? filtered : [...filtered, { studentId, action: choice, toClassId: targetClass }]);
    setDirty(true);
  }
  if(action.denied)return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
  return <section className="auth-card class-rollover-editor enrollment-surface">
    <h2>{text.rollover}</h2>
    <div className="auth-form">
      <label>{text.targetYear}<select id="classes-rollover-target" value={target} disabled={action.pending} onChange={event=>{const next=event.target.value;if(hasDraft&&next!==target){targetOrigin.current=event.currentTarget;setTargetExit({next});}else chooseTarget(next);}}>
        <option value="">{text.choose}</option>{years.filter((year) => year.startsOn >= source.endsExclusive && year.state !== "closed")
          .map((year) => <option key={year.id} value={year.id}>{period(year)}</option>)}
      </select></label>
      {target&&loadedTarget!==target&&(!targetReadFailed
        ? <AsyncSurface locale={locale} state={{kind:"initialLoading"}}/>
        : <NativeButton disabled={action.pending} busy={action.operation==="target"} busyLabel={dictionary(locale).pending} onClick={()=>readTarget(target)}>{locale==="ar"?"إعادة المحاولة":"Erneut versuchen"}</NativeButton>)}
      {target && loadedTarget===target && classes.map((row) => <label key={row.id}>{name(row, locale)}<select id={`classes-rollover-map-${row.id}`} disabled={action.pending} value={mapping[row.id] ?? ""}
        onChange={(event) => { setMapping({ ...mapping, [row.id]: event.target.value }); setDirty(true); }}>
        <option value="">{text.destination}</option>{targetClasses.map((option) => <option key={option.id} value={option.id}>{name(option, locale)}</option>)}
      </select></label>)}
      <NativeButton disabled={!target || loadedTarget!==target || action.pending} busy={action.operation==="preview"} busyLabel={dictionary(locale).pending} onClick={() => void action.run(async () => {
        const payload = rolloverInput.safeParse({ targetYearId: target, classMap: Object.entries(mapping).filter(([,to]) => to)
          .map(([fromClassId,toClassId]) => ({ fromClassId,toClassId })), exceptions });
        if (!payload.success) throw new ApiResponseError(422, "validation", "error.validation");
        setPreview(await command(`/school/years/${source.id}/rollovers/preview`, "POST", payload.data, rolloverPreviewSchema));
        setDirty(false);
      },{operation:"preview",announceSuccess:false})}>{text.preview}</NativeButton>
      {preview && <>
        <p>{text.changes} {preview.counts.changes} · {text.conflicts} {preview.counts.conflicts} · {text.noPlacement} {preview.counts.noPlacement}</p>
        <ul className="group-list">
          {preview.rows.map((row) => {
            const entry = exceptions.find(({ studentId }) => studentId === row.studentId);
            return <li key={row.studentId} className="group-row">
              <bdi>{row.displayName}</bdi>
              {row.conflict && <span>{text[row.conflict as "already_enrolled"] ?? text.conflicts}</span>}
              <label>{text.override}<select id={`classes-rollover-override-${row.studentId}`} value={entry?.action ?? "default"} disabled={action.pending||preview.confirmed} onChange={(event) =>
                modifyException(row.studentId, event.target.value as "repeat", entry?.toClassId)}>
                {(["default","repeat","withdraw","skip","target"] as const).map((option) => <option key={option} value={option}>{text[option]}</option>)}
              </select></label>
              {entry && ["repeat","target"].includes(entry.action) && <label>{text.destination}<select disabled={action.pending||preview.confirmed} value={entry.toClassId ?? ""}
                onChange={(event) => modifyException(row.studentId, entry.action, event.target.value || undefined)}>
                <option value="">{text.destination}</option>{targetClasses.map((option) => <option key={option.id} value={option.id}>{name(option, locale)}</option>)}
              </select></label>}
            </li>;
          })}
        </ul>
        {confirmable && !preview.confirmed && <NativeButton variant="primary" disabled={action.pending || dirty || preview.counts.conflicts > 0} busy={action.operation==="confirm"} busyLabel={dictionary(locale).pending}
          onClick={() => void action.run(async () => {
            setPreview(await command(`/school/rollovers/${preview.id}/confirm`, "POST", { revision: preview.revision }, rolloverPreviewSchema));
            onConfirmed();
          },{operation:"confirm"})}>{text.confirm}</NativeButton>}
      </>}
    </div>
    <Feedback action={action} locale={locale} />
    <NativeOverlay open={!!targetExit} trigger={targetOrigin} restoreFallback onDismiss={()=>setTargetExit(undefined)} className="scope-sheet auth-form" aria-label={locale==="ar"?"تجاهل التغييرات غير المحفوظة؟":"Nicht gespeicherte Änderungen verwerfen?"}>
      <h2>{locale==="ar"?"تجاهل التغييرات غير المحفوظة؟":"Nicht gespeicherte Änderungen verwerfen?"}</h2>
      <NativeActionGroup><NativeButton autoFocus onClick={()=>setTargetExit(undefined)}>{locale==="ar"?"إلغاء":"Abbrechen"}</NativeButton><NativeButton variant="destructive" disabled={action.pending} onClick={()=>{if(!targetExit||action.pending)return;chooseTarget(targetExit.next);setTargetExit(undefined);}}>{locale==="ar"?"تجاهل التغييرات":"Änderungen verwerfen"}</NativeButton></NativeActionGroup>
    </NativeOverlay>
  </section>;
}

function Feedback({ action,locale,retryDisabled=false }: { action: ReturnType<typeof useAction>;locale:Locale;retryDisabled?:boolean }) {
  if(action.readRetry)return <div className="notice" data-async-state="error"><p role="alert">{action.readRetry.message}</p><NativeButton id="classes-read-action-retry" disabled={retryDisabled} busy={action.pending} busyLabel={dictionary(locale).pending} onClick={action.retryRead}>{locale==="ar"?"إعادة المحاولة":"Erneut versuchen"}</NativeButton></div>;
  return action.message ? <p role={action.failed ? "alert" : "status"}>{action.message}</p> : null;
}
