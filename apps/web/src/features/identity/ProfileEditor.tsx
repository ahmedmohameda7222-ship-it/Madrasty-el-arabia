"use client";

import { AsyncSurface, usePendingTiming } from "@/ui/AsyncSurface";
import { ConfirmedAt } from "@/ui/RecordValues";
import {NativeOverlay} from "../../ui/NativeOverlays";
import styles from "./ProfileEditor.module.css";
import {ActiveTask} from "@/ui/ScreenMode";
import {useEffect,useLayoutEffect,useRef,useState,useTransition,type FormEvent,type MouseEvent as ReactMouseEvent,type ReactNode} from "react";
import Link from "next/link";
import {createPortal} from "react-dom";
import {useRouter,useSearchParams} from "next/navigation";
import {profileReturn} from "@/ui/contextual-back";
import {parseProfileCredentialReturn,profileCredentialReturnParams,rememberChildProfileReturn,takeChildProfileReturn,rememberOwnCredentialReturn,takeOwnCredentialReturn,type ProfileCredentialReturn} from "./profile-navigation";
import {z} from "zod";
import {accountProfilePatch,accountProfileSchema,profileSavedSchema,childSummarySchema,teachingViewSchema,type AccountProfile,type AccountProfilePatch,type Locale,type Preferences,type SchoolSession} from "@madrasty/contracts";
import {useAccountScope} from "@/ui/AccountScope";
import {useSchoolCommand} from "@/api/commands";
import {requestApi,ApiResponseError} from "@/api/client";
import {dictionary,localizedError} from "@/i18n";
import {Icon} from "@/ui/Icon";
import {NativeActionGroup,NativeAvatar,NativeButton} from "@/ui/NativeControls";
import {AccountPreferences} from "./AccountPreferences";
import {SessionControls} from "./SessionControls";

const copy={
 ar:{title:"الملف الشخصي",mine:"بياناتي",children:"أبنائي",name:"الاسم",birth:"تاريخ الميلاد",phone:"رقم الهاتف",address:"العنوان (اختياري)",age:"العمر",years:"سنة",save:"حفظ",reload:"تحديث البيانات",invalid:"راجع البيانات المدخلة.",edit:"تعديل",cancel:"إلغاء",email:"البريد الإلكتروني لتسجيل الدخول",changeEmail:"تغيير البريد الإلكتروني",changePassword:"تغيير كلمة السر",security:"أمان الحساب",missing:"غير محدد",class:"الفصل",discard:"تجاهل التغييرات غير المحفوظة؟",teaching:"الفصول والمواد",noTeaching:"لا توجد تكليفات تدريس حالية."},
 de:{title:"Profil",mine:"Meine Daten",children:"Meine Kinder",name:"Name",birth:"Geburtsdatum",phone:"Handynummer",address:"Wohnadresse (optional)",age:"Alter",years:"Jahre",save:"Speichern",reload:"Daten aktualisieren",invalid:"Bitte prüfen Sie die Eingaben.",edit:"Bearbeiten",cancel:"Abbrechen",email:"E-Mail-Adresse zur Anmeldung",changeEmail:"E-Mail-Adresse ändern",changePassword:"Passwort ändern",security:"Kontosicherheit",missing:"Nicht angegeben",class:"Klasse",discard:"Nicht gespeicherte Änderungen verwerfen?",teaching:"Klassen und Fächer",noTeaching:"Keine aktuellen Unterrichtszuweisungen."},
} as const;
type Child=AccountProfile["children"][number];
type ProfileField="name"|"birth"|"phone"|"address";
type ProfileNavigation=EventTarget&{traverseTo:(key:string)=>{committed:Promise<unknown>;finished:Promise<unknown>}};
type ProfileHistoryEvent=Event&{navigationType?:string;destination?:{sameDocument?:boolean;key?:string}};
type RetryTarget="profile"|"classes"|"teaching";
type ProfileReturnAnchor={top:number;opener:string};
function captureProfileAnchor(opener:HTMLElement):ProfileReturnAnchor {
 return {top:document.getElementById("school-content")?.scrollTop??0,opener:opener.id};
}
function restoreProfileAnchor(anchor:ProfileReturnAnchor|null,fallback:string){
 const area=document.getElementById("school-content");
 if(!area)return;
 if(anchor)area.scrollTop=anchor.top;
 const visible=(node:HTMLElement|null):node is HTMLElement=>!!node&&area.contains(node)&&node.getClientRects().length>0&&!node.matches(":disabled")&&!node.closest("[inert],[hidden],[aria-hidden=true]");
 const origin=anchor?document.getElementById(anchor.opener):null;
 const heading=document.getElementById(fallback);
 const node=visible(origin)?origin:visible(heading)?heading:null;
 if(!node)return;
 node.focus({preventScroll:true});
 const viewport=area.getBoundingClientRect(),target=node.getBoundingClientRect();
 if(target.top<viewport.top||target.bottom>viewport.bottom)node.scrollIntoView({block:"nearest",inline:"nearest"});
}
function ProfilePendingStatus({locale,refresh}:{locale:Locale;refresh:boolean}){
 const {delayed,slow}=usePendingTiming(),text=dictionary(locale);
 return <span role="status">{slow?text.stillLoading:delayed?(refresh?text.refreshing:text.loading):""}</span>;
}
function ProfileReadIndicator({pending,locale,refresh=true}:{pending:boolean;locale:Locale;refresh?:boolean}){
 return <span className="profile-read-indicator">{pending&&<ProfilePendingStatus locale={locale} refresh={refresh}/>}</span>;
}
function ProfileSnackbar({message}:{message:string}){
 const host=typeof document!=="undefined"?document.getElementById("school-content")?.parentElement:null;
 const status=<p role="status" className="profile-saved">{message}</p>;
 // A dedicated layout row (not an overlay) leaves the scroll pane, focus and CTA reachable.
 return host?createPortal(<div className="profile-snackbar">{status}</div>,host):status;
}
function profileField(paths:string[],kind:AccountProfilePatch["kind"]):ProfileField|undefined {
 if(paths.includes("displayName"))return "name";
 if(paths.includes("birthDate"))return "birth";
 if(kind!=="child"){
  if(paths.includes("phone"))return "phone";
  if(paths.includes(kind==="guardian"?"emergencyAddress":"address"))return "address";
 }
}
function profileDenied(error:unknown){return error instanceof ApiResponseError&&[401,403,404].includes(error.status)}
const optional=(f:FormData,key:string)=>String(f.get(key)??"").trim()||null;
export function ProfileRouteFrame({locale,failure,backHref,children}:{locale:Locale;failure?:"error"|"forbidden";backHref:string;children?:ReactNode}){
 const router=useRouter(),[retryingRoute,startRetry]=useTransition();
 const hadRouteFailure=useRef(false),retryRequested=useRef(false);
 useLayoutEffect(()=>{
  if(failure){
   hadRouteFailure.current=true;
   if(!retryingRoute&&retryRequested.current){retryRequested.current=false;document.getElementById(failure==="forbidden"?"profile-route-heading":"profile-route-retry")?.focus({preventScroll:true});}
  }else if(hadRouteFailure.current){hadRouteFailure.current=false;retryRequested.current=false;document.getElementById("profile-heading")?.focus({preventScroll:true});}
 },[failure,retryingRoute]);
 if(!failure)return <>{children}</>;
 const text=dictionary(locale);
 return <main className="public-page profile-route-recovery" dir={locale==="ar"?"rtl":"ltr"}>
  <header className="security-task-header"><Link className="plain-button more-back-link" href={backHref}><Icon name="back"/>{text.back}</Link><h1 id="profile-route-heading" tabIndex={-1}>{copy[locale].title}</h1></header>
  {failure==="forbidden"?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:<section className="notice" data-async-state="error">
   <p role="alert"><Icon name="warning"/>{text.error}</p>
   <NativeButton id="profile-route-retry" busy={retryingRoute} busyLabel={text.loading} onClick={()=>{if(retryRequested.current)return;retryRequested.current=true;startRetry(()=>router.refresh())}}>{text.retry}</NativeButton>
   {retryingRoute&&<ProfilePendingStatus locale={locale} refresh={false}/>}
  </section>}
 </main>;
}
export function ProfileEditor({locale,initial,initialConfirmedAt,staffSettings,adminRole}:{locale:Locale;initial:AccountProfile;initialConfirmedAt?:string;staffSettings?:{initial:Preferences;session:SchoolSession;returnTo:string};adminRole?:"root"|"admin"}){
 const t=copy[locale],actor=useAccountScope(),command=useSchoolCommand(actor.persona);
 const teacher=actor.persona==="teacher",admin=actor.persona==="admin",parent=actor.persona==="guardian",compactStaff=teacher||admin,compactProfile=compactStaff||parent;
 function profileValidationField(error:unknown,kind:AccountProfilePatch["kind"]){
  const field=error instanceof ApiResponseError&&error.code==="validation"?profileField(Object.keys(error.fields??{}),kind):undefined;
  return compactStaff&&(field==="birth"||field==="address")?undefined:field;
 }
 const teacherTitle=locale==="ar"?"الملف الشخصي والإعدادات":"Profil & Einstellungen";
 const router=useRouter();
 const search=useSearchParams();
 const returnTo=encodeURIComponent(profileReturn(locale,search.get("returnTo")));
 const departure=useRef(false);
 const credentialScope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,locale]);
 const credentialReturn=parseProfileCredentialReturn(search.get("profileOrigin"),search.get("profileOffset"),search.get("profileChildReturn"));
 const [profile,setProfile]=useState(initial),[busy,setBusy]=useState(false),[edit,setEdit]=useState<{target:string;revision:number}|null>(null),[selected,setSelected]=useState<string|null>(null),[refreshKey,setRefreshKey]=useState(0);
 const editing=edit?.target??null;
 const profileReadVersion=useRef(0);
 const childReturn=useRef<ProfileReturnAnchor|null>(null),editReturn=useRef<ProfileReturnAnchor|null>(null);
 const credentialFocus=useRef<ProfileReturnAnchor|null>(null);
 const previousView=useRef({editing,selected});
 const [profilePending,setProfilePending]=useState(true);
 const [profileConfirmedAt,setProfileConfirmedAt]=useState<string>();
 const [classConfirmedAt,setClassConfirmedAt]=useState<string>();
 const [assignmentConfirmedAt,setAssignmentConfirmedAt]=useState<string>();
 const [feedback,setFeedback]=useState<{error:boolean;message:string;field?:ProfileField}>();
 const [readError,setReadError]=useState<string>();
 const [awaitingConfirmedRead,setAwaitingConfirmedRead]=useState(false);
 const [readDenied,setReadDenied]=useState(false);
 const [retrying,setRetrying]=useState(false);
 const [retryTarget,setRetryTarget]=useState<RetryTarget>("profile");
 const retryOrigin=useRef<RetryTarget>("profile");
 const readRetryActive=useRef(false),retryReturn=useRef<{target:RetryTarget;anchor:ProfileReturnAnchor}|null>(null);
 const [classes,setClasses]=useState<Record<string,string>>({});
 const [assignments,setAssignments]=useState<z.infer<typeof teachingViewSchema>[]|null>(null);
 const [assignmentError,setAssignmentError]=useState<string>();
 const [assignmentPending,setAssignmentPending]=useState(actor.persona==="teacher");
 const [classError,setClassError]=useState<string>();
 const [classPending,setClassPending]=useState(false);
 const [dirty,setDirty]=useState(false);
 const [preferencesDraft,setPreferencesDraft]=useState(false),[preferencesWorking,setPreferencesWorking]=useState(false);
 const preferencesExit=useRef({dirty:false,working:false});preferencesExit.current={dirty:(admin||parent)&&preferencesDraft,working:(admin||parent)&&preferencesWorking};
 const discardTrigger=useRef<HTMLElement>(null);
 const writeActive=useRef(false),dirtyActive=useRef(false),discardConfirmed=useRef(false);
 const detachExitGuard=useRef<(()=>void)|undefined>(undefined);
 const [discardAction,setDiscardAction]=useState<"cancel"|"reload"|{commit:()=>void}>();
 // The read-only server-rendered profile is immediately visible. Do not expose
 // inert edit/select buttons until their client event handlers are mounted.
 const [hydrated,setHydrated]=useState(false);
 useEffect(()=>setHydrated(true),[]);
 function denyProfile(){childReturn.current=null;editReturn.current=null;dirtyActive.current=false;discardConfirmed.current=true;retryReturn.current=null;setProfileConfirmedAt(undefined);setClassConfirmedAt(undefined);setAssignmentConfirmedAt(undefined);setProfilePending(false);setReadDenied(true);setDirty(false);setEdit(null);setSelected(null);setDiscardAction(undefined);setAwaitingConfirmedRead(false);setFeedback(undefined)}
 function finishDiscard(action:"cancel"|"reload"){
  dirtyActive.current=false;setDirty(false);setEdit(null);setFeedback(undefined);
  if(action==="reload"){readRetryActive.current=true;setRetryTarget(retryOrigin.current);setRetrying(true);setRefreshKey(v=>v+1);}
 }
 function requestDiscard(action:"cancel"|"reload",source:RetryTarget="profile"){
  if(busy||retrying||readRetryActive.current||writeActive.current)return;
  if(action==="reload"){retryOrigin.current=source;const opener=document.getElementById(`profile-retry-${source}`);if(opener)retryReturn.current={target:source,anchor:captureProfileAnchor(opener)};}
  if(!dirtyActive.current){finishDiscard(action);return;}
  discardConfirmed.current=false;
  discardTrigger.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
  setDiscardAction(current=>current??action);
 }
 function cancel(){requestDiscard("cancel")}
 function dismissDiscard(){discardConfirmed.current=false;retryReturn.current=null;setDiscardAction(undefined)}
 useLayoutEffect(()=>{
  const blocked=()=>dirtyActive.current||writeActive.current||preferencesExit.current.dirty||preferencesExit.current.working;
  const unload=(event:BeforeUnloadEvent)=>{if(blocked()){event.preventDefault();event.returnValue="";}};
  const request=(commit:()=>void,origin:HTMLElement|null)=>{
    if(writeActive.current||preferencesExit.current.working)return;
    discardConfirmed.current=false;discardTrigger.current=origin;
    setDiscardAction(current=>current??{commit});
  };
  const link=(event:MouseEvent)=>{
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;
    const anchor=event.target.closest<HTMLAnchorElement>("a[href]");
    if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download")||anchor.getAttribute("href")?.startsWith("#"))return;
    const target=new URL(anchor.href);
    if(target.origin!==window.location.origin||target.href===window.location.href||!blocked())return;
    if(target.pathname===location.pathname&&target.search===location.search)return;
    event.preventDefault();event.stopPropagation();
    const href=target.pathname+target.search+target.hash;
    request(()=>{if(anchor.classList.contains("more-back-link"))router.replace(href);else router.push(href)},anchor);
  };
  const navigation=(window as Window&{navigation?:ProfileNavigation}).navigation;
  const traverse=(event:Event)=>{
    const {navigationType,destination}=event as ProfileHistoryEvent;
    if(!navigation||!event.cancelable||navigationType!=="traverse"||!destination?.sameDocument||!destination.key||!blocked())return;
    event.preventDefault();const key=destination.key;
    request(()=>{const {committed,finished}=navigation.traverseTo(key);void Promise.all([committed,finished]).catch(()=>{});},document.activeElement instanceof HTMLElement?document.activeElement:null);
  };
  navigation?.addEventListener("navigate",traverse);document.addEventListener("click",link,true);if(dirty||busy||preferencesDraft||preferencesWorking)window.addEventListener("beforeunload",unload);
  const detach=()=>{navigation?.removeEventListener("navigate",traverse);document.removeEventListener("click",link,true);window.removeEventListener("beforeunload",unload);};
  detachExitGuard.current=detach;return()=>{detach();detachExitGuard.current=undefined};
 },[router,dirty,busy,preferencesDraft,preferencesWorking]);
 const headers={"X-School-Persona":actor.persona};
 const errorMessage=(error:unknown)=>error instanceof ApiResponseError?localizedError(locale,error.messageKey):dictionary(locale)["error.unavailable"];
 useEffect(()=>{
  const controller=new AbortController();
  const version=++profileReadVersion.current;
  setProfilePending(true);
  const reads:Promise<unknown>[]=[];
  reads.push(requestApi("/account/profile",accountProfileSchema,{headers,signal:controller.signal}).then(({data})=>{
    if(!controller.signal.aborted&&version===profileReadVersion.current){setProfile(data);setProfileConfirmedAt(new Date().toISOString());setReadDenied(false);setReadError(undefined);setAwaitingConfirmedRead(false)}
  }).catch(error=>{
    if(!controller.signal.aborted&&version===profileReadVersion.current){if(profileDenied(error))denyProfile();setReadError(errorMessage(error))}
  }).finally(()=>{if(!controller.signal.aborted&&version===profileReadVersion.current)setProfilePending(false)}));
  if(actor.persona==="guardian"&&!parent){
   setClassPending(true);
   reads.push(requestApi("/me/children?limit=100",z.array(childSummarySchema),{headers,signal:controller.signal}).then(({data})=>{
    if(!controller.signal.aborted){setClasses(Object.fromEntries(data.filter(c=>c.currentClass).map(c=>[c.id,c.currentClass!.code])));setClassConfirmedAt(new Date().toISOString());setClassError(undefined)}
   }).catch(error=>{
    if(!controller.signal.aborted){if(profileDenied(error)){setClasses({});setClassConfirmedAt(undefined)}setClassError(errorMessage(error))}
   }).finally(()=>{if(!controller.signal.aborted)setClassPending(false)}));
  }
  if(actor.persona==="teacher"){
   setAssignmentPending(true);
   reads.push(requestApi("/me/teaching",z.array(teachingViewSchema),{headers,signal:controller.signal}).then(({data})=>{
    if(!controller.signal.aborted){setAssignments(data.filter(a=>!a.revoked));setAssignmentConfirmedAt(new Date().toISOString());setAssignmentError(undefined)}
   }).catch(error=>{
    if(!controller.signal.aborted){if(profileDenied(error)){setAssignments(null);setAssignmentConfirmedAt(undefined)}setAssignmentError(errorMessage(error))}
   }).finally(()=>{if(!controller.signal.aborted)setAssignmentPending(false)}));
  }
  void Promise.allSettled(reads).then(()=>{if(!controller.signal.aborted){readRetryActive.current=false;setRetrying(false)}});
  return ()=>controller.abort();
 },[actor.accountId,actor.sessionId,actor.persona,refreshKey]); // scope changes abort any previous-account read
 useEffect(()=>{
  if(selected&&!profile.children.some(c=>c.id===selected)){childReturn.current=null;editReturn.current=null;dirtyActive.current=false;discardConfirmed.current=true;setSelected(null);setEdit(null);setDirty(false);setDiscardAction(undefined);setFeedback(undefined)}
  if(edit?.target==="self"&&!profile.guardian&&!profile.staff){editReturn.current=null;dirtyActive.current=false;discardConfirmed.current=true;setEdit(null);setDirty(false);setDiscardAction(undefined);setFeedback(undefined)}
 },[profile,selected,edit]);
 useLayoutEffect(()=>{if(readDenied)document.getElementById("profile-denied-heading")?.focus({preventScroll:true})},[readDenied]);
 useLayoutEffect(()=>{
  const previous=previousView.current;
  if(readDenied){previousView.current={editing,selected};return;}
  if(!editing&&previous.editing&&(busy||retrying))return;
  previousView.current={editing,selected};
  if(editing&&editing!==previous.editing){restoreProfileAnchor(null,editing==="self"?"profile-mine-heading":"profile-child-heading");return;}
  if(!editing&&previous.editing){
   restoreProfileAnchor(editReturn.current,selected?"profile-child-heading":"profile-mine-heading");editReturn.current=null;return;
  }
  if(selected&&selected!==previous.selected){restoreProfileAnchor(credentialFocus.current??null,"profile-child-heading");credentialFocus.current=null;return;}
  if(!selected&&previous.selected){restoreProfileAnchor(childReturn.current,"profile-children-heading");childReturn.current=null;}
 },[editing,selected,readDenied,busy,retrying]);
 useLayoutEffect(()=>{
  if(retrying||!retryReturn.current)return;
  if(!readDenied){const target=retryReturn.current.target;restoreProfileAnchor(retryReturn.current.anchor,target==="profile"?"profile-heading":target==="classes"?(selected?"profile-child-heading":"profile-children-heading"):"profile-teaching-heading");}
  retryReturn.current=null;
 },[retrying,readDenied,selected]);
 // Only the two existing credential destinations may carry presentation state.
 // Current own-profile security links use Next Link directly. Legacy child
 // restoration retains its existing opaque marker and exact scoped history.
 function openCredential(event:ReactMouseEvent<HTMLAnchorElement>,action:ProfileCredentialReturn["action"]){
  if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
  const anchor=captureProfileAnchor(event.currentTarget);
  if(!selected){
   departure.current=true;
   rememberOwnCredentialReturn(credentialScope,returnTo,{action,offset:Math.max(0,Math.round(anchor.top))});
   return; // Do not cancel the semantic link or concurrently write current history.
  }
  const childKey=selected?window.crypto?.randomUUID?.():undefined;
  if(childKey&&selected)rememberChildProfileReturn({key:childKey,scope:credentialScope,action,childId:selected,listAnchor:childReturn.current});
  const params=profileCredentialReturnParams({action,offset:Math.max(0,Math.round(anchor.top)),childKey});
  const current=new URL(window.location.href),next=new URL(event.currentTarget.href);
  current.searchParams.delete("profileChildReturn");
  params.forEach((value,key)=>{current.searchParams.set(key,value);next.searchParams.set(key,value)});
  event.preventDefault();departure.current=true;
  window.history.replaceState(window.history.state,"",current.pathname+current.search+current.hash);
  router.push(next.pathname+next.search);
 }
 function restoreCredential(){
  const current=new URL(window.location.href);
  if(!current.pathname.endsWith("/account/profile")||departure.current||!hydrated||profilePending)return;
  const explicit=parseProfileCredentialReturn(current.searchParams.get("profileOrigin"),current.searchParams.get("profileOffset"),current.searchParams.get("profileChildReturn"));
  const own=explicit?.childKey?null:takeOwnCredentialReturn(credentialScope,returnTo,explicit?.action);
  const origin=explicit?{...explicit,offset:explicit.offset??own?.offset??null}:own;
  if(!origin)return;
  const saved=origin.childKey?takeChildProfileReturn(origin.childKey,credentialScope,origin.action):null;
  if(!readDenied&&!editing){
   const opener=`profile-security-${origin.action}`;
   if(!parent&&saved&&profile.guardian&&profile.children.some(c=>c.id===saved.childId)){
    childReturn.current=saved.listAnchor;
    if(selected===saved.childId)restoreProfileAnchor({top:origin.offset??0,opener},"profile-child-heading");
    else{credentialFocus.current={top:origin.offset??0,opener};setSelected(saved.childId);}
   }else if(!selected){
    if(origin.childKey&&profile.guardian&&!parent)restoreProfileAnchor(null,"profile-children-heading");
    else restoreProfileAnchor({top:origin.offset??0,opener},"profile-heading");
   }
  }
  if(explicit){
   current.searchParams.delete("profileOrigin");current.searchParams.delete("profileOffset");current.searchParams.delete("profileChildReturn");
   window.history.replaceState(window.history.state,"",current.pathname+current.search+current.hash);
  }
 }
 useLayoutEffect(()=>{restoreCredential()},[credentialReturn?.action,credentialReturn?.offset,credentialReturn?.childKey,hydrated,profilePending,readDenied,editing,selected,profile,credentialScope,returnTo]);
 useEffect(()=>{
  const returned=()=>{departure.current=false;restoreCredential()};
  window.addEventListener("popstate",returned);window.addEventListener("pageshow",returned);
  return()=>{window.removeEventListener("popstate",returned);window.removeEventListener("pageshow",returned)};
 },[hydrated,profilePending,readDenied,editing,selected,profile,credentialScope,returnTo]);
 useEffect(()=>{
  if(!busy&&feedback?.field)document.getElementById(`profile-${feedback.field}`)?.focus();
  else if(!busy&&feedback?.error&&!feedback.field)document.getElementById("profile-form-error")?.focus();
 },[busy,feedback]);
 useEffect(()=>{
  if(!feedback||feedback.error)return;
  const timer=setTimeout(()=>setFeedback(current=>current===feedback?undefined:current),3000);
  return ()=>clearTimeout(timer);
 },[feedback]);
 async function save(event:FormEvent<HTMLFormElement>,input:(f:FormData)=>AccountProfilePatch){
  event.preventDefault();if(busy||retrying)return;
  if(writeActive.current||readRetryActive.current)return;
  const submitted=input(new FormData(event.currentTarget));
  const result=accountProfilePatch.safeParse(submitted);
  if(!result.success){setFeedback({error:true,message:t.invalid,field:profileField(result.error.issues.map(issue=>String(issue.path[0])),submitted.kind)});return}
  const unconfirmedSave=locale==="ar"?"تعذّر تأكيد الحفظ. لم تُحذف المدخلات؛ أعد المحاولة عند توفر الاتصال.":"Speichern konnte nicht bestätigt werden. Ihre Eingaben bleiben erhalten; versuchen Sie es bei bestehender Verbindung erneut.";
  if(typeof navigator!=="undefined"&&navigator.onLine===false){setFeedback({error:true,message:unconfirmedSave});return;}
  writeActive.current=true;
  ++profileReadVersion.current; // A pre-save read must never overwrite the confirmed save.
  setProfilePending(false);
  setBusy(true);setFeedback(undefined);
  let confirmedWrite=false;
  try{
   await command("/account/profile","PATCH",result.data,profileSavedSchema);
   writeActive.current=false;dirtyActive.current=false;confirmedWrite=true;setAwaitingConfirmedRead(true);setDirty(false);setEdit(null);setFeedback({error:false,message:dictionary(locale).saved});
   const {data}=await requestApi("/account/profile",accountProfileSchema,{headers});
   setProfile(data);setProfileConfirmedAt(new Date().toISOString());setReadError(undefined);setReadDenied(false);setAwaitingConfirmedRead(false);
  }catch(error){
   if(confirmedWrite){if(profileDenied(error))denyProfile();else setReadError(errorMessage(error))}
   else if(submitted.kind!=="child"&&profileDenied(error))denyProfile();
   else if(!(error instanceof ApiResponseError)||error.status>=500)setFeedback({error:true,message:unconfirmedSave});
   else setFeedback({error:true,message:errorMessage(error),field:profileValidationField(error,submitted.kind)});
  }finally{writeActive.current=false;setBusy(false)}
 }
 function fieldProps(field:ProfileField){return {id:`profile-${field}`,disabled:busy||retrying,"aria-invalid":feedback?.field===field,"aria-describedby":feedback?.field===field?"profile-field-error":undefined}}
 function fieldError(field:ProfileField){return feedback?.field===field?<p id="profile-field-error" role="alert">{feedback.message}</p>:null}
 function changed(event:FormEvent<HTMLFormElement>){
  dirtyActive.current=true;setDirty(true);
  if(event.target instanceof HTMLElement&&feedback?.field&&event.target.getAttribute("name")===feedback.field)setFeedback(undefined);
 }
 function regionRetry(source:RetryTarget){return <NativeButton id={`profile-retry-${source}`} type="button" busy={retrying&&retryTarget===source} busyLabel={dictionary(locale).loading} disabled={busy||retrying} onClick={()=>requestDiscard("reload",source)}>{t.reload}</NativeButton>}
 const confirmedProfileAt=profileConfirmedAt??initialConfirmedAt;
 const personal=profile.guardian??profile.staff;
 const addr=profile.guardian?.emergencyAddress??profile.staff?.address??null;
 const child=profile.children.find(c=>c.id===selected);
 function row(label:string,value:string|null|undefined,ltr=false,missing:string=t.missing){return <div className="profile-data-row"><dt>{label}</dt><dd><bdi dir={ltr&&value?"ltr":undefined}>{value||missing}</bdi></dd></div>}
 function buttons(){return <>{feedback&&feedback.error&&!feedback.field&&<p id="profile-form-error" tabIndex={-1} role="alert" className="profile-error">{feedback.message}</p>}<NativeActionGroup className="profile-form-actions"><NativeButton type="submit"
   variant="primary" busy={busy} busyLabel={dictionary(locale).pending} disabled={retrying}>{t.save}</NativeButton>
   <NativeButton disabled={busy||retrying} onClick={cancel}>{t.cancel}</NativeButton></NativeActionGroup></>}
 const birthField=(date:string|null)=><div className="profile-field"><label>{t.birth}<input {...fieldProps("birth")} name="birth" type="date" min="1900-01-01" max={new Date().toISOString().slice(0,10)} defaultValue={date??""}/></label>{fieldError("birth")}</div>;
 if(readDenied)return <div className="account-profile"><h1 id="profile-denied-heading" tabIndex={-1}>{compactProfile?teacherTitle:t.title}</h1><AsyncSurface locale={locale} state={{kind:"forbidden"}}/></div>;
 return <div className="account-profile" data-staff-profile={compactStaff||undefined} data-parent-profile={parent||undefined}>
  {editing&&<ActiveTask/>}
  <h1 id="profile-heading" tabIndex={-1}>{compactProfile?teacherTitle:t.title}</h1>
  {!compactProfile&&<section className="profile-identity"><NativeAvatar name={profile.displayName} locale={locale} size={80}/><div><h2><bdi>{profile.displayName||t.missing}</bdi></h2><p>{dictionary(locale)[actor.persona]}</p><ProfileReadIndicator pending={(profilePending||busy&&awaitingConfirmedRead)&&!retrying} locale={locale}/></div></section>}
  {(readError||retrying&&retryTarget==="profile")&&<div className="profile-read-recovery" aria-describedby={readError?"profile-read-error":undefined}>
   {readError&&<p id="profile-read-error" role="alert" className="profile-error">{readError}</p>}
   {readError&&confirmedProfileAt&&<ConfirmedAt locale={locale} value={confirmedProfileAt}/>}
   <NativeButton id="profile-retry-profile" type="button" busy={retrying&&retryTarget==="profile"} busyLabel={dictionary(locale).loading} disabled={busy||retrying} onClick={()=>requestDiscard("reload")}>{t.reload}</NativeButton>
  </div>}
  <section className="profile-card"><div className="profile-section-title"><h2 id="profile-mine-heading" tabIndex={-1}>{compactProfile?(locale==="ar"?"ملفي الشخصي":"Mein Profil"):t.mine}</h2>{compactProfile&&<ProfileReadIndicator pending={(profilePending||busy&&awaitingConfirmedRead)&&!retrying} locale={locale}/>} {personal&&!editing&&<button type="button" id="profile-edit-self" className="plain-button" disabled={!hydrated||retrying||awaitingConfirmedRead||busy||(admin||parent)&&(preferencesDraft||preferencesWorking)} onClick={event=>{editReturn.current=captureProfileAnchor(event.currentTarget);childReturn.current=null;setEdit({target:"self",revision:personal.revision});setSelected(null)}}>{t.edit}</button>}</div>
  {editing==="self"&&personal?<form className="auth-form" aria-busy={busy} onChange={changed} onSubmit={e=>void save(e,f=>{
   const common={revision:edit!.revision,birthDate:compactProfile?personal.birthDate:optional(f,"birth"),phone:optional(f,"phone")};
   return profile.guardian?{kind:"guardian",...common,emergencyAddress:optional(f,"address")} :{kind:"staff",...common,displayName:String(f.get("name")??""),address:compactStaff?addr:optional(f,"address")};
  })}>
   {parent?<dl>{row(t.name,profile.displayName)}</dl>:<div className="profile-field"><label>{t.name}<input {...fieldProps("name")} name="name" required maxLength={200} defaultValue={profile.displayName??""}/></label>{fieldError("name")}</div>}
   {!compactProfile&&birthField(personal.birthDate)}
   <div className="profile-field"><label>{t.phone}<input {...fieldProps("phone")} name="phone" type="tel" dir="ltr" maxLength={48} defaultValue={personal.phone??""}/></label>{fieldError("phone")}</div>
   {!compactStaff&&<div className="profile-field"><label>{t.address}<textarea {...fieldProps("address")} name="address" rows={2} maxLength={500} defaultValue={addr??""}/></label>{fieldError("address")}</div>}
   {buttons()}
  </form>:<dl>{row(t.name,profile.displayName)}{row(t.email,profile.loginEmail,true,readError?dictionary(locale)["error.unavailable"]:"—")}{!compactProfile&&row(t.birth,personal?.birthDate,true)}{row(t.phone,personal?.phone,true)}{admin&&row(locale==="ar"?"الدور":"Rolle",adminRole==="root"?(locale==="ar"?"المدير الرئيسي":"Hauptadmin"):adminRole==="admin"?(locale==="ar"?"مدير":"Admin"):null,false,dictionary(locale)["error.unavailable"])}{!compactStaff&&row(t.address,addr)}</dl>}</section>
  {!editing&&actor.persona==="teacher"&&<section className="profile-card"><h2 id="profile-teaching-heading" tabIndex={-1}>{t.teaching}</h2>
   {assignmentPending&&assignments===null&&!assignmentError&&<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"records"}}/>}
   {assignments!==null&&assignmentPending&&<ProfileReadIndicator pending={assignmentPending&&assignments!==null&&!retrying} locale={locale}/>}
   {assignments!==null&&(assignments.length===0?<p>{t.noTeaching}</p>:<dl>{assignments.map(a=> <div className="profile-data-row" key={a.id}><dt><bdi>{locale==="ar"?a.classNameAr:a.classNameDe}</bdi></dt><dd><bdi>{(locale==="ar"?a.subjectNameAr:a.subjectNameDe)||(a.kind==="primary"?(locale==="ar"?"مسؤول الفصل":"Klassenleitung"):(locale==="ar"?"دعم الفصل":"Unterstützung"))}</bdi></dd></div>)}</dl>)}
   {assignmentError&&<p role="alert" className="profile-error">{assignmentError}</p>}
   {assignmentError&&assignmentConfirmedAt&&<ConfirmedAt locale={locale} value={assignmentConfirmedAt}/>}
   {(assignmentError||retrying&&retryTarget==="teaching")&&regionRetry("teaching")}
  </section>}
  {compactProfile&&staffSettings&&<div hidden={!!editing}><AccountPreferences locale={locale} {...staffSettings} embedded singleLanguage={admin||parent} onDraftChange={admin||parent?setPreferencesDraft:undefined} onWorkingChange={admin||parent?setPreferencesWorking:undefined}/></div>}
  {!editing&&<><section className="profile-card"><h2>{compactProfile?(locale==="ar"?"الحساب":"Konto"):t.security}</h2><div className="profile-security-links">
   <Link id="profile-security-email" href={`/${locale}/account/security?action=email&returnTo=${returnTo}${selected?"":"&profileOrigin=email"}`} onClick={event=>openCredential(event,"email")} className="group-row"><span>{t.changeEmail}</span><Icon name="chevron"/></Link>
   <Link id="profile-security-password" href={`/${locale}/account/security?action=password&returnTo=${returnTo}${selected?"":"&profileOrigin=password"}`} onClick={event=>openCredential(event,"password")} className="group-row"><span>{t.changePassword}</span><Icon name="chevron"/></Link>
  </div>{compactProfile&&staffSettings&&<SessionControls locale={locale} session={staffSettings.session} showRoleSwitch={false} controlsEnabled={!(admin||parent)||!preferencesWorking}/>}</section>
</>}
  {feedback&&!feedback.error&&<ProfileSnackbar message={feedback.message}/>}
  <NativeOverlay open={!!discardAction} trigger={discardTrigger} className={styles.discardConfirmation} aria-label={t.discard} restoreFallback shouldRestoreFocus={()=>!discardConfirmed.current} onDismiss={dismissDiscard}>
    <h2>{t.discard}</h2>
    <NativeActionGroup>
      <NativeButton autoFocus onClick={dismissDiscard}>{locale==="ar"?"متابعة التعديل":"Weiter bearbeiten"}</NativeButton>
      <NativeButton variant="destructive" disabled={busy} onClick={()=>{
        if(!discardAction||busy||writeActive.current||preferencesExit.current.working)return;
        discardConfirmed.current=true;setDiscardAction(undefined);
        if(typeof discardAction==="string")finishDiscard(discardAction);
        else{detachExitGuard.current?.();finishDiscard("cancel");discardAction.commit();}
      }}>{locale==="ar"?"تجاهل التغييرات":"Änderungen verwerfen"}</NativeButton>
    </NativeActionGroup>
  </NativeOverlay>
 </div>
}
