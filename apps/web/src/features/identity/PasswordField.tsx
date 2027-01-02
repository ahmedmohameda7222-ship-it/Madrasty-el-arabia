"use client";
import {useEffect,useLayoutEffect,useId,useRef,useState,type ComponentProps} from "react";
import type {Locale} from "@madrasty/contracts";
import {AccountIcon} from "@/ui/AccountIcon";
import {NativeIconButton} from "@/ui/NativeControls";
export function PasswordField({locale,...props}:Omit<ComponentProps<"input">,"type"> & {locale:Locale}){
 const [visible,setVisible]=useState(false);
 // SSR controls cannot handle a user action before this boundary hydrates.
 const [ready,setReady]=useState(false);
 useLayoutEffect(()=>setReady(true),[]);
 const generatedId=useId();
 const inputId=props.id??generatedId;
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
  <input {...props} disabled={!ready||props.disabled} id={inputId} type={visible?"text":"password"} dir="ltr" onChange={event=>{if(!event.currentTarget.value)setVisible(false);props.onChange?.(event)}}/>
  <NativeIconButton className="password-eye" aria-label={label} aria-controls={inputId}
    aria-pressed={visible} onMouseDown={event=>{
      if(wrapper.current?.querySelector("input")===document.activeElement)event.preventDefault();
    }} onClick={()=>setVisible(v=>!v)} disabled={!ready||props.disabled}><AccountIcon name={visible?"eyeOff":"eye"}/></NativeIconButton>
 </div>;
}
