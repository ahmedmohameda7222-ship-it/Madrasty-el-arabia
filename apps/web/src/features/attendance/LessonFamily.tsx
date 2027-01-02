"use client";
import {useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {useRouter} from "next/navigation";
import {attendanceStatus,childSummarySchema,lessonAttendanceHistory,lessonAttendanceHistoryQuery,lessonExcuseDay,lessonExcuseInput,lessonExcuseCommandReceipt,type LessonAttendanceHistory,type LessonExcuseDay,type Locale} from "@madrasty/contracts";
import {useAccountScope} from "@/ui/AccountScope";
import {useSchoolCommand} from "@/api/commands";
import {ApiResponseError,requestApi} from "@/api/client";
import {NativeButton,NativeActionGroup,NativeScopeSelect} from "@/ui/NativeControls";
import {AsyncSurface} from "@/ui/AsyncSurface";
import {ActiveTask} from "@/ui/ScreenMode";
import {loadAcademicGuardianChildren,useAcademicDraftExit,type AcademicDraftExitGate} from "@/features/academics/shared";
import {GuardianChildMenu} from "@/features/school/GuardianChildMenu";
import {TimetableRead,useTimetableRead} from "@/features/school/timetable/shared";
import {SelectScopedAttachment,ScopedAttachmentDownload,stageSelectedDocument,type SelectedDocument} from "@/features/documents/ScopedAttachment";
import {dictionary,localizedError} from "@/i18n";
import {lessonAttendanceCopy,occurrenceTitle,occurrenceMeta} from "./LessonAttendance";
import {groupLessonEntries} from "./lesson-ui-model";
import styles from "./LessonAttendance.module.css";
const words={de:{history:"Anwesenheitsverlauf",currentMonth:"Dieser Monat",period:"Zeitraum",all:"Alle",custom:"Eigener Zeitraum",from:"Von",to:"Bis",status:"Status",apply:"Anzeigen",more:"Weitere anzeigen",pending:"Entschuldigung eingegangen – Anwesenheit noch nicht bestätigt",arrival:"Ankunft bestätigt",noHistory:"Noch keine Anwesenheitseinträge für diesen Zeitraum.",legacy:"Frühere tägliche Anwesenheit",legacyBack:"Zurück zur Anwesenheit pro Unterrichtsstunde",excuse:"Abwesenheit entschuldigen",chooseDate:"Unterrichtstag wählen",chooseLesson:"Unterrichtsstunde wählen",wholeDay:"Ganzer Unterrichtstag",single:"Einzelne Unterrichtsstunde",reason:"Grund der Abwesenheit",note:"Zusätzliche Anmerkungen (optional)",review:"Entschuldigung prüfen",submit:"Entschuldigung senden",confirm:"Entschuldigung verbindlich senden",receipt:"Entschuldigungen",withdraw:"Entschuldigung zurückziehen",withdrawConfirm:"Entschuldigung wirklich zurückziehen?",success:"Die Schule hat die Entschuldigung erhalten.",withdrawn:"Zurückgezogen",superseded:"Erledigt",cancelled:"Ausgefallen",partially_resolved:"Teilweise erledigt",noDate:"Keine entschuldigbaren Unterrichtstage verfügbar.",noLesson:"Keine entschuldbaren Unterrichtsstunden verfügbar.",pendingState:"Bei der Schule eingegangen",changed:"Die Auswahl wurde geändert. Prüfen Sie die Unterrichtsstunden erneut.",confirmDay:"Die Entschuldigung gilt für alle aufgeführten, noch nicht bestätigten Unterrichtsstunden.",noDraft:"Die Entschuldigung wird erst nach Bestätigung gesendet."},ar:{history:"سجل الحضور",currentMonth:"هذا الشهر",period:"الفترة",all:"الكل",custom:"فترة مخصصة",from:"من",to:"إلى",status:"الحالة",apply:"عرض",more:"عرض المزيد",pending:"وصل العذر إلى المدرسة – الحضور غير معتمد بعد",arrival:"تم تأكيد الوصول",noHistory:"لا توجد سجلات حضور في الفترة المحددة.",legacy:"سجل الحضور اليومي السابق",legacyBack:"العودة إلى حضور الحصص",excuse:"تبرير الغياب",chooseDate:"اختر اليوم الدراسي",chooseLesson:"اختر الحصة",wholeDay:"اليوم الدراسي بالكامل",single:"حصة واحدة",reason:"سبب الغياب",note:"ملاحظات إضافية (اختياري)",review:"مراجعة العذر",submit:"إرسال العذر",confirm:"تأكيد إرسال العذر",receipt:"الأعذار",withdraw:"سحب العذر",withdrawConfirm:"هل تريد سحب العذر؟",success:"وصل العذر إلى المدرسة.",withdrawn:"تم سحبه",superseded:"تمت معالجته",cancelled:"ملغاة",partially_resolved:"تمت معالجة جزء منه",noDate:"لا توجد أيام دراسية متاحة لتقديم عذر.",noLesson:"لا توجد حصص متاحة لتقديم عذر.",pendingState:"وصل إلى المدرسة",changed:"تغير الاختيار. راجع الحصص مرة أخرى.",confirmDay:"يشمل العذر كل الحصص المذكورة والتي لم تُعتمد بعد.",noDraft:"لن يُرسل العذر إلا بعد التأكيد."}} as const;

function ChildBar({locale,child,destination}:{locale:Locale;child:string;destination:"attendance"|"excuse"}){
 const router=useRouter(),view=useTimetableRead("/me/children?limit=100",childSummarySchema.array(),0,loadAcademicGuardianChildren);
 const active=!!view.value?.data&&!view.pending&&!view.value.error;
 return <TimetableRead locale={locale} result={view} shape="roster">{items=>{const selected=items.find(row=>row.id===child);return selected?<GuardianChildMenu locale={locale} choices={items} selected={selected} enabled={active} onSelect={id=>{if(active&&id!==child&&items.some(row=>row.id===id))router.push(`/${locale}/school/children/${id}/${destination}?returnChild=${id}`);}}/>:<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;}}</TimetableRead>;
}
function friendly(locale:Locale,error:unknown){return error instanceof ApiResponseError?localizedError(locale,error.messageKey):dictionary(locale)["error.unavailable"];}

export function LessonHistoryGate({locale,child,legacy,rowId}:{locale:Locale;child:string;legacy:ReactNode;rowId?:string}){
 const t=words[locale],a=lessonAttendanceCopy[locale],actor=useAccountScope();
 const [period,setPeriod]=useState<"current_month"|"all"|"custom">("current_month"),[status,setStatus]=useState(""),[from,setFrom]=useState(""),[to,setTo]=useState("");
 const [filters,setFilters]=useState<{period?:"current_month";from?:string;to?:string;status?:string;rowId?:string}>(rowId?{rowId}:{period:"current_month"});
 const [revision,setRevision]=useState(0),[legacyView,setLegacyView]=useState(false);
 const query=lessonAttendanceHistoryQuery.safeParse({limit:30,...filters});
 const params=new URLSearchParams({limit:"30"});if(query.success){if(query.data.period)params.set("period",query.data.period);if(query.data.from)params.set("from",query.data.from);if(query.data.to)params.set("to",query.data.to);if(query.data.status)params.set("status",query.data.status);if(query.data.rowId)params.set("rowId",query.data.rowId);}
 const path=`/children/${child}/attendance/lessons?${params}` as const;
 const depth=useRef<{scope:string;count:number}|undefined>(undefined);
 const depthScope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,path]);
 const load=useCallback(async(p:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<LessonAttendanceHistory>>)=>{const {data,meta}=await read(p);
  const target=depth.current?.scope===depthScope?depth.current.count:0,seen=new Set<string>(),cursors=new Set<string>();
  const check=(items:LessonAttendanceHistory["entries"])=>{for(const entry of items){if(entry.studentId!==child||filters.rowId&&entry.rowId!==filters.rowId||seen.has(entry.rowId))throw new ApiResponseError(422,"unavailable","error.unavailable");seen.add(entry.rowId)}};
  let entries=data.entries,cursor=meta?.nextCursor;check(entries);
  while(data.active&&cursor&&entries.length<target){if(cursors.has(cursor))throw new ApiResponseError(422,"unavailable","error.unavailable");cursors.add(cursor);
   const next=await read(`${p}&cursor=${encodeURIComponent(cursor)}`);if(!next.data.active||!next.data.entries.length&&next.meta?.nextCursor)throw new ApiResponseError(422,"unavailable","error.unavailable");check(next.data.entries);entries=[...entries,...next.data.entries];cursor=next.meta?.nextCursor;
  }
  return {...data,entries,nextCursor:cursor};},[child,filters.rowId,depthScope]);
 const view=useTimetableRead(actor.persona==="guardian"&&query.success?path:null,lessonAttendanceHistory,revision,load);
 const current=!!view.value?.data&&!view.pending&&!view.value.error&&view.value.readRevision===revision;
 useEffect(()=>{setLegacyView(false);setFilters(rowId?{rowId}:{period:"current_month"});},[child,rowId]);
 useEffect(()=>{const refresh=()=>setRevision(n=>n+1);window.addEventListener("focus",refresh);window.addEventListener("online",refresh);return()=>{window.removeEventListener("focus",refresh);window.removeEventListener("online",refresh)}},[]);
 return <TimetableRead locale={locale} result={view} shape="list" showRefresh>{data=>!data.active?legacy:
  legacyView&&data.legacyAvailable?<section><NativeButton onClick={()=>setLegacyView(false)}>{t.legacyBack}</NativeButton><h2>{t.legacy}</h2>{legacy}</section>:<section className={styles.root} data-lesson-parent-history>
   <h1>{t.history}</h1><ChildBar locale={locale} child={child} destination="attendance"/>
   <form className={styles.root} onSubmit={event=>{event.preventDefault();const valid=lessonAttendanceHistoryQuery.safeParse({period:period==="current_month"?period:undefined,from:period==="custom"?from:undefined,to:period==="custom"?to:undefined,status:status||undefined});if(valid.success){setFilters(valid.data);setRevision(n=>n+1)}}}>
    <label>{t.period}<NativeScopeSelect value={period} onChange={event=>setPeriod(event.target.value as typeof period)}><option value="current_month">{t.currentMonth}</option><option value="all">{t.all}</option><option value="custom">{t.custom}</option></NativeScopeSelect></label>
    {period==="custom"&&<div className={styles.toolbar}><label>{t.from}<input type="date" required value={from} onChange={event=>setFrom(event.target.value)}/></label><label>{t.to}<input type="date" required min={from||undefined} value={to} onChange={event=>setTo(event.target.value)}/></label></div>}
    <label>{t.status}<NativeScopeSelect value={status} onChange={event=>setStatus(event.target.value)}><option value="">{t.all}</option>{attendanceStatus.options.map(value=><option key={value} value={value}>{a[value]}</option>)}</NativeScopeSelect></label><NativeButton type="submit" disabled={period==="custom"&&(!from||!to||from>to)}>{t.apply}</NativeButton>
   </form>
   {filters.rowId&&<NativeButton onClick={()=>{setFilters({period:"current_month"});setRevision(n=>n+1)}}>{t.currentMonth}</NativeButton>}
   <LessonHistoryRows key={depthScope} onLoaded={count=>{depth.current={scope:depthScope,count}}} locale={locale} child={child} data={data as LessonAttendanceHistory&{nextCursor?:string}} path={path} current={current} rowId={rowId}/>
   {data.legacyAvailable&&<NativeButton disabled={!current} onClick={()=>setLegacyView(true)}>{t.legacy}</NativeButton>}
  </section>}</TimetableRead>;
}
function LessonHistoryRows({locale,child,data,path,current,rowId,onLoaded}:{onLoaded:(count:number)=>void;locale:Locale;child:string;data:LessonAttendanceHistory&{nextCursor?:string};path:`/${string}`;current:boolean;rowId?:string}){
 const t=words[locale],a=lessonAttendanceCopy[locale],actor=useAccountScope(),[extension,setExtension]=useState<{base:typeof data;items:LessonAttendanceHistory["entries"];cursor?:string}>(),[busy,setBusy]=useState(false),[error,setError]=useState<string>();
 const abort=useRef<AbortController|null>(null);
 useEffect(()=>{setBusy(false);return()=>abort.current?.abort()},[data]);
 const attached=extension?.base===data?extension:undefined,cursor=attached?attached.cursor:data.nextCursor;
 const entries=attached?[...data.entries,...attached.items]:data.entries;
 useEffect(()=>{onLoaded(entries.length)},[entries.length,onLoaded]);
 async function more(){if(!cursor||!current||busy)return;const controller=new AbortController();abort.current=controller;setBusy(true);setError(undefined);try{const {data:next,meta}=await requestApi(`${path}&cursor=${encodeURIComponent(cursor)}`,lessonAttendanceHistory,{headers:{"X-School-Persona":actor.persona},signal:controller.signal});if(controller.signal.aborted)return;
  if(!next.active||next.entries.some(row=>row.studentId!==child||entries.some(existing=>existing.rowId===row.rowId))||new Set(next.entries.map(row=>row.rowId)).size!==next.entries.length||meta?.nextCursor===cursor)throw new Error("Unmatched page");setExtension({base:data,items:[...(attached?.items??[]),...next.entries],cursor:meta?.nextCursor});
 }catch(problem){if(!controller.signal.aborted)setError(friendly(locale,problem));}finally{if(!controller.signal.aborted)setBusy(false)}}
 useEffect(()=>{if(rowId&&current)document.getElementById(`lesson-history-${rowId}`)?.focus({preventScroll:false})},[rowId,current,entries.length]);
 return <>{data.summary&&<div className={styles.counts} data-approved-lesson-summary>{attendanceStatus.options.map(value=><span key={value} data-lesson-status={value}>{a[value]} <strong>{data.summary![value]}</strong></span>)}</div>}
 {entries.length?groupLessonEntries(entries).map(group=><section key={group.date} data-lesson-date={group.date}><h2><time dateTime={group.date}>{new Intl.DateTimeFormat(locale,{dateStyle:"full",timeZone:"UTC"}).format(new Date(group.date+"T12:00:00Z"))}</time></h2><ul className="group-list">{group.entries.map(entry=><li id={`lesson-history-${entry.rowId}`} tabIndex={-1} className={styles.row} key={entry.rowId}><div><strong><bdi>{occurrenceTitle(entry.lesson,locale)}</bdi></strong><small><bdi>{occurrenceMeta(entry.lesson,locale)}</bdi></small></div><span className={styles.statusBadge} data-lesson-status={entry.publication==="approved"||entry.publication==="confirmed_arrival"?entry.status??"unmarked":"pending"}>{entry.publication==="approved"?a[entry.status??"unmarked"]:String(entry.publication)==="confirmed_arrival"?`${a[entry.status??"unmarked"]} · ${t.arrival}`:t.pending}</span></li>)}</ul></section>):<AsyncSurface locale={locale} state={{kind:"empty",message:t.noHistory}}/>}
 {error&&<p role="alert">{error}</p>}{cursor&&<NativeButton busy={busy} disabled={!current||busy} onClick={()=>void more()}>{t.more}</NativeButton>}</>;
}

export function LessonExcuseGate({locale,child,initialDate,legacy}:{locale:Locale;child:string;initialDate?:string;legacy:ReactNode}){
 const actor=useAccountScope(),[day,setDay]=useState(initialDate??""),[revision,setRevision]=useState(0),base=`/children/${child}/attendance/lesson-excuses` as const;
 const validate=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<LessonExcuseDay>>)=>{const {data}=await read(path);
  if(data.child.id!==child||day&&data.schoolDate!==day||data.lessons.some(row=>row.lesson.schoolDate!==data.schoolDate)||new Set(data.lessons.map(row=>row.lesson.slotId)).size!==data.lessons.length||data.receipts.some(row=>row.studentId!==child||row.schoolDate!==data.schoolDate||row.targets.some(target=>target.lesson.schoolDate!==data.schoolDate)))throw new ApiResponseError(422,"unavailable","error.unavailable");return data;
 },[child,day]);
 const view=useTimetableRead(actor.persona==="guardian"?(day?`${base}?date=${day}`:base):null,lessonExcuseDay,revision,validate);
 const current=!!view.value?.data&&!view.pending&&!view.value.error&&view.value.readRevision===revision;
 useEffect(()=>{const refresh=()=>setRevision(n=>n+1);window.addEventListener("focus",refresh);window.addEventListener("online",refresh);return()=>{window.removeEventListener("focus",refresh);window.removeEventListener("online",refresh)}},[]);
 return <TimetableRead locale={locale} result={view} shape="detail" showRefresh>{data=>!data.active?legacy:
  <LessonExcuseForm key={child+"/"+data.schoolDate} locale={locale} child={child} view={data} current={current} changeDay={setDay} refresh={()=>setRevision(n=>n+1)}/>}</TimetableRead>;
}
function LessonExcuseForm({locale,child,view,current,changeDay,refresh}:{locale:Locale;child:string;view:LessonExcuseDay;current:boolean;changeDay:(date:string)=>void;refresh:()=>void}){
 const t=words[locale],actor=useAccountScope(),command=useSchoolCommand(actor.persona),common=dictionary(locale),base=`/children/${child}/attendance/lesson-excuses` as const;
 const [mode,setMode]=useState<"day"|"lesson">("day"),[slot,setSlot]=useState(""),[reason,setReason]=useState(""),[note,setNote]=useState(""),[attachment,setAttachment]=useState<SelectedDocument>(),[busy,setBusy]=useState(false),[review,setReview]=useState<string>(),[withdraw,setWithdraw]=useState<{id:string;revision:number}>(),[feedback,setFeedback]=useState<{error:boolean;text:string}>();
 const flight=useRef(false),alive=useRef(true),latest=useRef({actor,current,view});latest.current={actor,current,view};useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 const pendingIds=new Set(view.receipts.flatMap(receipt=>receipt.targets.filter(target=>target.state==="pending").map(target=>target.lesson.slotId)));
 const eligible=view.lessons.filter(row=>row.eligible&&!pendingIds.has(row.lesson.slotId));
 const wholeAllowed=eligible.length>0&&pendingIds.size===0;
 const targets=mode==="day"&&wholeAllowed?eligible:mode==="lesson"?eligible.filter(row=>row.lesson.slotId===slot):[];
 const input=lessonExcuseInput.safeParse({schoolDate:view.schoolDate,mode,slotId:mode==="lesson"?slot:undefined,reason:reason.trim(),note:note.trim()||undefined});
 const proof=input.success?JSON.stringify([input.data,targets.map(row=>row.lesson.slotId),view.receipts.map(row=>[row.id,row.revision]),attachment?.key]):undefined;
 const canReview=current&&!busy&&view.lessonDates.includes(view.schoolDate)&&targets.length>0&&input.success;
 const same=()=>alive.current&&latest.current.actor.accountId===actor.accountId&&latest.current.actor.sessionId===actor.sessionId&&latest.current.actor.persona===actor.persona;
 function cleanReview(){setReview(undefined);setFeedback(undefined)}
 async function submit(){if(!canReview||!review||review!==proof||!input.success||flight.current)return;const expectedTargets=targets.map(row=>row.lesson.slotId);flight.current=true;setBusy(true);setFeedback(undefined);
  try{const documentId=attachment?await stageSelectedDocument("lesson-attendance",child,view.schoolDate,attachment,command):undefined;
   if(!same()||!latest.current.current||latest.current.view!==view)throw new Error(t.changed);
   const receipt=await command(base,"POST",{...input.data,...(documentId?{documentId}:{})},lessonExcuseCommandReceipt);
   if(receipt.studentId!==child||receipt.schoolDate!==view.schoolDate||receipt.mode!==mode||receipt.state!=="pending"||receipt.targets.length!==expectedTargets.length||receipt.targets.some(target=>!expectedTargets.includes(target.lesson.slotId)||target.state!=="pending"))throw new Error(t.changed);
   if(same()){setReason("");setNote("");setAttachment(undefined);setFeedback({error:false,text:t.success});}
  }catch(error){if(same())setFeedback({error:true,text:friendly(locale,error)});}finally{flight.current=false;if(same()){setBusy(false);setReview(undefined);refresh();}}}
 async function withdrawReceipt(){if(!withdraw||!current||busy||flight.current||!view.receipts.some(row=>row.id===withdraw.id&&row.revision===withdraw.revision&&row.withdrawable))return;flight.current=true;setBusy(true);setFeedback(undefined);
  try{const receipt=await command(`${base}/${withdraw.id}/withdraw`,"POST",{revision:withdraw.revision},lessonExcuseCommandReceipt);if(receipt.id!==withdraw.id||receipt.studentId!==child||receipt.schoolDate!==view.schoolDate||receipt.targets.some(target=>target.state==="pending"))throw new Error(t.changed);if(same())setFeedback({error:false,text:t.withdrawn});}
  catch(error){if(same())setFeedback({error:true,text:friendly(locale,error)});}finally{flight.current=false;if(same()){setBusy(false);setWithdraw(undefined);refresh();}}}
 useEffect(()=>{if(mode==="day"&&!wholeAllowed){setMode("lesson");setSlot(eligible[0]?.lesson.slotId??"");setReview(undefined)}},[mode,wholeAllowed,eligible[0]?.lesson.slotId]);
 const dirty=!!reason||!!note||!!attachment;
 const exitGate=useRef<AcademicDraftExitGate|null>(null),exit=useAcademicDraftExit({locale,gate:exitGate,active:true,dirty,busy,flight,pendingNote:()=>setFeedback({error:false,text:common.pending})});
 return <section className={styles.root} data-lesson-family-excuse><h1>{t.excuse}</h1><p><strong><bdi>{view.child.displayName}</bdi></strong></p>
  {view.lessonDates.length?<label>{t.chooseDate}<NativeScopeSelect disabled={busy||!current} value={view.lessonDates.includes(view.schoolDate)?view.schoolDate:""} onChange={event=>{const next=event.target.value;if(view.lessonDates.includes(next))exit.requestExit(()=>{setReason("");setNote("");setAttachment(undefined);changeDay(next)},event.currentTarget)}}><option value="" disabled>{t.chooseDate}</option>{view.lessonDates.map(date=><option key={date} value={date}>{new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:"UTC"}).format(new Date(date+"T12:00:00Z"))}</option>)}</NativeScopeSelect></label>:<p>{t.noDate}</p>}
  {exit.dialog}{dirty&&<ActiveTask/>}
  {eligible.length>0&&view.lessonDates.includes(view.schoolDate)?<form className={styles.root} onSubmit={event=>{event.preventDefault();if(canReview&&proof)setReview(proof)}}>
   {!review&&<><label>{t.chooseLesson}<NativeScopeSelect disabled={busy||!current||!!review} value={mode==="day"?"day":slot} onChange={event=>{const value=event.target.value;setMode(value==="day"?"day":"lesson");setSlot(value==="day"?"":value);cleanReview();}}><option value="" disabled>{t.chooseLesson}</option>{wholeAllowed&&<option value="day">{t.wholeDay}</option>}{eligible.map(row=><option key={row.lesson.slotId} value={row.lesson.slotId}>{occurrenceTitle(row.lesson,locale)} · {occurrenceMeta(row.lesson,locale)}</option>)}</NativeScopeSelect></label>
   <label>{t.reason}<textarea required maxLength={500} disabled={busy||!!review} value={reason} onChange={event=>{setReason(event.target.value);cleanReview()}}/></label>
   <details><summary>{t.note}</summary><label>{t.note}<textarea maxLength={500} value={note} disabled={busy||!!review} onChange={event=>{setNote(event.target.value);cleanReview()}}/></label><SelectScopedAttachment locale={locale} selected={attachment} disabled={busy||!!review} onSelect={file=>{setAttachment(file);cleanReview()}}/></details></>}
   {!review?<NativeActionGroup><NativeButton disabled={busy||!dirty} onClick={()=>{setReason("");setNote("");setAttachment(undefined);cleanReview()}}>{common.close}</NativeButton><NativeButton type="submit" variant="primary" disabled={!canReview}>{t.review}</NativeButton></NativeActionGroup>:<fieldset disabled={busy}><legend>{t.confirm}</legend>{mode==="day"&&<p>{t.confirmDay}</p>}<ul className="group-list">{targets.map(row=><li key={row.lesson.slotId}><bdi>{occurrenceTitle(row.lesson,locale)} · {occurrenceMeta(row.lesson,locale)}</bdi></li>)}</ul><p><bdi>{reason}</bdi></p>{review!==proof&&<p role="alert">{t.changed}</p>}<NativeActionGroup><NativeButton onClick={()=>setReview(undefined)}>{common.close}</NativeButton><NativeButton variant="primary" busy={busy} disabled={!canReview||review!==proof} onClick={()=>void submit()}>{t.submit}</NativeButton></NativeActionGroup></fieldset>}
  </form>:<p>{t.noLesson}</p>}
  {feedback&&<p role={feedback.error?"alert":"status"}>{feedback.text}</p>}
  {view.receipts.length>0&&<section><h2>{t.receipt}</h2><ul className="group-list">{view.receipts.map(receipt=><li className={styles.row} key={receipt.id}><div><strong>{receipt.state==="pending"?t.pendingState:t[receipt.state]}</strong><small>{receipt.mode==="day"?t.wholeDay:t.single}</small><p><bdi>{receipt.reason}</bdi></p>{receipt.note&&<p><bdi>{receipt.note}</bdi></p>}{receipt.document&&<ScopedAttachmentDownload locale={locale} namespace="lesson-attendance" entity={receipt.id} child={child} document={receipt.document} disabled={busy||!current}/>}</div><ul>{receipt.targets.map(target=><li key={target.lesson.slotId}><bdi>{occurrenceTitle(target.lesson,locale)} · {occurrenceMeta(target.lesson,locale)}</bdi> · {target.state==="pending"?t.pendingState:t[target.state]}</li>)}</ul>{receipt.withdrawable&&current&&<NativeButton disabled={busy||dirty} onClick={()=>setWithdraw({id:receipt.id,revision:receipt.revision})}>{t.withdraw}</NativeButton>}
  {withdraw?.id===receipt.id&&<NativeActionGroup><p>{t.withdrawConfirm}</p><NativeButton disabled={busy} onClick={()=>setWithdraw(undefined)}>{common.close}</NativeButton><NativeButton variant="primary" busy={busy} disabled={!current||withdraw.revision!==receipt.revision} onClick={()=>void withdrawReceipt()}>{t.withdraw}</NativeButton></NativeActionGroup>}</li>)}</ul></section>}
 </section>;
}
