"use client";
import {useState,type ComponentProps} from "react";
import type {Locale} from "@madrasty/contracts";
import {AccountIcon} from "@/ui/AccountIcon";
export function PasswordField({locale,...props}:Omit<ComponentProps<"input">,"type"> & {locale:Locale}){
 const [visible,setVisible]=useState(false);
 const label=locale==="ar"?(visible?"إخفاء كلمة السر":"إظهار كلمة السر"):(visible?"Passwort verbergen":"Passwort anzeigen");
 return <div className="password-field">
  <input {...props} type={visible?"text":"password"} dir="ltr" onChange={event=>{if(!event.currentTarget.value)setVisible(false);props.onChange?.(event)}}/>
  <button type="button" className="password-eye" aria-label={label} aria-pressed={visible} onClick={()=>setVisible(v=>!v)} disabled={props.disabled}><AccountIcon name={visible?"eyeOff":"eye"}/></button>
 </div>;
}
