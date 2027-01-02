"use client";

import {ActiveTask} from "@/ui/ScreenMode";
import {Icon} from "@/ui/Icon";
import {NativeActionGroup,NativeButton,NativeChoiceRow} from "@/ui/NativeControls";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import {useRouter} from "next/navigation";
import {NativeOverlay} from "@/ui/NativeOverlays";
import { z } from "zod";
import {
  assignmentActions, assignmentInput, assignmentChangeInput, substituteInput, assignmentSchema, assignmentWithSubstitutesSchema, schoolClassSchema, subjectSchema,publishingOptions,
  staffSchema, substituteSchema, teachingViewSchema, yearSchema,
  type Locale, type StaffProfile,
} from "@madrasty/contracts";
import { ApiResponseError, requestApi } from "@/api/client";
import { useAdminCommand } from "@/api/commands";
import { dictionary, localizedError } from "@/i18n";
import { AsyncSurface, type AsyncState } from "@/ui/AsyncSurface";
import styles from "./StaffWorkspace.module.css";
import compact from "./SubjectAssignments.module.css";
import {useAccountScope} from "@/ui/AccountScope";
import { assignmentWindow } from "./assignment-window";
import {subjectAssignmentCapabilities,groupAssignmentsBySubject,assignmentStatus} from "./subject-assignment";

const words = {
  ar: { title:"المعلمون والإدارة", profiles:"المعلمون والإدارة", assignments:"تكليفات الفصول", newProfile:"إضافة مدرس", newAssignment:"تعيين مدرس",
    choose:"اختر", name:"الاسم المهني", role:"الدور المهني", teacher:"مدرس", admin:"إدارة", principal:"مدير", deputy:"وكيل", office:"موظف مكتب",
    titleAr:"المسمى بالعربية", titleDe:"المسمى بالألمانية", email:"بريد العمل", phone:"هاتف العمل", account:"حساب المدرسة", noAccount:"بدون ربط",
    from:"بداية السريان", until:"تاريخ الانتهاء (غير مشمول)", save:"حفظ", class:"الفصل", year:"السنة الدراسية", kind:"نوع التكليف",
    primary:"مدرس", support:"مدرس", subject:"مدرس", course:"المادة", staff:"الموظف المكلّف", caps:"صلاحيات التكليف",
    replace:"استبدال المكلّف", end:"تعديل الانتهاء", revoke:"إلغاء التكليف", substitute:"تكليف بديل", substitutes:"البدلاء",
    active:"ساري", ended:"ملغى", overview:"تكليفاتي", search:"بحث باسم الموظف", more:"عرض المزيد",
  },
  de: { title:"Lehrkräfte und Verwaltung", profiles:"Lehrkräfte und Admins", assignments:"Klasseneinsätze", newProfile:"Lehrkraft hinzufügen", newAssignment:"Lehrkraft zuordnen",
    choose:"Auswählen", name:"Dienstlicher Name", role:"Dienstliche Rolle", teacher:"Lehrkraft", admin:"Admin", principal:"Schulleitung", deputy:"Stellvertretung", office:"Schulbüro",
    titleAr:"Funktion auf Arabisch", titleDe:"Funktion auf Deutsch", email:"Dienstliche E-Mail", phone:"Diensttelefon", account:"Schulkonto", noAccount:"Ohne Verknüpfung",
    from:"Gültig ab", until:"Gültig bis (ausschließlich)", save:"Speichern", class:"Klasse", year:"Schuljahr", kind:"Aufgabe",
    primary:"Lehrkraft", support:"Lehrkraft", subject:"Lehrkraft", course:"Fach", staff:"Beauftragte Person", caps:"Berechtigungen",
    replace:"Person ablösen", end:"Ende ändern", revoke:"Einsatz widerrufen", substitute:"Vertretung beauftragen", substitutes:"Vertretungen",
    active:"Gültig", ended:"Widerrufen", overview:"Meine Einsätze", search:"Nach Namen suchen", more:"Weitere anzeigen",
  },
} as const;

const actionLabel={"attendance.read":["عرض الحضور","Anwesenheit ansehen"],"attendance.mark":["تسجيل الحضور","Anwesenheit erfassen"],"attendance.approve":["اعتماد الحضور","Anwesenheit bestätigen"],"academics.plan":["خطة الدروس","Unterricht planen"],"academics.log":["سجل الشرح","Unterricht dokumentieren"],"academics.grade":["تسجيل الدرجات","Noten erfassen"],"academics.publish":["نشر النتائج","Ergebnisse veröffentlichen"],"comms.class":["مراسلات الفصل","Klassenkommunikation"]} as const;
const staffList=staffSchema.array(),subjects=subjectSchema.array();
const classes=schoolClassSchema.array(), years=yearSchema.array(), assignmentList=assignmentWithSubstitutesSchema.array();
const teaching=teachingViewSchema.array();
const updated=z.object({ assignment:assignmentSchema, replacement:assignmentSchema.nullable() });

type Assignment=z.infer<typeof assignmentWithSubstitutesSchema>;
type Capability=z.infer<typeof assignmentSchema>["capabilities"][number];

function report(locale:Locale,error:unknown) {
  return error instanceof ApiResponseError ? localizedError(locale,error.messageKey) : dictionary(locale)["error.unavailable"];
}
const area = "/school";
const readableDate=(value:string,locale:Locale)=>new Intl.DateTimeFormat(locale==="ar"?"ar-EG":"de-DE",{day:"2-digit",month:"2-digit",year:"numeric",timeZone:"UTC"}).format(new Date(value+"T12:00:00Z"));

type AdvancedRead<T>={key:string}&({kind:"ready";data:T[]}|{kind:"forbidden"}|{kind:"error"|"offline";message:string});
function useAdvancedRead<T>(path:`/${string}`|undefined, schema:z.ZodType<T[]>, key:string, locale:Locale){
  const [record,setRecord]=useState<AdvancedRead<T>>();
  useEffect(()=>{
    if(!path)return;
    const abort=new AbortController();
    requestApi(path,schema,{signal:abort.signal}).then(({data})=>{
      if(abort.signal.aborted)return;
      setRecord({key,kind:"ready",data});
    }).catch(error=>{
      if(abort.signal.aborted)return;
      if(error instanceof ApiResponseError&&[401,403,404].includes(error.status))setRecord({key,kind:"forbidden"});
      else if(!navigator.onLine)setRecord({key,kind:"offline",message:dictionary(locale).offline});
      else setRecord({key,kind:"error",message:report(locale,error)});
    });
    return()=>abort.abort();
  },[path,key,schema,locale]);
  return record;
}
function advanceReadState<T>(read:AdvancedRead<T>|undefined,retry:()=>void):AsyncState|undefined{
  if(!read)return {kind:"initialLoading",shape:"directory"};
  if(read.kind==="forbidden")return {kind:"forbidden"};
  if(read.kind==="error"||read.kind==="offline")return {kind:read.kind,message:read.message,retry};
  return undefined;
}


type AssignmentTask={
  pending:boolean;
  dirty:(value:boolean)=>void;
  run:(callback:()=>Promise<void>)=>Promise<boolean>;
  exit:(origin:HTMLElement|null,commit:()=>void)=>void;
  refresh:()=>void;
};
type AssignmentNavigation=EventTarget&{
  traverseTo:(key:string)=>{committed:Promise<unknown>;finished:Promise<unknown>};
};
type AssignmentNavigate=Event&{navigationType?:string;destination?:{sameDocument?:boolean;key?:string}};
type AdvancedStaffProps={locale:Locale;initialYear?:string;initialClass?:string;initialStaff?:string;canCreateAdmin?:boolean};
export function StaffAssignments(props:AdvancedStaffProps){
  const actor=useAccountScope();
  return <ScopedStaffAssignments key={JSON.stringify([actor.accountId,actor.sessionId,actor.persona,props.initialYear,props.initialClass,props.initialStaff])} {...props}/>;
}
function ScopedStaffAssignments({locale,initialYear,initialClass,initialStaff}:AdvancedStaffProps){
  const text=words[locale],router=useRouter();
  const [yearId,setYearId]=useState(initialYear??"");
  const [classId,setClassId]=useState(initialClass??"");
  const [editorId,setEditorId]=useState<string>(),[createOpen,setCreateOpen]=useState(false);
  const [createVersion,resetCreate]=useState(0),[receiptVersion,setReceiptVersion]=useState(0);
  const [assignmentPending,setAssignmentPending]=useState(false);
  const [assignmentDirty,setAssignmentDirty]=useState(false);
  const taskPending=useRef(false),taskDirty=useRef(false),discardCommitted=useRef(false);
  const [discardTask,setDiscardTask]=useState<{commit:()=>void}>();
  const discardOpener=useRef<HTMLElement>(null);
  const discardTitle=locale==="ar"?"تجاهل التغييرات غير المحفوظة؟":"Nicht gespeicherte Änderungen verwerfen?";
  function markDraft(value:boolean){taskDirty.current=value;setAssignmentDirty(value);}
  function clearDraft(){taskDirty.current=false;setAssignmentDirty(false);}
  function requestTaskExit(origin:HTMLElement|null,commit:()=>void,exitCommitted=false){
    if(taskPending.current)return;
    if(taskDirty.current&&!exitCommitted){
      discardCommitted.current=false;discardOpener.current=origin;setDiscardTask(value=>value??{commit});
    }else commit();
  }
  async function runAssignment(callback:()=>Promise<void>){
    if(taskPending.current)return false;
    taskPending.current=true;setAssignmentPending(true);
    try{await callback();return true;}
    finally{taskPending.current=false;setAssignmentPending(false);}
  }
  useLayoutEffect(()=>{
    if(receiptVersion>0)document.getElementById("assignment-receipt")?.focus({preventScroll:true});
  },[receiptVersion]);
  useEffect(()=>{
    const guarded=()=>taskPending.current||taskDirty.current;
    const unload=(event:BeforeUnloadEvent)=>{if(guarded()){event.preventDefault();event.returnValue="";}};
    const link=(event:MouseEvent)=>{
      if(!guarded()||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||!(event.target instanceof Element))return;
      const anchor=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download")||anchor.getAttribute("href")?.startsWith("#"))return;
      const url=new URL(anchor.href);
      if(url.origin!==window.location.origin||url.href===window.location.href)return;
      event.preventDefault();event.stopPropagation();
      const href=url.pathname+url.search+url.hash;
      requestTaskExit(anchor,()=>anchor.classList.contains("more-back-link")?router.replace(href):router.push(href));
    };
    const nav=(window as Window&{navigation?:AssignmentNavigation}).navigation;
    const traverse=(raw:Event)=>{
      const event=raw as AssignmentNavigate;
      if(!guarded()||event.navigationType!=="traverse"||!event.cancelable||!event.destination?.sameDocument||!event.destination.key)return;
      const key=event.destination.key;
      event.preventDefault();
      requestTaskExit(document.activeElement instanceof HTMLElement?document.activeElement:null,()=>{
        const move=nav?.traverseTo(key);void move?.committed.catch(()=>undefined);void move?.finished.catch(()=>undefined);
      });
    };
    window.addEventListener("beforeunload",unload);
    document.addEventListener("click",link,true);
    nav?.addEventListener("navigate",traverse);
    return()=>{
      window.removeEventListener("beforeunload",unload);document.removeEventListener("click",link,true);
      nav?.removeEventListener("navigate",traverse);
    };
  },[router]);
  const [yearAttempt,retryYears]=useState(0),[classAttempt,retryClasses]=useState(0);
  const [teacherAttempt,retryTeachers]=useState(0),[assignmentAttempt,retryAssignments]=useState(0);
  const [scopeEpoch,advanceScope]=useState(0),[yearEpoch,advanceYear]=useState(0);
  const yearKey=JSON.stringify([yearAttempt]);
  const classKey=JSON.stringify([yearId,yearEpoch,classAttempt]);
  const teacherKey=JSON.stringify([classId,scopeEpoch,teacherAttempt]);
  const [preferredRead,setPreferredRead]=useState<AdvancedRead<StaffProfile>>();
  const preferredKey=JSON.stringify([initialStaff,scopeEpoch,teacherAttempt]);
  useEffect(()=>{
    if(!initialStaff)return;
    const ctrl=new AbortController();
    requestApi(`${area}/staff/${initialStaff}`,staffSchema,{signal:ctrl.signal}).then(({data})=>{
      if(ctrl.signal.aborted)return;
      setPreferredRead(data.id===initialStaff&&data.role==="teacher"&&!!data.accountId&&!data.disabled?{kind:"ready",key:preferredKey,data:[data]}:{kind:"forbidden",key:preferredKey});
    }).catch(error=>{
      if(ctrl.signal.aborted)return;
      setPreferredRead(error instanceof ApiResponseError&&[401,403,404].includes(error.status)?{kind:"forbidden",key:preferredKey}:{kind:"error",key:preferredKey,message:report(locale,error)});
    });
    return()=>ctrl.abort();
  },[initialStaff,preferredKey,locale]);
  const preferredView=preferredRead?.key===preferredKey?preferredRead:undefined;
  const preferredStaff=preferredView?.kind==="ready"?preferredView.data[0]:undefined;
  const preferredState=initialStaff?advanceReadState(preferredView,()=>retryTeachers(n=>n+1)):undefined;

  const assignmentKey=JSON.stringify([classId,scopeEpoch,assignmentAttempt]);
  const yearsRead=useAdvancedRead(`${area}/years`,years,yearKey,locale);
  const classRead=useAdvancedRead(yearId?`${area}/classes?yearId=${encodeURIComponent(yearId)}&limit=100`:undefined,classes,classKey,locale);
  const teacherRead=useAdvancedRead(classId?`${area}/staff?query=&limit=100`:undefined,staffList,teacherKey,locale);
  const [assignmentRead,setAssignmentRead]=useState<AdvancedRead<Assignment>>();
  const viewYears=yearsRead?.key===yearKey?yearsRead:undefined;
  const viewClasses=classRead?.key===classKey?classRead:undefined;
  const viewTeachers=teacherRead?.key===teacherKey?teacherRead:undefined;
  const viewAssignments=assignmentRead?.key===assignmentKey?assignmentRead:undefined;
  const availableYears=viewYears?.kind==="ready"?viewYears.data:[];
  const availableClasses=viewClasses?.kind==="ready"?viewClasses.data:[];
  const eligibleTeachers=viewTeachers?.kind==="ready"?[...new Map([...viewTeachers.data.filter(item=>item.role==="teacher"&&item.accountId&&!item.disabled),...(preferredStaff?[preferredStaff]:[])].map(item=>[item.id,item])).values()]:[];
  const selectedYear=availableYears.find(row=>row.id===yearId);
  const selectedClass=availableClasses.find(row=>row.id===classId&&row.yearId===yearId);
  const visibleAssignments=selectedClass&&viewAssignments?.kind==="ready"?viewAssignments.data:[];
  const yearsState=advanceReadState(viewYears,()=>retryYears(n=>n+1));
  const classState=advanceReadState(viewClasses,()=>retryClasses(n=>n+1));
  const teacherState=advanceReadState(viewTeachers,()=>retryTeachers(n=>n+1));
  const assignmentState=advanceReadState(viewAssignments,()=>retryAssignments(n=>n+1));

  useEffect(()=>{
    if(!classId||!selectedClass)return;
    const abort=new AbortController();
    requestApi(`${area}/classes/${classId}/assignments`,assignmentList,{signal:abort.signal}).then(({data})=>{
      if(abort.signal.aborted)return;
      setAssignmentRead({kind:"ready",key:assignmentKey,data:data.filter(row=>row.classId===classId)});
    }).catch(error=>{
      if(abort.signal.aborted)return;
      if(error instanceof ApiResponseError&&[401,403,404].includes(error.status))setAssignmentRead({key:assignmentKey,kind:"forbidden"});
      else if(!navigator.onLine)setAssignmentRead({key:assignmentKey,kind:"offline",message:dictionary(locale).offline});
      else setAssignmentRead({key:assignmentKey,kind:"error",message:report(locale,error)});
    });
    return ()=>abort.abort();
  },[classId,assignmentKey,locale,selectedClass?.id]);

  function refreshAssignment(){
    clearDraft();setEditorId(undefined);setCreateOpen(false);retryAssignments(n=>n+1);
  }
  function assignmentSaved(){
    refreshAssignment();setReceiptVersion(n=>n+1);
  }
  const task:AssignmentTask={pending:assignmentPending,dirty:markDraft,run:runAssignment,exit:requestTaskExit,refresh:refreshAssignment};
  function resetScope(){
    clearDraft();setEditorId(undefined);setCreateOpen(false);setReceiptVersion(0);advanceScope(n=>n+1);
  }

  const subjectRead=useAdvancedRead(classId?`${area}/subjects`:undefined,subjects,teacherKey,locale);
  const subjectView=subjectRead?.key===teacherKey?subjectRead:undefined;
  const [dayRead,setDayRead]=useState<{key:string;day?:string;error?:unknown}>();
  useEffect(()=>{
    if(!classId)return;
    const abort=new AbortController();
    requestApi(`${area}/publishing-options`,publishingOptions,{signal:abort.signal}).then(({data})=>{
      if(!abort.signal.aborted)setDayRead({key:teacherKey,day:data.schoolDate});
    }).catch(error=>{if(!abort.signal.aborted)setDayRead({key:teacherKey,error});});
    return()=>abort.abort();
  },[classId,teacherKey]);
  const day=dayRead?.key===teacherKey?dayRead.day:undefined;
  const writable=!!day&&!!selectedClass&&!!selectedYear&&selectedYear.state!=="closed";
  useEffect(()=>{if(!yearId&&viewYears?.kind==="ready"){const active=viewYears.data.filter(row=>row.state==="active");if(active.length===1)setYearId(active[0].id);}},[yearId,viewYears]);
  const content=<div className={`${styles.stack} ${compact.workspace}`}>
    {(createOpen||editorId||assignmentDirty||assignmentPending)&&<ActiveTask/>}
      <section className={styles.card}>

        <div className={styles.provisionFields}>
        <div className={styles.twoCols}>
          <label className={styles.field}>{text.year}<select className={styles.select} value={yearId}
            onChange={event=>{const next=event.target.value;requestTaskExit(event.currentTarget,()=>{resetScope();advanceYear(n=>n+1);setYearId(next);setClassId("");});}} disabled={assignmentPending||!availableYears.length}>
            <option value="">{text.choose}</option>{availableYears.map(item=><option key={item.id} value={item.id}>{readableDate(item.startsOn,locale)} – {readableDate(item.endsExclusive,locale)}</option>)}
          </select></label>
          {yearId&&<label className={styles.field}>{text.class}<select className={styles.select} value={classId}
            onChange={event=>{const next=event.target.value;requestTaskExit(event.currentTarget,()=>{resetScope();setClassId(next);});}} disabled={assignmentPending||!availableClasses.length}>
            <option value="">{text.choose}</option>{availableClasses.map(item=><option value={item.id} key={item.id}>{item.code} · {locale==="ar"?item.nameAr:item.nameDe}</option>)}
          </select></label>}
        </div>
        </div>
        {yearsState?<AsyncSurface locale={locale} state={yearsState}/>:availableYears.length===0?<AsyncSurface locale={locale} state={{kind:"empty"}}/>:null}
        {yearId&&(classState?<AsyncSurface locale={locale} state={classState}/>:availableClasses.length===0?<AsyncSurface locale={locale} state={{kind:"empty"}}/>:null)}
      </section>
      {initialStaff&&<section className={styles.card} data-staff-assignment-context={initialStaff}>
        {preferredStaff?<p><bdi>{preferredStaff.displayName}</bdi> · {locale==="ar"?"اختر الفصل وتاريخ السريان للتكليف.":"Klasse und Gültigkeit für diese Lehrkraft wählen."}</p>:preferredState&&<AsyncSurface locale={locale} state={preferredState}/>}
      </section>}
      {selectedClass&&<div className={styles.stack}>
        {receiptVersion>0&&<p id="assignment-receipt" className={styles.success} role="status" tabIndex={-1}>{dictionary(locale).saved}</p>}
        {assignmentState&&<AsyncSurface locale={locale} state={assignmentState}/>}
        {viewAssignments?.kind==="ready"&&visibleAssignments.length===0&&<AsyncSurface locale={locale} state={{kind:"empty"}}/>}
        {viewAssignments?.kind==="ready"&&teacherState&&<AsyncSurface locale={locale} state={teacherState}/>}
        {classId&&subjectView?.kind!=="ready"&&<AsyncSurface locale={locale} state={advanceReadState(subjectView,()=>retryTeachers(n=>n+1))!}/>}
        {!day&&<AsyncSurface locale={locale} state={dayRead?.key===teacherKey&&dayRead.error?{kind:"error",message:report(locale,dayRead.error),retry:()=>retryTeachers(n=>n+1)}:{kind:"initialLoading"}}/>}
        {writable&&viewAssignments?.kind==="ready"&&viewTeachers?.kind==="ready"&&subjectView?.kind==="ready"&&subjectView.data.length>0&&(!initialStaff||preferredStaff)&&
          <NativeButton id="assignment-create-opener" variant="primary" disabled={assignmentPending||!eligibleTeachers.length} onClick={event=>requestTaskExit(event.currentTarget,()=>{setEditorId(undefined);setCreateOpen(value=>!value);resetCreate(n=>n+1);clearDraft();})}><Icon name="plus"/>{text.newAssignment}</NativeButton>}
        {createOpen&&writable&&selectedYear&&day&&viewAssignments?.kind==="ready"&&viewTeachers?.kind==="ready"&&subjectView?.kind==="ready"&&(!initialStaff||preferredStaff)&&
          <AssignmentForm key={`${classId}:${createVersion}`} classId={classId} locale={locale} year={selectedYear} today={day} subjects={subjectView.data}
            people={eligibleTeachers} preferredStaffId={preferredStaff?.id} blocked={!!editorId} task={task} saved={assignmentSaved}
            reset={()=>{clearDraft();setCreateOpen(false);resetCreate(n=>n+1);requestAnimationFrame(()=>document.getElementById("assignment-create-opener")?.focus());}} />}
        {groupAssignmentsBySubject(visibleAssignments,locale).map(group=><section className={compact.group} key={group.key} data-subject-group={group.key}>
          <h2 className={compact.groupTitle}>{group.label}</h2>
          {group.rows.map(item=><AssignmentCard key={item.id} item={item} locale={locale} today={day??""} writable={writable}
            people={eligibleTeachers} yearEnd={selectedYear?.endsExclusive??item.untilExclusive} active={editorId===item.id} setActive={value=>{if(value&&editorId!==item.id){resetCreate(n=>n+1);setCreateOpen(false);}setEditorId(value?item.id:undefined);}}
            task={task} saved={assignmentSaved} clearDraft={clearDraft} />)}
        </section>)}
      </div>}
  </div>;
  return <><h1>{text.assignments}</h1><AsyncSurface locale={locale} state={{kind:"ready",content}} />
    <NativeOverlay open={!!discardTask} trigger={discardOpener} restoreFallback shouldRestoreFocus={()=>!discardCommitted.current}
      onDismiss={()=>setDiscardTask(undefined)} className={styles.confirmation} aria-label={discardTitle}>
      <h2>{discardTitle}</h2><NativeActionGroup>
        <NativeButton autoFocus onClick={()=>setDiscardTask(undefined)}>{locale==="ar"?"إلغاء":"Abbrechen"}</NativeButton>
        <NativeButton variant="destructive" onClick={()=>{if(!discardTask)return;discardCommitted.current=true;clearDraft();setDiscardTask(undefined);discardTask.commit();}}>
          {locale==="ar"?"تجاهل التغييرات":"Änderungen verwerfen"}
        </NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
  </>;
}

type TaskField="staffId"|"subjectId"|"from"|"until"|"capability"|"name"|"titleAr"|"titleDe"|"email"|"phone"|"account";
type TaskProblem={message:string;field?:TaskField;refresh?:boolean};
function issueField(path:unknown[]):TaskField|undefined{
  const owner=path.find(part=>typeof part==="string"&&part!=="replacement");
  if(owner==="untilExclusive"||owner==="activeUntil")return "until";
  if(owner==="activeFrom")return "from";
  if(owner==="displayName")return "name";
  if(owner==="workEmail")return "email";
  if(owner==="workPhone")return "phone";
  if(owner==="accountId")return "account";
  if(owner==="titleAr"||owner==="titleDe")return owner;
  if(owner==="capabilities")return "capability";
  return owner==="staffId"||owner==="subjectId"||owner==="from"?owner:undefined;
}
function taskProblem(locale:Locale,error:unknown):TaskProblem{
  if(error instanceof ApiResponseError){
    return {message:report(locale,error),
      refresh:error.code==="stale_revision"||error.status===404||[401,403].includes(error.status),
      field:error.code==="validation"?issueField(Object.keys(error.fields??{}).map(key=>key.split(".").at(-1))):undefined};
  }
  return {message:report(locale,error)};
}
function useAssignmentFeedback(formIdentity?:string){
  const [problem,setProblem]=useState<TaskProblem>();
  const form=useRef<HTMLFormElement>(null);
  const notice=useRef<HTMLParagraphElement>(null),initialValues=useRef("");
  const snapshot=(node:HTMLFormElement)=>JSON.stringify(Array.from(new FormData(node).entries()));
  useLayoutEffect(()=>{if(form.current)initialValues.current=snapshot(form.current);},[formIdentity]);
  useLayoutEffect(()=>{
    if(!problem)return;
    const field=problem.field?form.current?.querySelector<HTMLElement>(`[name="${problem.field}"]`):undefined;
    (field??notice.current)?.focus({preventScroll:true});
  },[problem]);
  return {problem,setProblem,form,notice,changed:(node:HTMLFormElement)=>snapshot(node)!==initialValues.current};
}
type AssignmentFeedback=ReturnType<typeof useAssignmentFeedback>;
function issueProps(feedback:AssignmentFeedback,field:TaskField,id:string){
  return {"aria-invalid":feedback.problem?.field===field||undefined,"aria-describedby":feedback.problem?.field===field?id:undefined};
}
function FieldNotice({feedback,field,id}:{feedback:AssignmentFeedback;field:TaskField;id:string}){
  return feedback.problem?.field===field?<span id={id} role="alert" className={styles.error}>{feedback.problem.message}</span>:null;
}
function AssignmentIssue({feedback,locale,task,reloadLabel}:{feedback:AssignmentFeedback;locale:Locale;task:AssignmentTask;reloadLabel?:string}){
  return <>
    {feedback.problem&&!feedback.problem.field&&<p ref={feedback.notice} tabIndex={-1} role="alert" className={styles.error}>{feedback.problem.message}</p>}
    {feedback.problem?.refresh&&<NativeButton disabled={task.pending} onClick={event=>task.exit(event.currentTarget,task.refresh)}>{reloadLabel??(locale==="ar"?"إعادة تحميل التكليفات":"Einsätze neu laden")}</NativeButton>}
  </>;
}
function Capabilities({locale, options = assignmentActions, feedback,id}: {
  locale:Locale;options?:readonly Capability[];feedback:AssignmentFeedback;id:string;
}) {
  return <fieldset className={styles.details}><legend>{words[locale].caps}</legend>{options.map(cap=>
    <NativeChoiceRow key={cap} className="access-check" name="capability" value={cap} defaultChecked {...issueProps(feedback,"capability",id)}>
      {actionLabel[cap][locale==="ar"?0:1]}
    </NativeChoiceRow>)}<FieldNotice feedback={feedback} field="capability" id={id}/>
  </fieldset>;
}
function StaffSelect({locale,people,feedback,id,defaultStaffId}:{locale:Locale;people:StaffProfile[];feedback:AssignmentFeedback;id:string;defaultStaffId?:string}) {
  const text=words[locale];
  return <label className={styles.field}>{text.staff}<select className={styles.select} name="staffId" defaultValue={defaultStaffId&&people.some(p=>p.id===defaultStaffId)?defaultStaffId:""} required {...issueProps(feedback,"staffId",id)}>
    <option value="">{text.choose}</option>{people.map(entry=><option value={entry.id} key={entry.id}>{entry.displayName}</option>)}
  </select><FieldNotice feedback={feedback} field="staffId" id={id}/></label>;
}
function AssignmentDate({locale,field,feedback,id,defaultValue,min,max}:{
  locale:Locale;field:"from"|"until";feedback:AssignmentFeedback;id:string;defaultValue?:string;min?:string;max?:string;
}){
  return <label className={styles.field}>{words[locale][field]}
    <input className={styles.input} name={field} type="date" dir="ltr" required min={min} max={max} defaultValue={defaultValue} {...issueProps(feedback,field,id)}/>
    <FieldNotice feedback={feedback} field={field} id={id}/>
  </label>;
}

function AssignmentForm({classId,locale,people,saved,task,blocked,reset,preferredStaffId,year,today,subjects}:{
  classId:string;locale:Locale;people:StaffProfile[];saved:()=>void;task:AssignmentTask;blocked:boolean;reset:()=>void;preferredStaffId?:string;
  year:z.infer<typeof yearSchema>;today:string;subjects:z.infer<typeof subjectSchema>[];
}) {
  const text=words[locale],command=useAdminCommand(),feedback=useAssignmentFeedback(blocked?"blocked":"ready");
  const eligible=people.filter(person=>!!assignmentWindow(year,person,today));
  const [staff,setStaff]=useState(eligible.some(p=>p.id===preferredStaffId)?preferredStaffId!:""),[saving,setSaving]=useState(false);
  const chosen=eligible.find(p=>p.id===staff),bounds=chosen?assignmentWindow(year,chosen,today):null;
  const [from,setFrom]=useState(bounds?.from??""),[until,setUntil]=useState(bounds?.untilExclusive??"");
  useLayoutEffect(()=>{feedback.form.current?.scrollIntoView({block:"start"});document.getElementById("assignment-create-title")?.focus({preventScroll:true});},[]);
  const valid=!!bounds&&from>=bounds.from&&until<=bounds.untilExclusive&&from<until;
  return <form className={`${styles.card} ${styles.provisionForm}`} ref={feedback.form} aria-busy={saving}
    onChange={event=>{task.dirty(feedback.changed(event.currentTarget));if(!feedback.problem?.refresh)feedback.setProblem(undefined);}}
    onSubmit={event=>{
      event.preventDefault();
      if(blocked||task.pending||!valid||!eligible.length||feedback.problem?.refresh)return;
      const data=new FormData(event.currentTarget);
      const body={kind:"subject",staffId:data.get("staffId"),subjectId:data.get("subjectId"),
        from,untilExclusive:until,capabilities:[...subjectAssignmentCapabilities]};
      const parsed=assignmentInput.safeParse(body);
      if(!parsed.success){feedback.setProblem({message:dictionary(locale)["error.validation"],field:issueField(parsed.error.issues[0]?.path??[])});return;}
      if(!eligible.some(person=>person.id===parsed.data.staffId)||!subjects.some(subject=>subject.id===parsed.data.subjectId))return;
      void task.run(async()=>{
        setSaving(true);feedback.setProblem(undefined);
        try{await command(`${area}/classes/${classId}/assignments`,"POST",body,assignmentSchema);saved();}
        catch(error){feedback.setProblem(taskProblem(locale,error));}finally{setSaving(false);}
      });
    }}>
    <h3 className={`${styles.cardTitle} ${compact.formHeading}`} id="assignment-create-title" tabIndex={-1}>{text.newAssignment}</h3>
    {!eligible.length&&<p role="status">{locale==="ar"?"لا يوجد مدرس متاح للتكليف.":"Keine Lehrkraft für diesen Einsatz verfügbar."}</p>}
    <fieldset className={styles.provisionFields} disabled={blocked||task.pending||!people.length}>
      <label className={styles.field}>{text.teacher}<select className={styles.select} name="staffId" value={staff} required {...issueProps(feedback,"staffId","assignment-new-staff-error")} onChange={event=>{const id=event.target.value;setStaff(id);const person=eligible.find(p=>p.id===id);const next=person&&assignmentWindow(year,person,today);setFrom(next?.from??"");setUntil(next?.untilExclusive??"");task.dirty(!!id);}}>
        <option value="">{text.choose}</option>{eligible.map(person=><option key={person.id} value={person.id}>{person.displayName}</option>)}</select><FieldNotice feedback={feedback} field="staffId" id="assignment-new-staff-error"/></label>
      <label className={styles.field}>{text.course}<select name="subjectId" className={styles.select} required {...issueProps(feedback,"subjectId","assignment-new-subject-error")}>
        <option value="">{text.choose}</option>{subjects.map(subject=><option key={subject.id} value={subject.id}>{locale==="ar"?subject.nameAr:subject.nameDe}</option>)}</select><FieldNotice feedback={feedback} field="subjectId" id="assignment-new-subject-error"/></label>
      <div className={styles.twoCols}>
        <label className={styles.field}>{text.from}<input className={styles.input} name="from" type="date" required min={bounds?.from} max={bounds?.untilExclusive} value={from} onChange={event=>setFrom(event.target.value)} {...issueProps(feedback,"from","assignment-new-from-error")}/><FieldNotice feedback={feedback} field="from" id="assignment-new-from-error"/></label>
        <label className={styles.field}>{text.until}<input className={styles.input} name="until" type="date" required min={from} max={bounds?.untilExclusive} value={until} onChange={event=>setUntil(event.target.value)} {...issueProps(feedback,"until","assignment-new-until-error")}/><FieldNotice feedback={feedback} field="until" id="assignment-new-until-error"/></label>
      </div>
      <AssignmentIssue feedback={feedback} locale={locale} task={task}/>
      <NativeActionGroup className={styles.actions}>
        <NativeButton type="submit" className={styles.primary} variant="primary" disabled={!valid||!!feedback.problem?.refresh} busy={saving} busyLabel={dictionary(locale).pending}>{text.save}</NativeButton>
        <NativeButton className={styles.secondary} onClick={event=>task.exit(event.currentTarget,reset)}>{dictionary(locale).close}</NativeButton>
      </NativeActionGroup>
    </fieldset>
  </form>;
}

function AssignmentCard({item,locale,people,saved,task,active,setActive,clearDraft,today,writable,yearEnd}:{
  item:Assignment;locale:Locale;today:string;writable:boolean;yearEnd:string;people:StaffProfile[];saved:()=>void;task:AssignmentTask;active:boolean;setActive:(value:boolean)=>void;clearDraft:()=>void;
}) {
  const [mode,setMode]=useState<"replace"|"end"|"revoke"|"substitute">();
  const text=words[locale],command=useAdminCommand(),feedback=useAssignmentFeedback(active?mode:undefined);
  const [saving,setSaving]=useState(false);
  const actionOpener=useRef<HTMLButtonElement>(null),editorHeading=useRef<HTMLHeadingElement>(null);
  useLayoutEffect(()=>{if(active&&mode)editorHeading.current?.focus({preventScroll:true});},[active,mode]);
  const alternatives=people.filter(person=>person.id!==item.staffId);
  const earliest=today>item.from?today:item.from;
  const needsStaff=mode==="replace"||mode==="substitute";
  const submit=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(!writable||!active||!mode||item.revoked||task.pending||feedback.problem?.refresh)return;
    const data=new FormData(event.currentTarget);
    const capabilities=mode==="substitute"?data.getAll("capability"):item.capabilities;
    const body=mode==="substitute"?{
      revision:item.revision,staffId:data.get("staffId"),from:data.get("from"),untilExclusive:data.get("until"),capabilities,
    }:{revision:item.revision,...(mode==="revoke"?{revoke:true}:mode==="end"?{untilExclusive:data.get("until")}:
      {replacement:{staffId:data.get("staffId"),from:data.get("from"),capabilities},untilExclusive:data.get("until")})};
    const parsed=mode==="substitute"?substituteInput.safeParse(body):assignmentChangeInput.safeParse(body);
    if(!parsed.success){
      feedback.setProblem({message:dictionary(locale)["error.validation"],field:issueField(parsed.error.issues[0]?.path??[])});return;
    }
    if(needsStaff&&!alternatives.some(person=>person.id===data.get("staffId"))){
      feedback.setProblem({message:dictionary(locale)["error.validation"],field:"staffId"});return;
    }
    const from=String(data.get("from")??""),until=String(data.get("until")??"");
    if(mode!=="revoke"&&(until<=item.from||until<today||until>yearEnd||needsStaff&&(from<earliest||from>=item.untilExclusive||from>=until)||mode==="substitute"&&until>item.untilExclusive)){feedback.setProblem({message:dictionary(locale)["error.validation"],field:"until"});return;}
    void task.run(async()=>{
      setSaving(true);feedback.setProblem(undefined);
      try{
        if(mode==="substitute")await command(`${area}/assignments/${item.id}/substitutes`,"POST",body,substituteSchema);
        else await command(`${area}/assignments/${item.id}`,"PATCH",body,updated);
        setMode(undefined);saved();
      }catch(error){feedback.setProblem(taskProblem(locale,error));}
      finally{setSaving(false);}
    });
  };
  const lifecycleForm=writable&&!item.revoked&&active&&mode?<form className={styles.provisionForm} key={mode} ref={feedback.form} aria-busy={saving}
      onChange={event=>{task.dirty(feedback.changed(event.currentTarget));if(!feedback.problem?.refresh)feedback.setProblem(undefined);}}
      onSubmit={submit}>
      <h4 className={styles.cardTitle} ref={mode==="revoke"?undefined:editorHeading} tabIndex={-1}>{text[mode]}</h4>
      <fieldset className={styles.provisionFields} disabled={task.pending}>
        {needsStaff&&<><StaffSelect locale={locale} people={alternatives} feedback={feedback} id={`assignment-${item.id}-staff-error`}/>
          <AssignmentDate locale={locale} field="from" feedback={feedback} id={`assignment-${item.id}-from-error`} min={earliest} max={item.untilExclusive} defaultValue={mode==="replace"?earliest:undefined}/>
          {mode==="substitute"&&<details><summary>{locale==="ar"?"تحديد صلاحيات البديل (اختياري)":"Vertretungsrechte eingrenzen (optional)"}</summary><Capabilities locale={locale} feedback={feedback} id={`assignment-${item.id}-grant-error`} options={item.capabilities}/></details>}</>}
        {mode!=="revoke"&&<AssignmentDate locale={locale} field="until" feedback={feedback} id={`assignment-${item.id}-until-error`} defaultValue={mode==="substitute"?undefined:item.untilExclusive} min={earliest} max={mode==="substitute"?item.untilExclusive:yearEnd}/>}
        <AssignmentIssue feedback={feedback} locale={locale} task={task}/>
        <NativeActionGroup className={styles.actions}>
          <NativeButton type="submit" className={mode==="revoke"?undefined:styles.primary} variant={mode==="revoke"?"destructive":"primary"}
            disabled={!!feedback.problem?.refresh||(needsStaff&&!alternatives.length)} busy={saving} busyLabel={dictionary(locale).pending}>{mode==="revoke"?text.revoke:text.save}</NativeButton>
          <NativeButton className={styles.secondary} autoFocus={mode==="revoke"} onClick={event=>task.exit(event.currentTarget,()=>{
            setActive(false);setMode(undefined);clearDraft();requestAnimationFrame(()=>actionOpener.current?.focus());
          })}>{dictionary(locale).close}</NativeButton>
        </NativeActionGroup>
      </fieldset>
    </form>:null;
  return <section className={compact.entry} aria-labelledby={`assignment-${item.id}-title`}>
    <div className={compact.identity}>
      <div className={styles.assignmentIdentity}>
        <h3 className={compact.name} id={`assignment-${item.id}-title`}><bdi>{item.staffName}</bdi></h3>
        <p className={styles.muted}><bdi>{readableDate(item.from,locale)} – {readableDate(item.untilExclusive,locale)}</bdi> · {assignmentStatus(item,today,locale)}</p>

      </div>
    </div>
    {item.substitutes.length>0&&<div className={styles.details}><h4>{text.substitutes}</h4><ul>{item.substitutes.map(entry=><li key={entry.id}>
      <bdi>{entry.staffName}</bdi> · <bdi>{readableDate(entry.from,locale)} – {readableDate(entry.untilExclusive,locale)}</bdi> · {assignmentStatus(entry,today,locale)}
    </li>)}</ul></div>}
    {writable&&!item.revoked&&item.untilExclusive>today&&<details className={compact.options}><summary>{locale==="ar"?"خيارات":"Optionen"}</summary><NativeActionGroup className={styles.actions}>{(["replace","end","revoke","substitute"] as const).map(option=>
      <NativeButton className={styles.secondary} key={option} disabled={task.pending||((option==="replace"||option==="substitute")&&!alternatives.length)}
        aria-pressed={active&&mode===option} onClick={event=>{
          const opener=event.currentTarget;if(active&&mode===option)return;
          task.exit(opener,()=>{actionOpener.current=opener;feedback.setProblem(undefined);clearDraft();setMode(option);setActive(true);});
        }}>{text[option]}{active&&mode===option&&<Icon name="check" density="dense"/>}</NativeButton>)}</NativeActionGroup></details>}
    {mode==="revoke"?<NativeOverlay open={active&&!item.revoked} trigger={actionOpener} restoreFallback
      onDismiss={()=>{if(!task.pending){setActive(false);setMode(undefined);clearDraft();}}}
      className={styles.confirmation} aria-label={text.revoke}>{lifecycleForm}</NativeOverlay>:lifecycleForm}
  </section>;
}

export function TeachingSummary({locale,classId}:{locale:Locale;classId?:string}) {
  const text=words[locale];
  const [rows,setRows]=useState<z.infer<typeof teaching>>();
  const [error,setError]=useState<unknown>();
  const [version,setVersion]=useState(0);
  useEffect(()=>{
    const abort=new AbortController();
    setRows(undefined);
    requestApi("/me/teaching",teaching,{signal:abort.signal}).then(({data})=>{if(!abort.signal.aborted)setRows(classId?data.filter((row)=>row.classId===classId):data);})
      .catch((error)=>{if(!abort.signal.aborted)setError(error);});
    return()=>abort.abort();
  },[version,classId]);
  return <section className="auth-card"><h2>{text.overview}</h2>
    <AsyncSurface locale={locale} state={error?{kind:"error",message:report(locale,error),retry:()=>{setError(undefined);setVersion(version+1);}}
      :!rows?{kind:"initialLoading"}:rows.length===0?{kind:"empty"}:{kind:"ready",content:<ul className="group-list">
        {rows.map((item)=><li key={item.id} className="group-row">
          <bdi dir="ltr">{item.classCode}</bdi><bdi>{locale==="ar"?item.classNameAr:item.classNameDe}</bdi>
          <span>{text.teacher}</span>
          <bdi>{item.from} – {item.untilExclusive}</bdi>{item.substitute&&<span>{text.substitute}</span>}
        </li>)}
      </ul>}}/>
  </section>;
}
