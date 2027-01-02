"use client";
import {useEffect,useRef,useState} from "react";
import {newPasswordChecks,newPasswordMinimum,newPasswordMaximum,type Locale} from "@madrasty/contracts";
import styles from "./PasswordChecklist.module.css";
const labels={de:{length:`${newPasswordMinimum}–${newPasswordMaximum} Zeichen`,upper:"Ein Großbuchstabe (A–Z)",lower:"Ein Kleinbuchstabe (a–z)",digit:"Eine Ziffer (0–9)",symbol:"Ein Sonderzeichen (z. B. ! oder @)",match:"Passwörter stimmen überein",met:"Erfüllt",unmet:"Nicht erfüllt"},ar:{length:`${newPasswordMinimum.toLocaleString("ar-EG")} خانات على الأقل (حتى ${newPasswordMaximum.toLocaleString("ar-EG")})`,upper:"حرف لاتيني كبير (\u2066A–Z\u2069)",lower:"حرف لاتيني صغير (\u2066a–z\u2069)",digit:"رقم (\u20660–9\u2069)",symbol:"رمز خاص (مثل ! أو @)",match:"كلمتا السر متطابقتان",met:"مستوفى",unmet:"غير مستوفى"}} as const;
export function PasswordChecklist({locale,id,passwordName,confirmationName}:{locale:Locale;id:string;passwordName:string;confirmationName:string}){
 const root=useRef<HTMLUListElement>(null);
 const [checks,setChecks]=useState({...newPasswordChecks(""),match:false});
 useEffect(()=>{
  const form=root.current?.closest("form");if(!form)return;
  const read=()=>{const password=(form.elements.namedItem(passwordName) as HTMLInputElement|null)?.value??"";const confirmation=(form.elements.namedItem(confirmationName) as HTMLInputElement|null)?.value??"";
    const next={...newPasswordChecks(password),match:password.length>0&&password===confirmation};
    setChecks(old=>Object.keys(next).every(key=>old[key as keyof typeof old]===next[key as keyof typeof next])?old:next);};
  let resetFrame=0;
  const reset=()=>{cancelAnimationFrame(resetFrame);resetFrame=requestAnimationFrame(read);};
  read();form.addEventListener("input",read);form.addEventListener("change",read);form.addEventListener("reset",reset);
  return()=>{cancelAnimationFrame(resetFrame);form.removeEventListener("input",read);form.removeEventListener("change",read);form.removeEventListener("reset",reset);};
 },[passwordName,confirmationName]);
 return <ul ref={root} id={id} className={styles.rules} aria-live="polite">{(Object.keys(checks) as (keyof typeof checks)[]).map(key=><li key={key} id={`${id}-${key}`} data-password-rule={key} data-met={checks[key]} className={styles.rule}><span aria-hidden="true">{checks[key]?"✓":"✕"}</span><span>{labels[locale][key]}<span className={styles.srOnly}> — {checks[key]?labels[locale].met:labels[locale].unmet}</span></span></li>)}</ul>;
}
