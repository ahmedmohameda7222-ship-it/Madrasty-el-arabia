"use client";

import { useEffect, useState } from "react";
import {SchoolLink} from "@/ui/SchoolLink";
import type { Locale } from "@madrasty/contracts";

export function OptionalInstallLink({locale}:{locale:Locale}) {
  const [standalone,setStandalone]=useState(false);
  useEffect(()=>{
    const mode=window.matchMedia("(display-mode: standalone)");
    const update=()=>setStandalone(mode.matches||(navigator as Navigator & {standalone?:boolean}).standalone===true);
    update();
    mode.addEventListener("change",update);
    return ()=>mode.removeEventListener("change",update);
  },[]);
  if(standalone)return null;
  return <SchoolLink className="plain-button optional-install-link" href={`/${locale}/install`}>{locale==="ar"?"تثبيت مدرستي العربية":"App installieren"}</SchoolLink>;
}
