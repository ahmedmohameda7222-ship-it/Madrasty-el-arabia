"use client";
import {useEffect,useState,type FormEvent} from "react";
import Link from "next/link";
import {useSearchParams} from "next/navigation";
import {profileReturn} from "@/ui/contextual-back";
import {z} from "zod";
import {accountProfilePatch,accountProfileSchema,profileSavedSchema,childSummarySchema,type AccountProfile,type AccountProfilePatch,type Locale,type SchoolSession} from "@madrasty/contracts";
import {useAccountScope} from "@/ui/AccountScope";
import {useSchoolCommand} from "@/api/commands";
import {requestApi,ApiResponseError} from "@/api/client";
import {dictionary,localizedError} from "@/i18n";
import {Icon} from "@/ui/Icon";
import {AccountIcon} from "@/ui/AccountIcon";
import {SessionControls} from "./SessionControls";

const copy={
 ar:{title:"الملف الشخصي",mine:"بياناتي",children:"أبنائي",name:"الاسم",birth:"تاريخ الميلاد",phone:"رقم الهاتف",address:"العنوان (اختياري)",age:"العمر",years:"سنة",save:"حفظ",reload:"تحديث البيانات",invalid:"راجع البيانات المدخلة.",edit:"تعديل",cancel:"إلغاء",email:"البريد الإلكتروني لتسجيل الدخول",changeEmail:"تغيير البريد الإلكتروني",changePassword:"تغيير كلمة السر",security:"أمان الحساب",missing:"غير محدد",class:"الفصل",mfa:"التحقق بخطوتين"},
 de:{title:"Profil",mine:"Meine Daten",children:"Meine Kinder",name:"Name",birth:"Geburtsdatum",phone:"Handynummer",address:"Wohnadresse (optional)",age:"Alter",years:"Jahre",save:"Speichern",reload:"Daten aktualisieren",invalid:"Bitte prüfen Sie die Eingaben.",edit:"Bearbeiten",cancel:"Abbrechen",email:"E-Mail-Adresse zur Anmeldung",changeEmail:"E-Mail-Adresse ändern",changePassword:"Passwort ändern",security:"Kontosicherheit",missing:"Nicht angegeben",class:"Klasse",mfa:"Zwei-Faktor-Verifizierung"},
} as const;
type Child=AccountProfile["children"][number];
const optional=(f:FormData,key:string)=>String(f.get(key)??"").trim()||null;
export function ProfileEditor({locale,initial,session}:{locale:Locale;initial:AccountProfile;session:SchoolSession}){
 const t=copy[locale],actor=useAccountScope(),command=useSchoolCommand(actor.persona);
 const returnTo=encodeURIComponent(profileReturn(locale,useSearchParams().get("returnTo")));
 const [profile,setProfile]=useState(initial),[busy,setBusy]=useState(false),[editing,setEditing]=useState<string|null>(null),[selected,setSelected]=useState<string|null>(null),[refreshKey,setRefreshKey]=useState(0);
 const [feedback,setFeedback]=useState<{error:boolean;message:string}>();
 const [classes,setClasses]=useState<Record<string,string>>({});
 const headers={"X-School-Persona":actor.persona};
 useEffect(()=>{
  const controller=new AbortController();
  requestApi("/account/profile",accountProfileSchema,{headers,signal:controller.signal}).then(({data})=>setProfile(data)).catch(error=>{
    if(!controller.signal.aborted)setFeedback({error:true,message:error instanceof ApiResponseError?localizedError(locale,error.messageKey):dictionary(locale)["error.unavailable"]});
  });
  if(actor.persona==="guardian")requestApi("/me/children?limit=100",z.array(childSummarySchema),{headers,signal:controller.signal}).then(({data})=>{
    setClasses(Object.fromEntries(data.filter(c=>c.currentClass).map(c=>[c.id,c.currentClass!.code])));
  }).catch(()=>undefined);
  return ()=>controller.abort();
 },[actor.accountId,actor.sessionId,actor.persona,refreshKey]); // scope changes abort any previous-account read
 async function save(event:FormEvent<HTMLFormElement>,input:(f:FormData)=>AccountProfilePatch){
  event.preventDefault();const result=accountProfilePatch.safeParse(input(new FormData(event.currentTarget)));
  if(!result.success){setFeedback({error:true,message:t.invalid});return}
  setBusy(true);setFeedback(undefined);
  try{
   await command("/account/profile","PATCH",result.data,profileSavedSchema);
   const {data}=await requestApi("/account/profile",accountProfileSchema,{headers});
   setProfile(data);setEditing(null);setFeedback({error:false,message:dictionary(locale).saved});
  }catch(error){setFeedback({error:true,message:error instanceof ApiResponseError?localizedError(locale,error.messageKey):dictionary(locale)["error.unavailable"]})}
  finally{setBusy(false)}
 }
 const personal=profile.guardian??profile.staff;
 const addr=profile.guardian?.emergencyAddress??profile.staff?.address??null;
 const child=profile.children.find(c=>c.id===selected);
 function row(label:string,value:string|null|undefined,ltr=false){return <div className="profile-data-row"><dt>{label}</dt><dd><bdi dir={ltr?"ltr":undefined}>{value||t.missing}</bdi></dd></div>}
 function buttons(){return <div className="profile-form-actions"><button type="submit" className="primary-button" disabled={busy}>{t.save}</button><button type="button" className="plain-button" disabled={busy} onClick={()=>{setEditing(null);setFeedback(undefined)}}>{t.cancel}</button></div>}
 const birthField=(date:string|null)=><label>{t.birth}<input name="birth" type="date" min="1900-01-01" max={new Date().toISOString().slice(0,10)} defaultValue={date??""}/></label>;
 function childDetails(c:Child){return <>
  <div className="profile-section-title"><h2><bdi>{c.displayName}</bdi></h2><button className="plain-button" onClick={()=>{setSelected(null);setEditing(null)}}>{dictionary(locale).back}</button></div>
  {editing===c.id?<form className="auth-form" onSubmit={e=>void save(e,f=>({kind:"child",id:c.id,revision:c.revision,displayName:String(f.get("name")??""),birthDate:optional(f,"birth")}))}>
   <label>{t.name}<input name="name" required maxLength={200} defaultValue={c.displayName}/></label>{birthField(c.birthDate)}{buttons()}
  </form>:<><dl>{row(t.birth,c.birthDate,true)}{row(t.age,c.age===null?null:new Intl.NumberFormat(locale).format(c.age)+" "+t.years)}{classes[c.id]&&row(t.class,classes[c.id])}</dl><button className="plain-button" onClick={()=>setEditing(c.id)}>{t.edit}</button></>}
 </>}
 return <div className="account-profile">
  <h1>{t.title}</h1>
  <section className="profile-identity"><AccountIcon name="profile"/><div><h2><bdi>{profile.displayName||t.missing}</bdi></h2><p>{dictionary(locale)[actor.persona]}</p></div></section>
  <section className="auth-card profile-card"><div className="profile-section-title"><h2>{t.mine}</h2>{personal&&editing!=="self"&&<button className="plain-button" onClick={()=>{setEditing("self");setSelected(null)}}>{t.edit}</button>}</div>
  {editing==="self"&&personal?<form className="auth-form" onSubmit={e=>void save(e,f=>{
   const common={revision:personal.revision,displayName:String(f.get("name")??""),birthDate:optional(f,"birth"),phone:optional(f,"phone")};
   return profile.guardian?{kind:"guardian",...common,emergencyAddress:optional(f,"address")}:{kind:"staff",...common,address:optional(f,"address")};
  })}>
   <label>{t.name}<input name="name" required maxLength={200} defaultValue={profile.displayName??""}/></label>
   {birthField(personal.birthDate)}
   <label>{t.phone}<input name="phone" type="tel" dir="ltr" maxLength={48} defaultValue={personal.phone??""}/></label>
   <label>{t.address}<textarea name="address" rows={2} maxLength={500} defaultValue={addr??""}/></label>
   {buttons()}
  </form>:<dl>{row(t.name,profile.displayName)}{row(t.email,profile.loginEmail,true)}{row(t.birth,personal?.birthDate,true)}{row(t.phone,personal?.phone,true)}{row(t.address,addr)}</dl>}</section>
  {profile.guardian&&<section className="auth-card profile-card">{child?childDetails(child):<><h2>{t.children}</h2>{profile.children.length===0?<p>{dictionary(locale).empty}</p>:<ul className="group-list">{profile.children.map(c=><li key={c.id}><button className="group-row profile-child-row" onClick={()=>{setSelected(c.id);setEditing(null)}}><span><bdi>{c.displayName}</bdi>{classes[c.id]&&<small>{classes[c.id]}</small>}</span><Icon name="chevron"/></button></li>)}</ul>}</>}</section>}
  <section className="auth-card profile-card"><h2>{t.security}</h2><div className="profile-security-links">
   <Link href={`/${locale}/account/security?action=email&returnTo=${returnTo}`} className="group-row">{t.changeEmail}<Icon name="chevron"/></Link>
   <Link href={`/${locale}/account/security?action=password&returnTo=${returnTo}`} className="group-row">{t.changePassword}<Icon name="chevron"/></Link>
   {actor.persona==="admin"&&<Link href={`/${locale}/account/security?returnTo=${returnTo}`} className="group-row">{t.mfa}<Icon name="chevron"/></Link>}
  </div></section>
  <section className="auth-card profile-card"><SessionControls locale={locale} session={session}/></section>
  {feedback&&<p role={feedback.error?"alert":"status"}>{feedback.message}</p>}
  {feedback?.error&&<button className="plain-button" onClick={()=>{setEditing(null);setFeedback(undefined);setRefreshKey(v=>v+1)}}>{t.reload}</button>}
 </div>
}
