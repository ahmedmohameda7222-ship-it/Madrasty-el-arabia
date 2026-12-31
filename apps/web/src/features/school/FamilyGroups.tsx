"use client";
import {ActiveTask} from "@/ui/ScreenMode";
import {NativeActionGroup,NativeButton,NativeSearchField} from "@/ui/NativeControls";
import Link from "next/link";
import {useEffect,useLayoutEffect,useRef,useState,type FormEvent,type RefObject} from "react";
import {useRouter,useSearchParams} from "next/navigation";
import {z} from "zod";
import {familyGroupSummary,familyGroupDetail,familyGroupEdit,familyGroupAttach,familyGroupChildInput,familyGroupGuardianInput,familySituation,familyRelationship,guardianSchema,studentSchema,type Locale,type Guardian,type Student} from "@madrasty/contracts";
import {requestApi,requestScopedRead,ApiResponseError} from "@/api/client";
import {useAccountScope} from "@/ui/AccountScope";
import {useAdminCommand} from "@/api/commands";
import {dictionary,localizedError} from "@/i18n";
import {AsyncSurface,SkeletonLayout,usePendingTiming,type AsyncState} from "@/ui/AsyncSurface";
import {NativeOverlay} from "@/ui/NativeOverlays";
import type {InvitationExit} from "@/features/identity/Invitations";
import {Icon} from "@/ui/Icon";
import {ExistingPersonPicker} from "./FamilyPeople";
import {useClasses,YearPicker,ClassPicker,situationNames,relationNames} from "./NewFamily";

type Group=z.infer<typeof familyGroupDetail>;
type Summary=z.infer<typeof familyGroupSummary>;
type Relation=z.infer<typeof familyRelationship>;
const summaries=familyGroupSummary.array();
const copy={
 de:{search:"Familie, Kind oder Name suchen",children:"Kinder",adults:"Sorgeberechtigte",more:"Weitere Ergebnisse",empty:"Noch keine Familien angelegt.",name:"Familienname",situation:"Familiensituation (optional)",edit:"Familie bearbeiten",addChild:"Kind zur Familie hinzufügen",addAdult:"Person zur Familie hinzufügen",existing:"Vorhandenen Datensatz zuordnen",create:"Neuen Datensatz anlegen",choose:"Person auswählen",attach:"Zuordnung speichern",memberHint:"Die Familienzuordnung allein gewährt keinen Zugriff auf Kinderdaten.",newAdultHint:"Die neue Person erhält noch keinen Zugriff. Legen Sie die Verknüpfungen anschließend im Profil fest.",access:"Zugriffsrechte",none:"Kein Zugang",pending:"Zur Prüfung",approved:"Bestätigt",revoked:"Widerrufen",relationship:"Beziehung zum Kind",namePerson:"Name",birth:"Geburtsdatum (optional)",email:"E-Mail-Adresse (optional)",phone:"Telefonnummer",address:"Notfalladresse",language:"Sprache für Mitteilungen",invalid:"Bitte prüfen Sie die Angaben und bestätigen Sie mindestens einen Zugang.",active:"Konto aktiviert",inactive:"Kein aktives Konto",payer:"Zahlungsverantwortung",save:"Speichern",cancel:"Abbrechen",noLinks:"Keine bestätigten Verknüpfungen",notAssigned:"Noch keine Klasse"},
 ar:{search:"بحث باسم الأسرة أو الطفل أو ولي الأمر",children:"الأطفال",adults:"أولياء الأمور",more:"نتائج إضافية",empty:"لم تُسجّل أسر بعد.",name:"اسم الأسرة",situation:"الوضع الأسري (اختياري)",edit:"تعديل الأسرة",addChild:"إضافة طفل للأسرة",addAdult:"إضافة ولي أمر للأسرة",existing:"ربط سجل موجود",create:"إنشاء سجل جديد",choose:"اختر الشخص",attach:"حفظ العضوية",memberHint:"العضوية في الأسرة وحدها لا تمنح الوصول إلى بيانات الأطفال.",newAdultHint:"الشخص الجديد ليس له صلاحية وصول بعد. حدد الروابط من ملفه بعد الحفظ.",access:"صلاحيات الوصول",none:"بدون وصول",pending:"بانتظار المراجعة",approved:"معتمد",revoked:"ملغى",relationship:"العلاقة بالطفل",namePerson:"الاسم",birth:"تاريخ الميلاد (اختياري)",email:"البريد الإلكتروني (اختياري)",phone:"رقم الهاتف",address:"عنوان الطوارئ",language:"لغة التواصل",invalid:"راجع البيانات واعتمد صلاحية واحدة على الأقل.",active:"حساب مفعّل",inactive:"لا يوجد حساب مفعّل",payer:"مسؤول السداد",save:"حفظ",cancel:"إلغاء",noLinks:"لا توجد روابط معتمدة",notAssigned:"بدون فصل"},
} as const;
const err=(locale:Locale,e:unknown)=>e instanceof ApiResponseError?localizedError(locale,e.messageKey):dictionary(locale)["error.unavailable"];
export type GroupBrowse={scope:string;opener:string;scroll:number;pages:number};
type GroupDirectoryRead={scope:string;rows?:Summary[];next?:string;error?:unknown;forbidden?:boolean};
const cannotReadGroup=(error:unknown)=>error instanceof ApiResponseError&&[401,403,404].includes(error.status);
export function FamilyGroupList({locale,select,browse,onEmpty}:{locale:Locale;select:(id:string,beforeNavigate:()=>void)=>void;browse:RefObject<GroupBrowse|undefined>;onEmpty?:()=>void}){
 const t=copy[locale],params=useSearchParams(),actor=useAccountScope(),saved=(params.get("familyQuery")??"").slice(0,120).trim();
 const [query,setQuery]=useState(saved),[filter,setFilter]=useState(saved),[state,setState]=useState<GroupDirectoryRead>();
 const [reading,setReading]=useState(true),[generation,refresh]=useState(0),[busy,setBusy]=useState(false),[pageError,setPageError]=useState("");
 const pageFlight=useRef<AbortController|null>(null),anchor=useRef<HTMLDivElement>(null);
 const confirmed=useRef<{scope:string;pages:number;at:string}|undefined>(undefined);
 const path=`/school/families?query=${encodeURIComponent(filter)}` as const;
 const scope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,path]);
 const visible=state?.scope===scope?state:undefined;
 const rowKey=(id:string)=>`family-group-directory-${id}`;
 const waitingQuery=query.trim()!==filter;
 function clearSearch(){
   browse.current=undefined;setQuery("");setFilter("");
   const url=new URL(window.location.href);url.searchParams.delete("familyQuery");
   history.replaceState(history.state,"",url);
   anchor.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus({preventScroll:true});
 }


 useEffect(()=>{setQuery(saved);setFilter(saved);},[saved]);
 useEffect(()=>{
   const pathname=window.location.pathname;
   const timer=setTimeout(()=>{
     const q=query.trim();setFilter(q);
     if(window.location.pathname!==pathname)return;
     const url=new URL(location.href);
     if(q)url.searchParams.set("familyQuery",q);else url.searchParams.delete("familyQuery");
     if(url.href!==location.href)history.replaceState(history.state,"",url);
   },250);
   return()=>clearTimeout(timer);
 },[query]);
 useEffect(()=>{
   pageFlight.current?.abort();pageFlight.current=null;
   const controller=new AbortController();
   setReading(true);setBusy(false);setPageError("");
   setState(current=>current?.scope===scope&&!current.forbidden?{...current,error:undefined}:undefined);
   const requestedDepth=browse.current?.scope===scope?browse.current.pages:1;
   if(browse.current&&browse.current.scope!==scope)browse.current=undefined;
   void (async()=>{
     try{
       const first=await requestScopedRead(scope,path,summaries,actor.persona,controller.signal,generation===0);
       let items=first.data,next=first.meta?.nextCursor,pages=1;
       while(next&&pages<requestedDepth&&!controller.signal.aborted){
         const page=await requestScopedRead(scope,`${path}&cursor=${encodeURIComponent(next)}`,summaries,actor.persona,controller.signal,false);
         const previous=items;
         items=[...previous,...page.data.filter(candidate=>!previous.some(row=>row.id===candidate.id))];
         pages++;
         if(next===page.meta?.nextCursor){next=undefined;break;}
         next=page.meta?.nextCursor;
       }
       if(controller.signal.aborted)return;
       confirmed.current={scope,pages,at:new Date().toISOString()};
       setState({scope,rows:items,next});
     }catch(error){
       if(controller.signal.aborted)return;
       if(cannotReadGroup(error)){browse.current=undefined;confirmed.current=undefined;setState({scope,forbidden:true});}
       else setState(current=>current?.scope===scope?{...current,error}:{scope,error});
     }finally{if(!controller.signal.aborted)setReading(false);}
   })();
   return()=>{controller.abort();pageFlight.current?.abort();pageFlight.current=null;};
 },[scope,path,actor.persona,generation,browse]);
 useLayoutEffect(()=>{
   const returning=browse.current;
   if(reading||visible?.error||visible?.forbidden||!visible?.rows||returning?.scope!==scope)return;
   browse.current=undefined;
   const scroll=document.querySelector<HTMLElement>(".school-content");
   if(scroll)scroll.scrollTo(0,Math.min(returning.scroll,Math.max(0,scroll.scrollHeight-scroll.clientHeight)));
   const opener=visible.rows.some(row=>row.id===returning.opener)?document.getElementById(rowKey(returning.opener)):null;
   (opener??anchor.current)?.focus({preventScroll:true});
 },[browse,reading,scope,visible]);

 const retry=()=>refresh(value=>value+1);
 async function more(){
   if(reading||!visible?.next||visible.error||pageFlight.current)return;
   const controller=new AbortController();pageFlight.current=controller;setBusy(true);setPageError("");
   try{
     const result=await requestApi(`${path}&cursor=${encodeURIComponent(visible.next)}`,summaries,{signal:controller.signal});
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
     if(cannotReadGroup(error)){browse.current=undefined;confirmed.current=undefined;setState({scope,forbidden:true});}
     else setPageError(err(locale,error));
   }finally{if(pageFlight.current===controller){pageFlight.current=null;setBusy(false);}}
 }
 function selectGroup(id:string){
   if(reading||waitingQuery||visible?.error||!visible?.rows?.some(row=>row.id===id))return;
   const position={scope,opener:id,pages:confirmed.current?.scope===scope?confirmed.current.pages:1,
     scroll:document.querySelector<HTMLElement>(".school-content")?.scrollTop??0};
   select(id,()=>{browse.current=position;});
 }
 const content=<ul className="group-list family-list">{visible?.rows?.map(row=><li key={row.id}><button className="family-list-row" type="button"
   id={rowKey(row.id)} data-lines="2" disabled={reading||waitingQuery||!!visible?.error} onClick={()=>selectGroup(row.id)}>
   <span className="family-avatar"><Icon name="students"/></span><span className="family-row-label"><strong><bdi>{row.displayName}</bdi></strong>
   <small>{row.childCount} {t.children} · {row.guardianCount} {t.adults}</small></span><Icon name="chevron"/></button></li>)}</ul>;
 const lastRead=confirmed.current?.scope===scope?confirmed.current.at:undefined;
 const status:AsyncState=visible?.forbidden?{kind:"forbidden"}
  :(reading||waitingQuery)&&visible?.rows&&lastRead?{kind:"refreshing",content,lastConfirmed:lastRead}
  :reading||waitingQuery||!visible?{kind:"initialLoading",shape:"directory"}
  :visible.error&&visible.rows&&lastRead?{kind:"stale",content,lastConfirmed:lastRead,retry}
  :visible.error?{kind:typeof navigator!=="undefined"&&!navigator.onLine?"offline":"error",message:err(locale,visible.error),retry}
  :visible.rows?.length?{kind:"ready",content}:{kind:"empty",filtered:!!filter,message:filter?undefined:t.empty,
    action:filter?<NativeButton onClick={clearSearch}>{locale==="ar"?"مسح التصفية":"Filter zurücksetzen"}</NativeButton>:onEmpty?<NativeButton onClick={onEmpty}>{locale==="ar"?"إضافة أول أسرة":"Erste Familie hinzufügen"}</NativeButton>:undefined};
 return <div className="family-directory-list" ref={anchor} tabIndex={-1} aria-label={t.search}>
   {!visible?.forbidden&&<NativeSearchField locale={locale} label={t.search} placeholder={t.search} value={query} onValueChange={setQuery} maxLength={120}/>}
   <AsyncSurface locale={locale} state={status}/>
   {pageError&&<p role="alert">{pageError}</p>}
   {visible?.next&&<NativeButton type="button" disabled={reading||!!visible.error} busy={busy} busyLabel={dictionary(locale).loading} onClick={()=>void more()}>
     {pageError?dictionary(locale).retry:t.more}</NativeButton>}
 </div>;
}
type GroupPanel="edit"|"student"|"guardian";
type GroupRead={scope:string;group?:Group;confirmedAt?:string;error?:unknown;forbidden?:boolean};
type GroupTraversal=Event&{navigationType?:string;destination?:{sameDocument?:boolean;key?:string}};
type GroupNavigation=EventTarget&{traverseTo:(key:string)=>{committed:Promise<unknown>;finished:Promise<unknown>}};

// Shared by the actual family group and student record editors. Each caller still
// owns its draft, permissions, history target and already established writes.
export function useFamilyNavigationExit({registerExit,guardInvitation,draft,flight,discardDraft}:{
 registerExit?: (guard:InvitationExit|undefined)=>void;guardInvitation?:InvitationExit;draft:RefObject<boolean>;
 flight:RefObject<symbol|null>;discardDraft:(close:boolean)=>void;
}){
 const router=useRouter(),[discard,setDiscard]=useState<(()=>void)>();
 const confirmation=useRef(false),didDiscard=useRef(false),discardOpener=useRef<HTMLElement|null>(null),leaving=useRef(false);
 const clearDraft=useRef(discardDraft);
 useLayoutEffect(()=>{clearDraft.current=discardDraft;},[discardDraft]);
 const guardOther=useRef(guardInvitation);
 useLayoutEffect(()=>{guardOther.current=guardInvitation;},[guardInvitation]);
 function withSibling(origin:HTMLElement|null,commit:()=>void){const guard=guardOther.current;if(guard)guard(origin,commit);else commit();}
 function requestExit(origin:HTMLElement|null,commit:()=>void,closeOnDiscard=true,local?:{dirty:()=>boolean;clear:()=>void}){
   if(flight.current||confirmation.current)return;
   if(!(local?local.dirty():draft.current)){commit();return;}
   confirmation.current=true;didDiscard.current=false;discardOpener.current=origin;
   setDiscard(()=>()=>{confirmation.current=false;if(local)local.clear();else{draft.current=false;clearDraft.current(closeOnDiscard);}commit();});
 }
 useEffect(()=>{
   if(!registerExit)return;
   registerExit(requestExit);
   const guarded=()=>draft.current||!!flight.current||confirmation.current;
   const active=()=>document.activeElement instanceof HTMLElement?document.activeElement:null;
   const unload=(event:BeforeUnloadEvent)=>{if(guarded()){event.preventDefault();event.returnValue="";}};
   const link=(event:MouseEvent)=>{
     if(!guarded()||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;
     const origin=event.target.closest<HTMLAnchorElement>("a[href]");
     if(!origin||origin.hasAttribute("data-family-owned-link")||origin.target&&origin.target!=="_self"||origin.hasAttribute("download")||origin.getAttribute("href")?.startsWith("#"))return;
     const url=new URL(origin.href);
     if(url.origin!==location.origin||url.href===location.href)return;
     event.preventDefault();event.stopPropagation();
     requestExit(origin,()=>withSibling(origin,()=>router.push(url.pathname+url.search+url.hash)));
   };
   const navigation=(window as Window&{navigation?:GroupNavigation}).navigation;
   const traverse=(raw:Event)=>{
     const event=raw as GroupTraversal;
     if(!guarded()||leaving.current||event.navigationType!=="traverse"||!event.cancelable||!event.destination?.sameDocument||!event.destination.key)return;
     const key=event.destination.key;
     event.preventDefault();
     const origin=active();
     requestExit(origin,()=>withSibling(origin,()=>{
       leaving.current=true;const move=navigation?.traverseTo(key);
       if(move){void move.committed.catch(()=>undefined);void move.finished.catch(()=>undefined).finally(()=>{leaving.current=false;});}else leaving.current=false;
     }));
   };
   window.addEventListener("beforeunload",unload);document.addEventListener("click",link,true);navigation?.addEventListener("navigate",traverse);
   return()=>{registerExit(undefined);window.removeEventListener("beforeunload",unload);document.removeEventListener("click",link,true);navigation?.removeEventListener("navigate",traverse);};
 },[registerExit,router,draft,flight]);

 const dismiss=()=>{confirmation.current=false;setDiscard(undefined);};
 const confirm=()=>{if(!discard)return;didDiscard.current=true;setDiscard(undefined);discard();};
 const abandon=()=>{draft.current=false;dismiss();};
 return {requestExit,confirmation,discard,discardOpener,didDiscard,dismiss,confirm,abandon};
}
export function FamilyDiscardDialog({locale,exit}:{locale:Locale;exit:ReturnType<typeof useFamilyNavigationExit>}){
 const ar=locale==="ar",title=ar?"تجاهل التغييرات؟":"Änderungen verwerfen?";
 return <NativeOverlay open={!!exit.discard} trigger={exit.discardOpener} restoreFallback shouldRestoreFocus={()=>!exit.didDiscard.current}
   onDismiss={exit.dismiss} aria-label={title}>
   <h3>{title}</h3>
   <NativeActionGroup><NativeButton autoFocus onClick={exit.dismiss}>{ar?"متابعة التعديل":"Weiter bearbeiten"}</NativeButton>
   <NativeButton variant="destructive" onClick={exit.confirm}>{ar?"تجاهل التغييرات":"Änderungen verwerfen"}</NativeButton></NativeActionGroup>
 </NativeOverlay>;
}

export function FamilyGroupCold({locale,shape="directory"}:{locale:Locale;shape?:"directory"|"detail"}){
 const {delayed,slow}=usePendingTiming(),labels=dictionary(locale);
 return <><p role="status" data-async-state="loading" className={slow?"status":"screen-reader-only"}>{slow?labels.stillLoading:labels.loading}</p>
   {delayed&&<div aria-hidden="true" className="family-group-cold"><div className="family-group-cold-header skeleton"><span/><div><i/><i/></div></div><SkeletonLayout shape={shape}/></div>}</>;
}

export function FamilyGroupProfile({locale,id,financeIssue=false,initialAction,openPerson,registerExit,guardInvitation,restoringMember,consumeMemberReturn}:{
 locale:Locale;id:string;financeIssue?:boolean;initialAction?:"student"|"guardian";
 openPerson:(kind:"students"|"guardians",id:string,elementId:string)=>void;
 registerExit:(guard:InvitationExit|undefined)=>void;guardInvitation:InvitationExit;
 restoringMember?:string;consumeMemberReturn:()=>void;
}){
 const t=copy[locale],labels=dictionary(locale),ar=locale==="ar",command=useAdminCommand(),actor=useAccountScope();
 const path=`/school/families/${id}` as const,scope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,path]);
 const [read,setRead]=useState<GroupRead>(),[loading,setLoading]=useState(true),[generation,refresh]=useState(0);
 const [error,setError]=useState(""),[receipt,setReceipt]=useState(""),[busy,setBusy]=useState(false);
 const [view,setView]=useState<GroupPanel|undefined>(initialAction),[mode,setMode]=useState<"existing"|"new">("existing");
 const [selected,setSelected]=useState<Student|Guardian>();
 const draft=useRef(false),flight=useRef<symbol|null>(null);
 const launch=useRef<HTMLElement|null>(null),anchor=useRef<HTMLHeadingElement>(null),editor=useRef<HTMLHeadingElement>(null);
 const memberOpener=useRef<HTMLButtonElement>(null),feedback=useRef<HTMLParagraphElement>(null);
 const keepFocus=useRef(false);
 const exit=useFamilyNavigationExit({registerExit,guardInvitation,draft,flight,discardDraft:close=>{setSelected(undefined);if(close){setView(undefined);setError("");}}});
 const {requestExit,confirmation}=exit;
 const current=read?.scope===scope?read:undefined,group=current?.group;
 const ready=!!group&&!loading&&!current?.error;
 const canInteract=useRef(ready);
 useLayoutEffect(()=>{canInteract.current=ready;},[ready]);
 const retry=()=>{setLoading(true);refresh(v=>v+1);};
 useEffect(()=>{
   const controller=new AbortController();
   setRead(previous=>previous?.scope===scope&&!previous.forbidden?{...previous,error:undefined}:undefined);
   requestScopedRead(scope,path,familyGroupDetail,actor.persona,controller.signal,generation===0).then(({data})=>{
     if(controller.signal.aborted)return;
     setRead({scope,group:data,confirmedAt:new Date().toISOString()});
   }).catch((failure:unknown)=>{
     if(controller.signal.aborted)return;
     if(cannotReadGroup(failure)){
       exit.abandon();flight.current=null;
       setSelected(undefined);setView(undefined);setBusy(false);setError("");setReceipt("");
       setRead({scope,forbidden:true});
     }else setRead(previous=>previous?.scope===scope?{...previous,error:failure}:{scope,error:failure});
   }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
   return()=>controller.abort();
 },[scope,path,actor.persona,generation]);
 useLayoutEffect(()=>()=>{flight.current=null;canInteract.current=false;},[]);
 useLayoutEffect(()=>{
   if(view&&group&&!busy)editor.current?.focus({preventScroll:true});
 },[view,mode,!!group]); // Do not steal focus on a warm same-record response.
 useLayoutEffect(()=>{
   if(!busy&&(error||receipt))feedback.current?.focus({preventScroll:!error});
   else if(!view&&keepFocus.current){keepFocus.current=false;(launch.current?.isConnected?launch.current:anchor.current)?.focus({preventScroll:true});}
 },[error,receipt,busy,view]);
 useLayoutEffect(()=>{
   if(!restoringMember||!ready)return;
   (memberOpener.current??anchor.current)?.focus({preventScroll:true});
   consumeMemberReturn();
 },[restoringMember,ready,consumeMemberReturn]);
 useEffect(()=>{
   if(restoringMember&&current?.forbidden)consumeMemberReturn();
 },[restoringMember,current?.forbidden,consumeMemberReturn]);

 function resetPanel(){draft.current=false;setSelected(undefined);setError("");setMode("existing");}
 function closePanel(origin:HTMLElement){requestExit(origin,()=>{resetPanel();keepFocus.current=true;setView(undefined);});}
 function start(next:GroupPanel,origin:HTMLElement){
   if(!ready||view===next)return;
   requestExit(origin,()=>{launch.current=origin;resetPanel();setReceipt("");setView(next);});
 }
 function switchMode(next:"existing"|"new",origin:HTMLElement){
   if(mode===next)return;
   requestExit(origin,()=>{resetPanel();setMode(next);},false);
 }
 const member=(kind:"students"|"guardians",personId:string,elementId:string)=>{
   if(!ready)return;
   openPerson(kind,personId,elementId);
 };

 const run=async(work:()=>Promise<unknown>)=>{
   if(flight.current||confirmation.current||!canInteract.current)return;
   const token=Symbol();flight.current=token;setBusy(true);setError("");setReceipt("");
   try{
     await work();
     if(flight.current!==token)return;
     resetPanel();setView(undefined);setReceipt(ar?"تم حفظ التغييرات.":"Änderungen gespeichert.");retry();
   }catch(failure){
     if(flight.current===token)setError(err(locale,failure));
   }finally{
     if(flight.current===token){flight.current=null;setBusy(false);}
   }
 };
 // Retain the mounted form during warm reads. A refused/new scope has no old identity content.
 if(!group){
   if(current?.forbidden)return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
   if(loading||!current)return <FamilyGroupCold locale={locale}/>;
   return <AsyncSurface locale={locale} state={{kind:typeof navigator!=="undefined"&&!navigator.onLine?"offline":"error",message:err(locale,current.error),retry}}/>;
 }
 const status:AsyncState=loading?{kind:"refreshing",content:null,lastConfirmed:current.confirmedAt}
   :current.error?{kind:"stale",content:null,lastConfirmed:current.confirmedAt!,retry}:{kind:"ready",content:null};
 return <div className="family-profile family-group-profile">
  {view&&<ActiveTask/>}
  <AsyncSurface locale={locale} state={status}/>
  <header className="family-profile-header"><span className="family-avatar family-group-identity"><Icon name="students"/></span><div><h1 ref={anchor} tabIndex={-1}><bdi>{group.displayName}</bdi></h1><p>{group.childCount} {t.children} · {group.guardianCount} {t.adults}</p></div><button type="button" className="plain-button" disabled={busy||!ready} onClick={event=>start("edit",event.currentTarget)}>{t.edit}</button></header>
  {view==="edit"&&<form className="auth-card auth-form family-detail-card" aria-busy={busy} onChangeCapture={event=>{const values=new FormData(event.currentTarget);draft.current=values.get("name")!==group.displayName||values.get("situation")!==group.situation;}} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const parsed=familyGroupEdit.safeParse({displayName:f.get("name"),situation:f.get("situation"),revision:group.revision});if(!parsed.success){setError(t.invalid);return;}void run(()=>command(`/school/families/${id}`,"PATCH",parsed.data,familyGroupDetail));}}>
   <h2 tabIndex={-1} ref={editor}>{t.edit}</h2><fieldset className="family-group-fields" disabled={busy}>
   <label>{t.name}<input name="name" required maxLength={200} defaultValue={group.displayName}/></label>
   <label>{t.situation}<select name="situation" defaultValue={group.situation}>{familySituation.options.map(v=><option key={v} value={v}>{situationNames[locale][v]}</option>)}</select></label></fieldset>
   <NativeActionGroup><NativeButton type="submit" variant="primary" disabled={!ready} busy={busy} busyLabel={labels.pending}>{t.save}</NativeButton><NativeButton disabled={busy} onClick={event=>closePanel(event.currentTarget)}>{t.cancel}</NativeButton></NativeActionGroup>
  </form>}
  <section className="auth-card family-detail-card"><h2>{t.children}</h2>{group.children.length?<ul className="group-list family-list family-member-list">{group.children.map(child=><li key={child.id}><button type="button" className="family-list-row" disabled={busy||!ready} ref={restoringMember==="child:"+child.id?memberOpener:undefined} onClick={()=>member("students",child.id,"child:"+child.id)}><span className="family-avatar"><Icon name="students"/></span><span className="family-row-label"><strong><bdi>{child.displayName}</bdi></strong><small><bdi>{child.officialNumber??child.studentNumber}</bdi></small></span><Icon name="chevron"/></button>
   {financeIssue&&ready&&<Link className="family-sub-action" href={`/${locale}/school/more/fee-settings?student=${child.id}`}>{t.payer}</Link>}</li>)}</ul>:<p role="status">{labels.empty}</p>}
   <button type="button" className="plain-button family-add-action" disabled={busy||!ready} onClick={event=>start("student",event.currentTarget)}><Icon name="plus"/>{t.addChild}</button></section>
  <section className="auth-card family-detail-card"><h2>{t.adults}</h2>{group.guardians.length?<ul className="group-list family-list family-member-list">{group.guardians.map(adult=><li key={adult.id}><button type="button" className="family-list-row" disabled={busy||!ready} ref={restoringMember==="guardian:"+adult.id?memberOpener:undefined} onClick={()=>member("guardians",adult.id,"guardian:"+adult.id)}><span className="family-avatar"><Icon name="students"/></span><span className="family-row-label"><strong><bdi>{adult.displayName}</bdi></strong><small>{adult.linkedAccount?t.active:t.inactive}</small></span><Icon name="chevron"/></button></li>)}</ul>:<p role="status">{labels.empty}</p>}<button type="button" className="plain-button family-add-action" disabled={busy||!ready} onClick={event=>start("guardian",event.currentTarget)}><Icon name="plus"/>{t.addAdult}</button></section>
  {view&&view!=="edit"&&<section className="auth-card family-detail-card auth-form"><h2 tabIndex={-1} ref={editor}>{view==="student"?t.addChild:t.addAdult}</h2>
   <div className="family-segments" role="group" aria-label={view==="student"?t.addChild:t.addAdult}><button type="button" aria-pressed={mode==="existing"} disabled={busy} onClick={event=>switchMode("existing",event.currentTarget)}>{t.existing}</button><button type="button" aria-pressed={mode==="new"} disabled={busy} onClick={event=>switchMode("new",event.currentTarget)}>{t.create}</button></div>
   {mode==="existing"?<><p className="family-hint">{t.memberHint}</p><ExistingPersonPicker locale={locale} kind={view} disabled={busy||!ready} exclude={(view==="guardian"?group.guardians:group.children).map(p=>p.id)} select={value=>{if(!flight.current&&canInteract.current){draft.current=true;setSelected(value);setError("");}}}/>{selected&&<div className="family-group-attachment"><strong role="status"><bdi>{selected.displayName}</bdi></strong><NativeButton type="button" variant="primary" disabled={!ready} busy={busy} busyLabel={labels.pending} onClick={()=>{const parsed=familyGroupAttach.parse({kind:view,personId:selected.id,revision:group.revision});void run(()=>command(`/school/families/${id}/members`,"POST",parsed,familyGroupDetail));}}>{t.attach}</NativeButton></div>}</>:view==="student"?<GroupChild locale={locale} group={group} busy={busy} ready={ready} markDirty={()=>{draft.current=true;}} submit={input=>void run(()=>command(`/school/families/${id}/new-child`,"POST",input,studentSchema))}/>:<GroupGuardian locale={locale} group={group} busy={busy} ready={ready} markDirty={()=>{draft.current=true;}} submit={input=>void run(()=>command(`/school/families/${id}/new-guardian`,"POST",input,guardianSchema))}/>}
   <button type="button" className="plain-button" disabled={busy} onClick={event=>closePanel(event.currentTarget)}>{t.cancel}</button>
  </section>}
  <section className="auth-card family-detail-card"><h2>{t.access}</h2><p className="family-hint">{t.memberHint}</p>
    {group.links.length===0?<p>{t.noLinks}</p>:<ul className="group-list family-list">{group.links.map(l=><li key={l.id}><button type="button" className="family-list-row" disabled={busy||!ready} ref={restoringMember==="link:"+l.id?memberOpener:undefined} onClick={()=>member("guardians",l.guardianId,"link:"+l.id)}><span className="family-row-label"><strong><bdi>{l.studentName}</bdi></strong><small><bdi>{group.guardians.find(g=>g.id===l.guardianId)?.displayName}</bdi> · {relationNames[locale][l.relationship??"unspecified"]}</small><small>{t[l.state]}</small></span><Icon name="chevron"/></button></li>)}</ul>}
  </section>
  {error&&<p ref={feedback} tabIndex={-1} role="alert" className="notice">{error}</p>}
  {receipt&&!error&&<p ref={feedback} tabIndex={-1} role="status" className="notice">{receipt}</p>}
  <FamilyDiscardDialog locale={locale} exit={exit}/>
 </div>;
}
function GroupChild({locale,group,busy,ready,markDirty,submit}:{locale:Locale;group:Group;busy:boolean;ready:boolean;markDirty:()=>void;submit:(input:z.infer<typeof familyGroupChildInput>)=>void}){
 const t=copy[locale],school=useClasses(locale),[classId,setClass]=useState(""),[links,setLinks]=useState<Record<string,{state:"none"|"pending"|"approved";relationship:Relation}>>({}),[error,setError]=useState("");
 const problem=useRef<HTMLParagraphElement>(null);
 useLayoutEffect(()=>{if(error)problem.current?.focus();},[error]);
 const value=(id:string)=>links[id]??{state:"none" as const,relationship:"unspecified" as const};
 return <form className="auth-form" aria-busy={busy} onChangeCapture={markDirty} onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const guardianLinks=group.guardians.flatMap(g=>{const l=value(g.id);return l.state==="none"?[]:[{guardianId:g.id,relationship:l.relationship,approved:l.state==="approved"}];});const parsed=familyGroupChildInput.safeParse({displayName:f.get("name"),birthDate:f.get("birth")||null,classId:classId||null,guardianLinks,revision:group.revision});if(!parsed.success||guardianLinks.some(l=>l.relationship==="unspecified")){setError(t.invalid);return;}setError("");submit(parsed.data);}}><fieldset className="family-group-fields" disabled={busy}>
  <label>{t.namePerson}<input name="name" required maxLength={200}/></label><label>{t.birth}<input name="birth" type="date" min="1900-01-01" max={new Date().toISOString().slice(0,10)}/></label>
  <YearPicker locale={locale} value={school.yearId} options={school.years} onChange={v=>{school.chooseYear(v);setClass("");}}/><ClassPicker locale={locale} classes={school.classes} disabled={!school.yearId||school.readingClasses||!!school.classError} value={classId} onChange={setClass}/>
  {group.guardians.map(g=><div className="family-link-options" key={g.id}><strong><bdi>{g.displayName}</bdi></strong><label>{t.access}<select value={value(g.id).state} onChange={e=>setLinks(old=>({...old,[g.id]:{...value(g.id),state:e.target.value as "none"|"pending"|"approved"}}))}><option value="none">{t.none}</option><option value="pending">{t.pending}</option><option value="approved">{t.approved}</option></select></label>
   {value(g.id).state!=="none"&&<label>{t.relationship}<select value={value(g.id).relationship} onChange={e=>setLinks(old=>({...old,[g.id]:{...value(g.id),relationship:familyRelationship.parse(e.target.value)}}))}>{familyRelationship.options.map(r=><option value={r} key={r}>{relationNames[locale][r]}</option>)}</select></label>}</div>)}
  {(school.readingYears||school.readingClasses)&&<p role="status">{dictionary(locale).loading}</p>}
  {school.yearError&&<AsyncSurface locale={locale} state={{kind:"error",message:school.yearError,retry:school.retryYears}}/>}
  {school.classError&&<AsyncSurface locale={locale} state={{kind:"error",message:school.classError,retry:school.retryClasses}}/>}{error&&<p ref={problem} tabIndex={-1} role="alert">{error}</p>}</fieldset><NativeButton type="submit" variant="primary" disabled={!ready} busy={busy} busyLabel={dictionary(locale).pending}>{t.save}</NativeButton>
 </form>;
}
function GroupGuardian({locale,group,busy,ready,markDirty,submit}:{locale:Locale;group:Group;busy:boolean;ready:boolean;markDirty:()=>void;submit:(input:z.infer<typeof familyGroupGuardianInput>)=>void}){
 const t=copy[locale],[error,setError]=useState(""),problem=useRef<HTMLParagraphElement>(null);
 useLayoutEffect(()=>{if(error)problem.current?.focus();},[error]);
 return <form className="auth-form" aria-busy={busy} onChangeCapture={markDirty} onSubmit={(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();const f=new FormData(e.currentTarget);const parsed=familyGroupGuardianInput.safeParse({displayName:f.get("name"),contactEmail:f.get("email")||null,contactPhone:f.get("phone")||null,birthDate:f.get("birth")||null,emergencyAddress:f.get("address")||null,correspondenceLocale:f.get("language"),revision:group.revision});if(!parsed.success){setError(t.invalid);return;}setError("");submit(parsed.data);}}><fieldset className="family-group-fields" disabled={busy}>
  <p className="family-hint">{t.newAdultHint}</p><label>{t.namePerson}<input name="name" required maxLength={200}/></label><label>{t.email}<input name="email" type="email" dir="ltr"/></label><label>{t.phone}<input name="phone" type="tel" dir="ltr" maxLength={48}/></label><label>{t.birth}<input name="birth" type="date" min="1900-01-01" max={new Date().toISOString().slice(0,10)}/></label><label>{t.address}<textarea name="address" maxLength={500}/></label><label>{t.language}<select name="language" defaultValue={locale}><option value="ar">العربية</option><option value="de">Deutsch</option></select></label>{error&&<p ref={problem} tabIndex={-1} role="alert">{error}</p>}</fieldset><NativeButton type="submit" variant="primary" disabled={!ready} busy={busy} busyLabel={dictionary(locale).pending}>{t.save}</NativeButton>
 </form>;
}
