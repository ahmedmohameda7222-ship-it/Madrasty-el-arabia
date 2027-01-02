"use client";
import { studentDetailFields,studentMetadataFormText,studentMetadataFormValue,studentMetadataMultiline } from "./StudentMetadataFields";

import {ActiveTask} from "@/ui/ScreenMode";
import {NativeActionGroup,NativeAvatar,NativeButton,NativeChoiceRow,NativeSearchField} from "@/ui/NativeControls";
import Link from "next/link";
import { useRouter,useSearchParams } from "next/navigation";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type MouseEvent, type RefObject } from "react";
import { z } from "zod";
import {
  childLinkSchema, childSummarySchema, createGuardianInput, createStudentInput, guardianDetailSchema,
  guardianSchema, studentSchema, studentDetailSchema, familyOverviewSchema, schoolClassSchema, updateGuardianInput, updateStudentInput,
  type ChildLink, type Guardian, type Locale, type Student,
} from "@madrasty/contracts";
import { ApiResponseError, requestApi, requestScopedRead } from "@/api/client";
import { useAccountScope, useGuardianSelection } from "@/ui/AccountScope";
import { useAdminCommand } from "@/api/commands";
import { dictionary, localizedError } from "@/i18n";
import { AsyncSurface,type AsyncState } from "@/ui/AsyncSurface";
import type {InvitationExit} from "@/features/identity/Invitations";
import { GuardianInviteManager } from "@/features/identity/GuardianInviteManager";
import { NewFamilyForm, AddFamilyChildForm, relationNames } from "./NewFamily";
import { FamilyDiscardDialog,FamilyGroupCold,FamilyGroupList,FamilyGroupProfile,useFamilyNavigationExit,type GroupBrowse } from "./FamilyGroups";
import { Icon } from "@/ui/Icon";
import { useAuthorizedGuardianChild } from "./useAuthorizedGuardianChild";
import { guardianSelectionLocation } from "./guardian-selection";
import { collectChildPages } from "./child-list";
import { GuardianChildMenu, type GuardianChildChoice } from "./GuardianChildMenu";
import { readDirectorySearch, writeDirectorySearch, directoryDestination, guardianRelationshipDestination, directoryBackTarget } from "./directory-filter-state";

const copy = {
  ar: {
    family: "الأسر", pupil: "طالب", adult: "ولي أمر", createPupil: "إضافة طالب", createAdult: "إضافة ولي أمر",
    name: "الاسم", number: "رقم الطالب", email: "البريد الإلكتروني", phone: "رقم الهاتف", language: "لغة المراسلات",
    query: "بحث بالاسم أو رقم الطالب أو ولي الأمر", guardianQuery: "بحث باسم ولي الأمر", search: "بحث", state: "الحالة", active: "نشط",
    inactive: "غير نشط", save: "حفظ", moreRows: "نتائج إضافية", attached: "حساب مفعّل",
    emailHelp: "تغيير بريد الحساب المفعّل من إعدادات أمان الحساب.", links: "روابط الأبناء",
    pending: "بانتظار المراجعة", approved: "معتمد", revoked: "ملغى", reason: "السبب",
    approve: "اعتماد الرابط", revoke: "إلغاء الرابط", newLink: "ربط طالب", submitLink: "إرسال الرابط للمراجعة",
    immediate: "اعتماد الرابط الآن", chosenChild: "الطفل المختار",
  },
  de: {
    family: "Familien", pupil: "Schüler", adult: "Sorgeberechtigte", createPupil: "Schüler hinzufügen", createAdult: "Sorgeberechtigte hinzufügen",
    name: "Name", number: "Schülernummer", email: "E-Mail-Adresse", phone: "Telefonnummer", language: "Sprache für Mitteilungen",
    query: "Nach Name, Schülernummer oder Erziehungsberechtigten suchen", guardianQuery: "Nach Name suchen", search: "Suchen", state: "Status", active: "Aktiv",
    inactive: "Inaktiv", save: "Speichern", moreRows: "Weitere Ergebnisse", attached: "Konto aktiviert",
    emailHelp: "Die E-Mail-Adresse eines aktiven Kontos wird in den Sicherheitseinstellungen geändert.", links: "Verknüpfte Kinder",
    pending: "Zur Prüfung", approved: "Bestätigt", revoked: "Widerrufen", reason: "Grund",
    approve: "Verknüpfung bestätigen", revoke: "Verknüpfung widerrufen", newLink: "Kind zuordnen",
    submitLink: "Zur Prüfung einreichen", immediate: "Verknüpfung sofort bestätigen", chosenChild: "Ausgewähltes Kind",
  },
} as const;

type Mode = "students" | "guardians";
type Resource<T> = { scope: string; data?: T; error?: unknown; revision?: number; confirmedAt?:string };
type ReadPage<T>=(path:`/${string}`)=>ReturnType<typeof requestApi<T>>;
function useRead<T>(path: `/${string}` | null, schema: z.ZodType<T>, retainOnRefresh = false, refresh = 0, load?:(path:`/${string}`,read:ReadPage<T>)=>Promise<T>,keepStudentOnStale=false) {
  const {accountId,sessionId,persona}=useAccountScope();
  const scope=JSON.stringify([accountId,sessionId,persona,path]);
  const [result, setResult] = useState<Resource<T>>();
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    // A same-account, same-path revalidation must not destroy the currently
    // mounted child links. Scope changes and failed reads still discard data.
    setResult(previous=>retainOnRefresh&&previous?.scope===scope&&previous.data!==undefined?previous:undefined);
    if (!path) return;
    const controller = new AbortController();
    const readPage:ReadPage<T>=path=>requestScopedRead(scope,path,schema,persona,controller.signal,generation===0&&refresh===0);
    const read=load?load(path,readPage):readPage(path).then(({data})=>data);
    read.then((data) => {if(!controller.signal.aborted)setResult({scope,data,revision:generation,confirmedAt:new Date().toISOString()});})
      .catch((error) => {
        if (controller.signal.aborted)return;
        setResult(previous=>keepStudentOnStale&&previous?.scope===scope&&!!previous.data&&
          !(error instanceof ApiResponseError&&[401,403,404].includes(error.status))
          ?{...previous,error,revision:generation}:{scope,error,revision:generation});
      });
    return () => controller.abort();
  }, [path, schema, generation, persona, scope, retainOnRefresh, refresh, load,keepStudentOnStale]);
  const retry=useCallback(()=>{if(!retainOnRefresh)setResult(undefined);setGeneration(value=>value+1);},[retainOnRefresh]);
  const visible=result?.scope===scope?result:undefined;
  return { ...visible, pending:!!path&&visible?.revision!==generation, retry };
}
function errorText(locale: Locale, error: unknown) {
  return error instanceof ApiResponseError ? localizedError(locale, error.messageKey) : dictionary(locale)["error.unavailable"];
}
function validation() { return new ApiResponseError(422, "validation", "error.validation"); }

const studentList = studentSchema.array();
const guardianList = guardianSchema.array();
const childrenSchema = childSummarySchema.array();
const studentReader = z.union([studentList, guardianList]);

const recordId = z.uuid();

type StudentBrowse={scope:string;opener:string;scroll:number;pages:number};
type FamilyAccess={financeIssue:boolean;financeRead:boolean;oversight:boolean;stops:boolean};
const classList=schoolClassSchema.array();
export function StudentsDirectoryWorkspace({locale,access}:{locale:Locale;access:FamilyAccess}){
 return <Families locale={locale} access={access}/>;
}
function FamilyWizardRoute({locale,financeIssue,registerExit,guardInvitation,cancel,saved}:{
 locale:Locale;financeIssue:boolean;registerExit:(guard:InvitationExit|undefined)=>void;guardInvitation:InvitationExit;
 cancel:()=>void;saved:(guardianId:string,familyId?:string)=>void;
}){
 const draft=useRef(false),flight=useRef<symbol|null>(null),[reset,setReset]=useState(0);
 const onDirty=useCallback((dirty:boolean)=>{draft.current=dirty;},[]);
 const exit=useFamilyNavigationExit({registerExit,guardInvitation,draft,flight,discardDraft:()=>setReset(value=>value+1)});
 return <>
   <NewFamilyForm key={reset} locale={locale} financeIssue={financeIssue} flight={flight} onDirty={onDirty}
     requestExit={exit.requestExit} cancel={cancel} saved={saved}/>
   <FamilyDiscardDialog locale={locale} exit={exit}/>
 </>;
}
export function Families({locale,access,invitationExit}:{locale:Locale;access:FamilyAccess;invitationExit?:RefObject<InvitationExit|undefined>}){
 const ar=locale==="ar",text=copy[locale],search=useSearchParams(),actor=useAccountScope(),router=useRouter();
 const callerScope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona]);
 const guardian=recordId.safeParse(search.get("guardian")).data,student=recordId.safeParse(search.get("student")).data;
 const group=recordId.safeParse(search.get("family")).data,fromFamily=recordId.safeParse(search.get("fromFamily")).data;
 const initialLink=recordId.safeParse(search.get("link")).data,forStudent=recordId.safeParse(search.get("forStudent")).data;
 const returnStudent=recordId.safeParse(search.get("returnStudent")).data;
 const creating=["family","guardian","student"].includes(search.get("add")??"");
 const mode:Mode=guardian||group||forStudent||["guardians","legacy"].includes(search.get("view")??"")?"guardians":"students";
 const target=creating?undefined:mode==="students"?student:guardian;
 const legacy=search.get("view")==="legacy"||Boolean(forStudent);
 const action=search.get("familyAction")==="child"?"student":search.get("familyAction")==="guardian"?"guardian":undefined;
 const compactDirectory=actor.persona==="admin"&&!legacy;
 const overview=useRead(compactDirectory||creating||group||target?null:"/school/families/summary",familyOverviewSchema);
 const [menu,setMenu]=useState(false),[optionsMenu,setOptionsMenu]=useState(false);
 const optionsOpener=useRef<HTMLButtonElement>(null);
 const menuOpener=useRef<HTMLButtonElement>(null),studentBrowse=useRef<StudentBrowse|undefined>(undefined),groupBrowse=useRef<GroupBrowse|undefined>(undefined);
 const ungroupedGuardianBrowse=useRef<StudentBrowse|undefined>(undefined),legacyDirectoryOpener=useRef<HTMLButtonElement>(null),focusLegacyOpener=useRef(false);
 const relationshipBrowse=useRef<StudentBrowse|undefined>(undefined),pickerCaller=useRef<{scope:string;student:string}|undefined>(undefined);
 const restoringPickerOpener=mode==="students"&&!!target&&pickerCaller.current?.scope===callerScope&&pickerCaller.current.student===target;
 const createdFamilyNotice=useRef<{scope:string;id:string}|undefined>(undefined);
 const groupExit=useRef<InvitationExit|undefined>(undefined),groupMember=useRef<{scope:string;group:string;key:string;scroll:number;returnStudent?:string;fromFamily?:string}|undefined>(undefined);
 const registerGroupExit=useCallback((guard:InvitationExit|undefined)=>{groupExit.current=guard;},[]);
 const guardInvitation=useCallback<InvitationExit>((origin,commit)=>{
   const guard=invitationExit?.current;if(guard)guard(origin,commit);else commit();
 },[invitationExit]);
 const studentMemberReturn=useRef<{scope:string;student:string;key:string;scroll:number}|undefined>(undefined);
 const restoringStudentMember=mode==="students"&&studentMemberReturn.current?.scope===callerScope&&studentMemberReturn.current.student===target?studentMemberReturn.current:undefined;
 const consumeStudentMemberReturn=useCallback(()=>{
   const returning=studentMemberReturn.current;studentMemberReturn.current=undefined;
   if(!returning||returning.scope!==callerScope||returning.student!==target)return;
   const content=document.querySelector<HTMLElement>(".school-content");
   if(document.activeElement instanceof HTMLElement&&document.activeElement.closest(".family-person-profile")){
     content?.scrollTo(0,Math.min(returning.scroll,Math.max(0,content.scrollHeight-content.clientHeight)));
   }
 },[callerScope,target]);
 const restoringGroupMember=groupMember.current?.scope===callerScope&&groupMember.current.group===group?groupMember.current:undefined;
 const consumeGroupMember=useCallback(()=>{
   const returning=groupMember.current;groupMember.current=undefined;
   if(!returning||returning.scope!==callerScope||returning.group!==group)return;
   const content=document.querySelector<HTMLElement>(".school-content");
   if(document.activeElement instanceof HTMLElement&&document.activeElement.closest(".family-group-profile")){
     content?.scrollTo(0,Math.min(returning.scroll,Math.max(0,content.scrollHeight-content.clientHeight)));
   }
 },[callerScope,group]);
 useLayoutEffect(()=>{
   if(focusLegacyOpener.current&&mode==="guardians"&&!legacy&&!target&&!group&&!creating){
     focusLegacyOpener.current=false;legacyDirectoryOpener.current?.focus({preventScroll:true});
   }
 },[mode,legacy,target,group,creating]);
 useEffect(()=>{if(createdFamilyNotice.current&&(createdFamilyNotice.current.scope!==callerScope||createdFamilyNotice.current.id!==group))createdFamilyNotice.current=undefined;},[callerScope,group]);
 function go(patch:Record<string,string|undefined>,replace=false,beforeNavigate?:()=>void){
   const commit=()=>{
     const returning=groupMember.current?.scope===callerScope?groupMember.current:undefined;
     const groupReturn=returning&&patch.family===returning.group?returning:undefined;
     const destination:Record<string,string|undefined>=groupReturn?.returnStudent?{...patch,returnStudent:groupReturn.returnStudent,fromFamily:groupReturn.fromFamily}:patch;
     if(!destination.forStudent&&destination.student!==pickerCaller.current?.student)pickerCaller.current=undefined;
     if(destination.family!==returning?.group&&destination.fromFamily!==returning?.group)groupMember.current=undefined;
     if(destination.student!==studentMemberReturn.current?.student&&destination.returnStudent!==studentMemberReturn.current?.student&&
       !(group&&returnStudent===studentMemberReturn.current?.student&&destination.fromFamily===group))studentMemberReturn.current=undefined;
     beforeNavigate?.();
     const url=new URL(window.location.href);
     url.search=directoryDestination(url.searchParams,destination).toString();
     // Let Next synchronize useSearchParams for this directory destination.
     // Passing its current internal state suppresses that synchronization.
     (replace?window.history.replaceState:window.history.pushState).call(window.history,null,"",url);
     setMenu(false);setOptionsMenu(false);
     document.querySelector(".school-content")?.scrollTo(0,0);
   };
   exitDirectoryTask(commit);
 }
 function exitDirectoryTask(commit:()=>void){
   const origin=document.activeElement instanceof HTMLElement?document.activeElement:null;
   const guard=groupExit.current;
   if(guard)guard(origin,()=>guardInvitation(origin,commit));
   else guardInvitation(origin,commit);
 }
 const list=(next:Mode,legacyView=false)=>go({view:next==="students"?"students":legacyView?"legacy":"guardians"});
 const openGroup=(id:string,beforeNavigate?:()=>void)=>go({view:"guardians",family:id,familyAction:action==="student"?"child":action},false,beforeNavigate);
 const openPerson=(kind:Mode,id:string,replace=false,beforeNavigate?:()=>void)=>go({view:kind,guardian:kind==="guardians"?id:undefined,student:kind==="students"?id:undefined,forStudent:kind==="guardians"?forStudent:undefined,fromFamily:group??fromFamily,returnStudent:kind==="guardians"&&id===guardian?returnStudent:undefined},replace,beforeNavigate);
 const back=()=>{
   const destination:Record<string,string|undefined>=group&&!target&&returnStudent?{view:"students",student:returnStudent,fromFamily}
     : mode==="guardians"&&forStudent&&!(guardian&&returnStudent)
     ? guardian?{view:"guardians",forStudent,fromFamily}:{view:"students",student:forStudent,fromFamily}
     : directoryBackTarget({mode,legacy,guardian,group,fromFamily,returnStudent});
   go(destination,false,()=>{
     // A full route hop (e.g. Schülerakte and browser Back) remounts this
     // workspace, so its original browse ref may be gone. Reconstruct only
     // the validated current student identity and current URL filter scope.
     // The picker restores preview/focus ONLY after a new authorized list
     // confirms that exact row; no profile data or cross-account state is kept.
     if(mode==="students"&&target&&destination.view==="students"&&!destination.student){
       const path=directoryReadPath("students",readDirectorySearch(search,"students"),studentStateParam(search.get("studentState")),studentClassParam(search.get("studentClass")),false);
       const scope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,path]);
       if(studentBrowse.current?.scope!==scope||studentBrowse.current?.opener!==target)
         studentBrowse.current={scope,opener:target,scroll:0,pages:1};
     }
   });
 }
 const returnThread=search.get("from")==="contact"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(search.get("thread")??"")?search.get("thread"):null;
 const cancelRecord=()=>returnThread?exitDirectoryTask(()=>router.push(`/${locale}/school/messages?thread=${returnThread}`)):back();
 const relationshipHref=(studentId:string,guardianId:string,linkId:string)=>`/${locale}/school/students?${guardianRelationshipDestination(new URLSearchParams(search.toString()),studentId,guardianId,linkId,fromFamily)}`;
 const studentFamilyHref=(studentId:string,id:string)=>`/${locale}/school/students?${directoryDestination(new URLSearchParams(search.toString()),{view:"guardians",family:id,returnStudent:studentId,fromFamily})}`;
 const openStudentMember=(event:MouseEvent<HTMLAnchorElement>,studentId:string,key:string,patch:Record<string,string>)=>{
   if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   event.preventDefault();
   go({view:"guardians",returnStudent:studentId,fromFamily,...patch},false,()=>{
     studentMemberReturn.current={scope:callerScope,student:studentId,key,scroll:document.querySelector<HTMLElement>(".school-content")?.scrollTop??0};
   });
 };
 const pickerHref=(studentId:string)=>`/${locale}/school/students?${directoryDestination(new URLSearchParams(search.toString()),
   {view:"guardians",forStudent:studentId,fromFamily})}`;
 const openGuardianPicker=(studentId:string)=>go({view:"guardians",forStudent:studentId,fromFamily},false,()=>{
   pickerCaller.current={scope:callerScope,student:studentId};relationshipBrowse.current=undefined;
 });
 const backButton=returnThread?<Link className="family-back plain-button" href={`/${locale}/school/messages?thread=${returnThread}`}><Icon name="back"/>{ar?"العودة إلى المحادثة":"Zurück zum Chat"}</Link>:<button type="button" className="family-back plain-button" onClick={back}><Icon name="back"/>{ar?"عودة":"Zurück"}</button>;
 if(creating)return <div className="family-workspace">{backButton}<FamilyWizardRoute key={callerScope} locale={locale} financeIssue={access.financeIssue}
   registerExit={registerGroupExit} guardInvitation={guardInvitation} cancel={()=>list("guardians")}
   saved={(id,familyId)=>{overview.retry();if(familyId)go({view:"guardians",family:familyId},true,()=>{createdFamilyNotice.current={scope:callerScope,id:familyId};});else openPerson("guardians",id,true);}}/></div>;
 if(group&&!target)return <div className="family-workspace">{backButton}<FamilyGroupProfile key={callerScope+":"+group} locale={locale} id={group}
   initialAction={action} creationConfirmed={createdFamilyNotice.current?.scope===callerScope&&createdFamilyNotice.current.id===group} registerExit={registerGroupExit} guardInvitation={guardInvitation}
   restoringMember={restoringGroupMember?.key} consumeMemberReturn={consumeGroupMember} openPerson={(kind,id,key)=>openPerson(kind,id,false,()=>{
     groupMember.current={scope:callerScope,group,key,returnStudent,fromFamily,scroll:document.querySelector<HTMLElement>(".school-content")?.scrollTop??0};
   })}/></div>;
 if(target)return <div className="family-workspace">{backButton}<RecordEditor locale={locale} mode={mode} target={target} key={callerScope+":"+mode+":"+target+":"+(forStudent??"")} initialLink={initialLink} forStudent={forStudent} access={access} relationshipHref={relationshipHref} pickerHref={pickerHref} openGuardianPicker={openGuardianPicker}
   restoringPickerOpener={restoringPickerOpener} consumePickerReturn={()=>{pickerCaller.current=undefined;}}
   restoringStudentMember={restoringStudentMember?.key} consumeStudentMemberReturn={consumeStudentMemberReturn}
   studentFamilyHref={studentFamilyHref} openStudentMember={openStudentMember} registerStudentExit={registerGroupExit} guardInvitation={guardInvitation}
   cancel={cancelRecord} saved={id=>{openPerson(mode,id,true);overview.retry();}}/></div>;
 return <div className="family-workspace" data-admin-directory={compactDirectory||undefined}>
   <header className="family-workspace-heading"><h1>{ar?"الطلاب والأسر":"Schüler und Familien"}</h1></header>
   <NativeActionGroup>
     <button className="primary-button native-button" type="button" aria-expanded={menu} aria-controls={menu?"family-add-options":undefined} ref={menuOpener}
       onClick={()=>{setOptionsMenu(false);setMenu(v=>!v);}} onKeyDown={event=>{if(event.key==="Escape"&&menu){event.preventDefault();setMenu(false);}}}>{compactDirectory&&<Icon name="plus"/>}<span>{text.createPupil}</span></button>
     {compactDirectory?(mode==="guardians"&&<button type="button" ref={optionsOpener} className="family-directory-options plain-button" aria-expanded={optionsMenu} aria-controls={optionsMenu?"family-directory-options":undefined} onClick={()=>{setMenu(false);setOptionsMenu(value=>!value);}} onKeyDown={event=>{if(optionsMenu&&event.key==="Escape"){event.preventDefault();setOptionsMenu(false);}}}><Icon name="more"/>{ar?"خيارات":"Optionen"}</button>):<>
       <NativeButton onClick={()=>go({view:"guardians",familyAction:"guardian"})}>{ar?"إضافة ولي أمر لأسرة":"Person zur Familie hinzufügen"}</NativeButton>
     </>}
   </NativeActionGroup>
   {optionsMenu&&mode==="guardians"&&<div role="group" id="family-directory-options" className="family-action-menu" aria-label={ar?"خيارات":"Optionen"} onKeyDown={event=>{if(event.key==="Escape"){event.preventDefault();setOptionsMenu(false);optionsOpener.current?.focus();}}}>
     {compactDirectory&&mode==="guardians"&&<button type="button" className="family-list-row" onClick={()=>go({view:"guardians",familyAction:"guardian"})}><span>{ar?"إضافة ولي أمر لأسرة":"Person zur Familie hinzufügen"}</span><Icon name="chevron"/></button>}
   </div>}
   {menu&&<div className="family-action-menu" id="family-add-options" role="group" aria-label={text.createPupil} onKeyDown={event=>{
     if(event.key==="Escape"){event.preventDefault();setMenu(false);menuOpener.current?.focus();}
   }}>
     <button type="button" className="family-list-row" onClick={()=>go({view:"guardians",add:"family"})}><span>{ar?"إضافة أسرة جديدة":"Neue Familie hinzufügen"}</span><Icon name="chevron"/></button>
     <button type="button" className="family-list-row" onClick={()=>go({view:"guardians",familyAction:"child"})}><span>{ar?"إضافة طالب لأسرة موجودة":"Schüler zu bestehender Familie hinzufügen"}</span><Icon name="chevron"/></button>
   </div>}
   {!compactDirectory&&overview.error!=null&&<AsyncSurface locale={locale} state={overview.error instanceof ApiResponseError&&[401,403,404].includes(overview.error.status)
     ?{kind:"forbidden"}:{kind:"error",message:ar?"تعذّر تحميل ملخص الطلاب والأسر":"Übersicht zu Schülern und Familien konnte nicht geladen werden",retry:overview.retry}}/>}
   {!compactDirectory&&overview.data&&!overview.error&&<div className="family-metrics"><button type="button" onClick={()=>list("students")}><small>{ar?"الطلاب النشطون":"Aktive Schüler"}</small><strong>{overview.data.activeStudents}</strong></button><button type="button" onClick={()=>list("guardians")}><small>{text.family}</small><strong>{overview.data.families}</strong></button></div>}
   <div className="family-segments" role="group" aria-label={ar?"نوع السجل":"Verzeichnis"}><button type="button" aria-pressed={mode==="students"} onClick={()=>list("students")}>{dictionary(locale).students}</button><button type="button" aria-pressed={mode==="guardians"} onClick={()=>list("guardians")}>{text.family}</button></div>
   {action&&<p className="family-hint">{ar?"اختر الأسرة أولًا.":"Wählen Sie zuerst die Familie aus."}</p>}
   {mode==="students"?<RecordPicker key="students" locale={locale} mode="students" compact={compactDirectory} select={(id,beforeNavigate)=>openPerson("students",id,false,beforeNavigate)} persistSearch browse={studentBrowse} onEmpty={!overview.error&&overview.data?()=>go({view:"guardians",add:"family"}):undefined}/>:legacy?<><button type="button" className="family-back plain-button" onClick={forStudent?back:()=>go({view:"guardians"},false,()=>{focusLegacyOpener.current=true;})}><Icon name="back"/>{forStudent?(ar?"العودة إلى الطالب":"Zurück zum Schülerprofil"):text.family}</button>
      <h2>{forStudent?(ar?"اختر ولي أمر للطالب":"Sorgeberechtigte Person auswählen"):ar?"أولياء أمور بدون أسرة مسجلة":"Nicht zugeordnete Sorgeberechtigte"}</h2>
      <RecordPicker key={`guardian:${forStudent??"legacy"}`} locale={locale} mode="guardians" select={(id,beforeNavigate)=>openPerson("guardians",id,false,beforeNavigate)} persistSearch ungrouped={!forStudent} pickerContext={forStudent} browse={forStudent?relationshipBrowse:ungroupedGuardianBrowse}/></>:<>
      <FamilyGroupList locale={locale} compact={compactDirectory} select={openGroup} browse={groupBrowse} onEmpty={!action&&!overview.error&&overview.data?()=>go({view:"guardians",add:"family"}):undefined}/>
      <button className="plain-button family-legacy-link" ref={legacyDirectoryOpener} type="button" onClick={()=>list("guardians",true)}>{ar?"أولياء أمور بدون أسرة مسجلة":"Nicht zugeordnete Sorgeberechtigte"} {overview.data&&<small>({overview.data.ungroupedGuardians})</small>}<Icon name="chevron"/></button>
    </>}
 </div>;
}
const studentStateParam=(raw:string|null)=>raw==="active"||raw==="inactive"?raw:"";
const studentClassParam=(raw:string|null)=>raw==="none"?raw:recordId.safeParse(raw).data??"";
const directoryReadPath=(mode:Mode,filter:string,stateFilter:string,classFilter:string,ungrouped:boolean)=>
 `/school/${mode}?sort=name&query=${encodeURIComponent(filter)}${mode==="students"&&stateFilter?"&state="+encodeURIComponent(stateFilter):""}${mode==="students"&&classFilter?"&classId="+encodeURIComponent(classFilter):""}${ungrouped?"&ungrouped=true":""}` as const;
type PickerItem=Student|Guardian;
type PickerRead={scope:string;rows?:PickerItem[];next?:string;error?:unknown;forbidden?:boolean};
const accessRefused=(error:unknown)=>error instanceof ApiResponseError&&[401,403,404].includes(error.status);
function RecordPicker({locale,mode,select,persistSearch=false,ungrouped=false,browse,pickerContext,onEmpty,compact=false}:{
  locale:Locale;mode:Mode;select:(id:string,beforeNavigate?:()=>void)=>void;persistSearch?:boolean;ungrouped?:boolean;
  browse?:RefObject<StudentBrowse|undefined>;pickerContext?:string;onEmpty?:()=>void;compact?:boolean;
}){
 const params=useSearchParams(),actor=useAccountScope(),ar=locale==="ar",text=copy[locale];
 const stored=persistSearch?readDirectorySearch(params,mode):"";
 const initialState=mode==="students"&&persistSearch?studentStateParam(params.get("studentState")):"";
 const initialClass=mode==="students"&&persistSearch?studentClassParam(params.get("studentClass")):"";
 const [query,setQuery]=useState(stored),[filter,setFilter]=useState(stored);
 const [stateFilter,setStateFilter]=useState(initialState),[classFilter,setClassFilter]=useState(initialClass);
 const [showFilters,setShowFilters]=useState(Boolean(initialState||!compact&&initialClass));
 const [state,setState]=useState<PickerRead>(),[generation,setGeneration]=useState(0),[reading,setReading]=useState(true);
 const [busy,setBusy]=useState(false),[moreError,setMoreError]=useState("");
 const [preview,setPreview]=useState<{scope:string;id:string}>();
 const pageFlight=useRef<AbortController|null>(null),filterOpener=useRef<HTMLButtonElement>(null),filterFocus=useRef<HTMLSelectElement>(null);
 const editFilterFocus=useRef(false),listAnchor=useRef<HTMLDivElement>(null),confirmed=useRef<{scope:string;at:string;pages:number}|undefined>(undefined);
 const classes=useRead(mode==="students"&&(showFilters||compact)?"/school/classes?limit=100":null,classList);
 const path=directoryReadPath(mode,filter,stateFilter,classFilter,ungrouped);
 const actorPathScope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,path]);
 const scope=pickerContext?JSON.stringify([actorPathScope,pickerContext]):actorPathScope;
 const visible=state?.scope===scope?state:undefined;
 const rowKey=(id:string)=>`family-directory-${mode}-${id}`;
 const selectedFilters=!!(filter||stateFilter||classFilter);
 const waitingQuery=query.trim()!==filter;

 useEffect(()=>{setQuery(stored);setFilter(stored);},[stored,mode]);
 useEffect(()=>{setStateFilter(initialState);setClassFilter(initialClass);if(initialState||!compact&&initialClass)setShowFilters(true);},[initialState,initialClass,compact]);
 useEffect(()=>{
   const pathname=window.location.pathname;
   const timeout=setTimeout(()=>{
     setFilter(query.trim());
     if(persistSearch&&window.location.pathname===pathname){
       const url=new URL(window.location.href);
       const next=writeDirectorySearch(url.searchParams,mode,query).toString();
       if(next!==url.searchParams.toString()){url.search=next;window.history.replaceState(window.history.state,"",url);}
     }
   },250);
   return()=>clearTimeout(timeout);
 },[query,mode,persistSearch]);
 function clearFilters(){
   if(browse)browse.current=undefined;
   setQuery("");setFilter("");setStateFilter("");setClassFilter("");
   if(persistSearch){
     const url=new URL(window.location.href),next=writeDirectorySearch(url.searchParams,mode,"");
     next.delete("studentState");next.delete("studentClass");url.search=next.toString();
     history.replaceState(history.state,"",url);
   }
   listAnchor.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus({preventScroll:true});
 }
 function setFilterValue(key:"studentState"|"studentClass",value:string){
   (key==="studentState"?setStateFilter:setClassFilter)(value);
   if(persistSearch){
     const url=new URL(window.location.href);
     if(value)url.searchParams.set(key,value);else url.searchParams.delete(key);
     history.replaceState(history.state,"",url);
   }
 }
 useLayoutEffect(()=>{
   if(showFilters&&editFilterFocus.current){editFilterFocus.current=false;filterFocus.current?.focus({preventScroll:true});}
 },[showFilters]);

 useEffect(()=>{
   pageFlight.current?.abort();pageFlight.current=null;
   const controller=new AbortController();
   setReading(true);setBusy(false);setMoreError("");
   setState(current=>current?.scope===scope&&!current.forbidden?{...current,error:undefined}:undefined);
   const requestedDepth=browse?.current?.scope===scope?browse.current.pages:1;
   if(browse?.current&&browse.current.scope!==scope)browse.current=undefined;
   void (async()=>{
     try{
       const first=await requestScopedRead(scope,path,studentReader,actor.persona,controller.signal,generation===0);
       let items=first.data as PickerItem[],next=first.meta?.nextCursor,pages=1;
       while(next&&pages<requestedDepth&&!controller.signal.aborted){
         const page=await requestScopedRead(scope,`${path}&cursor=${encodeURIComponent(next)}`,studentReader,actor.persona,controller.signal,false);
         const previous=items;
         items=[...previous,...page.data.filter(candidate=>!previous.some(row=>row.id===candidate.id))];
         pages++;
         if(next===page.meta?.nextCursor){next=undefined;break;}
         next=page.meta?.nextCursor;
       }
       if(controller.signal.aborted)return;
       confirmed.current={scope,at:new Date().toISOString(),pages};
       setState({scope,rows:items,next});
     }catch(error){
       if(controller.signal.aborted)return;
       if(accessRefused(error)){
         if(browse)browse.current=undefined;
         confirmed.current=undefined;setState({scope,forbidden:true});
       }else setState(current=>current?.scope===scope?{...current,error}:{scope,error});
     }finally{if(!controller.signal.aborted)setReading(false);}
   })();
   return()=>{controller.abort();pageFlight.current?.abort();pageFlight.current=null;};
 },[scope,path,actor.persona,generation,browse]);

 useLayoutEffect(()=>{
   const returning=browse?.current;
   if(reading||visible?.error||visible?.forbidden||!visible?.rows||returning?.scope!==scope)return;
   if(!browse)return;
   browse.current=undefined;
   if(!compact&&mode==="students"&&visible.rows.some(row=>row.id===returning.opener))setPreview({scope,id:returning.opener});
   const scroll=document.querySelector<HTMLElement>(".school-content");
   if(scroll)scroll.scrollTo(0,Math.min(returning.scroll,Math.max(0,scroll.scrollHeight-scroll.clientHeight)));
   const opener=visible.rows?.some(row=>row.id===returning.opener)?document.getElementById(rowKey(returning.opener)):undefined;
   (opener??listAnchor.current)?.focus({preventScroll:true});
 },[browse,reading,scope,visible,mode,compact]);

 const retry=()=>setGeneration(value=>value+1);
 async function more(){
   if(!visible?.next||reading||visible.error||pageFlight.current)return;
   const controller=new AbortController();pageFlight.current=controller;setBusy(true);setMoreError("");
   try{
     const result=await requestApi(`${path}&cursor=${encodeURIComponent(visible.next)}`,studentReader,{signal:controller.signal});
     if(controller.signal.aborted||pageFlight.current!==controller)return;
     if(confirmed.current?.scope===scope)confirmed.current.pages++;
     setState(current=>{
       if(current?.scope!==scope)return current;
       const previous=current.rows??[];
       return {...current,rows:[...previous,...result.data.filter(candidate=>!previous.some(row=>row.id===candidate.id))],
         next:visible.next===result.meta?.nextCursor?undefined:result.meta?.nextCursor};
     });
   }catch(error){
     if(controller.signal.aborted||pageFlight.current!==controller)return;
     if(accessRefused(error)){
       if(browse)browse.current=undefined;
       confirmed.current=undefined;setState({scope,forbidden:true});
     }else setMoreError(errorText(locale,error));
   }finally{if(pageFlight.current===controller){pageFlight.current=null;setBusy(false);}}
 }
 function selectRow(id:string){
   if(reading||waitingQuery||visible?.error||visible?.forbidden||!visible?.rows?.some(row=>row.id===id))return;
   const anchor={scope,opener:id,pages:confirmed.current?.scope===scope?confirmed.current.pages:1,
     scroll:document.querySelector<HTMLElement>(".school-content")?.scrollTop??0};
   select(id,browse?()=>{browse.current=anchor;}:undefined);
 }

 const hint=mode==="students"?text.query:text.guardianQuery;
 const classOptions=classes.data??[];
 const previewRow=mode==="students"&&!reading&&!waitingQuery&&!visible?.forbidden&&!visible?.error&&preview?.scope===scope
   ?visible?.rows?.find((row):row is Student=>"studentNumber" in row&&row.id===preview.id):undefined;
 const content=<div className={mode==="students"&&!compact?"family-directory-desktop":"family-directory-single"}><ul className="group-list family-list">{visible?.rows?.map(row=><li key={row.id} className={mode==="students"?"family-directory-entry":undefined}><button type="button" className="family-list-row"
   id={rowKey(row.id)} data-lines={"studentNumber" in row&&!compact?3:2} disabled={reading||waitingQuery||!!visible.error} onClick={()=>selectRow(row.id)}>
   {!compact&&<NativeAvatar name={row.displayName} locale={locale}/>}<span className="family-row-label"><strong><bdi>{row.displayName}</bdi></strong>
   {"studentNumber" in row?<><small><bdi>{row.officialNumber??row.studentNumber}</bdi> · {row.currentClass?(ar?row.currentClass.nameAr:row.currentClass.nameDe):(ar?"بدون فصل":"Ohne Klasse")}{compact&&<> · {text[row.state]}</>}</small>{!compact&&<small>{text[row.state]}</small>}</>:<small>{row.linkedAccount?text.attached:(ar?"لا يوجد حساب مفعّل":"Kein aktives Konto")}</small>}</span><Icon name="chevron"/></button>
   {!compact&&mode==="students"&&"studentNumber" in row&&<button type="button" className="plain-button family-directory-preview-button" aria-label={`${ar?"معاينة":"Vorschau"} ${row.displayName} · ${row.officialNumber??row.studentNumber}`} aria-pressed={previewRow?.id===row.id} disabled={reading||waitingQuery||!!visible.error} onClick={()=>setPreview({scope,id:row.id})}>{ar?"معاينة":"Vorschau"}</button>}</li>)}</ul>
   {!compact&&mode==="students"&&<aside className="family-directory-preview" aria-label={ar?"ملخص الطالب":"Schülervorschau"}>
     <h2>{ar?"ملخص الطالب":"Schülervorschau"}</h2>
     {previewRow?<div key={previewRow.id} aria-live="polite" className="family-directory-preview-content"><div className="family-profile-header"><NativeAvatar name={previewRow.displayName} locale={locale} size={48}/><div><h3><bdi>{previewRow.displayName}</bdi></h3><small><bdi>{previewRow.officialNumber??previewRow.studentNumber}</bdi></small></div></div><dl><div><dt>{ar?"الفصل":"Klasse"}</dt><dd>{previewRow.currentClass?(ar?previewRow.currentClass.nameAr:previewRow.currentClass.nameDe):(ar?"بدون فصل":"Ohne Klasse")}</dd></div><div><dt>{text.state}</dt><dd>{text[previewRow.state]}</dd></div></dl><NativeButton onClick={()=>selectRow(previewRow.id)}>{ar?"فتح ملف الطالب":"Schülerprofil öffnen"}</NativeButton></div>
       :<p>{ar?"اختر معاينة من قائمة الطلاب.":"Wählen Sie eine Vorschau in der Schülerliste."}</p>}
   </aside>}</div>;
 const lastRead=confirmed.current?.scope===scope?confirmed.current.at:undefined;
 const stateView:AsyncState=visible?.forbidden?{kind:"forbidden"}
  :(reading||waitingQuery)&&visible?.rows&&lastRead?{kind:"refreshing",content,lastConfirmed:lastRead}
  :reading||waitingQuery||!visible?{kind:"initialLoading",shape:"directory"}
  :visible.error&&visible.rows&&lastRead?{kind:"stale",content,lastConfirmed:lastRead,retry}
  :visible.error?{kind:typeof navigator!=="undefined"&&!navigator.onLine?"offline":"error",retry,message:errorText(locale,visible.error)}
  :visible.rows?.length?{kind:"ready",content}
   :{kind:"empty",filtered:selectedFilters,message:selectedFilters?undefined:ar?"لا توجد سجلات.":"Keine Einträge vorhanden.",
    action:selectedFilters?<NativeButton onClick={clearFilters}>{ar?"مسح جميع المرشحات":"Alle Filter zurücksetzen"}</NativeButton>:onEmpty?<NativeButton onClick={onEmpty}>{ar?"إضافة أول أسرة":"Erste Familie hinzufügen"}</NativeButton>:undefined};
 const classSelector=<><label>{ar?"الفصل":"Klasse"}<select value={classFilter} onChange={event=>setFilterValue("studentClass",event.target.value)}>
         <option value="">{ar?"الكل":"Alle"}</option><option value="none">{ar?"بدون فصل":"Ohne Klasse"}</option>
         {classFilter&&classFilter!=="none"&&!classOptions.some(c=>c.id===classFilter)&&<option value={classFilter}>{ar?"الفصل المختار":"Ausgewählte Klasse"}</option>}
         {classOptions.map(c=><option key={c.id} value={c.id}>{c.code} · {ar?c.nameAr:c.nameDe}</option>)}
       </select></label>
       {classes.error!=null&&<AsyncSurface locale={locale} state={accessRefused(classes.error)?{kind:"forbidden"}
         :{kind:"error",retry:classes.retry,message:errorText(locale,classes.error)}}/>}</>;
 return <div className="family-directory-list" data-compact-directory={compact||undefined} ref={listAnchor} tabIndex={-1} aria-label={hint}>
   {!visible?.forbidden&&<>
     <div className="family-search"><NativeSearchField locale={locale} label={hint} placeholder={hint} value={query} maxLength={120} onValueChange={setQuery}/>
     {mode==="students"&&<button type="button" className="plain-button" ref={filterOpener} aria-expanded={showFilters}
      aria-controls={showFilters?"staff-student-filter-panel":undefined} onClick={()=>{editFilterFocus.current=!showFilters;setShowFilters(value=>!value);}}>
      {ar?"تصفية":"Filter"}{compact&&stateFilter&&<> · {text[stateFilter as "active"|"inactive"]}</>}</button>}</div>
     {mode==="students"&&compact&&<div className="family-directory-class">{classSelector}</div>}
     {mode==="students"&&showFilters&&<div id="staff-student-filter-panel" className="family-filter-panel auth-form"
       onKeyDown={event=>{if(event.key==="Escape"){event.preventDefault();setShowFilters(false);filterOpener.current?.focus();}}}>
       <label>{text.state}<select ref={filterFocus} value={stateFilter} onChange={event=>setFilterValue("studentState",event.target.value)}>
         <option value="">{ar?"الكل":"Alle"}</option><option value="active">{text.active}</option><option value="inactive">{text.inactive}</option>
       </select></label>
       {!compact&&classSelector}
     </div>}
   </>}
   <AsyncSurface locale={locale} state={stateView}/>
   {moreError&&<p role="alert">{moreError}</p>}
   {visible?.next&&<NativeButton type="button" busy={busy} busyLabel={dictionary(locale).loading} disabled={reading||!!visible.error}
     onClick={()=>void more()}>{moreError?dictionary(locale).retry:text.moreRows}</NativeButton>}
 </div>;
}

const recordSchema = z.union([studentDetailSchema, guardianDetailSchema]);
function RecordEditor({locale,mode,target,initialLink,forStudent,saved,access,relationshipHref,pickerHref,openGuardianPicker,restoringPickerOpener,consumePickerReturn,
 restoringStudentMember,consumeStudentMemberReturn,studentFamilyHref,openStudentMember,registerStudentExit,guardInvitation,cancel}:{
  locale: Locale; mode: Mode; target: string; initialLink?:string; forStudent?:string; saved: (id: string) => void; access:FamilyAccess;
  relationshipHref:(studentId:string,guardianId:string,linkId:string)=>string;
  pickerHref:(studentId:string)=>string;openGuardianPicker:(studentId:string)=>void;
  restoringPickerOpener:boolean;consumePickerReturn:()=>void;
  restoringStudentMember?:string;consumeStudentMemberReturn:()=>void;
  studentFamilyHref:(studentId:string,id:string)=>string;
  openStudentMember:(event:MouseEvent<HTMLAnchorElement>,studentId:string,key:string,patch:Record<string,string>)=>void;
  registerStudentExit:(guard:InvitationExit|undefined)=>void;guardInvitation:InvitationExit;cancel:()=>void;
}) {
  const isStudent=mode==="students",keepStudentOnStale=isStudent,retainRecord=keepStudentOnStale||mode==="guardians";
  const {persona}=useAccountScope(),compactStudent=persona==="admin"&&isStudent&&target!=="new",compactGuardian=persona==="admin"&&!isStudent&&target!=="new";
  const [editingGuardian,setEditingGuardian]=useState(false);const editGuardianOpener=useRef<HTMLButtonElement>(null);
  const [editingStudent,setEditingStudent]=useState(false);const editStudentOpener=useRef<HTMLButtonElement>(null);
  const reader:z.ZodType<z.infer<typeof recordSchema>>=isStudent?studentDetailSchema:guardianDetailSchema;
  const reload = useRead(target === "new" ? null : `/school/${mode}/${target}`, reader, retainRecord,0,undefined,retainRecord);
  const data=reload.data?.id===target?reload.data:undefined;
  const text = copy[locale],ar=locale==="ar",guardianPickerOpener=useRef<HTMLAnchorElement>(null);
  const recordHeading=useRef<HTMLHeadingElement>(null),studentMemberOpener=useRef<HTMLAnchorElement>(null),receiptAnchor=useRef<HTMLParagraphElement>(null);
  const draftStudent=useRef(false),flight=useRef<symbol|null>(null),pinnedRecord=useRef<z.infer<typeof recordSchema>|undefined>(undefined);
  const [resetForm,setResetForm]=useState(0),[receipt,setReceipt]=useState("");
  const recordDraftParts=useRef(new Set<"profile"|"relationship"|"legacy"|"invite">());
  const setRecordDraftPart=useCallback((part:"profile"|"relationship"|"legacy"|"invite",dirty:boolean)=>{
    if(dirty)recordDraftParts.current.add(part);else recordDraftParts.current.delete(part);
    draftStudent.current=recordDraftParts.current.size>0;
  },[]);
  const relationshipFlight=flight;

  const exit=useFamilyNavigationExit({registerExit:registerStudentExit,guardInvitation,draft:draftStudent,flight,
    discardDraft:()=>{recordDraftParts.current.clear();pinnedRecord.current=undefined;setReceipt("");setEditingStudent(false);setEditingGuardian(false);setResetForm(value=>value+1);}});
  const denied=reload.error instanceof ApiResponseError&&[401,403,404].includes(reload.error.status);
  const currentStudent=isStudent&&data&&"studentNumber" in data?data:undefined;
  useEffect(()=>{
    if(denied){exit.abandon();recordDraftParts.current.clear();flight.current=null;pinnedRecord.current=undefined;setReceipt("");setEditingStudent(false);setEditingGuardian(false);}
  },[isStudent,denied]);
  useLayoutEffect(()=>{
    if(!currentStudent||reload.pending||reload.error)return;
    if(restoringPickerOpener&&guardianPickerOpener.current){
      guardianPickerOpener.current.focus({preventScroll:true});consumePickerReturn();
    }else if(restoringStudentMember){
      (studentMemberOpener.current??recordHeading.current)?.focus({preventScroll:true});consumeStudentMemberReturn();
    }
  },[restoringPickerOpener,restoringStudentMember,currentStudent,reload.pending,reload.error,consumePickerReturn,consumeStudentMemberReturn]);
  useLayoutEffect(()=>{if(receipt)receiptAnchor.current?.focus({preventScroll:true});},[receipt]);
  useLayoutEffect(()=>{if(editingStudent)recordHeading.current?.closest("section")?.querySelector<HTMLInputElement>('input[name="name"]')?.focus();},[editingStudent]);
  useLayoutEffect(()=>{if(editingGuardian)recordHeading.current?.closest("section")?.querySelector<HTMLInputElement>('input[name="name"]')?.focus();},[editingGuardian]);
  if(target!=="new"&&!data){
    if(denied)return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
    if(reload.pending)return <FamilyGroupCold locale={locale} shape="detail"/>;
    return <AsyncSurface locale={locale} state={{kind:typeof navigator!=="undefined"&&!navigator.onLine?"offline":"error",retry:reload.retry,message:errorText(locale,reload.error)}}/>;
  }
  const status:AsyncState=reload.pending?{kind:"refreshing",content:null,lastConfirmed:reload.confirmedAt}
    :reload.error&&reload.confirmedAt?{kind:"stale",content:null,lastConfirmed:reload.confirmedAt,retry:reload.retry}:{kind:"ready",content:null};
  const formRecord=recordDraftParts.current.has("profile")&&pinnedRecord.current?pinnedRecord.current:data;
  const ready=!!data&&!reload.pending&&!reload.error;
  const profileForm=target === "new" || data ? (
        <ProfileForm key={`${formRecord?.revision??0}:${resetForm}`} locale={locale} mode={mode} record={formRecord}
          studentFlight={flight} onCancel={compactStudent?()=>exit.requestExit(document.activeElement as HTMLElement,()=>{setEditingStudent(false);setTimeout(()=>editStudentOpener.current?.focus({preventScroll:true}),0);}):compactGuardian?()=>exit.requestExit(document.activeElement as HTMLElement,()=>{setEditingGuardian(false);setTimeout(()=>editGuardianOpener.current?.focus({preventScroll:true}),0);}):cancel}
          ready={target==="new"||ready} onDirty={(dirty,record)=>{
            if(dirty&&!recordDraftParts.current.has("profile")){pinnedRecord.current=record;setReceipt("");}
            if(!dirty)pinnedRecord.current=undefined;setRecordDraftPart("profile",dirty);
          }}
          onConfirmed={name=>{
            setRecordDraftPart("profile",false);pinnedRecord.current=undefined;
            if(compactStudent)setEditingStudent(false);if(compactGuardian)setEditingGuardian(false);
            setReceipt((isStudent?(ar?"تم حفظ بيانات الطالب.":"Schülerdaten gespeichert."):(ar?"تم حفظ بيانات ولي الأمر.":"Daten der sorgeberechtigten Person gespeichert."))+" · "+name);
            reload.retry();
          }}
          saved={(id) => { saved(id); if (id === target) reload.retry(); }} />
      ) : <AsyncSurface locale={locale} state={reload.error
        ? { kind: "error", retry: reload.retry, message: errorText(locale, reload.error) } : { kind: "initialLoading" }} />;
  const familyDetails=<>      {data?.familyGroups?.length?<section className="auth-form"><h2>{compactStudent||compactGuardian?(ar?"الأسرة":"Familie"):text.family}</h2><ul className="group-list family-list">{data.familyGroups.map(f=><li key={f.id}><Link className="family-list-row" href={isStudent?studentFamilyHref(target,f.id):`/${locale}/school/students?view=guardians&family=${f.id}`}
        data-family-owned-link={isStudent?true:undefined} ref={restoringStudentMember==="family:"+f.id?studentMemberOpener:undefined}
        onClick={isStudent?event=>openStudentMember(event,target,"family:"+f.id,{family:f.id}):undefined}><span><bdi>{f.displayName}</bdi></span><Icon name="chevron"/></Link></li>)}</ul></section>:null}
      {data && "studentNumber" in data && <section className="auth-form">
        {!compactStudent?<h2>{text.adult}</h2>:!data.familyGroups?.length?<h2>{ar?"الأسرة":"Familie"}</h2>:null}
        {data.guardianRelationships?.length?<ul className="group-list family-list">{data.guardianRelationships.map(l=><li key={l.id}><Link className="family-list-row" href={relationshipHref(target,l.guardianId,l.id)} data-family-owned-link
          ref={restoringStudentMember==="guardian:"+l.id?studentMemberOpener:undefined}
          onClick={event=>openStudentMember(event,target,"guardian:"+l.id,{guardian:l.guardianId,link:l.id})}><span className="family-row-label"><strong><bdi>{l.guardianName}</bdi></strong><small>{relationNames[locale][l.relationship??"unspecified"]} · {text[l.state]}</small>{compactStudent&&ready&&l.state==="approved"&&<StudentGuardianPhone guardianId={l.guardianId} studentId={target} linkId={l.id}/>}</span><Icon name="chevron"/></Link></li>)}</ul>:data.guardianRelationships?.length===0?<p role="status">{dictionary(locale).empty}</p>:null}
        <div className="family-profile-actions">
        <Link className="plain-button" href={pickerHref(target)} data-family-owned-link ref={guardianPickerOpener} onClick={event=>{
          if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
          event.preventDefault();openGuardianPicker(target);
        }}>
          {locale === "ar" ? "اربط بولي أمر" : "Sorgeberechtigte zuordnen"}
        </Link>
        </div>
      </section>}
</>;
  return (
    <section className={`auth-card family-detail-card family-person-profile${isStudent?" family-student-record":" family-guardian-record"}${compactStudent?" student-profile-compact":""}${compactGuardian?" guardian-profile-compact":""}`}>
      <AsyncSurface locale={locale} state={status}/>
      <header className="family-profile-header">{!compactStudent&&!compactGuardian&&(data?<NativeAvatar size={isStudent?48:80} name={data.displayName} locale={locale}/>:<span className="family-avatar"><Icon name="students"/></span>)}<div>
        <h1 ref={recordHeading} tabIndex={-1}><bdi>{data?.displayName??(mode==="students"?text.pupil:text.adult)}</bdi></h1>
        {data&&"studentNumber" in data?<div>
          <p>{text.number} · <bdi dir="ltr">{data.officialNumber??data.studentNumber}</bdi></p>
          {data.nationality&&<p>{ar?"الجنسية":"Staatsangehörigkeit"} · <bdi>{data.nationality}</bdi></p>}
          <p>{ar?"الفصل":"Klasse"} · <bdi>{data.currentClass?(ar?data.currentClass.nameAr:data.currentClass.nameDe):data.currentClass===null?(ar?"بدون فصل":"Ohne Klasse"):(ar?"الفصل غير مؤكد":"Klasse nicht bestätigt")}</bdi></p>
          <p>{text.state} · <strong>{text[data.state]}</strong></p>
          {compactStudent&&data.birthDate&&<p>{ar?"تاريخ الميلاد":"Geburtsdatum"} · <bdi>{new Intl.DateTimeFormat(ar?"ar":"de-DE",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(data.birthDate+"T00:00:00Z"))}</bdi></p>}
        </div>:compactGuardian&&data&&"contactEmail" in data?<div className="guardian-contact-summary">
          <p>{ar?"الحساب":"Konto"} · <strong>{data.linkedAccount?(ar?"مفعل":"Aktiviert"):(ar?"غير مفعل":"Nicht aktiviert")}</strong></p>
          {data.contactEmail&&<p>{text.email} · <bdi dir="ltr">{data.contactEmail}</bdi></p>}
          {data.contactPhone&&<p>{text.phone} · <bdi dir="ltr">{data.contactPhone}</bdi></p>}
          {data.emergencyAddress&&<p>{ar?"عنوان الطوارئ":"Notfalladresse"} · <bdi>{data.emergencyAddress}</bdi></p>}
          <p>{text.language} · {data.correspondenceLocale==="ar"?"العربية":"Deutsch"}</p>
        </div>:<p>{mode==="students"?text.pupil:text.adult}</p>}
      </div>{compactStudent&&!editingStudent&&<button type="button" className="plain-button student-profile-edit" ref={editStudentOpener} disabled={!ready} onClick={()=>{setReceipt("");setEditingStudent(true);}}><Icon name="compose"/>{ar?"تعديل":"Bearbeiten"}</button>}{compactGuardian&&!editingGuardian&&<button type="button" className="plain-button guardian-profile-edit" ref={editGuardianOpener} disabled={!ready||!!flight.current} onClick={event=>exit.requestExit(event.currentTarget,()=>{setReceipt("");setEditingGuardian(true);})}><Icon name="compose"/>{ar?"تعديل":"Bearbeiten"}</button>}</header>
      {compactStudent&&editingStudent&&profileForm}
      {compactGuardian&&editingGuardian&&profileForm}
      {compactStudent&&<div className="student-profile-family-block">{familyDetails}</div>}
      {ready&&currentStudent&&<>
        <section className="auth-form" data-student-action-group="academic">
          <h2>{compactStudent?(ar?"الدراسة":"Schule"):(ar?"المتابعة والقيد":"Überblick und Einschreibung")}</h2>
          <div className="family-profile-actions student-profile-rows">
            {access.oversight&&currentStudent.currentClass&&<Link className="plain-button" href={`/${locale}/school/more/oversight?class=${currentStudent.currentClass.id}&student=${target}`}>{ar?"ملف المتابعة":"Schülerakte"}{compactStudent&&<Icon name="chevron"/>}</Link>}
        <Link className="plain-button" href={`/${locale}/school/more/classes?student=${target}${currentStudent.currentClass?`&class=${currentStudent.currentClass.id}`:""}`}>
          {currentStudent.currentClass?(locale === "ar" ? "تغيير الفصل" : compactStudent?"Klasse ändern":"In eine andere Klasse versetzen"):(locale === "ar" ? "سكّن في فصل" : "In eine Klasse einschreiben")}
          {compactStudent&&<Icon name="chevron"/>}
        </Link>
          </div>
        </section>
        {(access.financeIssue||access.financeRead||access.stops)&&<section className="auth-form" data-student-action-group="finance">
          <h2>{ar?"الرسوم والمشاركة":"Finanzen und Teilnahme"}</h2>
          <div className="family-profile-actions student-profile-rows">
        {access.financeIssue&&<Link className="plain-button" href={`/${locale}/school/more/fee-settings?student=${target}`}>{locale==="ar"?"مسؤول السداد":"Zahlungsverantwortung"}{compactStudent&&<Icon name="chevron"/>}</Link>}
        {access.financeRead&&<Link className="plain-button" href={`/${locale}/school/more/invoices?student=${target}`}>{locale==="ar"?"الفواتير والمدفوعات":compactStudent?"Rechnungen und Zahlungen":"Rechnungen"}{compactStudent&&<Icon name="chevron"/>}</Link>}
        {access.stops&&<Link className="plain-button" href={`/${locale}/school/more/enrollment-stops?student=${target}`}>{locale==="ar"?"فترات التوقف":"Teilnahmepausen"}{compactStudent&&<Icon name="chevron"/>}</Link>}
          </div>
        </section>}
      </>}
      {!compactStudent&&!compactGuardian&&profileForm}
      {!compactStudent&&familyDetails}
      {data&&"links" in data&&<Relationships key={`relationship:${resetForm}`} locale={locale} record={data} initialLink={initialLink}
        forStudent={forStudent} changed={reload.retry} ready={ready} compactGuardian={compactGuardian} relationshipFlight={relationshipFlight} requestExit={exit.requestExit}
        markDraft={dirty=>setRecordDraftPart("relationship",dirty)} markInviteDraft={dirty=>setRecordDraftPart("invite",dirty)} />}
      {data&&"links" in data&&!data.familyGroups?.length&&<AddFamilyChildForm key={`legacy:${resetForm}`} locale={locale} guardianId={data.id} saved={reload.retry}
        ready={ready} flight={relationshipFlight} onDirty={dirty=>setRecordDraftPart("legacy",dirty)} />}
      {receipt&&<p ref={receiptAnchor} tabIndex={-1} role="status" className="notice">{receipt}</p>}
      <FamilyDiscardDialog locale={locale} exit={exit}/>
    </section>
  );
}

function StudentGuardianPhone({guardianId,studentId,linkId}:{guardianId:string;studentId:string;linkId:string}){
 const guardian=useRead(`/school/guardians/${guardianId}`,guardianDetailSchema);
 const authorized=guardian.data?.id===guardianId&&guardian.data.links.some(link=>link.id===linkId&&link.guardianId===guardianId&&link.studentId===studentId&&link.state==="approved");
 return authorized&&!guardian.pending&&!guardian.error&&guardian.data?.contactPhone?<small><bdi dir="ltr">{guardian.data.contactPhone}</bdi></small>:null;
}

function ProfileForm({locale,mode,record,saved,studentFlight,onDirty,onCancel,onConfirmed,ready=true}: {
  locale: Locale; mode: Mode; record?: z.infer<typeof recordSchema>; saved: (id: string) => void;
  studentFlight?:RefObject<symbol|null>;onDirty?:(dirty:boolean,record?:z.infer<typeof recordSchema>)=>void;
  onCancel?:()=>void;onConfirmed?:(name:string)=>void;ready?:boolean;
}) {
  const text = copy[locale];
  const command = useAdminCommand();
  const [pending, setPending] = useState(false);
  const [changed,setChanged]=useState(false);
  const [failure,setFailure]=useState(""),[invalid,setInvalid]=useState(false);
  const localFlight=useRef<symbol|null>(null),flight=studentFlight??localFlight,errorTarget=useRef<HTMLParagraphElement>(null);
  const ownFlight=useRef<symbol|null>(null);
  useEffect(()=>()=>{if(flight.current===ownFlight.current)flight.current=null;ownFlight.current=null;},[flight]);
  useLayoutEffect(()=>{if(failure&&!pending)errorTarget.current?.focus();},[failure,pending]);
  const isStudent = mode === "students";
  const child = record && "studentNumber" in record ? record : null;
  const adult = record && "contactEmail" in record ? record : null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!ready||flight.current||(record&&!changed))return;
    const token=Symbol();flight.current=token;ownFlight.current=token;setPending(true);setFailure("");setInvalid(false);
    const form = new FormData(event.currentTarget);
    const fields = { displayName: form.get("name"), revision:record?.revision,...(isStudent?{birthDate:form.get("birthDate")||null}:{}) };
    try {
      if (isStudent) {
        const metadata=Object.fromEntries(studentDetailFields.map(({key})=>[key,studentMetadataFormValue(key,String(form.get(key)??""))]));
        const validated = (record ? updateStudentInput : createStudentInput).safeParse({ ...fields,...metadata, state: form.get("state") });
        if (!validated.success) {setInvalid(true);throw validation();}
        const row = await command(record ? `/school/students/${record.id}` : "/school/students",
          record ? "PATCH" : "POST", validated.data, studentSchema);
        if(flight.current!==token)return;
        if(onConfirmed&&row.id===record?.id){setChanged(false);onConfirmed(row.displayName);}else saved(row.id);
      } else {
        const validated = (record ? updateGuardianInput : createGuardianInput).safeParse({
          ...fields, contactEmail: form.get("email") || null, contactPhone: form.get("phone") || null,
          correspondenceLocale: form.get("language"),emergencyAddress:form.get("emergencyAddress")||null,
        });
        if (!validated.success) throw validation();
        const row = await command(record ? `/school/guardians/${record.id}` : "/school/guardians",
          record ? "PATCH" : "POST", validated.data, guardianSchema);
        if(flight.current!==token)return;
        if(onConfirmed&&row.id===record?.id){setChanged(false);onConfirmed(row.displayName);}else saved(row.id);
      }
    } catch (error) {if(flight.current===token)setFailure(errorText(locale,error)); }
    finally {if(flight.current===token){flight.current=null;ownFlight.current=null;setPending(false);}}
  }
  return (
    <form className="auth-form" onSubmit={submit} aria-busy={pending} onChangeCapture={event=>{
      const values=new FormData(event.currentTarget);
      const identity=values.get("name")!==(record?.displayName??"")||isStudent&&values.get("birthDate")!==(record?.birthDate??"");
      const details=isStudent?values.get("state")!==(child?.state??null)||studentDetailFields.some(({key})=>values.get(key)!==studentMetadataFormText(child?.[key]))
        :values.get("email")!==(adult?.contactEmail??"")||values.get("phone")!==(adult?.contactPhone??"")||
          values.get("language")!==(adult?.correspondenceLocale??locale)||values.get("emergencyAddress")!==(adult?.emergencyAddress??"");
      setChanged(identity||details);onDirty?.(identity||details,record);
    }}>
      <ActiveTask/>
      <fieldset className="family-group-fields" disabled={pending}>
      {adult?.linkedAccount && <p>{text.attached}. {text.emailHelp}</p>}
      <label>{text.name}<input name="name" dir="auto" defaultValue={record?.displayName} required maxLength={200} /></label>
      {child && <label>{text.state}<select name="state" defaultValue={child.state}>
        <option value="active">{text.active}</option><option value="inactive">{text.inactive}</option>
      </select></label>}
      {isStudent&&<label>{locale==="ar"?"تاريخ الميلاد":"Geburtsdatum"}<input name="birthDate" type="date" min="1900-01-01" max={new Date().toISOString().slice(0,10)} defaultValue={record?.birthDate??""}/></label>}
      {isStudent&&<details><summary>{locale==="ar"?"بيانات الطالب الإضافية (اختياري)":"Weitere Schülerdaten (optional)"}</summary><div className="auth-form">{studentDetailFields.map(({key,max,de,ar})=><label key={key}>{locale==="ar"?ar:de}{studentMetadataMultiline(key)?<textarea aria-label={locale==="ar"?ar:de} name={key} maxLength={max} defaultValue={studentMetadataFormText(child?.[key])}/>:<input name={key} readOnly={key==="officialNumber"&&!!child?.officialNumber} dir={key==="officialNumber"?"ltr":"auto"} maxLength={max} defaultValue={studentMetadataFormText(child?.[key])}/>}</label>)}</div></details>}
      {adult&&<label>{locale==="ar"?"عنوان الطوارئ":"Notfalladresse"}<textarea name="emergencyAddress" maxLength={500} defaultValue={adult.emergencyAddress??""}/></label>}
      {!isStudent && <>
        <label>{text.email}<input name="email" type="email" dir="ltr" defaultValue={adult?.contactEmail ?? ""} readOnly={adult?.linkedAccount} /></label>
        <label>{text.phone}<input name="phone" type="tel" dir="ltr" defaultValue={adult?.contactPhone ?? ""} maxLength={48} /></label>
        <label>{text.language}<select name="language" defaultValue={adult?.correspondenceLocale ?? locale}>
          <option value="ar">العربية</option><option value="de">Deutsch</option>
        </select></label>
      </>}
      </fieldset>
      {failure && <p ref={errorTarget} tabIndex={-1} role="alert" data-student-validation={isStudent&&invalid||undefined}>{failure}</p>}
      <NativeActionGroup><NativeButton type="submit" variant="primary" disabled={!ready||!!record&&!changed} busy={pending} busyLabel={dictionary(locale).pending}>{text.save}</NativeButton>
      {onCancel&&<NativeButton disabled={pending} onClick={onCancel}>{locale==="ar"?"إلغاء":"Abbrechen"}</NativeButton>}</NativeActionGroup>
    </form>
  );
}

function Relationships({locale,record,initialLink,forStudent,changed,ready,compactGuardian,relationshipFlight,requestExit,markDraft,markInviteDraft}:{
 locale:Locale;record:z.infer<typeof guardianDetailSchema>;initialLink?:string;forStudent?:string;changed:()=>void;ready:boolean;compactGuardian:boolean;
 relationshipFlight:RefObject<symbol|null>;requestExit:ReturnType<typeof useFamilyNavigationExit>["requestExit"];
 markDraft:(dirty:boolean)=>void;markInviteDraft:(dirty:boolean)=>void;
}){
 const text=copy[locale],labels=dictionary(locale),ar=locale==="ar",command=useAdminCommand();
 const [pupil,setPupil]=useState(forStudent??""),[picker,setPicker]=useState(!!forStudent),[immediate,setImmediate]=useState(false);
 const [action,setAction]=useState<{link:ChildLink;type:"approve"|"revoke"}>(),[reason,setReason]=useState("");
 const [error,setError]=useState(""),[receipt,setReceipt]=useState(""),[pending,setPending]=useState(false);
 const ownFlight=useRef<symbol|null>(null),draft=useRef(false),restoreLink=useRef<string|undefined>(initialLink),seenInitialLink=useRef(initialLink);
 const opener=useRef<HTMLElement|null>(null),heading=useRef<HTMLHeadingElement>(null),formTitle=useRef<HTMLHeadingElement>(null),feedback=useRef<HTMLParagraphElement>(null);
 const chosen=useRead(pupil&&picker&&!action?`/school/students/${pupil}`:null,studentSchema);
 const selected=chosen.data?.id===pupil?chosen.data:undefined;
 const refused=chosen.error instanceof ApiResponseError&&[401,403,404].includes(chosen.error.status);
 const activeLink=action&&record.links.find(link=>link.id===action.link.id&&link.revision===action.link.revision&&
   (action.type==="approve"?link.state==="pending":link.state!=="revoked"));
 useLayoutEffect(()=>{
   if(seenInitialLink.current!==initialLink){seenInitialLink.current=initialLink;restoreLink.current=initialLink;}
   if(!ready||!restoreLink.current)return;
   const row=record.links.some(link=>link.id===restoreLink.current)?document.getElementById(`guardian-link-${restoreLink.current}`):null;
   (row??heading.current)?.focus({preventScroll:true});restoreLink.current=undefined;
 },[record.links,initialLink,ready]);
 useLayoutEffect(()=>{if(action||selected)formTitle.current?.focus({preventScroll:true});},[action,selected?.id]);
 useLayoutEffect(()=>{if(!pending&&(error||receipt))feedback.current?.focus({preventScroll:!error});},[pending,error,receipt]);
 useEffect(()=>()=>{if(relationshipFlight.current===ownFlight.current)relationshipFlight.current=null;ownFlight.current=null;},[relationshipFlight]);

 function setDirty(value:boolean){draft.current=value;markDraft(value);}
 function clear(){setReason("");setImmediate(false);setError("");setDirty(false);}
 function localExit(origin:HTMLElement|null,commit:()=>void){
   requestExit(origin,commit,false,{dirty:()=>draft.current,clear});
 }
 function closeMode(origin:HTMLElement|null){
   localExit(origin,()=>{
     clear();setAction(undefined);setPupil("");setPicker(false);
     requestAnimationFrame(()=>(opener.current?.isConnected?opener.current:heading.current)?.focus({preventScroll:true}));
   });
 }
 function start(origin:HTMLElement,link:ChildLink,type:"approve"|"revoke"){
   if(!ready||relationshipFlight.current)return;
   localExit(origin,()=>{clear();setReceipt("");opener.current=origin;setPicker(false);setPupil("");setAction({link,type});});
 }
 async function submit(event:FormEvent<HTMLFormElement>){
   event.preventDefault();
   if(!ready||relationshipFlight.current||(action?!activeLink:!selected||chosen.pending||!!chosen.error))return;
   const token=Symbol();relationshipFlight.current=token;ownFlight.current=token;setPending(true);setError("");setReceipt("");
   try{
     if(action&&activeLink)await command(`/school/guardian-links/${activeLink.id}/${action.type}`,"POST",{
       revision:activeLink.revision,reason,
     },childLinkSchema);
     else if(selected)await command("/school/guardian-links","POST",{
       guardianId:record.id,studentId:selected.id,...(immediate&&{approvalReason:reason}),
     },childLinkSchema);
     if(relationshipFlight.current!==token)return;
     clear();setAction(undefined);setPupil("");setPicker(false);
     setReceipt(ar?"تم حفظ تحديث العلاقة.":"Änderung der Verknüpfung gespeichert.");changed();
   }catch(cause){if(relationshipFlight.current===token)setError(errorText(locale,cause));}
   finally{if(relationshipFlight.current===token){relationshipFlight.current=null;ownFlight.current=null;setPending(false);}}
 }
 return <section className="auth-form family-guardian-relationships">
   <h2 tabIndex={-1} ref={heading}>{text.links}</h2>
   {record.links.length===0?<p role="status">{labels.empty}</p>:<ul className="group-list family-list">
     {record.links.map(link=><li key={link.id} className="family-guardian-link" id={`guardian-link-${link.id}`} tabIndex={-1}>
       <div className="family-guardian-link-facts">{!compactGuardian&&<NativeAvatar name={link.studentName} locale={locale}/>}<span className="family-row-label">
         <strong><bdi>{link.studentName}</bdi></strong><small><bdi dir="ltr">{link.studentNumber}</bdi></small>
         <small>{relationNames[locale][link.relationship??"unspecified"]} · {text[link.state]}</small></span></div>
       {link.state!=="revoked"&&<NativeActionGroup className="family-profile-actions">
         {link.state==="pending"&&<NativeButton variant="primary" disabled={pending||!ready} onClick={event=>start(event.currentTarget,link,"approve")}>{text.approve}</NativeButton>}
         <NativeButton variant="destructive" disabled={pending||!ready} onClick={event=>start(event.currentTarget,link,"revoke")}>{text.revoke}</NativeButton>
       </NativeActionGroup>}
     </li>)}
   </ul>}
   <NativeButton disabled={pending||!ready} onClick={event=>{
     if(picker){closeMode(event.currentTarget);return;}
     const origin=event.currentTarget;
     localExit(origin,()=>{clear();setReceipt("");opener.current=origin;setPicker(true);setAction(undefined);setPupil("");});
   }}>{picker?labels.close:text.newLink}</NativeButton>
   {picker&&!action&&<RecordPicker locale={locale} mode="students" select={id=>{
     if(!ready||relationshipFlight.current||id===pupil)return;
     const origin=document.activeElement instanceof HTMLElement?document.activeElement:null;
     localExit(origin,()=>{clear();setReceipt("");setPupil(id);setDirty(true);});
   }}/>}
   {!action&&picker&&pupil&&chosen.pending&&<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"directory"}}/>}
   {!action&&picker&&pupil&&chosen.error!=null&&<AsyncSurface locale={locale} state={refused?{kind:"forbidden"}:
     {kind:typeof navigator!=="undefined"&&!navigator.onLine?"offline":"error",message:errorText(locale,chosen.error),retry:chosen.retry}}/>}
   {(action||picker&&selected)&&<form className="auth-form" onSubmit={submit} aria-busy={pending}>
     <h3 ref={formTitle} tabIndex={-1}>{action?<><bdi>{action.link.studentName}</bdi> · {text[action.type]}</>:
       <>{text.chosenChild}: <bdi>{selected?.displayName}</bdi> · <bdi dir="ltr">{selected?.studentNumber}</bdi></>}</h3>
     {action&&!activeLink&&<p role="alert">{labels.conflict}</p>}
     {!action&&<NativeChoiceRow checked={immediate} disabled={pending||!ready}
       onChange={event=>{setImmediate(event.target.checked);setDirty(true);}}>{text.immediate}</NativeChoiceRow>}
     {(action||immediate)&&<label>{text.reason}<input name="reason" required maxLength={400} value={reason} disabled={pending||!ready}
       onChange={event=>{setReason(event.target.value);setDirty(!!event.target.value.trim()||!!selected);}}/></label>}
     <NativeActionGroup><NativeButton type="submit" variant={action?.type==="revoke"?"destructive":"primary"} busy={pending} busyLabel={labels.pending}
       disabled={!ready||(action?!activeLink:!selected||chosen.pending)}>{action?text[action.type]:immediate?text.approve:text.submitLink}</NativeButton>
       <NativeButton disabled={pending} onClick={event=>closeMode(event.currentTarget)}>{labels.close}</NativeButton></NativeActionGroup>
   </form>}
   {!record.linkedAccount&&record.links.some(link=>link.state==="approved")&&record.contactEmail&&record.invitationEligible===true&&<GuardianInviteManager locale={locale} id={record.id}
     contactEmail={record.contactEmail} correspondenceLocale={record.correspondenceLocale} linkedAccount={record.linkedAccount} ready={ready} flight={relationshipFlight} onDirty={markInviteDraft} requestExit={requestExit} onConfirmed={changed}/>}
   {error&&<p ref={feedback} tabIndex={-1} role="alert" className="notice">{error}</p>}
   {receipt&&!error&&<p ref={feedback} tabIndex={-1} role="status" className="notice">{receipt}</p>}
 </section>;
}

export function Children({locale}:{locale:Locale}){
  const search=useSearchParams(),actor=useAccountScope(),ar=locale==="ar";
  const rawChild=search.get("child"),requested=recordId.safeParse(rawChild).data;
  const guardian=actor.persona==="guardian";
  const leaving=useRef(false);
  useEffect(()=>{
    // A native history replacement dispatches a Next router restore. Once
    // a same-tab link is opened, do not let the late child read replace it.
    function recordDeparture(event:globalThis.MouseEvent){
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
      const link=event.target instanceof Element?event.target.closest<HTMLAnchorElement>("a[href]"):null;
      if(!link||link.hasAttribute("download")||link.target&&link.target!=="_self")return;
      const destination=new URL(link.href,window.location.href);
      if(destination.origin===window.location.origin&&destination.pathname!==window.location.pathname)leaving.current=true;
    }
    document.addEventListener("click",recordDeparture,true);
    return()=>document.removeEventListener("click",recordDeparture,true);
  },[]);
  const available=useRead(guardian?"/me/children?limit=100":null,childrenSchema,true,0,collectChildPages,true);
  useEffect(()=>{
    if(!guardian)return;
    const onFocus=()=>available.retry();
    window.addEventListener("focus",onFocus);
    return()=>window.removeEventListener("focus",onFocus);
  },[guardian,available.retry]);
  const scope=useGuardianSelection();
  const refused=!guardian||available.error instanceof ApiResponseError&&[401,403,404].includes(available.error.status);
  const confirmed=guardian&&!available.pending&&!available.error&&available.data!==undefined;
  const explicitlyDenied=!!rawChild&&(!requested||confirmed&&!available.data?.some(child=>child.id===requested));
  const {selected,choose,ready,foreign}=useAuthorizedGuardianChild(available.data,requested,confirmed&&!explicitlyDenied,false);
  const authorised=selected&&confirmed&&available.data?.some(child=>child.id===selected.id)?selected:undefined;
  const warm=guardian&&!refused&&!explicitlyDenied?available.data?.find(child=>child.id===(requested??scope.childId)):undefined;
  useEffect(()=>{
    // Back from a child-owned destination already targets this existing child query.
    // Normalize only the confirmed root selection so the Shell parks the same route.
    if(rawChild||!authorised||!ready||leaving.current)return;
    const live=window.location.pathname+window.location.search+window.location.hash;
    const target=guardianSelectionLocation(live,authorised.id);
    if(target&&target!==live)window.history.replaceState(null,"",target);
  },[rawChild,authorised?.id,ready]);
  function chooseAuthorizedChild(id:string){
    if(!confirmed||!available.data?.some(child=>child.id===id))return;
    if(!explicitlyDenied){choose(id);return;}
    const live=window.location.pathname+window.location.search+window.location.hash;
    const target=guardianSelectionLocation(live,id);
    if(target&&target!==live){scope.rememberChild(id);window.history.replaceState(null,"",target);}
  }
  const childChoices=(available.data??[]).map(child=>({id:child.id,displayName:child.displayName,detail:child.currentClass?((ar?child.currentClass.nameAr:child.currentClass.nameDe)||child.currentClass.code):undefined}));
  const visible=authorised??warm;
  const detail=visible?<ChildDetail locale={locale} child={visible} choices={childChoices} onSelect={chooseAuthorizedChild}
    canAct={!!authorised&&ready}/>:null;
  const status:AsyncState=refused?{kind:"forbidden"}
    :explicitlyDenied||foreign?{kind:"ready",content:<><AsyncSurface locale={locale} state={{kind:"forbidden"}}/>
      {confirmed&&!!available.data?.length&&<GuardianChildMenu locale={locale} choices={childChoices} onSelect={chooseAuthorizedChild}/>}</>}
    :available.pending&&warm?{kind:"refreshing",content:detail,lastConfirmed:available.confirmedAt}
    :available.error&&warm&&available.confirmedAt?{kind:"stale",content:detail,lastConfirmed:available.confirmedAt,retry:available.retry}
    :available.error?{kind:typeof navigator!=="undefined"&&!navigator.onLine?"offline":"error",retry:available.retry,message:errorText(locale,available.error)}
    :!available.data||!ready?{kind:"initialLoading",shape:"directory"}
    :!available.data.length?{kind:"empty",message:ar?"لا يوجد أبناء مرتبطون بحسابك حاليًا. تواصل مع إدارة المدرسة لربط بياناتهم.":"Mit Ihrem Konto sind derzeit keine Kinder verknüpft. Wenden Sie sich für die Zuordnung an die Schule."}
    :{kind:"ready",content:detail};
  const pageState=refused||explicitlyDenied||foreign?"denied":authorised&&ready?"ready":status.kind==="empty"?"empty":
    status.kind==="error"||status.kind==="offline"||status.kind==="stale"?"unavailable":"loading";
  return <section className="auth-card guardian-child-panel" data-children-state={pageState}
    data-children-scope={pageState==="ready"?authorised?.id:undefined} data-is-children-ready={pageState==="ready"||undefined}>
    <AsyncSurface locale={locale} state={status}/>
  </section>;
}

function ChildDetail({locale,child,choices,onSelect,canAct}:{locale:Locale;child:z.infer<typeof childSummarySchema>;choices:readonly GuardianChildChoice[];onSelect:(id:string)=>void;canAct:boolean}) {
  const {id}=child;
  const school = `/${locale}/school`;
  const ar = locale === "ar";
  function childLink(path: string, scope?: "child" | "student") {
    const search = new URLSearchParams({returnChild:id});
    if (scope) search.set(scope,id);
    return `${school}/${path}?${search}`;
  }
  const groups = [
    { title: ar ? "الدراسة" : "Unterricht", rows: [
      [ar ? "الجدول الأسبوعي" : "Wochenplan", childLink("more/timetable", "child"), "calendar"],
      [ar ? "الدروس" : "Unterricht", childLink("more/curriculum", "child"), "book"],
      [ar ? "الواجبات" : "Hausaufgaben", childLink("more/homework", "child"), "file"],
      [ar ? "الاختبارات" : "Prüfungen", childLink("more/exams", "child"), "calendar"],
      [ar ? "التقييمات" : "Beurteilungen", childLink("more/evaluations", "child"), "check"],
    ] },
    { title: ar ? "الحضور" : "Anwesenheit", rows: [
      [ar ? "تاريخ الحضور" : "Anwesenheitsverlauf", childLink(`children/${id}/attendance`), "clock"],
      [ar ? "تبرير الغياب" : "Abwesenheit entschuldigen", childLink(`children/${id}/excuse`), "file"],
    ] },
    { title: ar ? "المشاركة والرسوم" : "Teilnahme & Finanzen", rows: [
      [ar ? "تعليق المشاركة" : "Teilnahmepause", childLink("more/enrollment-stops", "student"), "pause"],
      [ar ? "الرسوم والمدفوعات" : "Finanzen", childLink("more/finance-reports", "student"), "receipt"],
    ] },
  ] as const;
  return <>
      <header className="guardian-child-identity">
        <div className="guardian-child-identity-copy"><h2 id="children-identity-heading" tabIndex={-1}>
          {canAct?<GuardianChildMenu locale={locale} choices={choices} selected={child} onSelect={onSelect}/>:<bdi>{child.displayName}</bdi>}
        </h2>
        {child.currentClass&&<p><bdi>{(ar?child.currentClass.nameAr:child.currentClass.nameDe)||child.currentClass.code}</bdi></p>}
        </div>
      </header>
      {groups.map(({ title, rows }) => <section key={title} className="guardian-child-group">
        <h3>{title}</h3>
        <ul className="group-list">
          {rows.map(([label, href, icon]) => <li key={href}>
            {canAct&&<Link id={`child-action-${href.split("?")[0].split("/").at(-1)}`} className="group-row guardian-child-action" href={href}>
              <Icon name={icon}/><span>{label}</span><Icon name="chevron"/>
            </Link>}
            {!canAct&&<span className="group-row guardian-child-action" aria-disabled="true"><Icon name={icon}/><span>{label}</span></span>}
          </li>)}
        </ul>
      </section>)}
    </>;
}
