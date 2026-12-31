"use client";

import {SelectScopedAttachment,ScopedAttachmentDownload,stageSelectedDocument,type SelectedDocument} from "@/features/documents/ScopedAttachment";
import { ActiveTask } from "../../ui/ScreenMode";
import { NativeOverlay } from "../../ui/NativeOverlays";
import confirmationStyles from "../identity/ProfileEditor.module.css";
import { NativeActionGroup, NativeButton, NativeMultiline } from "../../ui/NativeControls";
import { useEffect, useRef, useState } from "react";
import { familyExcuseDay, familyExcuseCommandReceipt, type FamilyExcuseReceipt, type Locale } from "@madrasty/contracts";
import { ApiResponseError, requestApi } from "@/api/client";
import { useSchoolCommand } from "@/api/commands";
import { webHeaders } from "@/features/identity/SessionControls";
import { useAccountScope } from "@/ui/AccountScope";
import { activateAttendanceDrafts, excuseSlot, purgeAttendanceSlots, readPrivateDraft, writePrivateDraft, type CachedExcuse } from "./draft-store";
import { dictionary, localizedError } from "@/i18n";
import { TimetableRead, useTimetableRead } from "@/features/school/timetable/shared";

const words={
  ar:{title:"عذر الغياب",date:"يوم الغياب",apply:"اعرض اليوم",reason:"سبب الغياب",note:"ملاحظات إضافية (اختياري)",noteLabel:"ملاحظات إضافية",draft:"عذر غير مُرسل",
    submit:"إرسال العذر للمدرسة",withdraw:"سحب العذر",confirm:"تأكيد السحب",closed:"لا يمكن إرسال عذر لليوم ده.",
    pending:"تم استلام العذر",withdrawn:"تم سحب العذر",superseded:"تأكد الحضور الفعلي",notices:"أعذار اليوم",confirmed:"وصل العذر للمدرسة.",offline:"مسودات الأعذار على الجهاز",offlineSend:"أنت غير متصل بالإنترنت. لم يُرسل العذر إلى المدرسة؛ يمكنك إعادة المحاولة عند عودة الاتصال.",storage:"تعذّر حفظ المسودة على هذا الجهاز."},
  de:{title:"Abwesenheit entschuldigen",date:"Tag der Abwesenheit",apply:"Tag anzeigen",reason:"Grund der Abwesenheit",note:"Zusätzliche Anmerkungen (optional)",noteLabel:"Zusätzliche Anmerkungen",draft:"Entschuldigung nicht gesendet",
    submit:"Entschuldigung an die Schule senden",withdraw:"Entschuldigung zurückziehen",confirm:"Rücknahme bestätigen",closed:"Für diesen Tag kann keine Entschuldigung gesendet werden.",
    pending:"Entschuldigung eingegangen",withdrawn:"Entschuldigung zurückgezogen",superseded:"Ankunft bestätigt",notices:"Entschuldigungen für diesen Tag",confirmed:"Die Schule hat die Entschuldigung erhalten.",offline:"Entschuldigungsentwürfe auf dem Gerät",offlineSend:"Sie sind offline. Die Entschuldigung wurde nicht an die Schule gesendet. Versuchen Sie es erneut, sobald die Verbindung besteht.",storage:"Der Entwurf konnte auf diesem Gerät nicht gespeichert werden."},
} as const;

type ExcuseDraft = CachedExcuse & {note?:string;inFlight?:{key:string;reason:string;note?:string;documentId?:string}};

export function FamilyExcuse({locale,child,initialDate}:{locale:Locale;child:string;initialDate?:string}){
  const text=words[locale],common=dictionary(locale),command=useSchoolCommand("guardian"),actor=useAccountScope();
  const base=`/children/${child}/attendance/excuses` as const;
  const [day,setDay]=useState(initialDate??"");
  const [dateInput,setDateInput]=useState(initialDate??"");
  const [drafts,setDrafts]=useState<Record<string,{reason:string;note:string}>>({});
  const [attachment,setAttachment]=useState<{day:string;selected:SelectedDocument}>();
  const latestActor=useRef(actor);latestActor.current=actor;
  const sameActor=()=>latestActor.current.accountId===actor.accountId&&latestActor.current.sessionId===actor.sessionId&&latestActor.current.persona===actor.persona;
  const [storageUnavailable,setStorageUnavailable]=useState(false);
  const records=useRef(new Map<string,ExcuseDraft>());
  const presentationLocale=useRef(locale);presentationLocale.current=locale;
  const saveTail=useRef(Promise.resolve(true));
  const [pendingKind,setPendingKind]=useState<"send"|"withdraw"|null>(null);
  const busy=pendingKind!==null;
  const [refresh,setRefresh]=useState(0);
  const [withdraw,setWithdraw]=useState<FamilyExcuseReceipt>();
  const withdrawOpener=useRef<HTMLElement|null>(null);
  const [feedback,setFeedback]=useState<{text:string;problem:boolean;field?:"reason"|"note"}>();
  const view=useTimetableRead(day?`${base}?date=${day}`:base,familyExcuseDay,refresh);
  const knownDay=view.value?.data?.schoolDate;
  const lost=view.value?.error instanceof ApiResponseError && [401,403,404].includes(view.value.error.status);

  useEffect(()=>{
    if(lost){
      records.current.clear();setDrafts({});setFeedback(undefined);setWithdraw(undefined);
      void saveTail.current.catch(()=>false).then(()=>purgeAttendanceSlots(actor,`excuse/${child}/`));
    }
  },[actor,child,lost]);
  useEffect(()=>{
    const reload=()=>setRefresh((count)=>count+1);
    window.addEventListener("focus",reload);
    window.addEventListener("online",reload);
    return ()=>{window.removeEventListener("focus",reload);window.removeEventListener("online",reload);};
  },[]);

  useEffect(()=>{
    if(!busy&&feedback?.field)document.getElementById("excuse-"+feedback.field)?.focus();
  },[busy,feedback]);

  function save(record:ExcuseDraft){
    records.current.set(record.schoolDate,record);
    setDrafts((state)=>({...state,[record.schoolDate]:{reason:record.reason,note:record.note??""}}));
    const promise=saveTail.current.catch(()=>false).then(()=>writePrivateDraft(actor,excuseSlot(child,record.schoolDate),record));
    saveTail.current=promise;
    void promise.then((ok)=>setStorageUnavailable(!ok));
    return promise;
  }

  useEffect(()=>{
    const confirmed=view.value?.data;
    if(!confirmed)return;
    let active=true;
    const date=confirmed.schoolDate;
    void activateAttendanceDrafts(actor,presentationLocale.current).then(async()=>{
      const old=records.current.get(date)??await readPrivateDraft<ExcuseDraft>(actor,excuseSlot(child,date));
      if(!active)return;
      const already=old?.inFlight&&confirmed.receipts.some((receipt)=>receipt.reason===old.inFlight?.reason&&(receipt.note??"")===(old.inFlight?.note??"")&&(receipt.document?.id??undefined)===old.inFlight?.documentId&&receipt.state==="pending");
      await save({kind:"excuse",schoolDate:date,child:confirmed.child,confirmedAt:new Date().toISOString(),
        teachingDay:confirmed.teachingDay,validUntil:Date.parse(actor.expiresAt??""),reason:already?"":old?.reason??"",note:already?"":old?.note??"",inFlight:already?undefined:old?.inFlight});
    });
    return ()=>{active=false;};
  },[actor,child,view.value?.data]);

  async function change(kind:"send"|"withdraw",action:()=>Promise<void>){
    setPendingKind(kind);
    setFeedback(undefined);
    try{await action();}
    catch(error){
      setFeedback({text:error instanceof ApiResponseError?localizedError(locale,error.messageKey):common["error.unavailable"],problem:true,
        field:kind==="send"&&error instanceof ApiResponseError?(error.fields?.reason?"reason":error.fields?.note?"note":undefined):undefined});
    }finally{setPendingKind(null);setWithdraw(undefined);setRefresh((count)=>count+1);}
  }

  return <>
    <h1>{text.title}</h1>
    <form className="auth-form auth-card family-excuse-date" onSubmit={(event)=>{
      event.preventDefault();setDay(dateInput||knownDay||"");setWithdraw(undefined);setFeedback(undefined);
    }}>
      <label>{text.date}<input type="date" value={dateInput||knownDay||""} onChange={(event)=>setDateInput(event.target.value)}/></label>
      <NativeButton type="submit" disabled={busy}>{text.apply}</NativeButton>
      <a className="plain-button" href="/offline/attendance.html">{text.offline}</a>
    </form>
    <TimetableRead locale={locale} result={view} shape="excuse">{(record)=>{
      const date=record.schoolDate,{reason,note}=drafts[date]??{reason:"",note:""};
      const active=record.receipts.some((item)=>item.state==="pending");
      const withdrawItem=record.receipts.find(item=>item.withdrawable&&item.id===withdraw?.id);
      const showReason=record.teachingDay&&!active&&records.current.has(date);
      return <section className="auth-card auth-form guardian-excuse-editor">
        <h2><bdi>{record.child.displayName}</bdi></h2>
        <bdi dir="ltr">{date}</bdi>
        {showReason&&<form className="auth-form" onSubmit={(event)=>{
          event.preventDefault();
          if(busy||!reason.trim())return;
          if(!navigator.onLine){setFeedback({text:text.offlineSend,problem:true});return;}
          void change("send",async()=>{
            const original=records.current.get(date);
            if(!original)return;
            if(!navigator.onLine){setFeedback({text:text.offlineSend,problem:true});return;}
            const trimmedNote=note.trim();
            const upload=attachment?.day===date?await stageSelectedDocument("attendance",child,date,attachment.selected,command):original.inFlight?.documentId;
            if(!sameActor())return;
            const body={schoolDate:date,reason:reason.trim(),...(trimmedNote?{note:trimmedNote}:{}),...(upload?{documentId:upload}:{})};
            const attempt=original.inFlight?.reason===body.reason&&(original.inFlight?.note??"")===trimmedNote&&original.inFlight?.documentId===upload?original.inFlight:{key:crypto.randomUUID(),reason:body.reason,...(trimmedNote?{note:trimmedNote}:{}),...(upload?{documentId:upload}:{})};
            if(!await save({...original,inFlight:attempt})){setFeedback({text:text.storage,problem:true});return;}
            await requestApi(base,familyExcuseCommandReceipt,{method:"POST",
              headers:{...webHeaders("guardian"),"Idempotency-Key":attempt.key},body:JSON.stringify(body)});
            await save({...original,reason:"",note:"",inFlight:undefined});
            setAttachment(undefined);setFeedback({text:text.confirmed,problem:false});
          });
        }}>
          <ActiveTask/>
          <label>{text.reason}<NativeMultiline required disabled={busy} id="excuse-reason" value={reason} maxLength={500}
            aria-invalid={feedback?.field==="reason"} aria-describedby={feedback?.field==="reason"?"excuse-reason-error":undefined}
            onChange={(event)=>{const before=records.current.get(date);if(before)void save({...before,reason:event.target.value});}}/></label>
          {feedback?.field==="reason"&&<p id="excuse-reason-error" role="alert">{feedback.text}</p>}
          <label>{text.note}<NativeMultiline disabled={busy} id="excuse-note" value={note} maxLength={500}
            aria-invalid={feedback?.field==="note"} aria-describedby={feedback?.field==="note"?"excuse-note-error":undefined}
            onChange={(event)=>{const before=records.current.get(date);if(before)void save({...before,note:event.target.value});}}/></label>
          {feedback?.field==="note"&&<p id="excuse-note-error" role="alert">{feedback.text}</p>}
          {records.current.get(date)?.inFlight?.documentId&&!attachment&&<><p>{locale==="ar"?"مرفق مؤكد من المحاولة السابقة.":"Bestätigter Anhang des vorherigen Versuchs."}</p><NativeButton type="button" disabled={busy} onClick={()=>{const before=records.current.get(date);if(before)void save({...before,inFlight:undefined});}}>{locale==="ar"?"المتابعة دون المرفق السابق":"Ohne vorherigen Anhang fortfahren"}</NativeButton></>}
          <SelectScopedAttachment locale={locale} selected={attachment?.day===date?attachment.selected:undefined} disabled={busy} onSelect={selected=>setAttachment(selected?{day:date,selected}:undefined)}/>
          {(reason||note)&&<p role="status">{text.draft}</p>}
          <NativeActionGroup>
            <NativeButton type="submit" variant="primary" busy={pendingKind==="send"} busyLabel={common.pending} disabled={busy||!reason.trim()}>{text.submit}</NativeButton>
          </NativeActionGroup>
        </form>}
        {storageUnavailable&&<p role="alert">{text.storage}</p>}
        {!record.teachingDay&&<p role="status">{text.closed}</p>}
        {record.receipts.length>0&&<>
          <h3>{text.notices}</h3>
          <ul className="group-list">{record.receipts.map((item)=><li key={item.id} className="timetable-day">
            <strong>{text[item.state]}</strong>
            <p><bdi>{item.reason}</bdi></p>
            {item.note&&<><strong>{text.noteLabel}</strong><p><bdi>{item.note}</bdi></p></>}
            {item.document&&<ScopedAttachmentDownload locale={locale} namespace="attendance" entity={item.id} child={child} document={item.document} disabled={busy}/>}
            <bdi>{new Date(item.submittedAt).toLocaleString(locale==="ar"?"ar":"de-DE")}</bdi>
            {item.withdrawable&&<NativeActionGroup>
              <NativeButton disabled={busy} onClick={event=>{withdrawOpener.current=event.currentTarget;setWithdraw(item)}}>{text.withdraw}</NativeButton>
            </NativeActionGroup>}
          </li>)}</ul>
        </>}
        {feedback&&!(showReason&&feedback.field)&&<p role={feedback.problem?"alert":"status"}>{feedback.text}</p>}
        <NativeOverlay open={!!withdrawItem||pendingKind==="withdraw"} trigger={withdrawOpener} restoreFallback
          className={confirmationStyles.discardConfirmation} aria-label={text.withdraw}
          onDismiss={()=>{if(!busy)setWithdraw(undefined)}}>
          <h2>{text.withdraw}</h2>
          <NativeActionGroup>
            <NativeButton autoFocus disabled={busy} onClick={()=>setWithdraw(undefined)}>{locale==="ar"?"إلغاء":"Abbrechen"}</NativeButton>
            <NativeButton variant="destructive" busy={pendingKind==="withdraw"} busyLabel={common.pending} disabled={busy||!withdrawItem||!withdraw}
              onClick={()=>{if(withdrawItem&&withdraw&&!busy)void change("withdraw",async()=>{
                await command(`${base}/${withdrawItem.id}/withdraw`,"POST",{revision:withdraw.revision},familyExcuseCommandReceipt);
                setFeedback({text:text.withdrawn,problem:false});
              })}}>{text.confirm}</NativeButton>
          </NativeActionGroup>
        </NativeOverlay>
      </section>;
    }}</TimetableRead>
  </>;
}
