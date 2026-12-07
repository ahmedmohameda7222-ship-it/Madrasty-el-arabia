"use client";
import {useEffect,useRef,useState,type ComponentProps} from "react";
import type {Locale} from "@madrasty/contracts";
import {AccountIcon} from "@/ui/AccountIcon";
export function PasswordField({locale,...props}:Omit<ComponentProps<"input">,"type"> & {locale:Locale}){
 const [visible,setVisible]=useState(false);
 const wrapper=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const form=wrapper.current?.closest("form");
  const hide=()=>setVisible(false);
  form?.addEventListener("reset",hide);
  form?.addEventListener("submit",hide);
  return()=>{form?.removeEventListener("reset",hide);form?.removeEventListener("submit",hide)};
 },[]);
 const label=locale==="ar"?(visible?"إخفاء كلمة السر":"إظهار كلمة السر"):(visible?"Passwort verbergen":"Passwort anzeigen");
 return <div ref={wrapper} className="password-field">
  <input {...props} type={visible?"text":"password"} dir="ltr" onChange={event=>{if(!event.currentTarget.value)setVisible(false);props.onChange?.(event)}}/>
  <button type="button" className="plain-button password-eye" aria-label={label} aria-pressed={visible} onClick={()=>setVisible(v=>!v)} disabled={props.disabled}><AccountIcon name={visible?"eyeOff":"eye"}/></button>
 </div>;
}
