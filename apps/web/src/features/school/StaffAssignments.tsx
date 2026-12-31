"use client";

import {ActiveTask} from "@/ui/ScreenMode";
import {Icon} from "@/ui/Icon";
import {NativeActionGroup,NativeButton,NativeChoiceRow,NativeSearchField} from "@/ui/NativeControls";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import {useRouter} from "next/navigation";
import {NativeOverlay} from "@/ui/NativeOverlays";
import { z } from "zod";
import {
  assignmentActions, assignmentInput, assignmentChangeInput, substituteInput, assignmentSchema, assignmentWithSubstitutesSchema, schoolClassSchema, staffAccountSchema,
  staffChangeInput, staffSchema, substituteSchema, teachingViewSchema, yearSchema,
  type Locale, type StaffProfile,
} from "@madrasty/contracts";
import { ApiResponseError, requestApi } from "@/api/client";
import { useAdminCommand } from "@/api/commands";
import { dictionary, localizedError } from "@/i18n";
import { AsyncSurface, type AsyncState } from "@/ui/AsyncSurface";
import styles from "./StaffWorkspace.module.css";
import {useAccountScope} from "@/ui/AccountScope";
import { DirectStaffForm } from "./DirectStaffForm";

const words = {
  ar: { title:"المعلمون والإدارة", profiles:"المعلمون والإدارة", assignments:"تكليفات الفصول", newProfile:"إضافة مدرس", newAssignment:"إضافة تكليف",
    choose:"اختر", name:"الاسم المهني", role:"الدور المهني", teacher:"مدرس", admin:"إدارة", principal:"مدير", deputy:"وكيل", office:"موظف مكتب",
    titleAr:"المسمى بالعربية", titleDe:"المسمى بالألمانية", email:"بريد العمل", phone:"هاتف العمل", account:"حساب المدرسة", noAccount:"بدون ربط",
    from:"بداية السريان", until:"تاريخ الانتهاء (غير مشمول)", save:"حفظ", class:"الفصل", year:"السنة الدراسية", kind:"نوع التكليف",
    primary:"مدرس", support:"مدرس", subject:"مدرس", course:"المادة", staff:"الموظف المكلّف", caps:"صلاحيات التكليف",
    replace:"استبدال المكلّف", end:"تعديل الانتهاء", revoke:"إلغاء التكليف", substitute:"تكليف بديل", substitutes:"البدلاء",
    active:"ساري", ended:"ملغى", overview:"تكليفاتي", search:"بحث باسم الموظف", more:"عرض المزيد",
  },
  de: { title:"Lehrkräfte und Verwaltung", profiles:"Lehrkräfte und Admins", assignments:"Klasseneinsätze", newProfile:"Lehrkraft hinzufügen", newAssignment:"Einsatz hinzufügen",
    choose:"Auswählen", name:"Dienstlicher Name", role:"Dienstliche Rolle", teacher:"Lehrkraft", admin:"Admin", principal:"Schulleitung", deputy:"Stellvertretung", office:"Schulbüro",
    titleAr:"Funktion auf Arabisch", titleDe:"Funktion auf Deutsch", email:"Dienstliche E-Mail", phone:"Diensttelefon", account:"Schulkonto", noAccount:"Ohne Verknüpfung",
    from:"Gültig ab", until:"Gültig bis (ausschließlich)", save:"Speichern", class:"Klasse", year:"Schuljahr", kind:"Aufgabe",
    primary:"Lehrkraft", support:"Lehrkraft", subject:"Lehrkraft", course:"Fach", staff:"Beauftragte Person", caps:"Berechtigungen",
    replace:"Person ablösen", end:"Ende ändern", revoke:"Einsatz widerrufen", substitute:"Vertretung beauftragen", substitutes:"Vertretungen",
    active:"Gültig", ended:"Widerrufen", overview:"Meine Einsätze", search:"Nach Namen suchen", more:"Weitere anzeigen",
  },
} as const;

const actionLabel={"attendance.read":["عرض الحضور","Anwesenheit ansehen"],"attendance.mark":["تسجيل الحضور","Anwesenheit erfassen"],"attendance.approve":["اعتماد الحضور","Anwesenheit bestätigen"],"academics.plan":["خطة الدروس","Unterricht planen"],"academics.log":["سجل الشرح","Unterricht dokumentieren"],"academics.grade":["تسجيل الدرجات","Noten erfassen"],"academics.publish":["نشر النتائج","Ergebnisse veröffentlichen"],"comms.class":["مراسلات الفصل","Klassenkommunikation"]} as const;
const staffList=staffSchema.array(), accountList=staffAccountSchema.array();
const classes=schoolClassSchema.array(), years=yearSchema.array(), assignmentList=assignmentWithSubstitutesSchema.array();
const teaching=teachingViewSchema.array();
const updated=z.object({ assignment:assignmentSchema, replacement:assignmentSchema.nullable() });
type StaffAccounts=z.infer<typeof accountList>;
type Assignment=z.infer<typeof assignmentWithSubstitutesSchema>;
type Capability=z.infer<typeof assignmentSchema>["capabilities"][number];

function report(locale:Locale,error:unknown) {
  return error instanceof ApiResponseError ? localizedError(locale,error.messageKey) : dictionary(locale)["error.unavailable"];
}
const area = "/school";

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
function ScopedStaffAssignments({locale,initialYear,initialClass,initialStaff,canCreateAdmin=false}:AdvancedStaffProps){
  const text=words[locale],router=useRouter();
  const [mode,setMode]=useState<"profiles"|"assignments">(initialClass||initialStaff?"assignments":"profiles");
  const [search,setSearch]=useState(""),[query,setQuery]=useState("");
  const [profileDirectory,setProfileDirectory]=useState<AdvancedRead<StaffProfile>&{cursor?:string}>();
  const [profileAttempt,reloadProfiles]=useState(0),[profileAccountsAttempt,reloadProfileAccounts]=useState(0);
  const [profileSelection,setProfileSelection]=useState<string>(),[profileDetailAttempt,reloadProfileDetail]=useState(0);
  const [profileDetail,setProfileDetail]=useState<AdvancedRead<StaffProfile>>();
  const [profilePagePending,setProfilePagePending]=useState(false),[profilePageError,setProfilePageError]=useState("");
  const [profileReceipt,setProfileReceipt]=useState(0);
  const profilePage=useRef<AbortController|null>(null),profileOpener=useRef<HTMLButtonElement>(null);
  const [newRole,setNewRole]=useState<"teacher"|"admin"|null>(null);
  const creatingProfile=newRole==="teacher"||(newRole==="admin"&&canCreateAdmin);
  const [yearId,setYearId]=useState(initialYear??"");
  const [classId,setClassId]=useState(initialClass??"");
  const [editorId,setEditorId]=useState<string>();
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
    if(creatingProfile)return; // DirectStaffForm owns its own existing navigation and discard guard.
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
  },[creatingProfile,router]);
  const [yearAttempt,retryYears]=useState(0),[classAttempt,retryClasses]=useState(0);
  const [teacherAttempt,retryTeachers]=useState(0),[assignmentAttempt,retryAssignments]=useState(0);
  const [scopeEpoch,advanceScope]=useState(0),[yearEpoch,advanceYear]=useState(0);
  const yearKey=JSON.stringify([mode,yearAttempt]);
  const classKey=JSON.stringify([mode,yearId,yearEpoch,classAttempt]);
  const teacherKey=JSON.stringify([mode,classId,scopeEpoch,teacherAttempt]);
  const [preferredRead,setPreferredRead]=useState<AdvancedRead<StaffProfile>>();
  const preferredKey=JSON.stringify([mode,initialStaff,scopeEpoch,teacherAttempt]);
  useEffect(()=>{
    if(mode!=="assignments"||!initialStaff)return;
    const ctrl=new AbortController();
    requestApi(`${area}/staff/${initialStaff}`,staffSchema,{signal:ctrl.signal}).then(({data})=>{
      if(ctrl.signal.aborted)return;
      setPreferredRead(data.id===initialStaff&&data.role==="teacher"&&!!data.accountId&&!data.disabled?{kind:"ready",key:preferredKey,data:[data]}:{kind:"forbidden",key:preferredKey});
    }).catch(error=>{
      if(ctrl.signal.aborted)return;
      setPreferredRead(error instanceof ApiResponseError&&[401,403,404].includes(error.status)?{kind:"forbidden",key:preferredKey}:{kind:"error",key:preferredKey,message:report(locale,error)});
    });
    return()=>ctrl.abort();
  },[mode,initialStaff,preferredKey,locale]);
  const preferredView=preferredRead?.key===preferredKey?preferredRead:undefined;
  const preferredStaff=preferredView?.kind==="ready"?preferredView.data[0]:undefined;
  const preferredState=initialStaff?advanceReadState(preferredView,()=>retryTeachers(n=>n+1)):undefined;

  const assignmentKey=JSON.stringify([mode,classId,scopeEpoch,assignmentAttempt]);
  const yearsRead=useAdvancedRead(mode==="assignments"?`${area}/years`:undefined,years,yearKey,locale);
  const classRead=useAdvancedRead(mode==="assignments"&&yearId?`${area}/classes?yearId=${encodeURIComponent(yearId)}&limit=100`:undefined,classes,classKey,locale);
  const teacherRead=useAdvancedRead(mode==="assignments"&&classId?`${area}/staff?query=&limit=100`:undefined,staffList,teacherKey,locale);
  const [assignmentRead,setAssignmentRead]=useState<AdvancedRead<Assignment>>();
  const viewYears=yearsRead?.key===yearKey?yearsRead:undefined;
  const viewClasses=classRead?.key===classKey?classRead:undefined;
  const viewTeachers=teacherRead?.key===teacherKey?teacherRead:undefined;
  const viewAssignments=assignmentRead?.key===assignmentKey?assignmentRead:undefined;
  const availableYears=viewYears?.kind==="ready"?viewYears.data:[];
  const availableClasses=viewClasses?.kind==="ready"?viewClasses.data:[];
  const eligibleTeachers=viewTeachers?.kind==="ready"?[...new Map([...viewTeachers.data.filter(item=>item.role==="teacher"&&item.accountId&&!item.disabled),...(preferredStaff?[preferredStaff]:[])].map(item=>[item.id,item])).values()]:[];
  const visibleAssignments=viewAssignments?.kind==="ready"?viewAssignments.data:[];
  const yearsState=advanceReadState(viewYears,()=>retryYears(n=>n+1));
  const classState=advanceReadState(viewClasses,()=>retryClasses(n=>n+1));
  const teacherState=advanceReadState(viewTeachers,()=>retryTeachers(n=>n+1));
  const assignmentState=advanceReadState(viewAssignments,()=>retryAssignments(n=>n+1));

  const profileListKey=JSON.stringify([mode,scopeEpoch,query,profileAttempt]);
  const profileAccountsKey=JSON.stringify([mode,scopeEpoch,profileAccountsAttempt]);
  const profileDetailKey=JSON.stringify([mode,scopeEpoch,profileSelection,profileDetailAttempt]);
  const accountRead=useAdvancedRead(mode==="profiles"?`${area}/staff/accounts`:undefined,accountList,profileAccountsKey,locale);
  const accountView=accountRead?.key===profileAccountsKey?accountRead:undefined;
  const profileView=profileDirectory?.key===profileListKey?profileDirectory:undefined;
  const profilesDenied=profileView?.kind==="forbidden";
  const profileRecord=profileDetail?.key===profileDetailKey?profileDetail:undefined;
  const profileRecordState=advanceReadState(profileRecord,()=>reloadProfileDetail(n=>n+1));
  const accountViewState=advanceReadState(accountView,()=>reloadProfileAccounts(n=>n+1));

  useLayoutEffect(()=>{
    if(creatingProfile)document.getElementById("staff-provision-title")?.focus({preventScroll:true});
  },[creatingProfile,newRole]);
  useLayoutEffect(()=>{
    if(profileReceipt>0)document.getElementById("profile-receipt")?.focus({preventScroll:true});
  },[profileReceipt]);
  useEffect(()=>{
    if(mode!=="profiles")return;
    const abort=new AbortController();
    setProfilePagePending(false);setProfilePageError("");
    requestApi(`${area}/staff?query=${encodeURIComponent(query)}&limit=100`,staffList,{signal:abort.signal})
      .then(({data,meta})=>{
        if(abort.signal.aborted)return;
        setProfileDirectory({key:profileListKey,kind:"ready",data,cursor:meta?.nextCursor});
      }).catch(error=>{
        if(abort.signal.aborted)return;
        if(error instanceof ApiResponseError&&[401,403,404].includes(error.status)){
          clearDraft();setProfileSelection(undefined);setNewRole(null);setProfileReceipt(0);setProfileDirectory({key:profileListKey,kind:"forbidden"});
        }else if(!navigator.onLine)setProfileDirectory({key:profileListKey,kind:"offline",message:dictionary(locale).offline});
        else setProfileDirectory({key:profileListKey,kind:"error",message:report(locale,error)});
      });
    return()=>{abort.abort();profilePage.current?.abort();profilePage.current=null;};
  },[mode,query,profileListKey,locale]);

  useEffect(()=>{
    if(mode!=="profiles"||!profileSelection||creatingProfile)return;
    const abort=new AbortController();
    requestApi(`${area}/staff/${profileSelection}`,staffSchema,{signal:abort.signal}).then(({data})=>{
      if(abort.signal.aborted)return;
      if(data.id===profileSelection)setProfileDetail({kind:"ready",key:profileDetailKey,data:[data]});
      else setProfileDetail({kind:"forbidden",key:profileDetailKey});
    }).catch(error=>{
      if(abort.signal.aborted)return;
      if(error instanceof ApiResponseError&&[401,403,404].includes(error.status))setProfileDetail({key:profileDetailKey,kind:"forbidden"});
      else if(!navigator.onLine)setProfileDetail({key:profileDetailKey,kind:"offline",message:dictionary(locale).offline});
      else setProfileDetail({key:profileDetailKey,kind:"error",message:report(locale,error)});
    });
    return()=>abort.abort();
  },[mode,profileSelection,profileDetailKey,creatingProfile,locale]);

  async function loadProfilePage(){
    if(profileView?.kind!=="ready"||!profileView.cursor||profilePage.current||taskPending.current)return;
    const abort=new AbortController();profilePage.current=abort;setProfilePagePending(true);setProfilePageError("");
    try{
      const response=await requestApi(`${area}/staff?${new URLSearchParams({query,cursor:profileView.cursor,limit:"100"})}`,staffList,{signal:abort.signal});
      if(abort.signal.aborted||profilePage.current!==abort)return;
      setProfileDirectory(current=>current?.kind==="ready"&&current.key===profileListKey?{...current,
        data:[...current.data,...response.data.filter(next=>!current.data.some(person=>person.id===next.id))],cursor:response.meta?.nextCursor}:current);
    }catch(error){
      if(abort.signal.aborted||profilePage.current!==abort)return;
      if(error instanceof ApiResponseError&&[401,403,404].includes(error.status)){
        clearDraft();setProfileSelection(undefined);setProfileDirectory({key:profileListKey,kind:"forbidden"});
      }else setProfilePageError(report(locale,error));
    }finally{
      if(profilePage.current===abort){profilePage.current=null;setProfilePagePending(false);}
    }
  }

  useEffect(()=>{
    if(mode!=="assignments"||!classId)return;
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
  },[mode,classId,assignmentKey,locale]);

  function refreshAssignment(){
    clearDraft();setEditorId(undefined);retryAssignments(n=>n+1);
  }
  function assignmentSaved(){
    refreshAssignment();setReceiptVersion(n=>n+1);
  }
  const task:AssignmentTask={pending:assignmentPending,dirty:markDraft,run:runAssignment,exit:requestTaskExit,refresh:refreshAssignment};
  function resetScope(){
    clearDraft();setEditorId(undefined);setReceiptVersion(0);advanceScope(n=>n+1);
  }

  function clearProfile(){
    clearDraft();setProfileSelection(undefined);setNewRole(null);
    requestAnimationFrame(()=>profileOpener.current?.focus());
  }
  function changeProfileMode(option:"profiles"|"assignments"){
    resetScope();advanceYear(n=>n+1);setProfileSelection(undefined);setProfileReceipt(0);setMode(option);
  }
  const profileListState=advanceReadState(profileView,()=>reloadProfiles(n=>n+1));
  const profileEditLabel=locale==="ar"?"تعديل بيانات الموظف":"Mitarbeiterprofil bearbeiten";
  const content=<div className={styles.stack}>
    {(editorId||assignmentDirty||assignmentPending||profileSelection||creatingProfile)&&<ActiveTask/>}
    <NativeActionGroup className={styles.actions}>
      {(["profiles","assignments"] as const).map(option=><NativeButton key={option} className={styles.secondary} aria-pressed={mode===option} disabled={assignmentPending||creatingProfile}
        onClick={event=>{if(option!==mode)requestTaskExit(event.currentTarget,()=>changeProfileMode(option));}}>
        {text[option]}{mode===option&&<Icon name="check" density="dense"/>}
      </NativeButton>)}
    </NativeActionGroup>
    {mode==="profiles"?<div className={styles.root}>
      {profileReceipt>0&&<p id="profile-receipt" className={styles.success} role="status" tabIndex={-1}>{dictionary(locale).saved}</p>}
      <div className={styles.grid}>
      <section className={styles.card} inert={creatingProfile||undefined}>
        <div className={styles.cardHeader}><h2 className={styles.cardTitle}>{text.profiles}</h2></div>
        {!profilesDenied&&<form className={styles.stack} onSubmit={event=>{
          event.preventDefault();
          requestTaskExit(document.activeElement instanceof HTMLElement?document.activeElement:null,()=>{
            setProfileSelection(undefined);setProfileReceipt(0);setQuery(search.trim());reloadProfiles(n=>n+1);
          });
        }}>
          <NativeSearchField locale={locale} label={text.search} value={search} onValueChange={setSearch} disabled={assignmentPending||profilePagePending} maxLength={120}/>
          <NativeActionGroup><NativeButton type="submit" className={styles.secondary} disabled={assignmentPending||profilePagePending}>{locale==="ar"?"بحث":"Suchen"}</NativeButton></NativeActionGroup>
        </form>}
        {profileListState&&<AsyncSurface locale={locale} state={profileListState}/>}
        {profileView?.kind==="ready"&&<>
          {profileView.data.length===0&&<AsyncSurface locale={locale} state={{kind:"empty",filtered:!!query}}/>}
          <ul className={styles.list}>{profileView.data.map(person=><li key={person.id}>
            <button type="button" className={styles.person} aria-pressed={profileSelection===person.id} disabled={assignmentPending}
              onClick={event=>{
                const opener=event.currentTarget;
                if(profileSelection===person.id)return;
                requestTaskExit(opener,()=>{profileOpener.current=opener;setProfileReceipt(0);reloadProfileDetail(n=>n+1);setProfileSelection(person.id);});
              }}>
              <span className={styles.personInfo}><bdi className={styles.personName}>{person.displayName}</bdi></span>
              <span className={styles.role}>{text[person.role]}{profileSelection===person.id&&<Icon name="check" density="dense"/>}</span>
            </button>
          </li>)}</ul>
          {profilePageError&&<p className={styles.error} role="alert">{profilePageError}</p>}
          {profileView.cursor&&<NativeButton className={styles.secondary} busy={profilePagePending} busyLabel={dictionary(locale).loading} disabled={assignmentPending} onClick={()=>void loadProfilePage()}>
            {profilePageError?dictionary(locale).retry:text.more}</NativeButton>}
        </>}
        {!profilesDenied&&<NativeActionGroup className={styles.actions}>
          <NativeButton className={styles.primary} variant="primary" disabled={assignmentPending}
            onClick={event=>{const opener=event.currentTarget;requestTaskExit(opener,()=>{
              profileOpener.current=opener;setProfileSelection(undefined);setProfileReceipt(0);setNewRole("teacher");
            });}}>{text.newProfile}</NativeButton>
          {canCreateAdmin&&<NativeButton className={styles.secondary} disabled={assignmentPending}
            onClick={event=>{const opener=event.currentTarget;requestTaskExit(opener,()=>{
              profileOpener.current=opener;setProfileSelection(undefined);setProfileReceipt(0);setNewRole("admin");
            });}}>{locale==="ar"?"إضافة مسؤول إداري":"Admin hinzufügen"}</NativeButton>}
        </NativeActionGroup>}
      </section>
      {creatingProfile&&<DirectStaffForm key={newRole} locale={locale} role={newRole==="admin"?"admin":"teacher"} canCreateAdmin={canCreateAdmin}
        saved={receipt=>{clearDraft();setNewRole(null);setProfileSelection(receipt.staffId);setProfileReceipt(n=>n+1);reloadProfiles(n=>n+1);}} cancel={clearProfile}/>}
      {profileSelection&&!creatingProfile&&!profilesDenied&&profileRecordState&&<section className={styles.card}>
        <AsyncSurface locale={locale} state={profileRecordState}/>
        <NativeButton className={styles.secondary} onClick={clearProfile}>{dictionary(locale).close}</NativeButton>
      </section>}
      {profileSelection&&!creatingProfile&&!profilesDenied&&profileRecord?.kind==="ready"&&profileRecord.data.map(item=>
        <ProfileForm key={`${item.id}:${item.revision}`} locale={locale} item={item} title={profileEditLabel} task={task}
          accounts={accountView?.kind==="ready"?accountView.data:undefined} accountState={accountViewState}
          close={clearProfile} refresh={()=>{clearDraft();reloadProfileDetail(n=>n+1);}}
          saved={updated=>{clearDraft();setProfileDetail({key:profileDetailKey,kind:"ready",data:[updated]});setProfileReceipt(n=>n+1);reloadProfiles(n=>n+1);}}/>)}
      </div>
    </div>:<>
      <section className={styles.card}>
        <div className={styles.cardHeader}><h2 className={styles.cardTitle}>{text.assignments}</h2></div>
        <div className={styles.provisionFields}>
        <div className={styles.twoCols}>
          <label className={styles.field}>{text.year}<select className={styles.select} value={yearId}
            onChange={event=>{const next=event.target.value;requestTaskExit(event.currentTarget,()=>{resetScope();advanceYear(n=>n+1);setYearId(next);setClassId("");});}} disabled={assignmentPending||!availableYears.length}>
            <option value="">{text.choose}</option>{availableYears.map(item=><option key={item.id} value={item.id}>{item.startsOn} – {item.endsExclusive}</option>)}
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
      {classId&&<div className={styles.stack}>
        {receiptVersion>0&&<p id="assignment-receipt" className={styles.success} role="status" tabIndex={-1}>{dictionary(locale).saved}</p>}
        {assignmentState&&<AsyncSurface locale={locale} state={assignmentState}/>}
        {viewAssignments?.kind==="ready"&&visibleAssignments.length===0&&<AsyncSurface locale={locale} state={{kind:"empty"}}/>}
        {viewAssignments?.kind==="ready"&&teacherState&&<AsyncSurface locale={locale} state={teacherState}/>}
        {viewAssignments?.kind==="ready"&&viewTeachers?.kind==="ready"&&(!initialStaff||preferredStaff)&&
          <AssignmentForm key={`${classId}:${createVersion}`} classId={classId} locale={locale} hasLeader={visibleAssignments.some(a=>a.kind==="primary"&&!a.revoked&&a.untilExclusive>new Date().toISOString().slice(0,10))}
            people={eligibleTeachers} preferredStaffId={preferredStaff?.id} blocked={!!editorId} task={task} saved={assignmentSaved}
            reset={()=>{clearDraft();resetCreate(n=>n+1);requestAnimationFrame(()=>document.getElementById("assignment-create-title")?.focus());}} />}
        {visibleAssignments.map(item=><AssignmentCard key={item.id} item={item} locale={locale}
          people={eligibleTeachers} active={editorId===item.id} setActive={value=>{if(value&&editorId!==item.id)resetCreate(n=>n+1);setEditorId(value?item.id:undefined);}}
          task={task} saved={assignmentSaved} clearDraft={clearDraft} />)}
      </div>}
    </>}
  </div>;
  return <><h1>{text.title}</h1><AsyncSurface locale={locale} state={mode==="assignments"?{kind:"ready",content}:{kind:"ready",content}} />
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

function ProfileForm({locale,accounts,accountState,item,title,task,saved,close,refresh}:{
  locale:Locale;accounts?:StaffAccounts;accountState?:AsyncState;item:StaffProfile;title:string;task:AssignmentTask;
  saved:(item:StaffProfile)=>void;close:()=>void;refresh:()=>void;
}){
  const text=words[locale],command=useAdminCommand(),feedback=useAssignmentFeedback();
  const heading=useRef<HTMLHeadingElement>(null);
  const [saving,setSaving]=useState(false);
  useLayoutEffect(()=>{heading.current?.focus({preventScroll:true});},[]);
  const id=(field:TaskField)=>`profile-${item.id}-${field}-error`;
  const field=(name:TaskField)=>issueProps(feedback,name,id(name));
  const notice=(name:TaskField)=><FieldNotice feedback={feedback} field={name} id={id(name)}/>;
  const mayChooseAccount=!item.accountId&&accounts!==undefined;
  const profileTask={...task,refresh};
  return <section className={styles.card}>
    <div className={styles.cardHeader}><h2 ref={heading} tabIndex={-1} className={styles.cardTitle}>{title}</h2></div>
    <ActiveTask/>
    <form className={styles.provisionForm} ref={feedback.form} aria-busy={saving}
      onChange={event=>{task.dirty(feedback.changed(event.currentTarget));if(!feedback.problem?.refresh)feedback.setProblem(undefined);}}
      onSubmit={event=>{
        event.preventDefault();
        if(task.pending||feedback.problem?.refresh)return;
        const form=new FormData(event.currentTarget);
        const body={
          displayName:form.get("name"),role:item.role,titleAr:form.get("titleAr"),titleDe:form.get("titleDe"),
          workEmail:form.get("email")||null,workPhone:form.get("phone")||null,activeFrom:form.get("from"),activeUntil:form.get("until")||null,
          accountId:item.accountId??(form.get("account")||null),revision:item.revision,
        };
        const parsed=staffChangeInput.safeParse(body);
        if(!parsed.success){feedback.setProblem({message:dictionary(locale)["error.validation"],field:issueField(parsed.error.issues[0]?.path??[])});return;}
        if(!item.accountId&&parsed.data.accountId&&!accounts?.some(entry=>entry.accountId===parsed.data.accountId)){
          feedback.setProblem({message:dictionary(locale)["error.validation"],field:"account"});return;
        }
        void task.run(async()=>{
          setSaving(true);feedback.setProblem(undefined);
          try{saved(await command(`${area}/staff/${item.id}`,"PATCH",body,staffSchema));}
          catch(error){feedback.setProblem(taskProblem(locale,error));}
          finally{setSaving(false);}
        });
      }}>
      <fieldset className={styles.provisionFields} disabled={task.pending}>
        <label className={styles.field}>{text.name}<input className={styles.input} name="name" required maxLength={200} defaultValue={item.displayName} {...field("name")}/>{notice("name")}</label>
        <p className={styles.muted}>{text.role}: <strong>{text[item.role]}</strong></p>
        <label className={styles.field}>{text.titleAr}<input className={styles.input} name="titleAr" dir="rtl" lang="ar" required maxLength={120} defaultValue={item.titleAr} {...field("titleAr")}/>{notice("titleAr")}</label>
        <label className={styles.field}>{text.titleDe}<input className={styles.input} name="titleDe" dir="ltr" lang="de" required maxLength={120} defaultValue={item.titleDe} {...field("titleDe")}/>{notice("titleDe")}</label>
        <div className={styles.twoCols}>
          <label className={styles.field}>{text.email}<input className={styles.input} name="email" type="email" dir="ltr" maxLength={254} defaultValue={item.workEmail??""} {...field("email")}/>{notice("email")}</label>
          <label className={styles.field}>{text.phone}<input className={styles.input} name="phone" type="tel" dir="ltr" defaultValue={item.workPhone??""} maxLength={48} {...field("phone")}/>{notice("phone")}</label>
        </div>
        {mayChooseAccount?<label className={styles.field}>{text.account}<select className={styles.select} name="account" {...field("account")}>
          <option value="">{text.noAccount}</option>{accounts.map(entry=><option key={entry.accountId} value={entry.accountId}>
            {entry.displayName} · {entry.roles.map(role=>dictionary(locale)[role]).join(" / ")}
          </option>)}
        </select>{notice("account")}</label>:<input name="account" type="hidden" value=""/>}
        {item.accountId&&<p className={styles.muted}>{text.account}: {accounts?.find(entry=>entry.accountId===item.accountId)?.displayName
          ?<bdi>{accounts.find(entry=>entry.accountId===item.accountId)?.displayName}</bdi>
          :locale==="ar"?"مرتبط بالفعل":"Bereits verknüpft"}</p>}
        {!item.accountId&&accountState&&<AsyncSurface locale={locale} state={accountState}/>}
        <div className={styles.twoCols}>
          <label className={styles.field}>{text.from}<input className={styles.input} name="from" type="date" dir="ltr" required defaultValue={item.activeFrom} {...field("from")}/>{notice("from")}</label>
          <label className={styles.field}>{text.until}<input className={styles.input} name="until" type="date" dir="ltr" defaultValue={item.activeUntil??""} {...field("until")}/>{notice("until")}</label>
        </div>
        <AssignmentIssue feedback={feedback} locale={locale} task={profileTask} reloadLabel={locale==="ar"?"إعادة تحميل البيانات":"Profil neu laden"}/>
        <NativeActionGroup className={styles.actions}>
          <NativeButton type="submit" className={styles.primary} variant="primary" disabled={!!feedback.problem?.refresh} busy={saving} busyLabel={dictionary(locale).pending}>{text.save}</NativeButton>
          <NativeButton className={styles.secondary} onClick={event=>task.exit(event.currentTarget,close)}>{dictionary(locale).close}</NativeButton>
        </NativeActionGroup>
      </fieldset>
    </form>
  </section>;
}

type TaskField="staffId"|"from"|"until"|"capability"|"name"|"titleAr"|"titleDe"|"email"|"phone"|"account";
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
  return owner==="staffId"||owner==="from"?owner:undefined;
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
    <NativeChoiceRow key={cap} className="access-check" name="capability" value={cap} {...issueProps(feedback,"capability",id)}>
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
function AssignmentDate({locale,field,feedback,id,defaultValue}:{
  locale:Locale;field:"from"|"until";feedback:AssignmentFeedback;id:string;defaultValue?:string;
}){
  return <label className={styles.field}>{words[locale][field]}
    <input className={styles.input} name={field} type="date" dir="ltr" required defaultValue={defaultValue} {...issueProps(feedback,field,id)}/>
    <FieldNotice feedback={feedback} field={field} id={id}/>
  </label>;
}

function AssignmentForm({classId,locale,people,saved,hasLeader,task,blocked,reset,preferredStaffId}:{
  classId:string;locale:Locale;people:StaffProfile[];saved:()=>void;hasLeader:boolean;task:AssignmentTask;blocked:boolean;reset:()=>void;preferredStaffId?:string;
}) {
  const text=words[locale],command=useAdminCommand(),feedback=useAssignmentFeedback(blocked?"blocked":"ready");
  const [saving,setSaving]=useState(false);
  return <form className={`${styles.card} ${styles.provisionForm}`} ref={feedback.form} aria-busy={saving}
    onChange={event=>{task.dirty(feedback.changed(event.currentTarget));if(!feedback.problem?.refresh)feedback.setProblem(undefined);}}
    onSubmit={(event)=>{
      event.preventDefault();
      if(blocked||task.pending||!people.length||feedback.problem?.refresh)return;
      const data=new FormData(event.currentTarget);
      const body={
        kind:hasLeader?"support":"primary",staffId:data.get("staffId"),subjectId:null,
        from:data.get("from"),untilExclusive:data.get("until"),capabilities:hasLeader?assignmentActions.filter(a=>a!=="attendance.mark"&&a!=="attendance.approve"):[...assignmentActions],
      };
      const parsed=assignmentInput.safeParse(body);
      if(!parsed.success){feedback.setProblem({message:dictionary(locale)["error.validation"],field:issueField(parsed.error.issues[0]?.path??[])});return;}
      if(!people.some(person=>person.id===parsed.data.staffId)){feedback.setProblem({message:dictionary(locale)["error.validation"],field:"staffId"});return;}
      void task.run(async()=>{
        setSaving(true);feedback.setProblem(undefined);
        try{await command(`${area}/classes/${classId}/assignments`,"POST",body,assignmentSchema);saved();}
        catch(error){feedback.setProblem(taskProblem(locale,error));}
        finally{setSaving(false);}
      });
    }}>
    <div className={styles.cardHeader}><h3 className={styles.cardTitle} id="assignment-create-title" tabIndex={-1}>{text.newAssignment}</h3></div>
    {!people.length&&<p className={styles.muted} role="status">{locale==="ar"?"لا يوجد مدرس متاح للتكليف.":"Keine Lehrkraft für diesen Einsatz verfügbar."}</p>}
    <fieldset className={styles.provisionFields} disabled={blocked||task.pending||!people.length}>
      <StaffSelect locale={locale} people={people} feedback={feedback} id="assignment-new-staff-error" defaultStaffId={preferredStaffId}/>
      <div className={styles.twoCols}>
        <AssignmentDate locale={locale} field="from" feedback={feedback} id="assignment-new-from-error"/>
        <AssignmentDate locale={locale} field="until" feedback={feedback} id="assignment-new-until-error"/>
      </div>
      <AssignmentIssue feedback={feedback} locale={locale} task={task}/>
      <NativeActionGroup className={styles.actions}>
        <NativeButton type="submit" className={styles.primary} variant="primary" disabled={!!feedback.problem?.refresh} busy={saving} busyLabel={dictionary(locale).pending}>{text.save}</NativeButton>
        <NativeButton className={styles.secondary} onClick={event=>task.exit(event.currentTarget,reset)}>{dictionary(locale).close}</NativeButton>
      </NativeActionGroup>
    </fieldset>
  </form>;
}

function AssignmentCard({item,locale,people,saved,task,active,setActive,clearDraft}:{
  item:Assignment;locale:Locale;people:StaffProfile[];saved:()=>void;task:AssignmentTask;active:boolean;setActive:(value:boolean)=>void;clearDraft:()=>void;
}) {
  const [mode,setMode]=useState<"replace"|"end"|"revoke"|"substitute">();
  const text=words[locale],command=useAdminCommand(),feedback=useAssignmentFeedback(active?mode:undefined);
  const [saving,setSaving]=useState(false);
  const actionOpener=useRef<HTMLButtonElement>(null),editorHeading=useRef<HTMLHeadingElement>(null);
  useLayoutEffect(()=>{if(active&&mode)editorHeading.current?.focus({preventScroll:true});},[active,mode]);
  const alternatives=people.filter(person=>person.id!==item.staffId);
  const needsStaff=mode==="replace"||mode==="substitute";
  const submit=(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(!active||!mode||item.revoked||task.pending||feedback.problem?.refresh)return;
    const data=new FormData(event.currentTarget);
    const capabilities=data.getAll("capability");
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
  const lifecycleForm=!item.revoked&&active&&mode?<form className={styles.provisionForm} key={mode} ref={feedback.form} aria-busy={saving}
      onChange={event=>{task.dirty(feedback.changed(event.currentTarget));if(!feedback.problem?.refresh)feedback.setProblem(undefined);}}
      onSubmit={submit}>
      <h4 className={styles.cardTitle} ref={mode==="revoke"?undefined:editorHeading} tabIndex={-1}>{text[mode]}</h4>
      <fieldset className={styles.provisionFields} disabled={task.pending}>
        {needsStaff&&<><StaffSelect locale={locale} people={alternatives} feedback={feedback} id={`assignment-${item.id}-staff-error`}/>
          <AssignmentDate locale={locale} field="from" feedback={feedback} id={`assignment-${item.id}-from-error`}/>
          <Capabilities locale={locale} feedback={feedback} id={`assignment-${item.id}-grant-error`} options={mode==="substitute"?item.capabilities:item.kind==="subject"
            ?assignmentActions.filter(cap=>!["attendance.mark","attendance.approve"].includes(cap)):assignmentActions}/></>}
        {mode!=="revoke"&&<AssignmentDate locale={locale} field="until" feedback={feedback} id={`assignment-${item.id}-until-error`} defaultValue={item.untilExclusive}/>}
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
  return <section className={styles.card} aria-labelledby={`assignment-${item.id}-title`}>
    <div className={styles.assignmentRow}>
      <div className={styles.assignmentIdentity}>
        <h3 className={styles.cardTitle} id={`assignment-${item.id}-title`}><bdi>{item.staffName}</bdi> · {item.kind!=="subject"?text.primary:(locale==="ar"?item.subjectNameAr:item.subjectNameDe)}</h3>
        <p className={styles.muted}><bdi>{item.from} – {item.untilExclusive}</bdi> · {item.revoked?text.ended:text.active}</p>
        <p className={styles.workIdentifier}>{item.capabilities.map(cap=>actionLabel[cap][locale==="ar"?0:1]).join(" · ")}</p>
      </div>
    </div>
    {item.substitutes.length>0&&<div className={styles.details}><h4>{text.substitutes}</h4><ul>{item.substitutes.map(entry=><li key={entry.id}>
      <bdi>{entry.staffName}</bdi> · <bdi>{entry.from} – {entry.untilExclusive}</bdi>{entry.revoked&&<> · {text.ended}</>}
    </li>)}</ul></div>}
    {!item.revoked&&<NativeActionGroup className={styles.actions}>{(["replace","end","revoke","substitute"] as const).map(option=>
      <NativeButton className={styles.secondary} key={option} disabled={task.pending||((option==="replace"||option==="substitute")&&!alternatives.length)}
        aria-pressed={active&&mode===option} onClick={event=>{
          const opener=event.currentTarget;if(active&&mode===option)return;
          task.exit(opener,()=>{actionOpener.current=opener;feedback.setProblem(undefined);clearDraft();setMode(option);setActive(true);});
        }}>{text[option]}{active&&mode===option&&<Icon name="check" density="dense"/>}</NativeButton>)}</NativeActionGroup>}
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
