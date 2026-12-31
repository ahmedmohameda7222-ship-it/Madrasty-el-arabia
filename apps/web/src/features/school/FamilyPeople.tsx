"use client";
import {AsyncSurface,type AsyncState} from "@/ui/AsyncSurface";
import {NativeAvatar,NativeButton,NativeSearchField} from "@/ui/NativeControls";
import {useEffect,useRef,useState} from "react";
import {z} from "zod";
import {guardianSchema,studentSchema,type Guardian,type Student,type Locale} from "@madrasty/contracts";
import {ApiResponseError,requestScopedRead} from "@/api/client";
import {useAccountScope} from "@/ui/AccountScope";
import {dictionary,localizedError} from "@/i18n";

const students=studentSchema.array(),guardians=guardianSchema.array();
type Person=Guardian|Student;
type PersonResults={scope:string;query:string;rows?:Person[];cursor?:string;at?:string;error?:unknown;forbidden?:boolean};
export function ExistingPersonPicker({locale,kind,exclude=[],select,disabled=false}:{
 locale:Locale;kind:"guardian"|"student";exclude?:string[];select:(person:Person)=>void;disabled?:boolean;
}){
 const ar=locale==="ar",actor=useAccountScope(),labels=dictionary(locale);
 const scope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,kind]);
 const [query,setQuery]=useState(""),[result,setResult]=useState<PersonResults>(),[busy,setBusy]=useState(false),[pageError,setPageError]=useState("");
 const pending=useRef<AbortController|null>(null);
 const current=result?.scope===scope&&result.query===query.trim()?result:undefined;
 const rows=current?.rows?.filter(row=>!exclude.includes(row.id));
 const searchLabel=ar?"بحث عن شخص موجود":"Vorhandene Person suchen";
 useEffect(()=>()=>{pending.current?.abort();pending.current=null;},[scope]);
 function change(value:string){
   pending.current?.abort();pending.current=null;setQuery(value);setBusy(false);setPageError("");
 }
 async function load(next=false){
   if(disabled||pending.current||next&&!current?.cursor)return;
   const ctrl=new AbortController();pending.current=ctrl;
   const q=query.trim(),cursor=next?current?.cursor:undefined;
   const path=`/school/${kind==="guardian"?"guardians":"students"}?sort=name&query=${encodeURIComponent(q)}${cursor?"&cursor="+encodeURIComponent(cursor):""}` as const;
   setBusy(true);setPageError("");
   setResult({scope,query:q,rows:current?.rows,cursor:current?.cursor,at:current?.at});
   try{
     const read=kind==="guardian"
       ?await requestScopedRead(scope,path,guardians,actor.persona,ctrl.signal,false)
       :await requestScopedRead(scope,path,students,actor.persona,ctrl.signal,false);
     if(ctrl.signal.aborted||pending.current!==ctrl)return;
     const previous=next?current?.rows??[]:[];
     setResult({scope,query:q,rows:[...previous,...read.data.filter(row=>!previous.some(existing=>existing.id===row.id))],
       cursor:read.meta?.nextCursor===cursor?undefined:read.meta?.nextCursor,at:new Date().toISOString()});
   }catch(error){
     if(ctrl.signal.aborted||pending.current!==ctrl)return;
     if(error instanceof ApiResponseError&&[401,403,404].includes(error.status))setResult({scope,query:q,forbidden:true});
     else if(next)setPageError(error instanceof ApiResponseError?localizedError(locale,error.messageKey):labels["error.unavailable"]);
     else setResult({scope,query:q,rows:current?.rows,cursor:current?.cursor,at:current?.at,error});
   }finally{
     if(pending.current===ctrl){pending.current=null;setBusy(false);}
   }
 }
 const display=<ul className="group-list family-list">{rows?.map(row=><li key={row.id}><button type="button" className="family-list-row" data-lines="2"
   disabled={disabled||busy||!!current?.error} onClick={()=>{if(!pending.current&&!disabled&&!current?.error)select(row);}}>
   <NativeAvatar name={row.displayName} locale={locale}/><span className="family-row-label"><strong><bdi>{row.displayName}</bdi></strong>
   {"studentNumber" in row&&<small><bdi>{row.officialNumber??row.studentNumber}</bdi></small>}</span></button></li>)}</ul>;
 const state:AsyncState|undefined=current?.forbidden?{kind:"forbidden"}
   :busy&&current?.at?{kind:"refreshing",content:display,lastConfirmed:current.at}
   :busy?{kind:"initialLoading",shape:"directory"}
   :current?.error&&current.at?{kind:"stale",content:display,lastConfirmed:current.at,retry:()=>void load()}
   :current?.error?{kind:typeof navigator!=="undefined"&&!navigator.onLine?"offline":"error",retry:()=>void load()}
   :rows?.length?{kind:"ready",content:display}
   :current?.at?{kind:"empty",filtered:!!current.query}:undefined;
 return <div className="family-person-picker">
   {!current?.forbidden&&<div className="family-search" onKeyDown={event=>{
     if(event.target instanceof HTMLInputElement&&event.key==="Enter"&&!event.nativeEvent.isComposing){event.preventDefault();void load();}
   }}><NativeSearchField locale={locale} label={searchLabel} placeholder={searchLabel} value={query} onValueChange={change} maxLength={120} disabled={disabled}/>
     <NativeButton type="button" disabled={disabled} busy={busy} busyLabel={labels.loading} onClick={()=>void load()}>{ar?"بحث":"Suchen"}</NativeButton>
   </div>}
   {state&&<AsyncSurface locale={locale} state={state}/>}
   {pageError&&<p role="alert">{pageError}</p>}
   {current?.cursor&&<NativeButton type="button" disabled={disabled||busy||!!current.error} onClick={()=>void load(true)}>
     {pageError?labels.retry:ar?"نتائج إضافية":"Weitere Ergebnisse"}</NativeButton>}
 </div>;
}
