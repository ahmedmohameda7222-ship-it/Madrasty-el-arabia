"use client";

import { AsyncSurface } from "@/ui/AsyncSurface";
import {NativeOverlay} from "../../ui/NativeOverlays";
import styles from "./ProfileEditor.module.css";
import {ActiveTask} from "@/ui/ScreenMode";
import {useEffect,useRef,useState,type FormEvent} from "react";
import Link from "next/link";
import {useRouter,useSearchParams} from "next/navigation";
import {profileReturn} from "@/ui/contextual-back";
import {z} from "zod";
import {accountProfilePatch,accountProfileSchema,profileSavedSchema,childSummarySchema,teachingViewSchema,type AccountProfile,type AccountProfilePatch,type Locale} from "@madrasty/contracts";
import {useAccountScope} from "@/ui/AccountScope";
import {useSchoolCommand} from "@/api/commands";
import {requestApi,ApiResponseError} from "@/api/client";
import {dictionary,localizedError} from "@/i18n";
import {Icon} from "@/ui/Icon";
import {NativeActionGroup,NativeAvatar,NativeButton} from "@/ui/NativeControls";

const copy={
 ar:{title:"الملف الشخصي",mine:"بياناتي",children:"أبنائي",name:"الاسم",birth:"تاريخ الميلاد",phone:"رقم الهاتف",address:"العنوان (اختياري)",age:"العمر",years:"سنة",save:"حفظ",reload:"تحديث البيانات",invalid:"راجع البيانات المدخلة.",edit:"تعديل",cancel:"إلغاء",email:"البريد الإلكتروني لتسجيل الدخول",changeEmail:"تغيير البريد الإلكتروني",changePassword:"تغيير كلمة السر",security:"أمان الحساب",missing:"غير محدد",class:"الفصل",discard:"تجاهل التعديلات غير المحفوظة؟",teaching:"الفصول والمواد",noTeaching:"لا توجد تكليفات تدريس حالية."},
 de:{title:"Profil",mine:"Meine Daten",children:"Meine Kinder",name:"Name",birth:"Geburtsdatum",phone:"Handynummer",address:"Wohnadresse (optional)",age:"Alter",years:"Jahre",save:"Speichern",reload:"Daten aktualisieren",invalid:"Bitte prüfen Sie die Eingaben.",edit:"Bearbeiten",cancel:"Abbrechen",email:"E-Mail-Adresse zur Anmeldung",changeEmail:"E-Mail-Adresse ändern",changePassword:"Passwort ändern",security:"Kontosicherheit",missing:"Nicht angegeben",class:"Klasse",discard:"Nicht gespeicherte Änderungen verwerfen?",teaching:"Klassen und Fächer",noTeaching:"Keine aktuellen Unterrichtszuweisungen."},
} as const;
type Child=AccountProfile["children"][number];
const optional=(f:FormData,key:string)=>String(f.get(key)??"").trim()||null;
export function ProfileEditor({locale,initial}:{locale:Locale;initial:AccountProfile}){
 const t=copy[locale],actor=useAccountScope(),command=useSchoolCommand(actor.persona);
 const router=useRouter();
 const returnTo=encodeURIComponent(profileReturn(locale,useSearchParams().get("returnTo")));
 const [profile,setProfile]=useState(initial),[busy,setBusy]=useState(false),[edit,setEdit]=useState<{target:string;revision:number}|null>(null),[selected,setSelected]=useState<string|null>(null),[refreshKey,setRefreshKey]=useState(0);
 const editing=edit?.target??null;
 const profileReadVersion=useRef(0);
 const [feedback,setFeedback]=useState<{error:boolean;message:string}>();
 const [classes,setClasses]=useState<Record<string,string>>({});
 const [assignments,setAssignments]=useState<z.infer<typeof teachingViewSchema>[]|null>(null);
 const [assignmentError,setAssignmentError]=useState(false);
 const [dirty,setDirty]=useState(false);
 const discardTrigger=useRef<HTMLElement>(null);
 const [discardAction,setDiscardAction]=useState<"cancel"|"reload"|{href:string}>();
 // The read-only server-rendered profile is immediately visible. Do not expose
 // inert edit/select buttons until their client event handlers are mounted.
 const [hydrated,setHydrated]=useState(false);
 useEffect(()=>setHydrated(true),[]);
 function finishDiscard(action:"cancel"|"reload"){
  setDirty(false);setEdit(null);setFeedback(undefined);
  if(action==="reload")setRefreshKey(v=>v+1);
 }
 function requestDiscard(action:"cancel"|"reload"){
  if(busy)return;
  if(!dirty){finishDiscard(action);return;}
  discardTrigger.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
  setDiscardAction(action);
 }
 function cancel(){requestDiscard("cancel")}
 useEffect(()=>{
  if(!dirty&&!busy)return;
  const unload=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=""};
  const link=(event:MouseEvent)=>{
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;
    const anchor=event.target.closest<HTMLAnchorElement>("a[href]");
    if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download"))return;
    const target=new URL(anchor.href);
    if(target.origin!==window.location.origin)return;
    event.preventDefault();event.stopPropagation();
    if(busy)return;
    discardTrigger.current=anchor;
    setDiscardAction({href:target.pathname+target.search+target.hash});
  };
  window.addEventListener("beforeunload",unload);document.addEventListener("click",link,true);
  return()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",link,true)};
 },[dirty,busy,t.discard]);
 const headers={"X-School-Persona":actor.persona};
 useEffect(()=>{
  const controller=new AbortController();
  const version=++profileReadVersion.current;
  requestApi("/account/profile",accountProfileSchema,{headers,signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted&&version===profileReadVersion.current)setProfile(data)}).catch(error=>{
    if(!controller.signal.aborted&&version===profileReadVersion.current)setFeedback({error:true,message:error instanceof ApiResponseError?localizedError(locale,error.messageKey):dictionary(locale)["error.unavailable"]});
  });
  if(actor.persona==="guardian")requestApi("/me/children?limit=100",z.array(childSummarySchema),{headers,signal:controller.signal}).then(({data})=>{
    setClasses(Object.fromEntries(data.filter(c=>c.currentClass).map(c=>[c.id,c.currentClass!.code])));
  }).catch(()=>undefined);
  if(actor.persona==="teacher"){setAssignmentError(false);requestApi("/me/teaching",z.array(teachingViewSchema),{headers,signal:controller.signal}).then(({data})=>setAssignments(data.filter(a=>!a.revoked))).catch(()=>{if(!controller.signal.aborted)setAssignmentError(true)});}
  return ()=>controller.abort();
 },[actor.accountId,actor.sessionId,actor.persona,refreshKey]); // scope changes abort any previous-account read
 async function save(event:FormEvent<HTMLFormElement>,input:(f:FormData)=>AccountProfilePatch){
  event.preventDefault();if(busy)return;const result=accountProfilePatch.safeParse(input(new FormData(event.currentTarget)));
  if(!result.success){setFeedback({error:true,message:t.invalid});return}
  ++profileReadVersion.current; // A pre-save read must never overwrite the confirmed save.
  setBusy(true);setFeedback(undefined);
  try{
   await command("/account/profile","PATCH",result.data,profileSavedSchema);
   const {data}=await requestApi("/account/profile",accountProfileSchema,{headers});
   setProfile(data);setDirty(false);setEdit(null);setFeedback({error:false,message:dictionary(locale).saved});
  }catch(error){setFeedback({error:true,message:error instanceof ApiResponseError?localizedError(locale,error.messageKey):dictionary(locale)["error.unavailable"]})}
  finally{setBusy(false)}
 }
 const personal=profile.guardian??profile.staff;
 const addr=profile.guardian?.emergencyAddress??profile.staff?.address??null;
 const child=profile.children.find(c=>c.id===selected);
 function row(label:string,value:string|null|undefined,ltr=false){return <div className="profile-data-row"><dt>{label}</dt><dd><bdi dir={ltr?"ltr":undefined}>{value||t.missing}</bdi></dd></div>}
 function buttons(){return <NativeActionGroup className="profile-form-actions"><NativeButton type="submit"
   variant="primary" busy={busy} busyLabel={dictionary(locale).pending}>{t.save}</NativeButton>
   <NativeButton disabled={busy} onClick={cancel}>{t.cancel}</NativeButton></NativeActionGroup>}
 const birthField=(date:string|null)=><label>{t.birth}<input name="birth" type="date" min="1900-01-01" max={new Date().toISOString().slice(0,10)} defaultValue={date??""}/></label>;
 function childDetails(c:Child){return <>
  <div className="profile-section-title"><h2><bdi>{c.displayName}</bdi></h2><button className="plain-button" onClick={()=>{if(editing){cancel();return}setSelected(null)}}>{dictionary(locale).back}</button></div>
  {editing===c.id?<form className="auth-form" onChange={()=>setDirty(true)} onSubmit={e=>void save(e,f=>({kind:"child",id:c.id,revision:edit!.revision,displayName:String(f.get("name")??""),birthDate:optional(f,"birth")}))}>
   <label>{t.name}<input name="name" required maxLength={200} defaultValue={c.displayName}/></label>{birthField(c.birthDate)}{buttons()}
  </form>:<><dl>{row(t.birth,c.birthDate,true)}{row(t.age,c.age===null?null:new Intl.NumberFormat(locale).format(c.age)+" "+t.years)}{classes[c.id]&&row(t.class,classes[c.id])}</dl><button type="button" className="plain-button" disabled={!hydrated} onClick={()=>setEdit({target:c.id,revision:c.revision})}>{t.edit}</button></>}
 </>}
 return <div className="account-profile">
  {editing&&<ActiveTask/>}
  <h1>{t.title}</h1>
  <section className="profile-identity"><NativeAvatar name={profile.displayName} locale={locale} size={80}/><div><h2><bdi>{profile.displayName||t.missing}</bdi></h2><p>{dictionary(locale)[actor.persona]}</p></div></section>
  <section className="auth-card profile-card"><div className="profile-section-title"><h2>{t.mine}</h2>{personal&&!editing&&<button type="button" className="plain-button" disabled={!hydrated} onClick={()=>{setEdit({target:"self",revision:personal.revision});setSelected(null)}}>{t.edit}</button>}</div>
  {editing==="self"&&personal?<form className="auth-form" onChange={()=>setDirty(true)} onSubmit={e=>void save(e,f=>{
   const common={revision:edit!.revision,displayName:String(f.get("name")??""),birthDate:optional(f,"birth"),phone:optional(f,"phone")};
   return profile.guardian?{kind:"guardian",...common,emergencyAddress:optional(f,"address")}:{kind:"staff",...common,address:optional(f,"address")};
  })}>
   <label>{t.name}<input name="name" required maxLength={200} defaultValue={profile.displayName??""}/></label>
   {birthField(personal.birthDate)}
   <label>{t.phone}<input name="phone" type="tel" dir="ltr" maxLength={48} defaultValue={personal.phone??""}/></label>
   <label>{t.address}<textarea name="address" rows={2} maxLength={500} defaultValue={addr??""}/></label>
   {buttons()}
  </form>:<dl>{row(t.name,profile.displayName)}{row(t.email,profile.loginEmail,true)}{row(t.birth,personal?.birthDate,true)}{row(t.phone,personal?.phone,true)}{row(t.address,addr)}</dl>}</section>
  {profile.guardian&&editing!=="self"&&<section className="auth-card profile-card">{child?childDetails(child):<><h2>{t.children}</h2>{profile.children.length===0?<p>{dictionary(locale).empty}</p>:<ul className="group-list">{profile.children.map(c=><li key={c.id}><button type="button" className="group-row profile-child-row" disabled={!hydrated} onClick={()=>{setSelected(c.id);setEdit(null)}}><span><bdi>{c.displayName}</bdi>{classes[c.id]&&<small>{classes[c.id]}</small>}</span><Icon name="chevron"/></button></li>)}</ul>}</>}</section>}
  {!editing&&actor.persona==="teacher"&&<section className="auth-card profile-card"><h2>{t.teaching}</h2>{assignmentError?<><p role="alert">{dictionary(locale)["error.unavailable"]}</p><button className="plain-button" onClick={()=>setRefreshKey(v=>v+1)}>{t.reload}</button></>:assignments===null?<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"records"}}/>:assignments.length===0?<p>{t.noTeaching}</p>:<dl>{assignments.map(a=> <div className="profile-data-row" key={a.id}><dt><bdi>{locale==="ar"?a.classNameAr:a.classNameDe}</bdi></dt><dd><bdi>{(locale==="ar"?a.subjectNameAr:a.subjectNameDe)||a.classCode}</bdi></dd></div>)}</dl>}</section>}
  {!editing&&<><section className="auth-card profile-card"><h2>{t.security}</h2><div className="profile-security-links">
   <Link href={`/${locale}/account/security?action=email&returnTo=${returnTo}`} className="group-row">{t.changeEmail}<Icon name="chevron"/></Link>
   <Link href={`/${locale}/account/security?action=password&returnTo=${returnTo}`} className="group-row">{t.changePassword}<Icon name="chevron"/></Link>
  </div></section>
</>}
  {feedback&&<p role={feedback.error?"alert":"status"}>{feedback.message}</p>}
  {feedback?.error&&<button type="button" className="plain-button" disabled={busy} onClick={()=>requestDiscard("reload")}>{t.reload}</button>}
  <NativeOverlay open={!!discardAction} trigger={discardTrigger} className={styles.discardConfirmation} aria-label={t.discard} onDismiss={()=>setDiscardAction(undefined)}>
    <h2>{t.discard}</h2>
    <NativeActionGroup>
      <NativeButton autoFocus onClick={()=>setDiscardAction(undefined)}>{t.cancel}</NativeButton>
      <NativeButton variant="destructive" disabled={busy} onClick={()=>{
        if(!discardAction||busy)return;
        setDiscardAction(undefined);
        if(typeof discardAction==="string")finishDiscard(discardAction);
        else{finishDiscard("cancel");router.push(discardAction.href);}
      }}>{locale==="ar"?"تجاهل التعديلات":"Änderungen verwerfen"}</NativeButton>
    </NativeActionGroup>
  </NativeOverlay>
 </div>
}
