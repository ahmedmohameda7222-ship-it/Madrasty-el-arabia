"use client";
import {AsyncSurface} from "@/ui/AsyncSurface";
import {ActiveTask} from "@/ui/ScreenMode";
import {NativeActionGroup,NativeButton} from "@/ui/NativeControls";
import {NativeOverlay} from "@/ui/NativeOverlays";
import {useEffect,useRef,useState,type FormEvent} from "react";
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
export function ClassTeachersPanel({locale,schoolClass,year,canManage=true}:{
 locale:Locale;schoolClass:SchoolClass;year:SchoolYear;canManage?:boolean;
}){
 const t=copy[locale],cmd=useAdminCommand(),router=useRouter();
 const [assignments,setAssignments]=useState<Assignment[]>([]),[teachers,setTeachers]=useState<Teacher[]>([]);
 const [open,setOpen]=useState(false);
 const [teacherId,setTeacherId]=useState("");
 const [today,setToday]=useState("");
 const [start,setStart]=useState(year.startsOn),[end,setEnd]=useState(year.endsExclusive);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[success,setSuccess]=useState(""),[reload,setReload]=useState(0);
 const [loading,setLoading]=useState(true);
 const [advancedExit,setAdvancedExit]=useState(false);
 const advancedTrigger=useRef<HTMLAnchorElement|null>(null);
 const exitTitle=locale==="ar"?"تجاهل التعديلات غير المحفوظة؟":"Nicht gespeicherte Änderungen verwerfen?";
 const hasDraft=teacherId!==""||(open&&(start!==year.startsOn||end!==year.endsExclusive));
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
    setLoading(false);
  }).catch(e=>{if(!controller.signal.aborted){setError(problem(locale,e));setLoading(false);}});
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
  setTeacherId(id);
  const teacher=assignable.find(p=>p.id===id);
  const range=teacher&&assignmentWindow(year,teacher,today);
  if(range){setStart(range.from);setEnd(range.untilExclusive);}
 }
 const onSubmit=(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault();
  if(!teacherId||!bounds||start<bounds.from||end>bounds.untilExclusive||start>=end){setError(dictionary(locale)["error.validation"]);return;}
  setBusy(true);setError("");setSuccess("");
  const permissions=hasLeader?assignmentActions.filter(a=>a!=="attendance.mark"&&a!=="attendance.approve"):[...assignmentActions];
  void cmd(`/school/classes/${schoolClass.id}/assignments`,"POST",{
    staffId:teacherId,kind:hasLeader?"support":"primary",subjectId:null,
    from:start,untilExclusive:end,capabilities:permissions,
  },assignmentSchema).then(()=>{
    setReload(v=>v+1);setOpen(false);setTeacherId("");
    setSuccess(dictionary(locale).saved);
  }).catch(e=>setError(problem(locale,e))).finally(()=>setBusy(false));
 };
 const detailUrl=`/${locale}/school/more/assignments?advanced=1&year=${year.id}&class=${schoolClass.id}`;
 return <section className={css.card} aria-label={t.title}>
  <div className={css.cardHeader}>
    <h2 className={css.cardTitle}>{t.title}</h2>
    {canManage&&!loading&&year.state!=="closed"&&assignable.length>0&&<button type="button" className={css.primary}
      onClick={()=>{setOpen(current=>!current);setError("");}}>{t.add}</button>}
  </div>
  {loading?<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"roster"}}/>:<div className={css.assignmentList}>
    {visibleTeachers.length===0&&<p className={css.muted}>{t.empty}</p>}
    {visibleTeachers.map(a=><div key={a.id} className={css.assignmentRow}>
      <div className={css.assignmentIdentity}>
        <strong><bdi>{a.staffName}</bdi></strong>
      </div>
      <span className={css.role}>{t.active}</span>
    </div>)}
  </div>}
  {open&&<form className={css.stack} onSubmit={onSubmit}>
    <ActiveTask/>
    <hr className={css.rule}/>
    <label className={css.field}>{t.name}<select className={css.select} required value={teacherId} onChange={e=>chooseTeacher(e.target.value)}>
      <option value="">{t.choose}</option>{assignable.map(p=><option key={p.id} value={p.id}>{p.displayName}</option>)}
    </select></label>
    {teachers.length===0&&<p className={css.muted}>{t.cannot}</p>}
    <details className={css.details}><summary>{t.advanced}</summary>
      <div className={css.twoCols}>
        <label className={css.field}>{t.start}<input className={css.input} type="date" value={start}
          min={bounds?.from??year.startsOn} max={bounds?.untilExclusive??year.endsExclusive} onChange={e=>setStart(e.target.value)}/></label>
        <label className={css.field}>{t.end}<input className={css.input} type="date" value={end}
          min={start} max={bounds?.untilExclusive??year.endsExclusive} onChange={e=>setEnd(e.target.value)}/></label>
      </div>
    </details>
    <div className={css.actions}>
      <button className={css.primary} disabled={busy||!bounds||start<bounds.from||end>bounds.untilExclusive||start>=end||year.state==="closed"}>{t.save}</button>
      <button className={css.secondary} type="button" onClick={()=>setOpen(false)}>{t.cancel}</button>
    </div>
  </form>}
  {error&&<p role="alert" className={css.error}>{error}</p>}
  {success&&<p role="status" className={css.success}>{success}</p>}
  {canManage&&<div className={css.actions}>
    <Link className={css.smallButton} href={detailUrl} aria-disabled={busy||undefined} onClick={event=>{
      if(event.defaultPrevented||event.button!==0||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
      if(busy){event.preventDefault();return;}
      if(!hasDraft)return;
      event.preventDefault();
      advancedTrigger.current=event.currentTarget;
      setAdvancedExit(true);
    }}>{t.details}</Link>
  </div>}
  <NativeOverlay open={advancedExit} trigger={advancedTrigger} className="scope-sheet auth-form" aria-label={exitTitle} onDismiss={()=>setAdvancedExit(false)}>
    <h2>{exitTitle}</h2>
    <NativeActionGroup>
      <NativeButton autoFocus onClick={()=>setAdvancedExit(false)}>{t.cancel}</NativeButton>
      <NativeButton variant="destructive" disabled={busy} onClick={()=>{
        if(busy)return;
        setAdvancedExit(false);setOpen(false);setTeacherId("");setStart(year.startsOn);setEnd(year.endsExclusive);
        router.push(detailUrl);
      }}>{locale==="ar"?"تجاهل التعديلات":"Änderungen verwerfen"}</NativeButton>
    </NativeActionGroup>
  </NativeOverlay>
 </section>;
}
