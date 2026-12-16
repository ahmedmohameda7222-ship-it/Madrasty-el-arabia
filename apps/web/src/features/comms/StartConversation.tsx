"use client";

import { AsyncRegion } from "@/ui/AsyncSurface";
import { NativeButton } from "@/ui/NativeControls";
import { useEffect,useId,useRef,useState } from "react";
import { useRouter } from "next/navigation";
import { homeworkContact,threadReceipt,type DirectoryTarget,type Locale,type ThreadReference } from "@madrasty/contracts";
import { useSchoolCommand } from "@/api/commands";
import { TimetableRead,timetableError,useTimetableRead } from "@/features/school/timetable/shared";
import { useAccountScope } from "@/ui/AccountScope";

const options=homeworkContact.array();
const copy={
  ar:{start:"افتح محادثة",homework:"اسأل عن الواجب",attendance:"راسل شؤون الطلبة",empty:"معلّم المادة غير متاح للمراسلة حاليًا."},
  de:{start:"Unterhaltung öffnen",homework:"Zur Hausaufgabe nachfragen",attendance:"Schulbüro kontaktieren",empty:"Die Lehrkraft ist derzeit für Nachrichten nicht verfügbar."},
} as const;

export function StartConversation({locale,target,context,label,personalOnly=false,onPending,enabled=true,acquire}:{
  locale:Locale;target:DirectoryTarget;context?:ThreadReference;label?:string;personalOnly?:boolean;onPending?:(value:boolean)=>void;enabled?:boolean;acquire?:()=>boolean;
}){
  const router=useRouter(),{persona}=useAccountScope(),command=useSchoolCommand(persona);
  const [sendAs,setSendAs]=useState<"school"|"personal">(personalOnly?"personal":"school");
  const choose=persona==="admin"&&target.kind==="person"&&!context;
  const [pending,setPending]=useState(false),[error,setError]=useState("");
  const pendingRef=useRef(false), mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
  async function open(){
    if(pendingRef.current)return;
    if(!enabled||acquire&&!acquire())return;
    pendingRef.current=true;setPending(true);onPending?.(true);setError("");
    try{
      const value=await command("/threads","POST",{target,context,...(choose?{sendAs}:{})},threadReceipt);
      if(mounted.current)router.push(`/${locale}/school/messages?thread=${value.threadId}`);
    }catch(problem){if(mounted.current)setError(timetableError(locale,problem));}
    finally{pendingRef.current=false;if(mounted.current)setPending(false);onPending?.(false);}
  }
  return <>
    {choose&&<label>{locale==="ar"?"إرسال باسم":"Senden als"}<select disabled={pending} value={sendAs} onChange={e=>setSendAs(e.target.value as typeof sendAs)}>
      {!personalOnly&&<option value="school">{locale==="ar"?"إدارة المدرسة":"Schulverwaltung"}</option>}
      <option value="personal">{locale==="ar"?"باسمي الشخصي (خاص)":"Mein Name (privat)"}</option>
    </select></label>}
    <NativeButton disabled={!enabled} busy={pending} busyLabel={locale==="ar"?"جارٍ فتح المحادثة":"Unterhaltung wird geöffnet"} onClick={()=>void open()}>
      {label??(context?.kind==="attendance"?copy[locale].attendance:copy[locale].start)}
    </NativeButton>
    {error&&<p role="alert">{error}</p>}
  </>;
}
export function HomeworkConversation({locale,homework,onPending}:{locale:Locale;homework:string;onPending?:(pending:boolean)=>void}){
  const [open,setOpen]=useState(false),[pending,setPending]=useState<string>(),text=copy[locale],region=useId();
  const active=useRef<string|undefined>(undefined);
  const contacts=useTimetableRead(open?`/academics/homework/${homework}/thread-targets`:null,options);
  const ready=!!contacts.value?.data&&!contacts.value.error&&!contacts.pending;
  function begin(id:string){
    if(!ready||active.current||!contacts.value?.data?.some(contact=>contact.id===id))return false;
    active.current=id;setPending(id);return true;
  }
  return <>
    <NativeButton disabled={!!pending} aria-expanded={open} aria-controls={open?region:undefined} onClick={()=>{if(!active.current)setOpen(old=>!old);}}>{text.homework}</NativeButton>
    {open&&<div id={region}><AsyncRegion shape="directory"><TimetableRead locale={locale} result={contacts} shape="directory" showRefresh>{items=>items.length?<ul className="group-list">
      {[...new Map(items.map(item=>[item.id,item])).values()].map(item=><li key={item.id}>
        <StartConversation locale={locale} target={{kind:"person",id:item.id}} context={{kind:"homework",id:homework}} label={item.displayName}
          enabled={ready&&(!pending||pending===item.id)} acquire={()=>begin(item.id)} onPending={busy=>{
            if(!busy&&active.current===item.id){active.current=undefined;setPending(undefined);}
            onPending?.(busy);
          }}/>
      </li>)}
    </ul>:<p>{text.empty}</p>}</TimetableRead></AsyncRegion></div>}
  </>;
}
