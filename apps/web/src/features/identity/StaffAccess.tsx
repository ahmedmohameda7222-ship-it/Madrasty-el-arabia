"use client";
import Link from "next/link";
import {useEffect,useState,type FormEvent} from "react";
import {z} from "zod";
import {adminCandidate,adminMembershipResult,type Locale} from "@madrasty/contracts";
import {ApiResponseError,requestApi} from "@/api/client";
import {useAdminCommand} from "@/api/commands";
import {dictionary,localizedError} from "@/i18n";
import {webHeaders} from "./SessionControls";

type Candidate=z.infer<typeof adminCandidate>;
export function StaffAccess({locale,ownAccount}:{locale:Locale;ownAccount:string}){
 const ar=locale==="ar",t=dictionary(locale),command=useAdminCommand();
 const [query,setQuery]=useState(""),[search,setSearch]=useState(""),[reload,setReload]=useState(0);
 const [people,setPeople]=useState<Candidate[]>([]),[cursor,setCursor]=useState<string>();
 const [selected,setSelected]=useState<Candidate|null>(null),[enabled,setEnabled]=useState(false);
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[failure,setFailure]=useState(""),[message,setMessage]=useState("");
 const [deactivation,setDeactivation]=useState<"staff"|"account"|null>(null);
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
 function choose(id:string){
  const next=people.find(p=>p.accountId===id)??null;
  setSelected(next);setEnabled(next?.personas.includes("admin")??false);setDeactivation(null);setFailure("");setMessage("");
 }
 async function more(){
  if(!cursor||busy)return;
  setBusy(true);
  try{const result=await requestApi(listPath(cursor),adminCandidate.array());setPeople(previous=>[...previous,...result.data]);setCursor(result.meta?.nextCursor);}
  catch(error){report(error);}finally{setBusy(false);}
 }
 async function save(){
  if(!selected||busy||selected.accountId===ownAccount)return;
  setBusy(true);setFailure("");setMessage("");
  try{
   const next=await command(`/staff/${selected.accountId}/admin-membership`,"PATCH",{enabled,revision:selected.revision},adminMembershipResult);
   const updated={...selected,personas:next.personas,revision:next.revision};
   setSelected(updated);setEnabled(next.personas.includes("admin"));setReload(v=>v+1);
   setMessage(ar?"تم حفظ دور الإدارة":"Admin-Rolle gespeichert");
  }catch(error){report(error);}finally{setBusy(false);}
 }
 async function deactivate(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!selected||!deactivation||busy)return;
  const reason=new FormData(event.currentTarget).get("reason");
  setBusy(true);setFailure("");
  try{
   await requestApi(`/staff/${selected.accountId}/deactivate`,z.object({revision:z.number()}),{method:"POST",headers:webHeaders("admin"),body:JSON.stringify({scope:deactivation,reason,revision:selected.revision})});
   choose("");setReload(v=>v+1);setMessage(ar?"تم حفظ التغييرات":"Änderungen gespeichert");
  }catch(error){report(error);}finally{setBusy(false);}
 }
 return <section className="auth-card" aria-busy={busy||loading}>
  <h1>{ar?"إدارة الصلاحيات":"Berechtigungen verwalten"}</h1>
  <p>{ar?"يتم منح دور الإدارة للحساب الحالي بدون تغيير أدوار التدريس أو ولي الأمر.":"Admin-Zugriff wird dem bestehenden Konto hinzugefügt. Lehrkraft- und Elternrollen bleiben unverändert."}</p>
  <form className="auth-form" onSubmit={event=>{event.preventDefault();choose("");setSearch(query.trim());setReload(n=>n+1);}}>
   <label>{ar?"البحث بالاسم أو البريد الإلكتروني":"Nach Name oder E-Mail suchen"}<input type="search" maxLength={120} value={query} onChange={event=>setQuery(event.target.value)} disabled={busy}/></label>
   <button type="submit" className="plain-button" disabled={busy||loading}>{ar?"بحث":"Suchen"}</button>
  </form>
  <div className="auth-form">
   <label>{ar?"اختر شخصًا":"Person auswählen"}<select value={selected?.accountId??""} onChange={event=>choose(event.target.value)} disabled={busy||loading}>
    <option value="">{ar?"اختر شخصًا":"Person auswählen"}</option>
    {people.map(p=><option key={p.accountId} value={p.accountId}>{p.displayName} · {p.email}</option>)}
   </select></label>
   {!loading&&!people.length&&<p>{ar?"لا توجد حسابات مطابقة":"Keine passenden Konten"}</p>}
   {cursor&&<button className="plain-button" type="button" disabled={busy} onClick={more}>{ar?"المزيد":"Weitere"}</button>}
   {selected&&<>
    <p><bdi>{selected.displayName}</bdi> · <bdi>{selected.email}</bdi></p>
    <p>{selected.personas.map(p=>t[p]).join(" · ")}</p>
    <p>{selected.verifiedMfa?(ar?"التحقق بخطوتين مفعّل":"Zweiter Faktor eingerichtet"):(ar?"التحقق بخطوتين مطلوب قبل استخدام الإدارة":"Zweiter Faktor vor Admin-Nutzung erforderlich")}</p>
    <fieldset disabled={busy||selected.accountId===ownAccount}>
     <legend>{ar?"دور الإدارة":"Admin-Rolle"}</legend>
     <label className="access-check"><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/>{t.admin}</label>
    </fieldset>
    <p>{ar?"يملك كل Admin جميع الصلاحيات التشغيلية والصندوقين الرسميين. إدارة أدوار Admin متاحة للمدير الرئيسي فقط.":"Alle Admins erhalten die operativen Berechtigungen und beide offiziellen Postfächer. Nur der Hauptadmin verwaltet Admin-Rollen."}</p>
    <Link className="plain-button" href={`/${locale}/account/security`}>{ar?"حدّث رمز التحقق":"Zweiten Faktor erneut bestätigen"}</Link>
    <button className="primary-button" type="button" disabled={busy||enabled===selected.personas.includes("admin")} onClick={save}>{ar?"حفظ دور الإدارة":"Admin-Rolle speichern"}</button>
    <div className="header-actions">
     <button className="plain-button" type="button" disabled={busy} onClick={()=>setDeactivation("staff")}>{ar?"تعطيل صلاحيات الإدارة أو التدريس":"Admin- oder Lehrkraftzugriff deaktivieren"}</button>
     <button className="plain-button" type="button" disabled={busy} onClick={()=>setDeactivation("account")}>{ar?"تعطيل الحساب بالكامل":"Gesamtes Konto deaktivieren"}</button>
    </div>
    {deactivation&&<form className="auth-form" onSubmit={deactivate}>
     <h2>{deactivation==="staff"?(ar?"تعطيل الإدارة والتدريس":"Admin- und Lehrkraftzugriff deaktivieren"):(ar?"تعطيل الحساب":"Konto deaktivieren")}</h2>
     {deactivation==="staff"&&<p>{ar?"يبقى دور ولي الأمر إن وجد.":"Eine bestehende Elternrolle bleibt erhalten."}</p>}
     <label>{ar?"سبب التعطيل":"Grund"}<input name="reason" required minLength={4} maxLength={400}/></label>
     <button className="primary-button" disabled={busy}>{ar?"تأكيد التعطيل":"Deaktivierung bestätigen"}</button>
     <button className="plain-button" type="button" onClick={()=>setDeactivation(null)}>{t.close}</button>
    </form>}
   </>}
   {failure&&<p role="alert">{failure}</p>}{message&&<p role="status">{message}</p>}
  </div>
 </section>;
}
