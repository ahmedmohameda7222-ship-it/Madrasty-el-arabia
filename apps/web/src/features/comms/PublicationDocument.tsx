"use client";
import {useLayoutEffect,useRef,useState} from "react";
import {z} from "zod";
import {privateDocumentChunk,privateDocumentGrant,privateDocumentInput,privateDocumentState,schoolPublishingEntry,type Locale,type PublishingEntry} from "@madrasty/contracts";
import {useAccountScope} from "@/ui/AccountScope";
import {useSchoolCommand} from "@/api/commands";
import {requestApi} from "@/api/client";
import {NativeButton} from "@/ui/NativeControls";
import guardianNewsStyles from "./GuardianNews.module.css";
import {putPrivateDocument,downloadPrivateDocument} from "@/features/documents/transfer";

const resultSchema=z.object({transfer:privateDocumentState,publication:schoolPublishingEntry});
type Grant=z.infer<typeof privateDocumentGrant>;
type PendingFile={file:File;key:string};
const words={
 de:{title:"Anhang",choose:"Datei auswählen",download:"Anhang herunterladen",remove:"Anhang entfernen",retry:"Upload erneut versuchen",cancel:"Upload abbrechen",error:"Der Anhang konnte nicht bestätigt werden. Versuche es erneut oder brich den Upload ab.",invalid:"PDF, JPEG oder PNG bis 10 MB auswählen.",none:"Kein Anhang.",saved:"Anhang bestätigt.",downloaded:"Download vorbereitet.",downloadError:"Der Anhang ist nicht verfügbar. Versuche es erneut.",confirm:"Diesen Anhang wirklich entfernen?"},
 ar:{title:"المرفق",choose:"اختر ملفًا",download:"تنزيل المرفق",remove:"إزالة المرفق",retry:"إعادة محاولة الرفع",cancel:"إلغاء الرفع",error:"لم يتم تأكيد المرفق. أعد المحاولة أو ألغِ الرفع.",invalid:"اختر PDF أو JPEG أو PNG حتى 10 ميغابايت.",none:"لا يوجد مرفق.",saved:"تم تأكيد المرفق.",downloaded:"تم تجهيز التنزيل.",downloadError:"المرفق غير متاح. حاول مرة أخرى.",confirm:"هل تريد إزالة هذا المرفق؟"},
} as const;
export function PublicationDocument({locale,record,editable=false,compact=false,disabled=false,onBusy,onPending,onUpdated}:{locale:Locale;record:PublishingEntry;editable?:boolean;compact?:boolean;disabled?:boolean;onBusy?:(value:boolean)=>void;onPending?:(value:boolean)=>void;onUpdated?:(value:PublishingEntry)=>void}){
  const {persona}=useAccountScope(),command=useSchoolCommand(persona),text=words[locale];
  const base=`/${record.kind==="event"?"events":"news"}/${record.id}/attachment` as const;
  const [file,setFile]=useState<PendingFile>(),[grant,setGrant]=useState<Grant>(),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[removing,setRemoving]=useState(false);
  const current=useRef<AbortController|null>(null),mounted=useRef(false);
  useLayoutEffect(()=>{
    mounted.current=true;
    const stop=()=>current.current?.abort();
    const resume=()=>{if(!current.current||current.current.signal.aborted){current.current=null;setBusy(false);onBusy?.(false);}};
    window.addEventListener("pagehide",stop);window.addEventListener("pageshow",resume);
    return()=>{window.removeEventListener("pagehide",stop);window.removeEventListener("pageshow",resume);mounted.current=false;stop();};
  },[]);
  const ready=record.document;
  const setWorking=(value:boolean)=>{setBusy(value);onBusy?.(value);};
  async function run(body:(signal:AbortSignal)=>Promise<void>,failureMessage:string=text.error){
    if(current.current)return;
    const controller=new AbortController();current.current=controller;setWorking(true);setError("");setNotice("");
    try{await body(controller.signal);}catch{if(!controller.signal.aborted)setError(failureMessage);}
    finally{if(current.current===controller){current.current=null;if(mounted.current)setWorking(false);}}
  }
  async function upload(selected:PendingFile,issued?:Grant){
    if(!editable||disabled)return;
    const valid=privateDocumentInput.safeParse({mime:selected.file.type,bytes:selected.file.size});
    if(!valid.success){setError(text.invalid);return;}
    setFile(selected);onPending?.(true);
    await run(async signal=>{
      const next=issued??await command(base,"POST",{...valid.data,revision:record.revision},privateDocumentGrant,selected.key);
      if(signal.aborted)return;
      setGrant(next);
      await putPrivateDocument("publication",next,selected.file,signal).catch(()=>false);
      if(signal.aborted)return;
      const result=await command(`${base}/${next.uploadId}`,"PATCH",{action:"finalize",revision:record.revision},resultSchema);
      if(signal.aborted)return;
      if(result.transfer.state!=="ready"||result.publication.id!==record.id||result.publication.document?.id!==next.uploadId||result.publication.revision<=record.revision)throw Error("Unconfirmed publication attachment");
      setFile(undefined);setGrant(undefined);onPending?.(false);setNotice(text.saved);onUpdated?.(result.publication);
    });
  }
  async function cancelUpload(){
    if(!editable||disabled||!file)return;
    await run(async signal=>{
      // The response to grant issuance may have been lost. Recover the exact
      // staged row before cancellation rather than leaving the one-active slot.
      const issued=grant??await command(base,"POST",{mime:file.file.type,bytes:file.file.size,revision:record.revision},privateDocumentGrant,file.key);
      if(signal.aborted)return;
      setGrant(issued);
      const result=await command(`${base}/${issued.uploadId}`,"PATCH",{action:"cancel",revision:record.revision},resultSchema);
      if(signal.aborted)return;
      if(result.transfer.state!=="cancelled"||result.publication.id!==record.id)throw Error("Unconfirmed cancellation");
      setGrant(undefined);setFile(undefined);onPending?.(false);setError("");
    });
  }
  async function remove(){
    if(!editable||disabled||!ready)return;
    await run(async signal=>{
      const result=await command(`${base}/${ready.id}`,"PATCH",{action:"remove",revision:record.revision},resultSchema);
      if(signal.aborted)return;
      if(result.transfer.state!=="cancelled"||result.publication.id!==record.id||result.publication.document||result.publication.revision<=record.revision)throw Error("Unconfirmed removal");
      setRemoving(false);onUpdated?.(result.publication);
    });
  }
  async function download(){
    if(!ready||disabled)return;
    await run(async signal=>{
      const blob=await downloadPrivateDocument(ready,async offset=>(await requestApi(`${base}/${ready.id}/chunk?offset=${offset}`,privateDocumentChunk,{
        signal,headers:{"X-School-Persona":persona},
      })).data,signal);
      if(signal.aborted)return;
      const href=URL.createObjectURL(blob),anchor=document.createElement("a");
      anchor.href=href;anchor.download="attachment."+(ready.mime==="application/pdf"?"pdf":ready.mime==="image/png"?"png":"jpg");
      try{anchor.click();setNotice(text.downloaded);}finally{window.setTimeout(()=>URL.revokeObjectURL(href),0);}
    },compact?text.downloadError:text.error);
  }
  if(!ready&&!editable&&!file)return null;
  if(compact&&!editable)return ready?<div className={guardianNewsStyles.attachment} data-publication-document aria-busy={busy}>
    <NativeButton className={guardianNewsStyles.action} busy={busy} busyLabel={locale==="ar"?"جارٍ تجهيز التنزيل":"Download wird vorbereitet"} disabled={disabled}
      onClick={()=>void download()}>{text.download}</NativeButton>
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  </div>:null;
  return <section className="auth-form" data-publication-document aria-busy={busy}>
    <h3>{text.title}</h3>
    {ready?<><p><bdi>{ready.mime} · {Math.ceil(ready.bytes/1024)} KB</bdi></p><NativeButton disabled={busy||disabled} onClick={()=>void download()}>{text.download}</NativeButton>
      {editable&&(!removing?<NativeButton disabled={busy||disabled} onClick={()=>setRemoving(true)}>{text.remove}</NativeButton>:<><p>{text.confirm}</p><NativeButton disabled={busy||disabled} onClick={()=>void remove()}>{text.remove}</NativeButton><NativeButton disabled={busy||disabled} onClick={()=>setRemoving(false)}>{text.cancel}</NativeButton></>)}</>
      :editable?<>{!file?<label>{text.choose}<input type="file" accept="application/pdf,image/jpeg,image/png" disabled={busy||disabled} onChange={event=>{const selected=event.currentTarget.files?.[0];event.currentTarget.value="";if(selected)void upload({file:selected,key:crypto.randomUUID()});}}/></label>:<><NativeButton disabled={busy||disabled} onClick={()=>void upload(file,grant)}>{text.retry}</NativeButton><NativeButton disabled={busy||disabled} onClick={()=>void cancelUpload()}>{text.cancel}</NativeButton></>}</>:<p>{text.none}</p>}
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  </section>;
}
