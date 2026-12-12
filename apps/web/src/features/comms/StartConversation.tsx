"use client";

import { AsyncRegion } from "@/ui/AsyncSurface";
import { NativeButton } from "@/ui/NativeControls";
import { useState } from "react";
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

export function StartConversation({locale,target,context,label,personalOnly=false}:{
  locale:Locale;target:DirectoryTarget;context?:ThreadReference;label?:string;personalOnly?:boolean;
}){
  const router=useRouter(),{persona}=useAccountScope(),command=useSchoolCommand(persona);
  const [sendAs,setSendAs]=useState<"school"|"personal">(personalOnly?"personal":"school");
  const choose=persona==="admin"&&target.kind==="person"&&!context;
  const [pending,setPending]=useState(false),[error,setError]=useState("");
  async function open(){
    if(pending)return;
    setPending(true);setError("");
    try{
      const value=await command("/threads","POST",{target,context,...(choose?{sendAs}:{})},threadReceipt);
      router.push(`/${locale}/school/messages?thread=${value.threadId}`);
    }catch(problem){setError(timetableError(locale,problem));}
    finally{setPending(false);}
  }
  return <>
    {choose&&<label>{locale==="ar"?"إرسال باسم":"Senden als"}<select disabled={pending} value={sendAs} onChange={e=>setSendAs(e.target.value as typeof sendAs)}>
      {!personalOnly&&<option value="school">{locale==="ar"?"إدارة المدرسة":"Schulverwaltung"}</option>}
      <option value="personal">{locale==="ar"?"باسمي الشخصي (خاص)":"Mein Name (privat)"}</option>
    </select></label>}
    <NativeButton busy={pending} busyLabel={locale==="ar"?"جارٍ فتح المحادثة":"Unterhaltung wird geöffnet"} onClick={()=>void open()}>
      {label??(context?.kind==="attendance"?copy[locale].attendance:copy[locale].start)}
    </NativeButton>
    {error&&<p role="alert">{error}</p>}
  </>;
}
export function HomeworkConversation({locale,homework}:{locale:Locale;homework:string}){
  const [open,setOpen]=useState(false),text=copy[locale];
  const contacts=useTimetableRead(open?`/academics/homework/${homework}/thread-targets`:null,options);
  return <>
    <button type="button" className="plain-button" aria-expanded={open} onClick={()=>setOpen((old)=>!old)}>{text.homework}</button>
    {open&&<AsyncRegion shape="directory"><TimetableRead locale={locale} result={contacts}>{(items)=>items.length?<ul className="group-list">
      {items.map((item)=><li key={item.id}>
        <StartConversation locale={locale} target={{kind:"person",id:item.id}} context={{kind:"homework",id:homework}} label={item.displayName}/>
      </li>)}
    </ul>:<p>{text.empty}</p>}</TimetableRead></AsyncRegion>}
  </>;
}
