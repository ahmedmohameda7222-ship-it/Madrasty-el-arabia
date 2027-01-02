"use client";
import { AsyncSurface } from "@/ui/AsyncSurface";
import { NativeActionGroup,NativeButton,NativeSearchField } from "@/ui/NativeControls";
import { NativeOverlay } from "@/ui/NativeOverlays";
import { Icon } from "@/ui/Icon";
import { ActiveTask } from "@/ui/ScreenMode";
import {useEffect,useLayoutEffect,useRef,useState,type FormEvent} from "react";
import Link from "next/link";
import {useRouter,useSearchParams} from "next/navigation";
import {accessSummarySchema,adminMembershipResult,staffMembershipSchema,staffSchema,type StaffProfile,type Locale,type AccessSummary} from "@madrasty/contracts";
import {requestApi,ApiResponseError} from "@/api/client";
import {useAccountScope} from "@/ui/AccountScope";
import {useAdminCommand} from "@/api/commands";
import {dictionary,localizedError} from "@/i18n";
import {ExistingAdminAccount} from "./ExistingAdminAccount";
import {DirectStaffForm,type StaffProvisionReceipt} from "./DirectStaffForm";
import css from "./StaffWorkspace.module.css";

const list=staffSchema.array();
const grantLabels:Record<string,[string,string]>={"access.manage":["المدير الرئيسي","Hauptadmin"],"school.manage":["المدرسة والفصول","Schule und Klassen"],"students.manage":["الأطفال والأسر","Schüler und Familien"],"staff.invite":["المعلمون","Lehrkräfte hinzufügen"],"attendance.supervise":["الحضور","Anwesenheit beaufsichtigen"],"academics.supervise":["التعليم","Unterricht beaufsichtigen"],"comms.publish":["الإعلانات","Mitteilungen"],"finance.read":["عرض الرسوم","Gebühren einsehen"],"finance.issue":["الفواتير","Rechnungen erstellen"],"finance.post":["المدفوعات","Zahlungen erfassen"],"finance.export":["التصدير المالي","Abrechnungen exportieren"],"bank.configure":["إعداد البنك","Zahlungskonto konfigurieren"]};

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
type StaffField="name"|"email"|"phone";
type StaffNavigation=EventTarget&{traverseTo:(key:string)=>{committed:Promise<unknown>;finished:Promise<unknown>}};
type StaffNavigate=Event&{navigationType?:string;destination?:{sameDocument?:boolean;key?:string}};
export function StaffWorkspace({locale,canCreateAdmin}:{locale:Locale;canCreateAdmin:boolean}){
 const t=labels[locale], life=lifecycleLabels[locale], cmd=useAdminCommand(), actor=useAccountScope(),router=useRouter();
 const [pendingAction,setPendingAction]=useState<{kind:Action;accountId:string;revision:number}>();
 const [safeLink,setSafeLink]=useState(false);
 const [cursor,setCursor]=useState<string|undefined>(),[reload,setReload]=useState(0);
 const params=useSearchParams();
 const [role,setRole]=useState<"teacher"|"admin">(params.get("staffRole")==="admin"?"admin":"teacher");
 const [people,setPeople]=useState<StaffProfile[]>([]),[query,setQuery]=useState((params.get("staffQuery")??"").slice(0,120));
 const selected=params.get("staff");
 const routeRole=params.get("staffRole");
 useEffect(()=>{if(routeRole==="admin"||routeRole==="teacher")setRole(routeRole);},[routeRole]);
 function chooseRole(next:"teacher"|"admin"){setRole(next);const url=new URL(location.href);url.searchParams.set("staffRole",next);history.replaceState(null,"",url);}
 const rowOpener=useRef<string|null>(null);
 function profileDestination(id:string|null,replace=false){
   const url=new URL(window.location.href);
   if(id)url.searchParams.set("staff",id);else url.searchParams.delete("staff");
   url.searchParams.set("staffRole",role);
   if(query.trim())url.searchParams.set("staffQuery",query.trim());else url.searchParams.delete("staffQuery");
   (replace?history.replaceState:history.pushState).call(history,null,"",url);
 }
 const [detail,setDetail]=useState<{scope:string;person?:StaffProfile;error?:unknown}>();
 const [grants,setGrants]=useState<{scope:string;value?:AccessSummary;error?:unknown}>();
 const detailScope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,selected]);
 const exactDetail=detail?.scope===detailScope?detail:undefined;
 const chosen=exactDetail?.person;
 const grantScope=JSON.stringify([detailScope,chosen?.accountId,chosen?.membership?.revision,canCreateAdmin]);
 const currentGrants=grants?.scope===grantScope?grants:undefined;
 const [detailRetry,retryDetail]=useState(0);
 useEffect(()=>{setPendingAction(undefined);setSafeLink(false);},[detailScope]);
 useEffect(()=>{
   setDetail(undefined);setGrants(undefined);
   if(!selected)return;
   const ctrl=new AbortController();
   requestApi(`/school/staff/${encodeURIComponent(selected)}`,staffSchema,{signal:ctrl.signal,headers:{"X-School-Persona":actor.persona}})
    .then(({data})=>{if(!ctrl.signal.aborted&&data.id===selected)setDetail({scope:detailScope,person:data});else if(!ctrl.signal.aborted)setDetail({scope:detailScope,error:new Error("Unexpected staff profile")});})
    .catch(error=>{if(!ctrl.signal.aborted)setDetail({scope:detailScope,error});});
   return()=>ctrl.abort();
 },[detailScope,detailRetry,reload]);
 useEffect(()=>{
   setGrants(undefined);
   if(!canCreateAdmin||!chosen?.accountId||!(chosen.membership?.wasAdmin||chosen.role==="admin"||chosen.membership?.personas.includes("admin")))return;
   const ctrl=new AbortController(),id=chosen.accountId;
   requestApi(`/staff/${id}/grants`,accessSummarySchema,{signal:ctrl.signal,headers:{"X-School-Persona":actor.persona}})
    .then(({data})=>{if(!ctrl.signal.aborted&&data.accountId===id)setGrants({scope:grantScope,value:data});else if(!ctrl.signal.aborted)setGrants({scope:grantScope,error:new Error("Unexpected access summary")});})
    .catch(error=>{if(!ctrl.signal.aborted)setGrants({scope:grantScope,error});});
   return()=>ctrl.abort();
 },[grantScope,detailRetry]);
 useLayoutEffect(()=>{
   if(chosen)document.getElementById("staff-details-heading")?.focus({preventScroll:true});
   else if(!selected&&rowOpener.current){const opener=document.getElementById("staff-row-"+rowOpener.current);(opener??document.querySelector<HTMLElement>("input[type=search]"))?.focus({preventScroll:true});rowOpener.current=null;}
 },[selected,chosen?.id]);

 const [newRole,setNewRole]=useState<"teacher"|"admin"|"choose"|"existing"|null>(null),[editing,setEditing]=useState(false);
 const [provisionReceipt,setProvisionReceipt]=useState("");
 const receiptScope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona]);
 const [createdStaff,setCreatedStaff]=useState<{scope:string;receipt:StaffProvisionReceipt}>();

 const currentCreated=createdStaff?.scope===receiptScope?createdStaff.receipt:undefined;
 const confirmedTeacher=currentCreated&&chosen?.id===currentCreated.staffId&&chosen.accountId===currentCreated.accountId&&chosen.role===currentCreated.role&&!chosen.disabled&&chosen.role==="teacher"?chosen:undefined;
 const nextAssignmentHref=currentCreated&&confirmedTeacher?`/${locale}/school/more/assignments?${new URLSearchParams({advanced:"1",staff:confirmedTeacher.id,...(currentCreated.classId&&currentCreated.yearId?{class:currentCreated.classId,year:currentCreated.yearId}:{})})}`:undefined;

 const provisionOpener=useRef<HTMLButtonElement>(null),receiptPending=useRef(false),entryFocus=useRef(false);
 const creatingStaff=newRole==="teacher"||(newRole==="admin"&&canCreateAdmin);
 const grantingAdmin=newRole==="existing"&&canCreateAdmin;
 useLayoutEffect(()=>{
   if(newRole==="choose"&&entryFocus.current){
     document.getElementById("staff-admin-new")?.focus();entryFocus.current=false;
   }else if(creatingStaff){
     document.getElementById("staff-provision-title")?.focus();
   }else if(newRole===null&&receiptPending.current){
     document.getElementById("staff-created-feedback")?.focus();receiptPending.current=false;
   }
 },[creatingStaff,newRole,provisionReceipt]);
 function cancelProvision(){
   entryFocus.current=false;setNewRole(null);
   requestAnimationFrame(()=>provisionOpener.current?.focus());
 }
 const [busy,setBusy]=useState(false),[problem,setProblem]=useState(""),[feedback,setFeedback]=useState("");
 const [problemField,setProblemField]=useState<StaffField>();
 const [discard,setDiscard]=useState<{commit:()=>void}>();
 const accountOpener=useRef<HTMLElement>(null),discardOpener=useRef<HTMLElement>(null);
 const operationActive=useRef(false),dirtyRef=useRef(false),discardCommitted=useRef(false);
 const detachGuard=useRef<(()=>void)|undefined>(undefined);
 const discardLabel=locale==="ar"?"تجاهل التغييرات غير المحفوظة؟":"Nicht gespeicherte Änderungen verwerfen?";
 function closeEditor(){dirtyRef.current=false;setEditing(false);setProblem("");setProblemField(undefined);}
 function requestExit(commit:()=>void,origin:HTMLElement|null){
   if(operationActive.current)return;
   if(!dirtyRef.current){commit();return;}
   discardCommitted.current=false;
   discardOpener.current=origin;
   setDiscard(current=>current??{commit});
 }
 useLayoutEffect(()=>{
   if(!editing&&!busy)return;
   const guarded=()=>dirtyRef.current||operationActive.current;
   const unload=(event:BeforeUnloadEvent)=>{if(guarded()){event.preventDefault();event.returnValue="";}};
   const link=(event:MouseEvent)=>{
     if(!guarded()||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey||!(event.target instanceof Element))return;
     const anchor=event.target.closest<HTMLAnchorElement>("a[href]");
     if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download")||anchor.getAttribute("href")?.startsWith("#"))return;
     const target=new URL(anchor.href);
     if(target.origin!==window.location.origin||target.href===window.location.href)return;
     event.preventDefault();event.stopPropagation();
     const href=target.pathname+target.search+target.hash;
     requestExit(()=>{if(anchor.classList.contains("more-back-link"))router.replace(href);else router.push(href)},anchor);
   };
   const navigation=(window as Window&{navigation?:StaffNavigation}).navigation;
   const traverse=(raw:Event)=>{
     const event=raw as StaffNavigate;
     if(!guarded()||event.navigationType!=="traverse"||!event.cancelable||!event.destination?.sameDocument||!event.destination.key)return;
     const key=event.destination.key;
     event.preventDefault();
     requestExit(()=>{const move=navigation?.traverseTo(key);void move?.committed.catch(()=>undefined);void move?.finished.catch(()=>undefined)},document.activeElement instanceof HTMLElement?document.activeElement:null);
   };
   window.addEventListener("beforeunload",unload);
   document.addEventListener("click",link,true);
   navigation?.addEventListener("navigate",traverse);
   const clear=()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",link,true);navigation?.removeEventListener("navigate",traverse)};
   detachGuard.current=clear;
   return()=>{clear();detachGuard.current=undefined;};
 },[editing,busy,router]);
 const previousEditing=useRef(false);
 useLayoutEffect(()=>{
   const wasEditing=previousEditing.current;
   previousEditing.current=editing;
   if(editing&&!wasEditing)document.getElementById("staff-edit-name")?.focus({preventScroll:true});
   else if(!editing&&wasEditing)(document.getElementById("staff-open-editor")??document.getElementById("staff-details-heading"))?.focus({preventScroll:true});
 },[editing]);
 useLayoutEffect(()=>{
   if(!busy&&problem){(document.getElementById("staff-lifecycle-error")??document.getElementById(problemField?`staff-edit-${problemField}`:"staff-edit-error"))?.focus({preventScroll:true});}
 },[problem,problemField,busy]);
 const [readStatus,setReadStatus]=useState<"reading"|"ready"|"error"|"forbidden">("reading");
 const [hasConfirmed,setHasConfirmed]=useState(false),[readError,setReadError]=useState("");
 const viewKey=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,role,query.trim()]);
 const [renderedKey,setRenderedKey]=useState<string>();
 const confirmed=useRef<{key:string;at:string}|undefined>(undefined);
 const moreRequest=useRef<AbortController|null>(null);
 const [gettingMore,setGettingMore]=useState(false),[moreError,setMoreError]=useState("");
 const sameView=renderedKey===viewKey;
 const visiblePeople=sameView?people:[];
 const viewStatus=sameView?readStatus:"reading";
 useEffect(()=>{
  const ctrl=new AbortController();
  const retain=confirmed.current?.key===viewKey;
  setRenderedKey(viewKey);setReadStatus("reading");setReadError("");setMoreError("");setGettingMore(false);
  if(!retain){confirmed.current=undefined;setPeople([]);setCursor(undefined);setHasConfirmed(false);}
  requestApi(`/school/staff?${new URLSearchParams({limit:"50",query:query.trim(),directoryRole:role})}`,list,{signal:ctrl.signal})
   .then(({data,meta})=>{
    if(ctrl.signal.aborted)return;
    confirmed.current={key:viewKey,at:new Date().toISOString()};
    setPeople(data);setCursor(meta?.nextCursor);setHasConfirmed(true);setReadStatus("ready");

   })
   .catch(error=>{
    if(ctrl.signal.aborted)return;
    if(error instanceof ApiResponseError&&[401,403,404].includes(error.status)){
      confirmed.current=undefined;setPeople([]);setCursor(undefined);setHasConfirmed(false);setReadStatus("forbidden");
      setPendingAction(undefined);closeEditor();setDiscard(undefined);setNewRole(null);setFeedback("");setProvisionReceipt("");setCreatedStaff(undefined);setSafeLink(false);
    }else{
      if(error instanceof ApiResponseError&&error.status<500){
        confirmed.current=undefined;setPeople([]);setCursor(undefined);setHasConfirmed(false);
      }
      setReadError(err(locale,error));setReadStatus("error");
    }
   });
  return()=>{ctrl.abort();moreRequest.current?.abort();moreRequest.current=null;};
 },[viewKey,reload,locale]);
 async function loadMore(){
  if(!cursor||readStatus!=="ready"||moreRequest.current)return;
  const operation=new AbortController();moreRequest.current=operation;setGettingMore(true);setMoreError("");
  try{
   const {data,meta}=await requestApi(`/school/staff?${new URLSearchParams({limit:"50",query:query.trim(),directoryRole:role,cursor})}`,list,{signal:operation.signal});
   if(!operation.signal.aborted&&moreRequest.current===operation){
    setPeople(current=>[...current,...data.filter(person=>!current.some(old=>old.id===person.id))]);setCursor(meta?.nextCursor);
   }
  }catch(error){if(!operation.signal.aborted&&moreRequest.current===operation){if(error instanceof ApiResponseError&&[401,403,404].includes(error.status)){setPeople([]);setCursor(undefined);setReadStatus("forbidden");setHasConfirmed(false);confirmed.current=undefined;}else setMoreError(err(locale,error));}}
  finally{if(moreRequest.current===operation){moreRequest.current=null;setGettingMore(false);}}
 }

 const action=pendingAction&&chosen?.accountId===pendingAction.accountId&&chosen.membership?.revision===pendingAction.revision&&chosen.membership.canManage?pendingAction.kind:undefined;
 const securityHref=`/${locale}/account/security?returnTo=${encodeURIComponent(`/${locale}/school/more/assignments`)}`;
 const destructiveAction=action==="delete"||action==="deactivate"||action==="adminOff";
 function setAction(kind:Action|undefined,origin?:HTMLElement){
  if(!kind){setPendingAction(undefined);return;}
  if(operationActive.current||viewStatus!=="ready")return;
  if(origin)accountOpener.current=origin;
  if(chosen?.accountId&&chosen.membership?.canManage)setPendingAction({kind,accountId:chosen.accountId,revision:chosen.membership.revision});
 }
 const roles=(person:StaffProfile)=>{
  const membership=person.membership;
  if(!membership)return person.accountId? t.inactive : person.role==="teacher"?t.teacher:t.admin;
  return membership.personas.map(role=>role==="admin"?(membership.isRoot?life.root:t.admin):role==="teacher"?t.teacher:life.guardian).join(" · ") || t.inactive;
 };
 const status=(person:StaffProfile)=>person.membership?.status==="deleted"?life.deleted:
  person.membership?.status==="pending"?life.pending:person.disabled||person.membership?.status==="disabled"||person.membership?.personas.length===0?t.inactive:role==="admin"&&person.membership?.wasAdmin&&!person.membership.personas.includes("admin")?(locale==="ar"?"دور الإدارة غير نشط":"Admin-Rolle inaktiv"):t.active;
 async function changeAccount(){
  if(operationActive.current||!pendingAction||!action||busy||viewStatus!=="ready")return;
  operationActive.current=true;
  const {accountId,revision}=pendingAction;
  setBusy(true);setProblem("");setProblemField(undefined);setFeedback("");setSafeLink(false);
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
  }finally{operationActive.current=false;setBusy(false);}
 }
 const onSave=(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault();if(operationActive.current||!chosen||viewStatus!=="ready")return;
  operationActive.current=true;
  const form=new FormData(event.currentTarget);
  setBusy(true);setProblem("");setProblemField(undefined);setFeedback("");
  void cmd(`/school/staff/${chosen.id}`,"PATCH",{
    displayName:form.get("name"),role:chosen.role,titleAr:chosen.titleAr,titleDe:chosen.titleDe,
    workEmail:form.get("email")||null,workPhone:form.get("phone")||null,
    activeFrom:chosen.activeFrom,activeUntil:chosen.activeUntil,accountId:chosen.accountId,revision:chosen.revision,
  },staffSchema).then(updated=>{
    setPeople(prev=>prev.map(item=>item.id===updated.id?updated:item));setReload(n=>n+1);
    closeEditor();setFeedback(t.saved);
  }).catch(error=>{
    if(error instanceof ApiResponseError&&error.code==="validation"){
      const fields=Object.keys(error.fields??{});
      setProblemField(fields.includes("displayName")?"name":fields.includes("workEmail")?"email":fields.includes("workPhone")?"phone":undefined);
    }
    setProblem(err(locale,error));
  }).finally(()=>{operationActive.current=false;setBusy(false);});
 };
 const field=(name:StaffField)=>({id:`staff-edit-${name}`,disabled:busy,"aria-invalid":problemField===name,"aria-describedby":problemField===name?"staff-field-error":undefined});
 const fieldProblem=(name:StaffField)=>problem&&problemField===name?<span className={css.error} id="staff-field-error" role="alert">{problem}</span>:null;
 if(viewStatus==="forbidden")return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
 return <main className={`${css.root} ${css.staffDirectoryRoot}`}>
  {(newRole!==null || editing || !!action) && <ActiveTask/>}
  {!newRole&&<div className={css.heading}>
    <h1 className={css.title}>{t.heading}</h1>
    {!selected&&(role==="teacher"||canCreateAdmin)&&<NativeButton aria-label={role==="teacher"?t.addTeacher:t.addAdmin} className={css.primary} variant="primary" disabled={busy||editing||newRole!==null||viewStatus!=="ready"} onClick={event=>{
      provisionOpener.current=event.currentTarget;entryFocus.current=role==="admin";setProvisionReceipt("");setCreatedStaff(undefined);setNewRole(role==="admin"?"choose":"teacher");closeEditor();
    }}><Icon name="plus"/>{locale==="ar"?"إضافة":"Hinzufügen"}</NativeButton>}
  </div>}
  {!selected&&!newRole&&<div className={css.directoryTabs} role="group" aria-label={t.heading}>
    <button type="button" aria-pressed={role==="teacher"} disabled={newRole!==null||busy} onClick={()=>chooseRole("teacher")}>{t.teachers}</button>
    <button type="button" aria-pressed={role==="admin"} disabled={newRole!==null||busy} onClick={()=>chooseRole("admin")}>{t.admins}</button>
  </div>}
  {newRole==="choose"&&canCreateAdmin&&<section className={css.card} aria-labelledby="staff-admin-choice">
    <div className={css.cardHeader}><h2 className={css.cardTitle} id="staff-admin-choice">{t.addAdmin}</h2></div>
    <NativeActionGroup className={css.actions}>
      <NativeButton id="staff-admin-new" className={css.primary} variant="primary" onClick={()=>setNewRole("admin")}>{locale==="ar"?"إنشاء حساب جديد":"Neues Konto erstellen"}</NativeButton>
      <NativeButton className={css.secondary} onClick={()=>setNewRole("existing")}>{locale==="ar"?"حساب موجود":"Bestehendes Konto"}</NativeButton>
      <NativeButton className={css.secondary} onClick={cancelProvision}>{t.cancel}</NativeButton>
    </NativeActionGroup>
  </section>}
  {grantingAdmin&&<ExistingAdminAccount key={JSON.stringify([actor.accountId,actor.sessionId,actor.persona])} locale={locale} cancel={cancelProvision} saved={()=>{
    receiptPending.current=true;setProvisionReceipt(locale==="ar"?"تم منح دور الإدارة":"Admin-Rolle gespeichert");setNewRole(null);setReload(value=>value+1);
  }}/>}
  {creatingStaff&&<DirectStaffForm key={newRole} locale={locale} role={newRole==="admin"?"admin":"teacher"} canCreateAdmin={canCreateAdmin}
    saved={receipt=>{receiptPending.current=true;setProvisionReceipt(locale==="ar"?"تم إنشاء الحساب":"Konto erstellt");setCreatedStaff({scope:receiptScope,receipt});setNewRole(null);profileDestination(receipt.staffId);setReload(value=>value+1);}}
    cancel={cancelProvision}/>}
  {provisionReceipt&&(!currentCreated||selected===currentCreated.staffId)&&<p id="staff-created-feedback" className={css.success} role="status" tabIndex={-1} data-staff-provision-receipt={currentCreated?.staffId}>{provisionReceipt}</p>}
  {!newRole&&<div className={css.directory}>
    {!selected&&<section className={css.directoryList}>
      <NativeSearchField locale={locale} label={t.search} placeholder={locale==="ar"?"بحث بالاسم":"Name suchen"} value={query} maxLength={120} disabled={busy||editing}
        onValueChange={value=>{setAction(undefined);setEditing(false);setQuery(value.slice(0,120));}}/>
      {viewStatus==="reading"&&(sameView&&hasConfirmed&&confirmed.current?.key===viewKey
        ?<AsyncSurface locale={locale} state={{kind:"refreshing",content:null,lastConfirmed:confirmed.current.at}}/>
        :<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"directory"}}/>)}
      {viewStatus==="error"&&(confirmed.current?.key===viewKey
        ?<AsyncSurface locale={locale} state={{kind:"stale",content:null,lastConfirmed:confirmed.current.at,retry:()=>setReload(n=>n+1)}}/>
        :<AsyncSurface locale={locale} state={{kind:"error",message:readError,retry:()=>setReload(n=>n+1)}}/>)}
      <ul className={css.list}>{visiblePeople.map(person=><li key={person.id}>
        <button type="button" className={css.person} id={"staff-row-"+person.id} disabled={busy||editing||viewStatus!=="ready"}
          onClick={()=>{rowOpener.current=person.id;profileDestination(person.id);setEditing(false);setAction(undefined);setFeedback("");setProblem("");setSafeLink(false);}}>
          <span className={css.personInfo}>
            <bdi className={css.personName}>{person.displayName}</bdi>
            <span className={css.personMeta}>{roles(person)} · {status(person)}</span>
          </span>
          <Icon name="chevron" density="dense"/>
        </button>
      </li>)}</ul>
      {viewStatus==="ready"&&hasConfirmed&&visiblePeople.length===0&&<AsyncSurface locale={locale} state={{kind:"empty",filtered:!!query.trim(),message:query.trim()?t.noResults:undefined}}/>}
      {sameView&&cursor&&<NativeButton type="button" className={css.secondary} busy={gettingMore} busyLabel={dictionary(locale).loading} disabled={viewStatus!=="ready"} onClick={()=>void loadMore()}>{t.more}</NativeButton>}
      {moreError&&sameView&&<p className={css.error} role="alert">{moreError}</p>}
    </section>}
    {selected&&<section className={css.card} data-staff-detail={selected}>
      <NativeButton onClick={event=>requestExit(()=>{closeEditor();setAction(undefined);setFeedback("");setProvisionReceipt("");setCreatedStaff(undefined);profileDestination(null,true);},event.currentTarget)}>{dictionary(locale).back}</NativeButton>
      {!chosen&&<AsyncSurface locale={locale} state={exactDetail?.error?exactDetail.error instanceof ApiResponseError&&[401,403,404].includes(exactDetail.error.status)?{kind:"forbidden"}:{kind:"error",message:err(locale,exactDetail.error),retry:()=>retryDetail(n=>n+1)}:{kind:"initialLoading",shape:"detail"}}/>}
      <div className={css.cardHeader}><h2 className={css.cardTitle} id="staff-details-heading" tabIndex={-1}>{t.details}</h2></div>
      {chosen&&currentCreated?.staffId===chosen.id&&(chosen.accountId!==currentCreated.accountId||chosen.role!==currentCreated.role||chosen.disabled)?<AsyncSurface locale={locale} state={{kind:"error",message:locale==="ar"?"تعذّر تأكيد الحساب الجديد.":"Das neue Konto konnte nicht bestätigt werden.",retry:()=>retryDetail(n=>n+1)}}/>:chosen&&<div className={css.stack}>
        <div className={css.actions}>
          <div className={css.personInfo}><strong className={css.detailName}><bdi>{chosen.displayName}</bdi></strong>
            <span className={css.smallLabel}>{roles(chosen)} · {status(chosen)}</span>
          </div></div>
        {editing?<form key={chosen.id} className={css.stack} aria-busy={busy} onSubmit={onSave} onChange={()=>{dirtyRef.current=true;setProblem("");setProblemField(undefined);}}>
          <label className={css.field}>{t.name}<input {...field("name")} name="name" className={css.input} defaultValue={chosen.displayName} required maxLength={200}/>{fieldProblem("name")}</label>
          <label className={css.field}>{t.email}<input {...field("email")} name="email" className={css.input} type="email" dir="ltr" defaultValue={chosen.workEmail??""}/>{fieldProblem("email")}</label>
          <label className={css.field}>{t.phone}<input {...field("phone")} name="phone" className={css.input} type="tel" dir="ltr" defaultValue={chosen.workPhone??""}/>{fieldProblem("phone")}</label>
          {problem&&!problemField&&<p className={css.error} id="staff-edit-error" tabIndex={-1} role="alert">{problem}</p>}
          <div className={css.actions}>
            <NativeButton type="submit" variant="primary" className={css.primary} disabled={viewStatus!=="ready"} busy={busy} busyLabel={dictionary(locale).pending}>{t.save}</NativeButton>
            <NativeButton disabled={busy} onClick={event=>requestExit(closeEditor,event.currentTarget)}>{t.cancel}</NativeButton>
          </div>
        </form>:<>
          {(chosen.workEmail||chosen.membership?.email)&&<p className={`${css.muted} ${css.workIdentifier}`}><bdi>{chosen.workEmail??chosen.membership?.email}</bdi></p>}
          {chosen.workPhone&&<p className={css.muted}><bdi>{chosen.workPhone}</bdi></p>}
          {viewStatus==="ready"&&chosen.assignmentToday?.state==="missing"&&!!chosen.accountId&&!chosen.disabled&&<div className={css.actions}><p>{locale==="ar"?"لا يوجد تكليف لهذا المدرس في":"Keine Zuordnung für diese Lehrkraft am"} <bdi>{chosen.assignmentToday.asOf}</bdi></p><Link className={css.smallButton} href={nextAssignmentHref??`/${locale}/school/more/assignments?advanced=1&staff=${encodeURIComponent(chosen.id)}`}>{locale==="ar"?"إكمال التكليف":"Zuordnung vervollständigen"}</Link></div>}
          <p className={css.muted}>{t.activeFrom}: <bdi>{chosen.activeFrom}</bdi></p>
          {chosen.activeUntil&&<p className={css.muted}>{t.activeUntil}: <bdi>{chosen.activeUntil}</bdi></p>}
          {chosen.assignmentToday&&chosen.currentAssignments?.length?<div className={css.staffAssignments}>
            <h3>{locale==="ar"?"الفصول والمواد":"Klassen und Fächer"} · <bdi>{chosen.assignmentToday.asOf}</bdi></h3>
            {chosen.currentAssignments.map(a=><Link className={css.person} key={a.id} href={`/${locale}/school/more/assignments?${new URLSearchParams({advanced:"1",staff:chosen.id,class:a.classId,year:a.yearId})}`}>
              <span className={css.personInfo}><strong>{a.classCode} · {locale==="ar"?a.classNameAr:a.classNameDe}</strong><small>{(locale==="ar"?a.subjectNameAr:a.subjectNameDe)??(locale==="ar"?"تكليف الفصل":"Klasseneinsatz")}{a.cover?(locale==="ar"?" · بديل":" · Vertretung"):""}</small></span><Icon name="chevron" density="dense"/>
            </Link>)}
          </div>:null}
          {canCreateAdmin&&chosen.accountId&&(chosen.membership?.wasAdmin||chosen.role==="admin"||chosen.membership?.personas.includes("admin"))&&<section aria-label={locale==="ar"?"صلاحيات الإدارة":"Admin-Berechtigungen"}>
            <h3>{locale==="ar"?"صلاحيات الإدارة":"Admin-Berechtigungen"}</h3>
            {!currentGrants?<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"directory"}}/>:currentGrants.error?<AsyncSurface locale={locale} state={currentGrants.error instanceof ApiResponseError&&[401,403,404].includes(currentGrants.error.status)?{kind:"forbidden"}:{kind:"error",message:err(locale,currentGrants.error),retry:()=>retryDetail(n=>n+1)}}/>:
             <ul className={css.grantList}>{currentGrants.value?.capabilities.map(grant=><li key={grant.key}><bdi>{grantLabels[grant.key]?.[locale==="ar"?0:1]??grant.key}</bdi><small><bdi>{grant.validFrom.slice(0,10)}{grant.validUntil?" – "+grant.validUntil.slice(0,10):""}</bdi></small></li>)}</ul>}
          </section>}
          {(chosen.membership?.status!=="deleted"&&(chosen.membership?.wasAdmin?canCreateAdmin:chosen.role==="teacher"||canCreateAdmin))&&<button type="button" id="staff-open-editor" className={css.secondary} disabled={busy||viewStatus!=="ready"} onClick={()=>{dirtyRef.current=false;setEditing(true);}}>{t.edit}</button>}
          {chosen.role==="teacher"&&chosen.assignmentToday?.state!=="missing"&&<Link className={css.smallButton} href={nextAssignmentHref??`/${locale}/school/more/assignments?advanced=1&staff=${encodeURIComponent(chosen.id)}`}>{t.classLink}</Link>}
          {chosen.membership?.canManage&&chosen.membership.status!=="deleted"&&<div className={css.actions}>
            {canCreateAdmin&&chosen.membership.status==="active"&&chosen.membership.wasAdmin&&(()=>{
              const next=chosen.membership.personas.includes("admin")?"adminOff":"adminOn";
              return <button type="button" className={css.secondary} disabled={busy||viewStatus!=="ready"} onClick={event=>setAction(next,event.currentTarget)}>{life[next]}</button>;
            })()}
            {chosen.membership.status==="active"&&<button type="button" className={css.secondary} disabled={busy||viewStatus!=="ready"} onClick={event=>setAction("deactivate",event.currentTarget)}>{life.deactivate}</button>}
            {chosen.membership.canReactivate&&<button type="button" className={css.secondary} disabled={busy||viewStatus!=="ready"} onClick={event=>setAction("reactivate",event.currentTarget)}>{life.reactivate}</button>}
            <button type="button" className={css.secondary} disabled={busy||viewStatus!=="ready"} onClick={event=>setAction("delete",event.currentTarget)}>{life.delete}</button>
          </div>}
          <NativeOverlay open={!!action} trigger={accountOpener} restoreFallback
            onDismiss={()=>{if(!operationActive.current)setAction(undefined)}} className={css.confirmation} aria-label={action?life[action]:undefined}>
            {action&&<>
              <h2>{life[action]} · <bdi>{chosen.displayName}</bdi></h2>
              {action==="delete"&&<p>{life.deleteDetail}</p>}
              {problem&&<p className={css.error} id="staff-lifecycle-error" tabIndex={-1} role="alert">{problem}</p>}
              {safeLink&&<Link className={css.smallButton} href={securityHref}>{life.security}</Link>}
              <NativeActionGroup>
                <NativeButton autoFocus disabled={busy} onClick={()=>setAction(undefined)}>{t.cancel}</NativeButton>
                <NativeButton type="button" variant={destructiveAction?"destructive":"primary"} busy={busy}
                  busyLabel={dictionary(locale).pending} disabled={viewStatus!=="ready"} onClick={()=>void changeAccount()}>{life.confirm}</NativeButton>
              </NativeActionGroup>
            </>}
          </NativeOverlay>
        </>}
      </div>}
      {feedback&&<p className={css.success} role="status">{feedback}</p>}
      {problem&&!problemField&&!editing&&!action&&<p className={css.error} id="staff-edit-error" tabIndex={-1} role="alert">{problem}</p>}
      {safeLink&&!action&&<Link className={css.smallButton} href={securityHref}>{life.security}</Link>}
    </section>}
  </div>}
  <NativeOverlay open={!!discard} trigger={discardOpener} restoreFallback shouldRestoreFocus={()=>!discardCommitted.current}
    onDismiss={()=>setDiscard(undefined)} className={css.confirmation} aria-label={discardLabel}>
    <h2>{discardLabel}</h2>
    <NativeActionGroup>
      <NativeButton autoFocus onClick={()=>setDiscard(undefined)}>{t.cancel}</NativeButton>
      <NativeButton variant="destructive" onClick={()=>{
        if(!discard)return;
        discardCommitted.current=true;dirtyRef.current=false;detachGuard.current?.();
        setDiscard(undefined);closeEditor();discard.commit();
      }}>{locale==="ar"?"تجاهل التغييرات":"Änderungen verwerfen"}</NativeButton>
    </NativeActionGroup>
  </NativeOverlay>
 </main>;
}
