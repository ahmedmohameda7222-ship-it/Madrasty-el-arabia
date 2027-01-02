"use client";

import {useCallback,useId,useLayoutEffect,useRef,useState,type FormEvent,type RefObject} from "react";
import {z} from "zod";
import {examChangePublished,examSavePublishedReceipt,examCreatePublished,examCreatePublishedReceipt,examKind,examRoom,examScheduleOptions,type Locale,type ExamEntry} from "@madrasty/contracts";
import {ApiResponseError,requestApi} from "@/api/client";
import {useSchoolCommand} from "@/api/commands";
import {dictionary} from "@/i18n";
import {useAccountScope} from "@/ui/AccountScope";
import {ActiveTask} from "@/ui/ScreenMode";
import {NativeActionGroup,NativeButton,NativeScopeSelect,NativeSurface} from "@/ui/NativeControls";
import {AsyncSurface} from "@/ui/AsyncSurface";
import {TimetableRead,timetableError,useTimetableRead} from "@/features/school/timetable/shared";
import {scoreInput,useAcademicDraftExit,type AcademicDraftExitGate} from "./shared";
import {examCopy} from "./exam-copy";
import {examOccurrenceKey,examOptionsValid,exactExamOccurrence} from "./teacher-exam-model";
import css from "./TeacherExams.module.css";

type Options=z.infer<typeof examScheduleOptions>;

type Intent=z.infer<typeof examCreatePublished>|z.infer<typeof examChangePublished>;
const roomRows=examRoom.array();
const copy={de:{heading:"Neue Prüfung",date:"Unterrichtstag",lesson:"Unterrichtsstunde",manual:"Eigener Termin",room:"Raum",noRoom:"Kein Raum festgelegt",noDate:"Keine berechtigten Unterrichtstage verfügbar.",review:"Termin veröffentlichen",confirm:"Veröffentlichung bestätigen",back:"Angaben ändern",summary:"Termin prüfen",noLesson:"Keine passende Unterrichtsstunde an diesem Tag."},ar:{heading:"امتحان جديد",date:"اليوم الدراسي",lesson:"الحصة الدراسية",manual:"موعد مخصص",room:"القاعة",noRoom:"لم تُحدَّد قاعة",noDate:"لا توجد أيام دراسية مسموح بها.",review:"نشر الموعد",confirm:"تأكيد النشر",back:"تعديل البيانات",summary:"مراجعة الموعد",noLesson:"لا توجد حصة مطابقة في هذا اليوم."}} as const;
const day=(value:string,locale:Locale)=>new Intl.DateTimeFormat(locale==="de"?"de-DE":"ar-EG",{dateStyle:"full",timeZone:"UTC"}).format(new Date(value+"T12:00:00Z"));
const roomText=(room:z.infer<typeof examRoom>,locale:Locale)=>`${room.code} · ${locale==="ar"?room.nameAr:room.nameDe}`;
const empty={title:"",date:"",time:"",kind:"written" as "written"|"oral",maxScore:"",roomId:"",slotKey:""};

export function TeacherExamCreate({locale,offering,context,item,current,gate,cancel,saved,reload}:{locale:Locale;offering:string;context:string;item?:ExamEntry;current:boolean;gate:RefObject<AcademicDraftExitGate|null>;cancel:()=>void;saved:(id:string)=>void;reload:()=>void}){
 const t=copy[locale],text=examCopy[locale],labels=dictionary(locale),actor=useAccountScope(),command=useSchoolCommand(actor.persona);
 const [baseline]=useState(item),[initial]=useState(()=>item?{title:item.title,date:item.date,time:item.time??"",kind:item.kind,maxScore:String(item.maxScore),roomId:item.roomId??"",slotKey:""}:empty);
 const [draft,setDraft]=useState(initial),[review,setReview]=useState<{intent:Intent;room?:z.infer<typeof examRoom>}>(),[busy,setBusy]=useState(false),[error,setError]=useState(""),[fieldError,setFieldError]=useState<string>();
 const flight=useRef(false),form=useRef<HTMLFormElement>(null),heading=useRef<HTMLHeadingElement>(null),errorRef=useRef<HTMLParagraphElement>(null),errorId=useId();
 const identity=`${actor.accountId}:${actor.sessionId}:${actor.persona}`,live=useRef({identity,current});live.current={identity,current};
 const dirty=!!review||Object.keys(initial).some(key=>draft[key as keyof typeof initial]!==initial[key as keyof typeof initial]);
 const {requestExit,dialog,asking}=useAcademicDraftExit({locale,gate,active:true,dirty,busy,flight,pendingNote:()=>setError(labels.pending)});
 const validate=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<Options>>)=>{const {data}=await read(path);if(!examOptionsValid(data))throw new ApiResponseError(422,"unavailable","error.unavailable");return data;},[]);
 const schedule=useTimetableRead(`/academics/exams/schedule-options?offeringId=${encodeURIComponent(offering)}${baseline?`&examId=${encodeURIComponent(baseline.id)}`:""}`,examScheduleOptions,0,validate,false,!current);
 const scheduleReady=current&&!schedule.pending&&!schedule.value?.error&&!!schedule.value?.data;
 const options=scheduleReady?schedule.value?.data:undefined,validDate=!!options?.dates.includes(draft.date);
 const occurrences=options?.occurrences.filter(value=>value.date===draft.date)??[];
 const chosen=exactExamOccurrence(occurrences,draft.slotKey);
 const roomPath=validDate&&!chosen?`/academics/exams/rooms?offeringId=${encodeURIComponent(offering)}&date=${draft.date}` as const:null;
 const rooms=useTimetableRead(roomPath,roomRows,0,undefined,false,!current);
 const roomCurrent=current&&!rooms.pending&&!rooms.value?.error&&!!rooms.value?.data;
 const roomAllowed=chosen?draft.roomId===chosen.room.id&&draft.time===chosen.time&&draft.date===chosen.date:!draft.slotKey&&(!draft.roomId||roomCurrent&&rooms.value?.data?.some(r=>r.id===draft.roomId));
 const fields={title:draft.title,date:draft.date,time:draft.time,kind:draft.kind,maxScore:scoreInput(draft.maxScore),roomId:draft.roomId||null,...(chosen?{slotId:chosen.slotId}:{})};
 const validInput=baseline?examChangePublished.safeParse({...fields,revision:baseline.revision}):examCreatePublished.safeParse({...fields,offeringId:offering});
 const ready=!!validDate&&roomAllowed&&validInput.success&&scheduleReady;
 useLayoutEffect(()=>{heading.current?.focus({preventScroll:true});},[!!review]);
 function fail(message:string,name?:string){setError(message);setFieldError(name);requestAnimationFrame(()=>{const target=name?form.current?.elements.namedItem(name):undefined;(target instanceof HTMLElement?target:errorRef.current)?.focus();});}
 function selectDay(date:string){if(!options?.dates.includes(date))return;const candidates=options.occurrences.filter(item=>item.date===date);const only=candidates.length===1?candidates[0]:undefined;setDraft({...draft,date,slotKey:only?examOccurrenceKey(only):"",time:only?.time??"",roomId:only?.room.id??""});}
 function chooseLesson(key:string){const choice=exactExamOccurrence(occurrences,key);setDraft({...draft,slotKey:choice?key:"",time:choice?.time??"",roomId:choice?.room.id??""});}
 async function submit(event:FormEvent){
  event.preventDefault();if(flight.current||asking||actor.persona!=="teacher"||!live.current.current)return;
  if(!validInput.success){fail(labels["error.validation"],String(validInput.error.issues[0]?.path[0]??"")||undefined);return;}
  if(!ready){fail(labels["error.validation"]);return;}
  if(!review){setReview({intent:validInput.data,room:chosen?.room??rooms.value?.data?.find(r=>r.id===draft.roomId)});setError("");setFieldError(undefined);return;}
  if(JSON.stringify(review.intent)!==JSON.stringify(validInput.data))return;
  flight.current=true;if(gate.current)gate.current.pending=true;setBusy(true);setError("");setFieldError(undefined);
  try{
   const receipt=baseline?await command(`/academics/exams/${baseline.id}/publish`,"PATCH",review.intent,examSavePublishedReceipt.refine(r=>r.id===baseline.id&&r.revision>baseline.revision&&r.announcementId!==baseline.announcementId&&r.change===(baseline.announcementId?"reschedule":"initial")&&r.date===review.intent.date&&r.time===review.intent.time)):
      await command("/academics/exams/publish","POST",review.intent,examCreatePublishedReceipt.refine(r=>r.revision>=2&&r.change==="initial"&&r.date===review.intent.date&&r.time===review.intent.time));
   if(live.current.identity===identity)saved(receipt.id);
  }catch(problem){fail(timetableError(locale,problem));if(problem instanceof ApiResponseError&&[401,403,404,409].includes(problem.status)){schedule.retry();rooms.retry();reload();}}
  finally{flight.current=false;setBusy(false);}
 }
 function attrs(key:string){return {name:key,disabled:busy,"aria-invalid":fieldError===key||undefined,"aria-describedby":fieldError===key?errorId:undefined};}
 return <form className={css.form} data-teacher-exam-create onSubmit={submit} ref={form} noValidate>
  <ActiveTask/><h3 ref={heading} tabIndex={-1}>{review?t.summary:baseline?text.edit:t.heading}</h3><p className={css.context}><bdi>{context}</bdi></p>
  {review?<NativeSurface variant="content" className={css.summary} data-exam-create-review>
   <p><strong dir="auto">{review.intent.title}</strong></p><p><bdi>{day(review.intent.date,locale)}</bdi>{review.intent.time&&<> · <bdi>{review.intent.time}</bdi></>}</p>
   <p>{text[review.intent.kind]} · {text.maximum} <bdi>{new Intl.NumberFormat(locale,{maximumFractionDigits:4}).format(review.intent.maxScore)}</bdi></p>
   {review.room&&<p><bdi>{roomText(review.room,locale)}</bdi></p>}
  </NativeSurface>:<>
   <label>{text.title}<input {...attrs("title")} required maxLength={200} dir="auto" value={draft.title} onChange={event=>setDraft({...draft,title:event.target.value})}/></label>
   <TimetableRead locale={locale} result={schedule} showRefresh>{data=>data.dates.length?<>
    <label>{t.date}<NativeScopeSelect {...attrs("date")} aria-label={t.date} value={draft.date} disabled={busy||!scheduleReady} onChange={event=>selectDay(event.target.value)}><option value="">{labels.choose}</option>{data.dates.map(value=><option key={value} value={value}>{day(value,locale)}</option>)}</NativeScopeSelect></label>
    {validDate&&<>
     {occurrences.length>0?<label>{t.lesson}<NativeScopeSelect {...attrs("slotKey")} aria-label={t.lesson} value={draft.slotKey} onChange={event=>chooseLesson(event.target.value)}><option value="">{t.manual}</option>{occurrences.map(item=><option key={examOccurrenceKey(item)} value={examOccurrenceKey(item)}>{item.time} · {item.room.code}</option>)}</NativeScopeSelect></label>:<p className={css.context}>{t.noLesson}</p>}
     {chosen?<p className={css.context}><bdi>{roomText(chosen.room,locale)}</bdi></p>:<>
      <label>{text.time}<input {...attrs("time")} type="time" required value={draft.time} onChange={event=>setDraft({...draft,time:event.target.value})}/></label>
      <TimetableRead locale={locale} result={rooms} showRefresh>{rows=><label>{t.room}<NativeScopeSelect {...attrs("roomId")} aria-label={t.room} value={draft.roomId} disabled={busy||!roomCurrent} onChange={event=>setDraft({...draft,roomId:event.target.value})}><option value="">{t.noRoom}</option>{rows.map(room=><option key={room.id} value={room.id}>{roomText(room,locale)}</option>)}</NativeScopeSelect></label>}</TimetableRead></>}
    </>}
   </>:<AsyncSurface locale={locale} state={{kind:"empty",message:t.noDate}}/>}</TimetableRead>
   <label>{text.kind}<NativeScopeSelect {...attrs("kind")} aria-label={text.kind} value={draft.kind} onChange={event=>setDraft({...draft,kind:examKind.parse(event.target.value)})}>{examKind.options.map(kind=><option key={kind} value={kind}>{text[kind]}</option>)}</NativeScopeSelect></label>
   <label>{text.maximum}<input {...attrs("maxScore")} inputMode="decimal" required maxLength={24} value={draft.maxScore} onChange={event=>setDraft({...draft,maxScore:event.target.value})}/></label>
  </>}
  {!current&&<p role="status">{labels.readOnly}</p>}{error&&<p role="alert" id={errorId} ref={errorRef} tabIndex={-1}>{error}</p>}
  <NativeActionGroup className={css.actions}><NativeButton type="submit" variant="primary" busy={busy} busyLabel={labels.pending} disabled={!ready||busy}>{review?t.confirm:t.review}</NativeButton>
   {review&&<NativeButton disabled={busy} onClick={()=>setReview(undefined)}>{t.back}</NativeButton>}
   <NativeButton disabled={busy} onClick={event=>requestExit(cancel,event.currentTarget)}>{text.cancel}</NativeButton></NativeActionGroup>{dialog}
 </form>;
}
