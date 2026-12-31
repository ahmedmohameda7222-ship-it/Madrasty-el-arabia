"use client";

import {ScopedAttachmentDownload} from "@/features/documents/ScopedAttachment";
import { ActiveTask } from "../../ui/ScreenMode";
import { NativeButton, NativeChoiceRow, NativeSurface } from "../../ui/NativeControls";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { attendanceRowDetail, type AttendanceRow, type Locale } from "@madrasty/contracts";
import { ApiResponseError, requestApi } from "@/api/client";
import { useSchoolCommand } from "@/api/commands";
import { dictionary, localizedError } from "@/i18n";
import { useAccountScope } from "@/ui/AccountScope";
import { TimetableRead, useTimetableRead } from "@/features/school/timetable/shared";

const words={
  ar:{details:"تفاصيل الحالة",reason:"العذر من ولي الأمر",note:"ملاحظات إضافية",arrival:"تأكيد الحضور الفعلي",present:"وصل في الموعد",late:"وصل متأخر",
    confirm:"سجّل الحضور الفعلي",changed:"تغيّرت الحالة. راجع الحالة الحالية وأكّد الحضور مرة أخرى.",
    recorded:"تم تسجيل الحضور الفعلي.",protected:"سبب العذر متاح للموظف المختص."},
  de:{details:"Eintrag ansehen",reason:"Entschuldigung der Familie",note:"Zusätzliche Anmerkungen",arrival:"Tatsächliche Ankunft bestätigen",present:"Pünktlich eingetroffen",late:"Verspätet eingetroffen",
    confirm:"Tatsächliche Ankunft erfassen",changed:"Der Eintrag wurde geändert. Prüfen Sie ihn und bestätigen Sie die Ankunft erneut.",
    recorded:"Die tatsächliche Ankunft wurde erfasst.",protected:"Der Grund ist für die zuständige Person sichtbar."},
} as const;

type RowSnapshot=ReturnType<typeof attendanceRowDetail.parse>;

export function RowDetails({locale,id,sheetId,markable,changed,revision,authority,canOpen,inheritedBusy=false,dispatch,onOpenChange}:{
  locale:Locale;id:string;sheetId:string;markable:boolean;changed:(row:AttendanceRow)=>void;revision:number;
  authority:boolean;canOpen:boolean;inheritedBusy?:boolean;dispatch:(run:()=>Promise<void>)=>Promise<void>;onOpenChange?:(open:boolean)=>void;
}){
  const text=words[locale],common=dictionary(locale),{persona}=useAccountScope(),command=useSchoolCommand(persona);
  const [open,setOpen]=useState(false);
  const [picked,setPicked]=useState<"present"|"late">();
  const [review,setReview]=useState<number>();
  const [refresh,setRefresh]=useState(0);
  const [pending,setPending]=useState(false);
  const [message,setMessage]=useState<{text:string;error:boolean}>();
  const [restoreFocus,setRestoreFocus]=useState(false);
  const openedFrom=useRef<HTMLButtonElement|null>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  const pin=useRef(false);
  const path=`/attendance/rows/${id}` as const;
  const load=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<RowSnapshot>>)=>{
    const {data}=await read(path);
    if(data.row.id!==id||data.sheetId!==sheetId)throw new ApiResponseError(404,"not_found","error.notFound");
    return data;
  },[id,sheetId]);
  const details=useTimetableRead(open?`${path}?detail=private`:null,attendanceRowDetail,refresh,load,false,!authority);
  const current=authority&&details.value?.readRevision===refresh&&!details.pending&&!details.value?.error;
  const live=useRef({current,markable,revision});
  live.current={current,markable,revision};
  useEffect(()=>{
    if(open){setReview(undefined);setRefresh(count=>count+1);}
  },[open,revision]);
  useLayoutEffect(()=>{if(open)heading.current?.focus({preventScroll:true});},[open]);
  useLayoutEffect(()=>{
    if(restoreFocus&&!open){
      if(openedFrom.current?.isConnected&&!openedFrom.current.disabled)openedFrom.current.focus({preventScroll:true});
      else document.getElementById("daily-attendance-sheet-heading")?.focus({preventScroll:true});
      setRestoreFocus(false);
    }
  },[open,restoreFocus]);

  function close(){
    if(pin.current||pending)return;
    setOpen(false);onOpenChange?.(false);setReview(undefined);setPicked(undefined);setMessage(undefined);setRestoreFocus(true);
  }
  async function submit(status:"present"|"late",expected:number){
    if(pin.current||inheritedBusy||!live.current.current||!live.current.markable||live.current.revision!==expected)return;
    await dispatch(async()=>{
      if(pin.current||!live.current.current||!live.current.markable||live.current.revision!==expected)return;
      pin.current=true;setPending(true);setMessage(undefined);
      try{
        const updated=await command(`${path}/confirm-arrival`,"POST",{status,revision:expected,confirm:true},attendanceRowDetail);
        if(updated.row.id!==id||updated.sheetId!==sheetId||updated.row.status!==status||!updated.row.confirmedArrivalAt)
          throw new ApiResponseError(422,"unavailable","error.unavailable");
        changed(updated.row);
        setMessage({text:text.recorded,error:false});
        setRefresh(count=>count+1);
      }catch(error){
        const stale=error instanceof ApiResponseError&&error.code==="stale_revision";
        setMessage({text:stale?text.changed:error instanceof ApiResponseError
          ?localizedError(locale,error.messageKey):common["error.unavailable"],error:true});
        if(error instanceof ApiResponseError&&[401,403,404,409].includes(error.status))setRefresh(count=>count+1);
      }finally{pin.current=false;setPending(false);setReview(undefined);}
    });
  }

  if(!open)return canOpen?<NativeButton disabled={!authority||inheritedBusy} onClick={event=>{
    openedFrom.current=event.currentTarget;setOpen(true);onOpenChange?.(true);
  }}>{text.details}</NativeButton>:null;
  return <section className="attendance-row-detail auth-form">
    <h4 ref={heading} tabIndex={-1}>{text.details}</h4>
    <NativeButton disabled={pending} onClick={close}>{common.close}</NativeButton>
    {message&&<p role={message.error?"alert":"status"}>{message.text}</p>}
    {!authority&&!pending&&<p role="status">{common.loading}</p>}
    {authority&&<TimetableRead locale={locale} result={details} shape="detail" showRefresh>{({row,excuseReason,excuseNote,excuseDocument})=><>
      {(authority&&current&&(excuseReason||row.locked))&&<NativeSurface>
        {excuseReason?<><h5>{text.reason}</h5><p><bdi>{excuseReason}</bdi></p>{excuseNote&&<><h5>{text.note}</h5><p><bdi>{excuseNote}</bdi></p></>}{excuseDocument&&<ScopedAttachmentDownload locale={locale} namespace="attendance" entity={row.id} document={excuseDocument}/>}</>:<p>{text.protected}</p>}
      </NativeSurface>}
      {markable&&!row.confirmedArrivalAt&&<>
        {(picked||pending)&&<ActiveTask/>}
        {current&&row.revision!==revision?<p role="alert">{text.changed}</p>:null}
        <fieldset disabled={pending||inheritedBusy||!current||row.revision!==revision}>
          <legend>{text.arrival}</legend>
          {(["present","late"] as const).map(status=><NativeChoiceRow key={status} kind="radio" name={`arrival-${id}`} checked={picked===status}
            onChange={()=>{setPicked(status);setReview(undefined);}}>{text[status]}</NativeChoiceRow>)}
        </fieldset>
        {picked&&review!==row.revision&&<NativeButton disabled={pending||inheritedBusy||!current||row.revision!==revision}
          onClick={()=>setReview(row.revision)}>{text.arrival}</NativeButton>}
        {picked&&review===row.revision&&<NativeButton variant="primary" busy={pending} busyLabel={common.pending}
          disabled={!current||row.revision!==revision||inheritedBusy} onClick={()=>void submit(picked,review)}>{text.confirm}</NativeButton>}
      </>}
      {row.confirmedArrivalAt&&<p>{text.recorded}</p>}
    </>}</TimetableRead>}
  </section>;
}
