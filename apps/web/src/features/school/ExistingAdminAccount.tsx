"use client";
import {ActiveTask} from "@/ui/ScreenMode";
import {AsyncSurface} from "@/ui/AsyncSurface";
import {NativeActionGroup,NativeButton,NativeSearchField} from "@/ui/NativeControls";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {z} from "zod";
import {adminCandidate,adminMembershipResult,type Locale} from "@madrasty/contracts";
import {ApiResponseError,requestApi} from "@/api/client";
import {useAdminCommand} from "@/api/commands";
import {dictionary,localizedError} from "@/i18n";
import styles from "./StaffWorkspace.module.css";

type Candidate=z.infer<typeof adminCandidate>;
type CandidateRead={key:string}&(
 {kind:"ready";people:Candidate[];cursor?:string}
 |{kind:"forbidden"}
 |{kind:"error"|"offline";message:string}
);
const candidates=adminCandidate.array();
const refused=(error:unknown)=>error instanceof ApiResponseError&&[401,403].includes(error.status);
const label=(locale:Locale,error:unknown)=>error instanceof ApiResponseError?localizedError(locale,error.messageKey):dictionary(locale)["error.unavailable"];
const pathFor=(search:string,after?:string): `/${string}`=>`/staff/admin-candidates?${new URLSearchParams({q:search,...(after?{cursor:after}:{})})}`;
export function ExistingAdminAccount({locale,saved,cancel}:{locale:Locale;saved:()=>void;cancel:()=>void}){
 const ar=locale==="ar",t=dictionary(locale),command=useAdminCommand();
 const [query,setQuery]=useState(""),[search,setSearch]=useState(""),[reload,setReload]=useState(0);
 const [result,setResult]=useState<CandidateRead>();
 const [selectedId,setSelectedId]=useState("");
 const [busy,setBusy]=useState(false),[paging,setPaging]=useState(false);
 const [pageError,setPageError]=useState(""),[commandError,setCommandError]=useState("");
 const heading=useRef<HTMLHeadingElement>(null),commandErrorFocus=useRef<HTMLParagraphElement>(null);
 const writeLock=useRef(false),mounted=useRef(false),moreRequest=useRef<AbortController|null>(null);
 const readKey=JSON.stringify([search,reload]);
 const view=result?.key===readKey?result:undefined;
 const confirmed=view?.kind==="ready"?view:undefined;
 const selected=confirmed?.people.find(person=>person.accountId===selectedId);

 useLayoutEffect(()=>{heading.current?.focus();},[]);
 useLayoutEffect(()=>{if(commandError&&!busy)commandErrorFocus.current?.focus({preventScroll:true});},[commandError,busy]);
 useEffect(()=>{
  mounted.current=true;
  const unload=(event:BeforeUnloadEvent)=>{if(writeLock.current){event.preventDefault();event.returnValue="";}};
  const routeClick=(event:MouseEvent)=>{
   if(!writeLock.current||event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||!(event.target instanceof Element))return;
   const anchor=event.target.closest<HTMLAnchorElement>("a[href]");
   if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download"))return;
   event.preventDefault();event.stopPropagation();
  };
  const nav=(window as Window&{navigation?:EventTarget}).navigation;
  const traverse=(raw:Event)=>{
   const event=raw as Event&{navigationType?:string};
   if(writeLock.current&&event.cancelable&&event.navigationType==="traverse")event.preventDefault();
  };
  window.addEventListener("beforeunload",unload);
  document.addEventListener("click",routeClick,true);
  nav?.addEventListener("navigate",traverse);
  return()=>{
   mounted.current=false;
   window.removeEventListener("beforeunload",unload);
   document.removeEventListener("click",routeClick,true);
   nav?.removeEventListener("navigate",traverse);
  };
 },[]);

 useEffect(()=>{
  const controller=new AbortController();
  setPaging(false);setPageError("");
  requestApi(pathFor(search),candidates,{signal:controller.signal}).then(({data,meta})=>{
   if(controller.signal.aborted)return;
   setResult({key:readKey,kind:"ready",people:data,cursor:meta?.nextCursor});
  }).catch(error=>{
   if(controller.signal.aborted)return;
   if(refused(error)){setSelectedId("");setResult({key:readKey,kind:"forbidden"});}
   else if(typeof navigator!=="undefined"&&!navigator.onLine)setResult({key:readKey,kind:"offline",message:t.offline});
   else setResult({key:readKey,kind:"error",message:label(locale,error)});
  });
  return()=>{controller.abort();moreRequest.current?.abort();moreRequest.current=null;};
 },[search,readKey,locale,t.offline]);

 async function more(){
  if(!confirmed?.cursor||moreRequest.current||writeLock.current)return;
  const controller=new AbortController();
  moreRequest.current=controller;setPaging(true);setPageError("");
  try{
   const {data,meta}=await requestApi(pathFor(search,confirmed.cursor),candidates,{signal:controller.signal});
   if(controller.signal.aborted||moreRequest.current!==controller)return;
   setResult(current=>current?.kind==="ready"&&current.key===readKey
    ?{...current,people:[...current.people,...data.filter(candidate=>!current.people.some(person=>person.accountId===candidate.accountId))],cursor:meta?.nextCursor}
    :current);
  }catch(error){
   if(controller.signal.aborted||moreRequest.current!==controller)return;
   if(refused(error)){setSelectedId("");setResult({key:readKey,kind:"forbidden"});}
   else setPageError(label(locale,error));
  }finally{if(moreRequest.current===controller){moreRequest.current=null;setPaging(false);}}
 }

 async function save(){
  if(!selected||!confirmed||writeLock.current||moreRequest.current||selected.personas.includes("admin"))return;
  writeLock.current=true;setBusy(true);setCommandError("");
  try{
   await command(`/staff/${selected.accountId}/admin-membership`,"PATCH",{enabled:true,revision:selected.revision},adminMembershipResult);
   if(mounted.current)saved();
  }catch(error){
   if(!mounted.current)return;
   if(error instanceof ApiResponseError&&(error.code==="stale_revision"||error.status===404)){setSelectedId("");setReload(n=>n+1);}
   if(refused(error)){setSelectedId("");setResult({key:readKey,kind:"forbidden"});}
   else setCommandError(label(locale,error));
  }finally{writeLock.current=false;if(mounted.current)setBusy(false);}
 }

 const searchLabel=ar?"البحث بالاسم أو البريد الإلكتروني":"Nach Name oder E-Mail suchen";
 const chooseLabel=ar?"اختر حسابًا":"Konto auswählen";
 return <section className={styles.card} aria-labelledby="staff-existing-title" aria-busy={busy}>
  <ActiveTask/>
  <div className={styles.cardHeader}><h2 id="staff-existing-title" className={styles.provisionTitle} ref={heading} tabIndex={-1}>{ar?"حساب موجود":"Bestehendes Konto"}</h2></div>
  <div className={`${styles.provisionFields} ${styles.provisionForm}`}>
   {view?.kind!=="forbidden"&&<form className={styles.stack} onSubmit={event=>{
    event.preventDefault();if(writeLock.current||moreRequest.current)return;
    setSelectedId("");setCommandError("");setSearch(query.trim());setReload(n=>n+1);
   }}>
    <NativeSearchField locale={locale} label={searchLabel} placeholder={searchLabel} maxLength={120} value={query} onValueChange={setQuery} disabled={busy||paging}/>
    <NativeActionGroup><NativeButton type="submit" disabled={busy||paging} busy={!view} busyLabel={t.loading}>{ar?"بحث":"Suchen"}</NativeButton></NativeActionGroup>
   </form>}
   {!view&&<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"directory"}}/>}
   {view?.kind==="forbidden"&&<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>}
   {(view?.kind==="error"||view?.kind==="offline")&&<AsyncSurface locale={locale}
    state={{kind:view.kind,message:view.message,retry:()=>setReload(n=>n+1)}}/>}
   {confirmed&&confirmed.people.length===0&&<AsyncSurface locale={locale}
    state={{kind:"empty",filtered:!!search,message:ar?"لا توجد حسابات مطابقة":"Keine passenden Konten"}}/>}
   {confirmed&&confirmed.people.length>0&&<label className={styles.field}>{chooseLabel}
    <select className={styles.select} value={selectedId} onChange={event=>{setSelectedId(event.target.value);setCommandError("");}} disabled={!confirmed||busy||paging}>
     <option value="">{chooseLabel}</option>
     {confirmed.people.map(p=><option key={p.accountId} value={p.accountId}>{p.displayName} · {p.email}</option>)}
    </select>
   </label>}
   {selected&&<div className={styles.details}>
    <p className={styles.workIdentifier}><bdi>{selected.displayName}</bdi> · <bdi>{selected.email}</bdi></p>
    <p className={styles.muted}>{selected.personas.map(p=>t[p]).join(" · ")}</p>
   </div>}
   {pageError&&<p className={styles.error} role="alert">{pageError}</p>}
   {confirmed?.cursor&&<NativeActionGroup><NativeButton busy={paging} busyLabel={t.loading} disabled={busy} onClick={()=>void more()}>
    {pageError?t.retry:ar?"المزيد":"Weitere"}</NativeButton></NativeActionGroup>}
   {commandError&&<p className={styles.error} ref={commandErrorFocus} role="alert" tabIndex={-1}>{commandError}</p>}
   <NativeActionGroup className={styles.actions}>
    {selected&&<NativeButton className={styles.primary} variant="primary" disabled={!confirmed||paging||selected.personas.includes("admin")}
     busy={busy} busyLabel={t.pending} onClick={()=>void save()}>{ar?"إضافة إلى الإدارة":"Als Admin hinzufügen"}</NativeButton>}
    <NativeButton className={styles.secondary} disabled={busy} onClick={()=>{if(!writeLock.current)cancel();}}>{t.close}</NativeButton>
   </NativeActionGroup>
  </div>
 </section>;
}
