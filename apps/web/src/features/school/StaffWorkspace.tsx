"use client";
import { AsyncSurface } from "@/ui/AsyncSurface";
import { NativeAvatar,NativeButton,NativeSearchField } from "@/ui/NativeControls";
import { ActiveTask } from "@/ui/ScreenMode";
import {useEffect,useState,type FormEvent} from "react";
import Link from "next/link";
import {adminMembershipResult,staffMembershipSchema,staffSchema,type StaffProfile,type Locale} from "@madrasty/contracts";
import {requestApi,ApiResponseError} from "@/api/client";
import {useAdminCommand} from "@/api/commands";
import {dictionary,localizedError} from "@/i18n";
import {ExistingAdminAccount} from "./ExistingAdminAccount";
import {DirectStaffForm} from "./DirectStaffForm";
import css from "./StaffWorkspace.module.css";

const list=staffSchema.array();
const labels={
 ar:{heading:"المعلمون والإدارة",teacher:"مدرس",admin:"الإدارة",teachers:"المدرسون",admins:"الإدارة",all:"إجمالي الفريق",
 search:"ابحث عن مدرس أو إداري",addTeacher:"إضافة مدرس",addAdmin:"إضافة مسؤول إداري",list:"أعضاء الفريق",
 details:"بيانات العضو",edit:"تعديل البيانات",save:"حفظ التعديلات",cancel:"إلغاء",
 name:"الاسم",email:"البريد الإلكتروني",phone:"الهاتف",activeFrom:"تاريخ بدء العمل",activeUntil:"تاريخ نهاية العمل",
 classLink:"فتح الفصول والتكليفات",noResults:"لا توجد نتائج مطابقة",notLinked:"الحساب غير مربوط",
 inactive:"غير نشط",active:"نشط",saved:"تم حفظ التعديلات",more:"عرض المزيد"},
 de:{heading:"Lehrkräfte und Verwaltung",teacher:"Lehrkraft",admin:"Admin",teachers:"Lehrkräfte",admins:"Admins",all:"Team",
 search:"Lehrkraft oder Admin suchen",addTeacher:"Lehrkraft hinzufügen",addAdmin:"Admin hinzufügen",list:"Teammitglieder",
 details:"Personaldaten",edit:"Angaben bearbeiten",save:"Änderungen speichern",cancel:"Abbrechen",
 name:"Name",email:"E-Mail-Adresse",phone:"Telefon",activeFrom:"Tätig ab",activeUntil:"Tätig bis",
 classLink:"Klassen und Zuordnungen öffnen",noResults:"Keine passenden Personen",notLinked:"Konto nicht verknüpft",
 inactive:"Inaktiv",active:"Aktiv",saved:"Änderungen gespeichert",more:"Weitere anzeigen"},
} as const;
const lifecycleLabels={
 ar:{root:"مدير المدرسة الرئيسي",guardian:"ولي الأمر",adminOff:"إلغاء دور الإدارة",adminOn:"إعادة تفعيل دور الإدارة",
  deactivate:"تعطيل الحساب",reactivate:"إعادة تفعيل الحساب",delete:"حذف الحساب",deleted:"محذوف",pending:"بانتظار التفعيل",
  confirm:"تأكيد",updated:"تم تحديث الحساب",security:"إعادة التحقق بخطوتين",
  deleteDetail:"سيُمنع تسجيل الدخول إلى هذا الحساب بصورة دائمة. ستُحتفظ بالسجلات المدرسية."},
 de:{root:"Hauptadmin",guardian:"Elternteil",adminOff:"Admin deaktivieren",adminOn:"Admin reaktivieren",
  deactivate:"Konto deaktivieren",reactivate:"Konto reaktivieren",delete:"Konto löschen",deleted:"Gelöscht",pending:"Aktivierung ausstehend",
  confirm:"Bestätigen",updated:"Konto aktualisiert",security:"Zweiten Faktor erneut bestätigen",
  deleteDetail:"Die Anmeldung für dieses Konto wird dauerhaft gesperrt. Schulunterlagen bleiben erhalten."},
} as const;
type Action="adminOff"|"adminOn"|"deactivate"|"reactivate"|"delete";
function err(locale:Locale,error:unknown){return error instanceof ApiResponseError?localizedError(locale,error.messageKey):dictionary(locale)["error.unavailable"];}
const initials=(name:string)=>name.split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0]).join("").toUpperCase();
export function StaffWorkspace({locale,canCreateAdmin}:{locale:Locale;canCreateAdmin:boolean}){
 const t=labels[locale], life=lifecycleLabels[locale], cmd=useAdminCommand();
 const [pendingAction,setPendingAction]=useState<{kind:Action;accountId:string;revision:number}>();
 const [safeLink,setSafeLink]=useState(false);
 const [people,setPeople]=useState<StaffProfile[]>([]),[query,setQuery]=useState(""),[selected,setSelected]=useState<string|null>(null);
 const [cursor,setCursor]=useState<string|undefined>(),[reload,setReload]=useState(0);
 const [newRole,setNewRole]=useState<"teacher"|"admin"|"choose"|"existing"|null>(null),[editing,setEditing]=useState(false);
 const [busy,setBusy]=useState(false),[problem,setProblem]=useState(""),[feedback,setFeedback]=useState("");
 const [readStatus,setReadStatus]=useState<"reading"|"ready"|"error"|"forbidden">("reading");
 const [hasConfirmed,setHasConfirmed]=useState(false),[readError,setReadError]=useState("");
 useEffect(()=>{
  const ctrl=new AbortController();
  setReadStatus("reading");setReadError("");
  requestApi(`/school/staff?${new URLSearchParams({limit:"50",query:query.trim()})}`,list,{signal:ctrl.signal})
   .then(({data,meta})=>{if(ctrl.signal.aborted)return;setPeople(data);setCursor(meta?.nextCursor);setHasConfirmed(true);setReadStatus("ready");setSelected(current=>data.some(person=>person.id===current)?current:data[0]?.id??null);})
   .catch(e=>{
    if(ctrl.signal.aborted)return;
    if(e instanceof ApiResponseError&&[401,403,404].includes(e.status)){
      setPeople([]);setSelected(null);setCursor(undefined);setHasConfirmed(false);setReadStatus("forbidden");
    } else {setReadError(err(locale,e));setReadStatus("error");}
   });
  return()=>ctrl.abort();
 },[query,reload,locale]);
 const chosen=people.find(person=>person.id===selected);
 const action=pendingAction&&chosen?.accountId===pendingAction.accountId&&chosen.membership?.revision===pendingAction.revision&&chosen.membership.canManage?pendingAction.kind:undefined;
 function setAction(kind:Action|undefined){
  if(!kind){setPendingAction(undefined);return;}
  if(chosen?.accountId&&chosen.membership?.canManage)setPendingAction({kind,accountId:chosen.accountId,revision:chosen.membership.revision});
 }
 const roles=(person:StaffProfile)=>{
  const membership=person.membership;
  if(!membership)return person.accountId? t.inactive : person.role==="teacher"?t.teacher:t.admin;
  return membership.personas.map(role=>role==="admin"?(membership.isRoot?life.root:t.admin):role==="teacher"?t.teacher:life.guardian).join(" · ") || t.inactive;
 };
 const status=(person:StaffProfile)=>person.membership?.status==="deleted"?life.deleted:
  person.membership?.status==="pending"?life.pending:person.disabled||person.membership?.status==="disabled"||person.membership?.personas.length===0?t.inactive:t.active;
 async function changeAccount(){
  if(!pendingAction||!action||busy)return;
  const {accountId,revision}=pendingAction;
  setBusy(true);setProblem("");setFeedback("");setSafeLink(false);
  try{
   if(action==="adminOff"||action==="adminOn"){
    await cmd(`/staff/${accountId}/admin-membership`,"PATCH",{revision,enabled:action==="adminOn"},adminMembershipResult);
   }else{
    await cmd(`/staff/${accountId}/account-lifecycle`,"POST",{revision,action},staffMembershipSchema);
   }
   setAction(undefined);setFeedback(life.updated);setReload(n=>n+1);
  }catch(error){
   if(error instanceof ApiResponseError){
    if(error.code==="stale_revision"){setAction(undefined);setReload(n=>n+1);}
    if(error.status===403)setSafeLink(true);
   }
   setProblem(err(locale,error));
  }finally{setBusy(false);}
 }
 const onSave=(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault();if(!chosen)return;
  const form=new FormData(event.currentTarget);
  setBusy(true);setProblem("");setFeedback("");
  void cmd(`/school/staff/${chosen.id}`,"PATCH",{
    displayName:form.get("name"),role:chosen.role,titleAr:chosen.titleAr,titleDe:chosen.titleDe,
    workEmail:form.get("email")||null,workPhone:form.get("phone")||null,
    activeFrom:chosen.activeFrom,activeUntil:chosen.activeUntil,accountId:chosen.accountId,revision:chosen.revision,
  },staffSchema).then(updated=>{
    setPeople(prev=>prev.map(item=>item.id===updated.id?updated:item));
    setEditing(false);setFeedback(t.saved);
  }).catch(e=>setProblem(err(locale,e))).finally(()=>setBusy(false));
 };
 if(readStatus==="forbidden")return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
 return <main className={css.root}>
  {(newRole!==null || editing) && <ActiveTask/>}
  <div className={css.heading}>
    <h1 className={css.title}>{t.heading}</h1>
    <div className={css.actions}>
      <button className={css.primary} onClick={()=>{setNewRole("teacher");setEditing(false);}}>{t.addTeacher}</button>
      {canCreateAdmin&&<button className={css.secondary} onClick={()=>{setNewRole("choose");setEditing(false);}}>{t.addAdmin}</button>}
    </div>
  </div>
  <div className={css.toolbar}>
    {hasConfirmed&&<div className={css.counts}>
      <span className={css.counter}><strong>{people.filter(x=>x.membership?x.membership.personas.includes("teacher"):x.role==="teacher").length}</strong>{t.teachers}</span>
      <span className={css.counter}><strong>{people.filter(x=>x.membership?.personas.includes("admin")).length}</strong>{t.admins}</span>
      <span className={css.counter}><strong>{people.length}</strong>{t.all}</span>
    </div>}
  </div>
  {newRole==="choose"&&<div className={css.actions}>
    <button type="button" className={css.secondary} onClick={()=>setNewRole("existing")}>{locale==="ar"?"حساب موجود":"Bestehendes Konto"}</button>
    <button type="button" className={css.secondary} onClick={()=>setNewRole("admin")}>{locale==="ar"?"إنشاء حساب جديد":"Neues Konto erstellen"}</button>
    <button type="button" className={css.secondary} onClick={()=>setNewRole(null)}>{t.cancel}</button>
  </div>}
  {newRole==="existing"&&<ExistingAdminAccount locale={locale} cancel={()=>setNewRole(null)} saved={()=>{
    setNewRole(null);setReload(value=>value+1);setFeedback(locale==="ar"?"تم منح دور الإدارة":"Admin-Rolle gespeichert");
  }}/>}
  {(newRole==="teacher"||newRole==="admin")&&<DirectStaffForm locale={locale} role={newRole} canCreateAdmin={canCreateAdmin}
    saved={()=>{setNewRole(null);setReload(value=>value+1);}} cancel={()=>setNewRole(null)}/>}
  <div className={css.grid}>
    <section className={css.card}>
      <div className={css.cardHeader}><h2 className={css.cardTitle}>{t.list}</h2></div>
      <NativeSearchField locale={locale} label={t.search} value={query} maxLength={120}
        onValueChange={value=>{setAction(undefined);setEditing(false);setQuery(value.slice(0,120));}}/>
      {readStatus==="reading"&&!hasConfirmed&&<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"directory"}}/>}
      {readStatus==="error"&&<AsyncSurface locale={locale} state={{kind:"error",message:readError,retry:()=>setReload(n=>n+1)}}/>}
      <ul className={css.list}>{people.map(person=><li key={person.id}>
        <button type="button" className={css.person} aria-pressed={selected===person.id}
          onClick={()=>{setSelected(person.id);setEditing(false);setAction(undefined);setFeedback("");setProblem("");setSafeLink(false);}}>
          <NativeAvatar name={person.displayName} locale={locale}/>
          <span className={css.personInfo}>
            <bdi className={css.personName}>{person.displayName}</bdi>
            <span className={css.personMeta}>{person.workEmail??person.membership?.email??(person.accountId?"":t.notLinked)}</span>
          </span>
          <span className={css.role}>{roles(person)}</span>
        </button>
      </li>)}</ul>
      {readStatus==="ready"&&hasConfirmed&&people.length===0&&<p className={css.empty}>{t.noResults}</p>}
      {cursor&&<button type="button" className={css.secondary} disabled={readStatus!=="ready"} onClick={()=>{
        void requestApi(`/school/staff?${new URLSearchParams({limit:"50",query:query.trim(),cursor})}`,list).then(({data,meta})=>{
          setPeople(current=>[...current,...data]);setCursor(meta?.nextCursor);
        }).catch(e=>setProblem(err(locale,e)));
      }}>{t.more}</button>}
    </section>
    <aside className={css.card}>
      <div className={css.cardHeader}><h2 className={css.cardTitle}>{t.details}</h2></div>
      {chosen&&<div className={css.stack}>
        <div className={css.actions}><span className={css.avatar}>{initials(chosen.displayName)}</span>
          <div className={css.personInfo}><strong className={css.detailName}><bdi>{chosen.displayName}</bdi></strong>
            <span className={css.smallLabel}>{roles(chosen)} · {status(chosen)}</span>
          </div></div>
        {editing?<form className={css.stack} onSubmit={onSave}>
          <label className={css.field}>{t.name}<input name="name" className={css.input} defaultValue={chosen.displayName} required maxLength={200}/></label>
          <label className={css.field}>{t.email}<input name="email" className={css.input} type="email" defaultValue={chosen.workEmail??""}/></label>
          <label className={css.field}>{t.phone}<input name="phone" className={css.input} type="tel" defaultValue={chosen.workPhone??""}/></label>
          <div className={css.actions}>
            <NativeButton type="submit" variant="primary" className={css.primary} busy={busy} busyLabel={dictionary(locale).pending}>{t.save}</NativeButton>
            <button type="button" className={css.secondary} onClick={()=>setEditing(false)}>{t.cancel}</button>
          </div>
        </form>:<>
          {(chosen.workEmail||chosen.membership?.email)&&<p className={`${css.muted} ${css.workIdentifier}`}><bdi>{chosen.workEmail??chosen.membership?.email}</bdi></p>}
          {chosen.workPhone&&<p className={css.muted}><bdi>{chosen.workPhone}</bdi></p>}
          <p className={css.muted}>{t.activeFrom}: <bdi>{chosen.activeFrom}</bdi></p>
          {chosen.activeUntil&&<p className={css.muted}>{t.activeUntil}: <bdi>{chosen.activeUntil}</bdi></p>}
          {(chosen.membership?.status!=="deleted"&&(chosen.membership?.wasAdmin?canCreateAdmin:chosen.role==="teacher"||canCreateAdmin))&&<button type="button" className={css.secondary} onClick={()=>setEditing(true)}>{t.edit}</button>}
          {chosen.role==="teacher"&&<Link className={css.smallButton} href={`/${locale}/school/more/classes`}>{t.classLink}</Link>}
          {chosen.membership?.canManage&&chosen.membership.status!=="deleted"&&!action&&<div className={css.actions}>
            {canCreateAdmin&&chosen.membership.status==="active"&&chosen.membership.wasAdmin&&(()=>{
              const next=chosen.membership.personas.includes("admin")?"adminOff":"adminOn";
              return <button type="button" className={css.secondary} onClick={()=>setAction(next)}>{life[next]}</button>;
            })()}
            {chosen.membership.status==="active"&&<button type="button" className={css.secondary} onClick={()=>setAction("deactivate")}>{life.deactivate}</button>}
            {chosen.membership.canReactivate&&<button type="button" className={css.secondary} onClick={()=>setAction("reactivate")}>{life.reactivate}</button>}
            <button type="button" className={css.secondary} onClick={()=>setAction("delete")}>{life.delete}</button>
          </div>}
          {action&&<section aria-label={life[action]}>
            <p>{life[action]} · <bdi>{chosen.displayName}</bdi></p>
            {action==="delete"&&<p>{life.deleteDetail}</p>}
            <div className={css.actions}>
              <NativeButton type="button" variant="primary" className={css.primary} busy={busy} busyLabel={dictionary(locale).pending} onClick={()=>void changeAccount()}>{life.confirm}</NativeButton>
              <button type="button" className={css.secondary} disabled={busy} onClick={()=>setAction(undefined)}>{t.cancel}</button>
            </div>
          </section>}
        </>}
      </div>}
      {feedback&&<p className={css.success} role="status">{feedback}</p>}
      {problem&&<p className={css.error} role="alert">{problem}</p>}
      {safeLink&&<Link className={css.smallButton} href={`/${locale}/account/security?returnTo=${encodeURIComponent(`/${locale}/school/more/assignments`)}`}>{life.security}</Link>}
    </aside>
  </div>
 </main>;
}
