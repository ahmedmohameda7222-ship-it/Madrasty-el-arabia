"use client";
import {useEffect,useId,useState} from "react";
import {z} from "zod";
import type {Locale} from "@madrasty/contracts";
import {ApiResponseError,requestApi} from "@/api/client";
import {webHeaders} from "@/api/client-headers";
import {useAccountScope} from "@/ui/AccountScope";

const availabilitySchema=z.object({available:z.array(z.boolean())});
export const numberTakenCopy=(locale:Locale)=>locale==="ar"?"رقم الطالب مستخدم بالفعل":"Diese Schülernummer ist bereits vergeben";
export const isOfficialNumberConflict=(error:unknown)=>error instanceof ApiResponseError&&error.status===409&&
  error.fields?.officialNumber==="error.student_number_taken";
const translateDigits=(value:string)=>value.replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)-(d.charCodeAt(0)<0x06f0?0x0660:0x06f0)));
const normalize=(value:string)=>{const trimmed=value.trim(),translated=translateDigits(trimmed);return /^[0-9]+$/.test(translated)?translated.replace(/^0+(?=[0-9])/,""):trimmed;};
const reserved=(value:string)=>/^MA-[0-9]{6,}$/i.test(translateDigits(value.trim()));
type State={key:string;kind:"ready";available:boolean[]}|{key:string;kind:"unavailable"|"forbidden"};
export function useOfficialStudentNumbers(raw:string[]){
  const actor=useAccountScope();
  const values=raw.map(value=>value.trim());
  const contentKey=JSON.stringify(values),key=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,contentKey]);
  const localDuplicates=values.map((value,i)=>!!value&&(reserved(value)||values.some((other,j)=>i!==j&&normalize(other)===normalize(value))));
  const hasLocal=localDuplicates.some(Boolean),hasNumbers=values.some(Boolean);
  const [generation,setGeneration]=useState(0),[result,setResult]=useState<State>();
  useEffect(()=>{
    setResult(undefined);
    if(!hasNumbers||hasLocal)return;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      const requested=(JSON.parse(contentKey) as string[]).filter(Boolean);
      requestApi("/school/students/official-number-availability",availabilitySchema,{
        method:"POST",headers:webHeaders(actor.persona),body:JSON.stringify({officialNumbers:requested}),signal:controller.signal,
      }).then(({data})=>{
        if(controller.signal.aborted)return;
        if(data.available.length!==requested.length){setResult({key,kind:"unavailable"});return;}
        setResult({key,kind:"ready",available:data.available});
      }).catch(error=>{
        if(controller.signal.aborted)return;
        setResult({key,kind:error instanceof ApiResponseError&&[401,403].includes(error.status)?"forbidden":"unavailable"});
      });
    },300);
    return()=>{clearTimeout(timer);controller.abort();};
  },[key,contentKey,actor.persona,hasNumbers,hasLocal,generation]);
  const current=result?.key===key?result:undefined;
  let index=0;
  const states=values.map((value,i)=>{
    if(!value)return "empty" as const;
    if(localDuplicates[i])return "taken" as const;
    if(hasLocal)return "pending" as const;
    if(!current)return "pending" as const;
    if(current.kind!=="ready")return current.kind;
    return current.available[index++]?"available" as const:"taken" as const;
  });
  return {states,blocked:states.some(state=>state==="pending"||state==="taken"||state==="forbidden"),refresh:()=>{setResult(undefined);setGeneration(n=>n+1);}};
}

export function OfficialStudentNumberField({locale,value,onChange,state}:{locale:Locale;value:string;onChange:(value:string)=>void;state:ReturnType<typeof useOfficialStudentNumbers>["states"][number]}){
  const ar=locale==="ar",feedback=useId();
  return <label>{ar?"رقم الطالب (اختياري)":"Schülernummer (optional)"}
    <input dir="ltr" name="officialNumber" maxLength={80} value={value}
      aria-invalid={state==="taken"||undefined} aria-describedby={feedback} onChange={event=>onChange(event.target.value)}/>
    <small id={feedback} role={state==="taken"||state==="forbidden"?"alert":"status"} className={state==="taken"||state==="forbidden"?"notice":"family-hint"}>
      {state==="taken"?numberTakenCopy(locale):state==="pending"?(ar?"جارٍ التحقق من رقم الطالب…":"Schülernummer wird geprüft…"):
        state==="forbidden"?(ar?"لا يمكن التحقق من الرقم بهذه الصلاحية.":"Die Nummer kann mit diesen Rechten nicht geprüft werden."):
        state==="unavailable"?(ar?"سيتم التحقق من الرقم عند الحفظ.":"Die Nummer wird beim Speichern geprüft."):
        state==="empty"?(ar?"يتم إنشاء رقم تلقائيًا إذا تركت الحقل فارغًا.":"Leer lassen für eine automatisch vergebene Nummer."):null}
    </small>
  </label>;
}
