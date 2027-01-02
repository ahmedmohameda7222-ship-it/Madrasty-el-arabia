"use client";
import {useEffect,useRef,useState} from "react";
import {privateDocumentGrant,privateDocumentInput,privateDocumentState,privateDocumentChunk, type PrivateDocumentMetadata,type Locale} from "@madrasty/contracts";
import {requestApi} from "@/api/client";
import {useSchoolCommand} from "@/api/commands";
import {useAccountScope} from "@/ui/AccountScope";
import {NativeButton} from "@/ui/NativeControls";
import {putPrivateDocument,downloadPrivateDocument} from "./transfer";
const label={de:{file:"Anhang (optional)",valid:"PDF, JPEG oder PNG bis 10 MB auswählen.",remove:"Anhang entfernen",download:"Anhang herunterladen",error:"Anhang konnte nicht bestätigt werden. Erneut versuchen.",offline:"Dateianhänge nur online. Die Datei wird nicht lokal im Entwurf gespeichert."},ar:{file:"مرفق (اختياري)",valid:"اختر PDF أو JPEG أو PNG حتى 10 ميغابايت.",remove:"إزالة المرفق",download:"تنزيل المرفق",error:"تعذر تأكيد المرفق. أعد المحاولة.",offline:"المرفقات تتطلب اتصالًا بالإنترنت ولا تُحفظ محليًا في المسودة."}} as const;
export type Scope="attendance"|"homework"|"lesson-attendance";
export type SelectedDocument={file:File;key:string;grant?:ReturnType<typeof privateDocumentGrant.parse>;scope?:string;readyId?:string};
// Transfer state stays in memory; no browser document bytes persisted. The
// existing command recovery stores only the resulting opaque upload ID.
export async function stageSelectedDocument(ns:Scope,scopeId:string,schoolDate:string,selected:SelectedDocument,command:ReturnType<typeof useSchoolCommand>,signal?:AbortSignal){
 const input=privateDocumentInput.parse({mime:selected.file.type,bytes:selected.file.size});
 const scope=`${ns}:${scopeId}:${schoolDate}`;if(selected.scope!==scope){if(selected.scope!==undefined)selected.key=crypto.randomUUID();selected.scope=scope;selected.grant=undefined;selected.readyId=undefined;}
 if(selected.readyId)return selected.readyId;
 const base=`/documents/${ns}` as const;
 const grant=selected.grant??await command(base,"POST",{...input,scopeId,schoolDate},privateDocumentGrant,selected.key);selected.grant=grant;
 await putPrivateDocument(ns,grant,selected.file,signal).catch(()=>false);if(signal?.aborted)throw signal.reason;
 const result=await command(`${base}/${grant.uploadId}`,"PATCH",{action:"finalize"},privateDocumentState);
 if(result.state!=="ready"||result.document.id!==grant.uploadId)throw Error("Unconfirmed attachment");selected.readyId=result.document.id;return result.document.id;
}
export function SelectScopedAttachment({locale,selected,existing,disabled,onSelect,onRemove}:{locale:Locale;selected?:SelectedDocument;existing?:PrivateDocumentMetadata|null;disabled?:boolean;onSelect:(file:SelectedDocument|undefined)=>void;onRemove?:()=>void}){
 const words=label[locale],[error,setError]=useState(false);
 return <section className="auth-form"><label>{words.file}<input type="file" accept="application/pdf,image/jpeg,image/png" disabled={disabled} onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value="";if(!file)return;const valid=privateDocumentInput.safeParse({mime:file.type,bytes:file.size});setError(!valid.success);if(valid.success)onSelect({file,key:crypto.randomUUID()});}}/></label>
 {selected&&<p><bdi>{selected.file.name}</bdi> · {Math.ceil(selected.file.size/1024)} KB</p>}
 {!selected&&existing&&<p><bdi>{existing.mime}</bdi> · {Math.ceil(existing.bytes/1024)} KB</p>}
 {(selected||existing)&&<NativeButton disabled={disabled} type="button" onClick={()=>{onSelect(undefined);onRemove?.();}}>{words.remove}</NativeButton>}
 <small>{words.offline}</small>{error&&<p role="alert">{words.valid}</p>}</section>;
}
export function ScopedAttachmentDownload({locale,namespace,entity,child,document,disabled}:{locale:Locale;namespace:Scope;entity:string;child?:string;document:PrivateDocumentMetadata;disabled?:boolean}){
 const words=label[locale],actor=useAccountScope(),[busy,setBusy]=useState(false),[error,setError]=useState(false),latest=useRef(actor),operation=useRef<AbortController|null>(null);latest.current=actor;
 useEffect(()=>()=>operation.current?.abort(),[actor.accountId,actor.sessionId,actor.persona,namespace,entity,child,document.id]);
 async function download(){if(busy||disabled)return;const controller=new AbortController();operation.current=controller;setBusy(true);setError(false);const current=()=>!controller.signal.aborted&&latest.current.accountId===actor.accountId&&latest.current.sessionId===actor.sessionId&&latest.current.persona===actor.persona;
 try{const blob=await downloadPrivateDocument(document,async offset=>{if(!current())throw Error("Scope changed");return (await requestApi(`/documents/${namespace}/${document.id}/chunk?entity=${entity}${child?`&child=${child}`:""}&offset=${offset}`,privateDocumentChunk,{signal:controller.signal,headers:{"X-School-Persona":actor.persona}})).data;},controller.signal);if(!current())return;const href=URL.createObjectURL(blob),a=window.document.createElement("a");a.href=href;a.download="attachment."+(document.mime==="application/pdf"?"pdf":document.mime==="image/png"?"png":"jpg");try{a.click();}finally{window.setTimeout(()=>URL.revokeObjectURL(href),0);}}catch{if(current())setError(true);}finally{if(operation.current===controller){operation.current=null;if(current())setBusy(false);}}}
 return <section><NativeButton type="button" disabled={busy||disabled} onClick={()=>void download()}>{words.download}</NativeButton>{error&&<p role="alert">{words.error}</p>}</section>;
}
