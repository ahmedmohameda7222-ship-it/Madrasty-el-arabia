"use client";

import { useLayoutEffect,useRef,useState } from "react";
import { type Locale } from "@madrasty/contracts";
import { DirectStaffForm } from "./DirectStaffForm";

/** A staff-invite grant is narrower than a school/academic management grant. */
export function StaffProvisionOnly({locale}:{locale:Locale}) {
  const [revision,setRevision]=useState(0);
  const [created,setCreated]=useState(false);
  const receiptFocus=useRef<HTMLParagraphElement>(null);
  useLayoutEffect(()=>{if(created)receiptFocus.current?.focus()},[created,revision]);
  return <div className="calendar-layout family-single-panel">
    <div>
      {created&&<p role="status" tabIndex={-1} ref={receiptFocus}>{locale==="ar"?"تم إنشاء حساب المدرس.":"Das Lehrkraft-Konto wurde erstellt."}</p>}
      <DirectStaffForm key={revision} locale={locale} role="teacher" canCreateAdmin={false} canAssignClasses={false} standalone
        saved={()=>{setCreated(true);setRevision(value=>value+1);}}
        cancel={()=>{setCreated(false);setRevision(value=>value+1);}}/>
    </div>
  </div>;
}
