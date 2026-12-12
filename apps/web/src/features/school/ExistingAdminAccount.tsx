"use client";
import {ActiveTask} from "@/ui/ScreenMode";
import {NativeButton} from "@/ui/NativeControls";
import {useEffect,useState} from "react";
import {z} from "zod";
import {adminCandidate,adminMembershipResult,type Locale} from "@madrasty/contracts";
import {ApiResponseError,requestApi} from "@/api/client";
import {useAdminCommand} from "@/api/commands";
import {dictionary,localizedError} from "@/i18n";

type Candidate=z.infer<typeof adminCandidate>;
export function ExistingAdminAccount({locale,saved,cancel}:{locale:Locale;saved:()=>void;cancel:()=>void}){
 const ar=locale==="ar",t=dictionary(locale),command=useAdminCommand();
 const [query,setQuery]=useState(""),[search,setSearch]=useState(""),[reload,setReload]=useState(0);
 const [people,setPeople]=useState<Candidate[]>([]),[cursor,setCursor]=useState<string>();
 const [selectedId,setSelectedId]=useState("");
 const selected=people.find(person=>person.accountId===selectedId);
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[failure,setFailure]=useState("");
 const report=(error:unknown)=>setFailure(error instanceof ApiResponseError?localizedError(locale,error.messageKey):t["error.unavailable"]);
 const listPath=(after?:string): `/${string}`=>`/staff/admin-candidates?${new URLSearchParams({q:search,...(after?{cursor:after}:{})})}`;
 useEffect(()=>{
  const controller=new AbortController();
  setLoading(true);
  requestApi(listPath(),adminCandidate.array(),{signal:controller.signal}).then(result=>{
   setPeople(result.data);setCursor(result.meta?.nextCursor);
  }).catch(error=>{if(!controller.signal.aborted)report(error);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 // Locale-only rendering must not discard an unsaved membership draft.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[search,reload]);
 async function more(){
  if(!cursor||busy)return;
  setBusy(true);
  try{const result=await requestApi(listPath(cursor),adminCandidate.array());setPeople(previous=>[...previous,...result.data]);setCursor(result.meta?.nextCursor);}
  catch(error){report(error);}finally{setBusy(false);}
 }
 async function save(){
  if(!selected||busy||selected.personas.includes("admin"))return;
  setBusy(true);setFailure("");
  try{
   await command(`/staff/${selected.accountId}/admin-membership`,"PATCH",{enabled:true,revision:selected.revision},adminMembershipResult);
   saved();
  }catch(error){
   if(error instanceof ApiResponseError&&error.code==="stale_revision")setReload(n=>n+1);
   report(error);
  }finally{setBusy(false);}
 }
 return <section className="auth-card" aria-busy={busy||loading}>
  <ActiveTask/>
  <h2>{ar?"حساب موجود":"Bestehendes Konto"}</h2>
  <form className="auth-form" onSubmit={event=>{event.preventDefault();setSelectedId("");setSearch(query.trim());setReload(n=>n+1);}}>
   <label>{ar?"البحث بالاسم أو البريد الإلكتروني":"Nach Name oder E-Mail suchen"}<input type="search" maxLength={120} value={query} onChange={event=>setQuery(event.target.value)} disabled={busy}/></label>
   <button type="submit" className="plain-button" disabled={busy||loading}>{ar?"بحث":"Suchen"}</button>
  </form>
  <div className="auth-form">
   <label>{ar?"اختر شخصًا":"Person auswählen"}<select value={selectedId} onChange={event=>{setSelectedId(event.target.value);setFailure("");}} disabled={busy||loading}>
    <option value="">{ar?"اختر شخصًا":"Person auswählen"}</option>
    {people.map(p=><option key={p.accountId} value={p.accountId}>{p.displayName} · {p.email}</option>)}
   </select></label>
   {!loading&&!people.length&&<p>{ar?"لا توجد حسابات مطابقة":"Keine passenden Konten"}</p>}
   {cursor&&<button className="plain-button" type="button" disabled={busy} onClick={more}>{ar?"المزيد":"Weitere"}</button>}
   {selected&&<>
    <p><bdi>{selected.displayName}</bdi> · <bdi>{selected.email}</bdi></p>
    <p>{selected.personas.map(p=>t[p]).join(" · ")}</p>
    <button className="primary-button" type="button" disabled={busy||selected.personas.includes("admin")} onClick={save}>{ar?"إضافة إلى الإدارة":"Als Admin hinzufügen"}</button>
   </>}
   <NativeButton disabled={busy} onClick={cancel}>{t.close}</NativeButton>
   {failure&&<p role="alert">{failure}</p>}
  </div>
 </section>;
}
