"use client";

import { useLayoutEffect,useRef,useState } from "react";
import { type Locale } from "@madrasty/contracts";
import { DirectStaffForm,type StaffProvisionReceipt } from "./DirectStaffForm";

/** A staff-invite grant is narrower than a school/academic management grant. */
export function StaffProvisionOnly({locale}:{locale:Locale}) {
  const [revision,setRevision]=useState(0);
  const [created,setCreated]=useState<StaffProvisionReceipt>();
  const receiptFocus=useRef<HTMLParagraphElement>(null);
  useLayoutEffect(()=>{if(created)receiptFocus.current?.focus()},[created,revision]);
  return <div className="calendar-layout family-single-panel">
    <div>
      {created&&<section data-staff-provision-receipt={created.staffId}><p role="status" tabIndex={-1} ref={receiptFocus}>{locale==="ar"?"تم إنشاء حساب المدرس.":"Das Lehrkraft-Konto wurde erstellt."}</p><p><bdi>{created.displayName}</bdi></p><p>{locale==="ar"?"تم إنشاء بيانات الدخول مباشرة، ولم تُرسل دعوة. لا يتضمن هذا الدور صلاحية إدارة التكليفات.":"Die Anmeldedaten wurden direkt erstellt. Es wurde keine Einladung gesendet. Diese Rolle darf Zuordnungen nicht verwalten."}</p></section>}
      <DirectStaffForm key={revision} locale={locale} role="teacher" canCreateAdmin={false} canAssignClasses={false} standalone
        saved={receipt=>{setCreated(receipt);setRevision(value=>value+1);}}
        cancel={()=>{setCreated(undefined);setRevision(value=>value+1);}}/>
    </div>
  </div>;
}
