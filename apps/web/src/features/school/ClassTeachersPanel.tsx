"use client";
import {AsyncSurface} from "@/ui/AsyncSurface";
import {ActiveTask} from "@/ui/ScreenMode";
import {NativeActionGroup,NativeButton} from "@/ui/NativeControls";
import {NativeOverlay} from "@/ui/NativeOverlays";
import {useEffect,useLayoutEffect,useRef,useState,type FormEvent} from "react";
import type {ClassExitState,ClassExitStatus} from "./Enrollments";
import type {z} from "zod";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {
  assignmentActions,assignmentSchema,assignmentWithSubstitutesSchema,
  staffSchema,publishingOptions,type Locale,type SchoolClass,type SchoolYear,
} from "@madrasty/contracts";
import {ApiResponseError,requestApi} from "@/api/client";
import {useAdminCommand} from "@/api/commands";
import {dictionary,localizedError} from "@/i18n";
import css from "./StaffWorkspace.module.css";
import {assignmentWindow} from "./assignment-window";
const assignmentList=assignmentWithSubstitutesSchema.array();
const staffList=staffSchema.array();
type Assignment=z.infer<typeof assignmentWithSubstitutesSchema>;
type Teacher=z.infer<typeof staffSchema>;
const copy={
 ar:{title:"مدرسو الفصل",add:"تعيين مدرس",name:"المدرس",choose:"اختر",save:"حفظ التكليف",
    cancel:"إلغاء",advanced:"إعدادات متقدمة",details:"التكليفات والبدلاء",
    start:"يبدأ من",end:"ينتهي في",empty:"لم يُعيَّن مدرس لهذا الفصل بعد.",
    cannot:"لا يوجد مدرسون جاهزون للتكليف. أضف حساب مدرس أولًا.",
    active:"ساري",waiting:"جاري التحميل"},
 de:{title:"Lehrkräfte dieser Klasse",add:"Lehrkraft zuweisen",name:"Lehrkraft",choose:"Auswählen",save:"Zuordnung speichern",
    cancel:"Abbrechen",advanced:"Erweiterte Einstellungen",details:"Zuordnungen und Vertretungen",
    start:"Beginn",end:"Ende",empty:"Dieser Klasse ist noch keine Lehrkraft zugeordnet.",
    cannot:"Noch keine zuweisbare Lehrkraft vorhanden. Zuerst ein Konto anlegen.",
    active:"Aktiv",waiting:"Wird geladen"},
} as const;
function problem(locale:Locale,error:unknown){
 return error instanceof ApiResponseError?localizedError(locale,error.messageKey):dictionary(locale)["error.unavailable"];
}
export function ClassTeachersPanel({locale,schoolClass,year,canManage=true,exitState,onExitStatus}:{
 locale:Locale;schoolClass:SchoolClass;year:SchoolYear;canManage?:boolean;exitState?:ClassExitState;onExitStatus?:(status:ClassExitStatus)=>void;
}){
 const t=copy[locale],cmd=useAdminCommand(),router=useRouter();
 const [assignments,setAssignments]=useState<Assignment[]>([]),[teachers,setTeachers]=useState<Teacher[]>([]);
 const [open,setOpen]=useState(false);
 const [teacherId,setTeacherId]=useState("");
 const [today,setToday]=useState("");
 const [start,setStart]=useState(year.startsOn),[end,setEnd]=useState(year.endsExclusive);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState(""),[reload,setReload]=useState(0);
 const [loading,setLoading]=useState(true);
 const [advancedExit,setAdvancedExit]=useState<{leave:boolean}>();
 const advancedTrigger=useRef<HTMLElement|null>(null),exitAccepted=useRef(false);
 const busyRef=useRef(false),retryFocus=useRef(false);
 const [readProblem,setReadProblem]=useState<unknown>();
 const [retrying,setRetrying]=useState(false),[hasRead,setHasRead]=useState(false),[writeDenied,setWriteDenied]=useState(false);
 const [invalid,setInvalid]=useState<string>();
 const readDenied=readProblem instanceof ApiResponseError&&[401,403].includes(readProblem.status);
 const exitTitle=locale==="ar"?"تجاهل التعديلات غير المحفوظة؟":"Nicht gespeicherte Änderungen verwerfen?";
 const hasDraft=open&&!writeDenied&&!readDenied&&(teacherId!==""||start!==year.startsOn||end!==year.endsExclusive);
 useLayoutEffect(()=>{
  const inspect=():ClassExitStatus=>busyRef.current?"pending":hasDraft?"dirty":"clean";
  if(exitState)exitState.current=inspect;onExitStatus?.(inspect());
  return()=>{if(exitState?.current===inspect)exitState.current=null;};
 },[exitState,onExitStatus,busy,hasDraft]);
 useEffect(()=>()=>onExitStatus?.("clean"),[onExitStatus]);
 useLayoutEffect(()=>{if(open)document.getElementById("classes-teacher-select")?.focus({preventScroll:true});},[open]);
 useLayoutEffect(()=>{if(!loading&&retryFocus.current){retryFocus.current=false;requestAnimationFrame(()=>document.getElementById(readProblem?"classes-teacher-retry":"classes-teacher-heading")?.focus({preventScroll:true}));}},[loading,readProblem]);
 function resetEditor(){setOpen(false);setTeacherId("");setStart(year.startsOn);setEnd(year.endsExclusive);setError("");setInvalid(undefined);}
 function requestClose(origin:HTMLElement,leave=false){if(busyRef.current)return;if(hasDraft){exitAccepted.current=false;advancedTrigger.current=origin;setAdvancedExit({leave});}else{resetEditor();if(leave)router.push(detailUrl);else requestAnimationFrame(()=>document.getElementById("classes-teacher-add")?.focus({preventScroll:true}));}}
 useEffect(()=>{
  const controller=new AbortController();
  setLoading(true);
  Promise.all([
   requestApi(`/school/classes/${schoolClass.id}/assignments`,assignmentList,{signal:controller.signal}),
   requestApi("/school/staff?limit=100",staffList,{signal:controller.signal}),
   requestApi("/school/publishing-options",publishingOptions,{signal:controller.signal}),
  ]).then(([a,b,c])=>{
    if(controller.signal.aborted)return;
    setToday(c.data.schoolDate);
    setAssignments(a.data);setTeachers(b.data.filter(p=>p.role==="teacher"&&p.accountId&&!p.disabled));
    setHasRead(true);setReadProblem(undefined);
  }).catch(e=>{if(!controller.signal.aborted){setReadProblem(e);if(e instanceof ApiResponseError&&[401,403].includes(e.status)){setAssignments([]);setTeachers([]);resetEditor();}}}).finally(()=>{if(!controller.signal.aborted){setLoading(false);setRetrying(false);}});
  return()=>controller.abort();
 },[schoolClass.id,locale,reload]);
 const available=assignments.filter(a=>!a.revoked&&a.untilExclusive>today);
 // Historic primary + subject assignments can belong to one volunteer. Display that person once.
 const visibleTeachers=available.filter((item,index,rows)=>rows.findIndex(row=>row.staffId===item.staffId)===index);
 const hasLeader=available.some(a=>a.kind==="primary"&&a.untilExclusive>today);
 const assignable=teachers.filter(p=>today&&assignmentWindow(year,p,today)&&!visibleTeachers.some(a=>a.staffId===p.id));
 const chosen=assignable.find(p=>p.id===teacherId);
 const bounds=chosen?assignmentWindow(year,chosen,year.startsOn):null;
 function chooseTeacher(id:string){
  setInvalid(undefined);setError("");setTeacherId(id);
  const teacher=assignable.find(p=>p.id===id);
  const range=teacher&&assignmentWindow(year,teacher,today);
  if(range){setStart(range.from);setEnd(range.untilExclusive);}
 }
 const onSubmit=(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault();
  if(busyRef.current||loading||!canManage||year.state==="closed"||readDenied||writeDenied)return;
  if(!teacherId||!bounds||start<bounds.from||end>bounds.untilExclusive||start>=end){const id=!teacherId||!bounds?"classes-teacher-select":start<bounds.from||start>=end?"classes-teacher-start":"classes-teacher-end";setInvalid(id);setError(dictionary(locale)["error.validation"]);const field=document.getElementById(id);if(field?.closest("details"))field.closest("details")!.open=true;field?.focus();return;}
  busyRef.current=true;setBusy(true);setInvalid(undefined);setError("");setSuccess("");
  const permissions=hasLeader?assignmentActions.filter(a=>a!=="attendance.mark"&&a!=="attendance.approve"):[...assignmentActions];
  void cmd(`/school/classes/${schoolClass.id}/assignments`,"POST",{
    staffId:teacherId,kind:hasLeader?"support":"primary",subjectId:null,
    from:start,untilExclusive:end,capabilities:permissions,
  },assignmentSchema).then(()=>{
    setReload(v=>v+1);resetEditor();
    setSuccess(dictionary(locale).saved);requestAnimationFrame(()=>document.getElementById("classes-teacher-heading")?.focus({preventScroll:true}));
  }).catch(e=>{if(e instanceof ApiResponseError&&[401,403].includes(e.status)){setWriteDenied(true);resetEditor();}else setError(problem(locale,e));}).finally(()=>{busyRef.current=false;setBusy(false);});
 };
 const detailUrl=`/${locale}/school/more/assignments?advanced=1&year=${year.id}&class=${schoolClass.id}`;
 if(readDenied||writeDenied)return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
 return <section className={`${css.card} class-teachers-surface`} aria-label={t.title} data-classes-restoring={loading&&!hasRead&&!readProblem?"true":undefined}>
  <div className={css.cardHeader}>
    <h2 id="classes-teacher-heading" tabIndex={-1} className={css.cardTitle}>{t.title}</h2>
    {canManage&&hasRead&&year.state!=="closed"&&assignable.length>0&&<NativeButton id="classes-teacher-add" variant="secondary" disabled={busy||loading} aria-expanded={open}
      onClick={event=>{if(open)requestClose(event.currentTarget);else{resetEditor();setOpen(true);}}}>{t.add}</NativeButton>}
  </div>
  {readProblem!=null&&<div role="group"><p role="alert" className={css.error}>{problem(locale,readProblem)}</p><NativeButton id="classes-teacher-retry" busy={retrying} busyLabel={dictionary(locale).pending} disabled={busy} onClick={()=>{retryFocus.current=true;setRetrying(true);setReload(v=>v+1);}}>{locale==="ar"?"إعادة المحاولة":"Erneut versuchen"}</NativeButton></div>}
  {loading&&!hasRead&&!readProblem?<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"roster"}}/>:hasRead?<div className={css.assignmentList}>
    {visibleTeachers.length===0&&<p className={css.muted}>{t.empty}</p>}
    {visibleTeachers.map(a=><div key={a.id} className={css.assignmentRow}>
      <div className={css.assignmentIdentity}>
        <strong><bdi>{a.staffName}</bdi></strong>
      </div>
      <span className={css.role}>{t.active}</span>
    </div>)}
  </div>:null}
  {open&&<form className={css.stack} onSubmit={onSubmit} onInvalid={event=>{if(event.target instanceof HTMLInputElement||event.target instanceof HTMLSelectElement){const id=event.target.id;setInvalid(previous=>previous??id);setError(dictionary(locale)["error.validation"]);}}}>
    <ActiveTask/>
    <hr className={css.rule}/>
    <label className={css.field}>{t.name}<select id="classes-teacher-select" className={css.select} required disabled={busy} aria-invalid={invalid==="classes-teacher-select"||undefined} aria-describedby={invalid==="classes-teacher-select"?"classes-teacher-select-error":undefined} value={teacherId} onChange={e=>chooseTeacher(e.target.value)}>
      <option value="">{t.choose}</option>{assignable.map(p=><option key={p.id} value={p.id}>{p.displayName}</option>)}
    </select>{invalid==="classes-teacher-select"&&<span id="classes-teacher-select-error" role="alert" className={css.error}>{error}</span>}</label>
    {teachers.length===0&&<p className={css.muted}>{t.cannot}</p>}
    <details className={css.details}><summary>{t.advanced}</summary>
      <div className={css.twoCols}>
        <label className={css.field}>{t.start}<input id="classes-teacher-start" className={css.input} type="date" dir="ltr" disabled={busy} aria-invalid={invalid==="classes-teacher-start"||undefined} aria-describedby={invalid==="classes-teacher-start"?"classes-teacher-start-error":undefined} value={start}
          min={bounds?.from??year.startsOn} max={bounds?.untilExclusive??year.endsExclusive} onChange={e=>{setStart(e.target.value);setInvalid(undefined);setError("");}}/>{invalid==="classes-teacher-start"&&<span id="classes-teacher-start-error" role="alert" className={css.error}>{error}</span>}</label>
        <label className={css.field}>{t.end}<input id="classes-teacher-end" className={css.input} type="date" dir="ltr" disabled={busy} aria-invalid={invalid==="classes-teacher-end"||undefined} aria-describedby={invalid==="classes-teacher-end"?"classes-teacher-end-error":undefined} value={end}
          min={start} max={bounds?.untilExclusive??year.endsExclusive} onChange={e=>{setEnd(e.target.value);setInvalid(undefined);setError("");}}/>{invalid==="classes-teacher-end"&&<span id="classes-teacher-end-error" role="alert" className={css.error}>{error}</span>}</label>
      </div>
    </details>
    <div className={css.actions}>
      <NativeButton type="submit" variant="primary" disabled={busy||loading||!bounds||start<bounds.from||end>bounds.untilExclusive||start>=end||year.state==="closed"} busy={busy} busyLabel={dictionary(locale).pending}>{t.save}</NativeButton>
      <NativeButton type="button" disabled={busy} onClick={event=>requestClose(event.currentTarget)}>{t.cancel}</NativeButton>
    </div>
  </form>}
  {error&&!invalid&&<p id="classes-teacher-error" role="alert" className={css.error}>{error}</p>}
  {success&&<p role="status" className={css.success}>{success}</p>}
  {canManage&&<div className={css.actions}>
    <Link id="classes-teacher-advanced" data-class-teacher-exit className={css.smallButton} href={detailUrl} aria-disabled={busy||undefined} onClick={event=>{
      if(event.defaultPrevented||event.button!==0||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
      if(busyRef.current){event.preventDefault();return;}
      if(!hasDraft)return;
      event.preventDefault();
      requestClose(event.currentTarget,true);
    }}>{t.details}</Link>
  </div>}
  <NativeOverlay open={!!advancedExit} trigger={advancedTrigger} restoreFallback shouldRestoreFocus={()=>!exitAccepted.current} className="scope-sheet auth-form" aria-label={exitTitle} onDismiss={()=>setAdvancedExit(undefined)}>
    <h2>{exitTitle}</h2>
    <NativeActionGroup>
      <NativeButton autoFocus onClick={()=>setAdvancedExit(undefined)}>{t.cancel}</NativeButton>
      <NativeButton variant="destructive" disabled={busy} onClick={()=>{
        if(busyRef.current)return;
        const leave=advancedExit?.leave;exitAccepted.current=true;setAdvancedExit(undefined);resetEditor();
        if(leave)router.push(detailUrl);else requestAnimationFrame(()=>document.getElementById("classes-teacher-add")?.focus({preventScroll:true}));
      }}>{locale==="ar"?"تجاهل التعديلات":"Änderungen verwerfen"}</NativeButton>
    </NativeActionGroup>
  </NativeOverlay>
 </section>;
}
