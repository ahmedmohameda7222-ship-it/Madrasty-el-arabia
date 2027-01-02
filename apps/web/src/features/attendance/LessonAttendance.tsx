"use client";
import {useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {SchoolLink} from "@/ui/SchoolLink";
import {useSearchParams} from "next/navigation";
import {z} from "zod";
import {attendanceChanges,attendanceStatus,lessonAttendanceDay,lessonAttendanceSheet,lessonAttendanceRowResult,lessonAttendancePrivateRow,teacherLessonAttendanceHistory,schoolDateSchema,type AttendanceRow,type AttendanceStatus,type LessonAttendanceLesson,type LessonAttendanceSheet,type Locale} from "@madrasty/contracts";
import {ApiResponseError,requestApi,requestScopedRead} from "@/api/client";
import {useSchoolCommand} from "@/api/commands";
import {useAccountScope} from "@/ui/AccountScope";
import {AsyncSurface} from "@/ui/AsyncSurface";
import {NativeButton,NativeActionGroup,NativeScopeSelect} from "@/ui/NativeControls";
import {ScopedAttachmentDownload} from "@/features/documents/ScopedAttachment";
import {ActiveTask} from "@/ui/ScreenMode";
import {dictionary,localizedError} from "@/i18n";
import {TimetableRead,useTimetableRead} from "@/features/school/timetable/shared";
import {approvedProgress,canConfirmLessonArrival,reviewMatches,selectOccurrence,validateTeacherHistory,appendTeacherHistory} from "./lesson-ui-model";
import styles from "./LessonAttendance.module.css";

export const lessonAttendanceCopy={de:{title:"Anwesenheit pro Unterrichtsstunde",date:"Schultag",show:"Anzeigen",choose:"Unterrichtsstunde auswählen",empty:"Für diesen Tag sind keine Unterrichtsstunden verfügbar.",back:"Alle Unterrichtsstunden",legacy:"Frühere tägliche Anwesenheit",present:"Anwesend",late:"Verspätet",absent_unexcused:"Unentschuldigt abwesend",absent_excused:"Entschuldigt abwesend",unmarked:"Nicht erfasst",unstarted:"Nicht bestätigt",open:"Erfassung läuft",approved:"Bestätigt",cancelled:"Ausgefallen",openSheet:"Anwesenheit öffnen",markAll:"Alle ohne Eintrag als anwesend markieren",approve:"Anwesenheit bestätigen",confirm:"Bestätigen",cancel:"Abbrechen",locked:"Durch Entschuldigung gesperrt",arrival:"Tatsächliche Ankunft bestätigen",correct:"Eintrag korrigieren",reason:"Grund der Korrektur",saved:"Gespeichert",changed:"Einträge wurden geändert. Bitte prüfen Sie die aktuelle Liste.",confirmed:"Bestätigte Anwesenheit",count:"Bestätigte / geplante Stunden",readonly:"Nur bestätigte Anwesenheitsdaten",refresh:"Aktualisieren",noRows:"Keine Schüler in dieser Unterrichtsstunde."},ar:{title:"الحضور لكل حصة",date:"اليوم الدراسي",show:"عرض",choose:"اختر الحصة",empty:"لا توجد حصص متاحة في هذا اليوم.",back:"كل الحصص",legacy:"سجل الحضور اليومي السابق",present:"حاضر",late:"متأخر",absent_unexcused:"غائب بدون عذر",absent_excused:"غائب بعذر",unmarked:"بدون تسجيل",unstarted:"غير معتمد",open:"قيد التسجيل",approved:"معتمد",cancelled:"ملغاة",openSheet:"فتح كشف الحضور",markAll:"تسجيل الحضور لكل من لم تحدد حالتهم",approve:"اعتماد الحضور",confirm:"تأكيد",cancel:"إلغاء",locked:"مقفل بعذر",arrival:"تأكيد الوصول الفعلي",correct:"تصحيح الحالة",reason:"سبب التصحيح",saved:"تم الحفظ",changed:"تغيرت بعض الحالات. راجع الكشف الحالي.",confirmed:"الحضور المعتمد",count:"الحصص المعتمدة / المجدولة",readonly:"بيانات الحضور المعتمدة فقط",refresh:"تحديث",noRows:"لا يوجد طلاب في هذه الحصة."}} as const;
const historyWords={de:{today:"Heute",history:"Verlauf",title:"Bestätigte Unterrichtsstunden",empty:"Noch keine bestätigten Unterrichtsstunden.",more:"Weitere anzeigen",back:"Zurück zum Verlauf",archive:"Frühere tägliche Anwesenheit",readonly:"Archiv · Nur zur Ansicht"},ar:{today:"اليوم",history:"السجل",title:"الحصص المعتمدة",empty:"لا توجد حصص معتمدة بعد.",more:"عرض المزيد",back:"العودة إلى السجل",archive:"سجل الحضور اليومي السابق",readonly:"الأرشيف · للعرض فقط"}} as const;
const statusKeys=attendanceStatus.options;
const time=(minute:number)=>`${String(Math.floor(minute/60)).padStart(2,"0")}:${String(minute%60).padStart(2,"0")}`;
export const occurrenceTitle=(lesson:LessonAttendanceLesson,locale:Locale)=>locale==="ar"?lesson.subjectNameAr:lesson.subjectNameDe;
export function occurrenceMeta(lesson:LessonAttendanceLesson,locale:Locale){return `⁦${time(lesson.start)}–${time(lesson.end)}⁩ · ${locale==="ar"?lesson.classNameAr:lesson.classNameDe} · ${lesson.teacherName}${lesson.roomCode?" · "+lesson.roomCode:""}`;}
export function useLessonDay(date:string|undefined,enabled=true,revision=0){
 const validate=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<ReturnType<typeof lessonAttendanceDay.parse>>>)=>{const {data}=await read(path);
  if(date&&data.schoolDate!==date||new Set(data.lessons.map(row=>row.slotId)).size!==data.lessons.length||data.lessons.some(row=>row.schoolDate!==data.schoolDate))throw new ApiResponseError(422,"unavailable","error.unavailable");return data;
 },[date]);
 return useTimetableRead(enabled?`/attendance/lesson-day${date?`?date=${encodeURIComponent(date)}`:""}`:null,lessonAttendanceDay,revision,validate);
}
function changeAttendanceTab(history:boolean){const query=new URLSearchParams(location.search);if(history)query.set("view","history");else query.delete("view");window.history.replaceState(null,"",location.pathname+(query.size?"?"+query:""));}
function changeRoute(date:string,slot?:string){const query=new URLSearchParams(location.search);query.delete("class");query.set("date",date);if(slot)query.set("slot",slot);else query.delete("slot");window.history.replaceState(null,"",location.pathname+"?"+query);}
export function LessonTeacherGate({locale,legacy}:{locale:Locale;legacy:ReactNode}){
 const query=useSearchParams(),actor=useAccountScope(),t=lessonAttendanceCopy[locale];
 const history=query.get("view")==="history",w=historyWords[locale];
 const date=schoolDateSchema.safeParse(query.get("date")).data,slotRaw=query.get("slot"),slot=z.uuid().safeParse(slotRaw).data;
 const [revision,setRevision]=useState(0),[busy,setBusy]=useState(false),[dateDraft,setDateDraft]=useState<string>();
 const view=useLessonDay(history?undefined:date,actor.persona==="teacher",revision);
 const current=!!view.value?.data&&!view.pending&&!view.value.error&&view.value.readRevision===revision;
 useEffect(()=>{setDateDraft(undefined);},[date]);
 useEffect(()=>{const refresh=()=>setRevision(n=>n+1);window.addEventListener("focus",refresh);window.addEventListener("online",refresh);return()=>{window.removeEventListener("focus",refresh);window.removeEventListener("online",refresh);};},[]);
 return <TimetableRead locale={locale} result={view} shape="roster" showRefresh>{day=>!day.active?legacy:<section className={styles.root} data-lesson-teacher>
   <nav className={styles.historyTabs} aria-label={locale==="de"?"Anwesenheit":"الحضور"}><NativeButton variant={!history?"primary":"secondary"} aria-pressed={!history} disabled={busy} onClick={()=>changeAttendanceTab(false)}>{w.today}</NativeButton><NativeButton variant={history?"primary":"secondary"} aria-pressed={history} disabled={busy} onClick={()=>changeAttendanceTab(true)}>{w.history}</NativeButton></nav>
   {history?<TeacherLessonHistory key={JSON.stringify([actor.accountId,actor.sessionId,actor.persona])} locale={locale} onBusy={setBusy}/>:<><h2>{t.title}</h2><form className={styles.toolbar} onSubmit={event=>{event.preventDefault();const valid=schoolDateSchema.safeParse(new FormData(event.currentTarget).get("date"));if(valid.success&&current&&!busy)changeRoute(valid.data);}}>
    <label>{t.date}<input type="date" name="date" value={dateDraft??day.schoolDate} onChange={event=>setDateDraft(event.target.value)} required disabled={busy}/></label><NativeButton type="submit" disabled={!current||busy}>{t.show}</NativeButton>
   </form>
   {day.cutoverDate&&day.schoolDate<day.cutoverDate?<div><p>{t.legacy}</p><SchoolLink href={`/${locale}/school/more/attendance/history?historyCaller=attendance&legacy=1&from=${day.schoolDate}&to=${day.schoolDate}`}>{t.legacy}</SchoolLink></div>:slotRaw&&!slot?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:slot?(()=>{const selected=selectOccurrence(day.lessons,slot,day.schoolDate);return <><NativeButton className={styles.compactAction} disabled={busy} onClick={()=>changeRoute(day.schoolDate)}>{t.back}</NativeButton>{selected?<LessonRoster key={selected.slotId+"/"+selected.schoolDate} locale={locale} occurrence={selected} authority={current} onBusy={setBusy} changed={()=>setRevision(n=>n+1)}/>:
    current?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"roster"}}/>}</>})():
   <><h3>{t.choose}</h3>{day.lessons.length?<ul className="group-list">{[...day.lessons].sort((a,b)=>a.start-b.start||a.slotId.localeCompare(b.slotId)).map(row=><li key={row.slotId}><button className="group-row" type="button" disabled={!current||busy||row.state==="cancelled"} onClick={()=>changeRoute(day.schoolDate,row.slotId)}><span><strong><bdi>{occurrenceTitle(row,locale)}</bdi></strong><small><bdi>{occurrenceMeta(row,locale)}</bdi></small></span><span>{t[row.state]}</span></button></li>)}</ul>:<AsyncSurface locale={locale} state={{kind:"empty",message:t.empty}}/>}</>}
  </> } </section>}</TimetableRead>;
}


const historyPath="/attendance/lesson-history?limit=25" as const;
type TeacherHistoryData=z.infer<typeof teacherLessonAttendanceHistory>;
type HistoryPage=TeacherHistoryData&{cursor?:string};
function TeacherLessonHistory({locale,onBusy}:{locale:Locale;onBusy:(busy:boolean)=>void}){
 const w=historyWords[locale],t=lessonAttendanceCopy[locale],actor=useAccountScope();
 const scope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,historyPath]);
 const [page,setPage]=useState<HistoryPage>(),[error,setError]=useState<unknown>(),[loading,setLoading]=useState(false),[revision,setRevision]=useState(0),[detail,setDetail]=useState<LessonAttendanceLesson>(),[busy,setBusy]=useState(false);
 const flight=useRef<AbortController|null>(null),listRef=useRef<HTMLUListElement>(null),focusKey=useRef<string|undefined>(undefined),loaded=useRef<HistoryPage|undefined>(undefined);loaded.current=page;
 const read=useCallback(async(cursor:string|undefined,signal:AbortSignal,initial:boolean):Promise<HistoryPage>=>{
  const path=cursor?`${historyPath}&cursor=${encodeURIComponent(cursor)}` as const:historyPath;
  const {data,meta}=await requestScopedRead(scope,path,teacherLessonAttendanceHistory,actor.persona,signal,initial);
  if(!data.active||!validateTeacherHistory(data.lessons)||meta?.nextCursor&&(!data.lessons.length||meta.nextCursor===cursor))throw new ApiResponseError(422,"unavailable","error.unavailable");
  return {...data,cursor:meta?.nextCursor};
 },[scope,actor.persona]);
 useEffect(()=>{const abort=new AbortController();flight.current?.abort();flight.current=abort;setError(undefined);setLoading(true);
  async function reread(){let next=await read(undefined,abort.signal,revision===0);const retainedCount=loaded.current?.lessons.length??0;const cursors=new Set<string>();while(!abort.signal.aborted&&next.cursor&&next.lessons.length<retainedCount){if(cursors.has(next.cursor))throw new Error("History cursor did not advance");cursors.add(next.cursor);const additional=await read(next.cursor,abort.signal,false);const lessons=appendTeacherHistory(next.lessons,additional.lessons);if(!lessons||next.cutoverDate!==additional.cutoverDate)throw new ApiResponseError(422,"unavailable","error.unavailable");next={...additional,lessons};}return next;}
  void reread().then(next=>{if(!abort.signal.aborted)setPage(next)}).catch(e=>{if(!abort.signal.aborted){setError(e);if(e instanceof ApiResponseError&&[401,403,404].includes(e.status))setPage(undefined);}}).finally(()=>{if(!abort.signal.aborted){setLoading(false);flight.current=null;}});
  return()=>{abort.abort();flight.current?.abort();flight.current=null;};
 },[read,revision]);
 useEffect(()=>{onBusy(busy||loading&&!!detail);return()=>onBusy(false)},[busy,loading,detail,onBusy]);
 useEffect(()=>{if(detail||!focusKey.current||loading)return;const match=[...listRef.current?.querySelectorAll<HTMLButtonElement>("button[data-history-slot]")??[]].find(button=>button.dataset.historySlot===focusKey.current);match?.focus({preventScroll:true});focusKey.current=undefined;},[detail,loading]);
 useEffect(()=>{const refresh=()=>{if(!detail&&!busy)setRevision(n=>n+1)};window.addEventListener("focus",refresh);window.addEventListener("online",refresh);return()=>{window.removeEventListener("focus",refresh);window.removeEventListener("online",refresh);}},[detail,busy]);
 async function more(){if(!page?.cursor||flight.current||loading||error)return;const before=page,abort=new AbortController();flight.current=abort;setLoading(true);
  try{const next=await read(before.cursor,abort.signal,false);if(abort.signal.aborted)return;const lessons=appendTeacherHistory(before.lessons,next.lessons);if(!lessons||before.cutoverDate!==next.cutoverDate)throw new ApiResponseError(422,"unavailable","error.unavailable");setPage({...next,lessons});}
  catch(e){if(!abort.signal.aborted){setError(e);if(e instanceof ApiResponseError&&[401,403,404].includes(e.status))setPage(undefined);}}finally{if(!abort.signal.aborted){setLoading(false);flight.current=null;}}
 }
 function close(){if(busy)return;setDetail(undefined);setRevision(n=>n+1);}
 if(detail)return <><NativeButton className={styles.compactAction} disabled={busy} onClick={close}>{w.back}</NativeButton><LessonRoster locale={locale} occurrence={detail} authority={!!page&&!error&&!loading} onBusy={setBusy} historyOnly/></>;
 const content=page?<><h2>{w.title}</h2>{page.lessons.length?<ul ref={listRef} className="group-list" data-teacher-lesson-history>{page.lessons.map(row=><li key={`${row.schoolDate}/${row.slotId}`}><button type="button" className={`group-row ${styles.historyRow}`} data-history-slot={`${row.schoolDate}/${row.slotId}`} disabled={!!error||loading} onClick={()=>{focusKey.current=`${row.schoolDate}/${row.slotId}`;setDetail(row)}}><span><strong><bdi>{occurrenceTitle(row,locale)}</bdi></strong><small><bdi>{row.classCode} · {new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:"UTC"}).format(new Date(row.schoolDate+"T12:00:00Z"))} · {time(row.start)}–{time(row.end)}</bdi></small><span className={styles.historyCounts}>{(["present","late","absent_unexcused","absent_excused"] as const).map(key=><span key={key} data-lesson-status={key}>{t[key]} <bdi>{row.counts![key]}</bdi></span>)}</span></span><span className={styles.historyApproved}>{t.approved}</span></button></li>)}</ul>:<p>{w.empty}</p>}{page.cursor&&<NativeButton disabled={loading||!!error} busy={loading} onClick={()=>void more()}>{w.more}</NativeButton>}{page.legacyAvailable&&!error&&!loading&&<SchoolLink className="plain-button" href={`/${locale}/school/more/attendance/history?historyCaller=attendance&legacy=1`}>{w.archive}</SchoolLink>}</>:null;
 return <>{error?<>{content}<AsyncSurface locale={locale} state={error instanceof ApiResponseError&&[401,403,404].includes(error.status)?{kind:"forbidden"}:{kind:"error",message:error instanceof ApiResponseError?localizedError(locale,error.messageKey):dictionary(locale)["error.unavailable"],retry:()=>setRevision(n=>n+1)}}/></>:content??<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"roster"}}/>}</>;
}

/** Old daily rows remain individually addressable. New mode exposes them only as an archive. */
export function TeacherLegacyAttendanceGate({locale,children}:{locale:Locale;children:(archive:boolean)=>ReactNode}){
 const actor=useAccountScope(),[revision,setRevision]=useState(0),mode=useLessonDay(undefined,actor.persona==="teacher",revision);
 useEffect(()=>{const refresh=()=>setRevision(n=>n+1);window.addEventListener("focus",refresh);window.addEventListener("online",refresh);return()=>{window.removeEventListener("focus",refresh);window.removeEventListener("online",refresh);};},[]);
 if(actor.persona!=="teacher")return children(false);
 return <TimetableRead locale={locale} result={mode} shape="roster">{day=>children(day.active||mode.pending||!!mode.value?.error)}</TimetableRead>;
}

type Review={kind:"approve"|"bulk";sheetId:string;approvalRevision:number;rows:{rowId:string;revision:number}[]};
function LessonRoster({locale,occurrence,authority,onBusy,changed,readOnly=false,studentId,historyOnly=false}:{locale:Locale;occurrence:LessonAttendanceLesson;authority:boolean;onBusy?:(busy:boolean)=>void;changed?:()=>void;readOnly?:boolean;studentId?:string;historyOnly?:boolean}){
 const actor=useAccountScope(),t=lessonAttendanceCopy[locale],command=useSchoolCommand(actor.persona),common=dictionary(locale);
 const path=`/attendance/lessons/${occurrence.slotId}/days/${occurrence.schoolDate}` as const;
 const [refresh,setRefresh]=useState(0),[busy,setBusy]=useState(false),[review,setReview]=useState<Review>(),[notice,setNotice]=useState<{error:boolean;text:string}>();
 const [pendingRow,setPendingRow]=useState<{id:string;status:AttendanceStatus|null;confirmedRevision?:number;readRevision?:number}>();
 const [rowAction,setRowAction]=useState<{id:string;revision:number;mode:"arrival"|"correct";status:AttendanceStatus;reason:string}>();
 useEffect(()=>{onBusy?.(busy||!!review||!!rowAction)},[busy,review,rowAction,onBusy]);
 const lock=useRef(false),alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;onBusy?.(false)}},[]);
 const validate=useCallback(async(p:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<LessonAttendanceSheet>>)=>{const {data}=await read(p);
  if(data.lesson.slotId!==occurrence.slotId||data.lesson.schoolDate!==occurrence.schoolDate||data.lesson.classId!==occurrence.classId||historyOnly&&(data.lesson.state!=="approved"||data.lesson.sheetId!==occurrence.sheetId)||new Set(data.rows.map(row=>row.id)).size!==data.rows.length)throw new ApiResponseError(422,"unavailable","error.unavailable");return data;
 },[occurrence.slotId,occurrence.schoolDate,occurrence.classId,occurrence.sheetId,historyOnly]);
 useEffect(()=>{if(!historyOnly)return;const refreshDetail=()=>setRefresh(n=>n+1);window.addEventListener("focus",refreshDetail);window.addEventListener("online",refreshDetail);return()=>{window.removeEventListener("focus",refreshDetail);window.removeEventListener("online",refreshDetail);};},[historyOnly]);
 const result=useTimetableRead(path,lessonAttendanceSheet,refresh,validate,false,!authority);
 const current=authority&&!result.pending&&!result.value?.error&&result.value?.readRevision===refresh&&!!result.value.data;
 // Reconcile only the actual new scoped GET; retain the explicit pending mark
 // across the mutation and parent catalog refresh, never across authorization loss.
 useEffect(()=>{
  if(!pendingRow||pendingRow.confirmedRevision===undefined||pendingRow.readRevision===undefined||!current||result.value?.readRevision!==pendingRow.readRevision)return;
  const row=result.value.data?.rows.find(item=>item.id===pendingRow.id);
  if(!row||row.revision<pendingRow.confirmedRevision||row.status!==pendingRow.status)setNotice({error:true,text:t.changed});
  setPendingRow(undefined);
 },[pendingRow,current,result.value,t.changed]);
 const live=useRef({current,authority,value:result.value?.data,actor});live.current={current,authority,value:result.value?.data,actor};
 const stillActor=()=>alive.current&&live.current.actor.accountId===actor.accountId&&live.current.actor.sessionId===actor.sessionId&&live.current.actor.persona===actor.persona;
 const reload=()=>{setRefresh(n=>n+1);changed?.()};
 function validSheet(value:LessonAttendanceSheet){if(value.lesson.slotId!==occurrence.slotId||value.lesson.schoolDate!==occurrence.schoolDate||value.lesson.classId!==occurrence.classId)throw new Error("Occurrence mismatch");}
 async function act(run:()=>Promise<void>){if(lock.current||!live.current.current||readOnly||actor.persona!=="teacher")return;lock.current=true;setBusy(true);onBusy?.(true);setNotice(undefined);
  try{await run();if(stillActor())setNotice({error:false,text:t.saved});}catch(error){if(stillActor())setNotice({error:true,text:error instanceof ApiResponseError?localizedError(locale,error.messageKey):error instanceof Error&&error.message===t.changed?t.changed:common["error.unavailable"]});}
  finally{lock.current=false;if(stillActor()){setBusy(false);onBusy?.(false);setReview(undefined);setRowAction(undefined);reload();}}}
 function validateChanges(result:ReturnType<typeof attendanceChanges.parse>,requested:readonly string[]){const returned=[...result.applied.map(row=>row.id),...result.skippedLocked.map(row=>row.id),...result.conflicts.map(row=>row.rowId)];if(new Set(returned).size!==returned.length||returned.some(id=>!requested.includes(id))||returned.length!==requested.length||result.conflicts.length||result.skippedLocked.length)throw new Error(t.changed);}
 function changeRow(row:AttendanceRow,status:AttendanceStatus|null){const value=live.current.value;if(lock.current||!live.current.current||!value?.lesson.sheetId||!value.lesson.canMark||row.locked||row.confirmedArrivalAt||status===row.status||!value.rows.some(item=>item.id===row.id&&item.revision===row.revision))return;
  setPendingRow({id:row.id,status});
  void act(async()=>{try{const receipt=await command(`/attendance/lesson-sheets/${value.lesson.sheetId}/rows`,"PATCH",{edits:[{rowId:row.id,revision:row.revision,status}]},attendanceChanges);validateChanges(receipt,[row.id]);
    if(receipt.applied[0].status!==status||receipt.applied[0].revision<=row.revision)throw new Error(t.changed);
    if(stillActor())setPendingRow({id:row.id,status,confirmedRevision:receipt.applied[0].revision,readRevision:refresh+1});
  }catch(error){if(stillActor())setPendingRow(undefined);throw error;}});}
 function reviewCurrent(value:LessonAttendanceSheet){if(!review||!current||!value.lesson.sheetId||value.lesson.state!=="open"||(review.kind==="bulk"?!value.lesson.canMark:!value.lesson.canApprove||value.rows.some(row=>row.status===null)))return false;const rows=review.kind==="bulk"?value.rows.filter(row=>row.status===null&&!row.locked&&!row.confirmedArrivalAt):value.rows;return reviewMatches(review,value.lesson.sheetId,value.approvalRevision,rows);}
 function confirm(value:LessonAttendanceSheet){if(!review||!reviewCurrent(value)||!value.lesson.sheetId)return;const chosen=review;void act(async()=>{
  if(chosen.kind==="bulk"){const receipt=await command(`/attendance/lesson-sheets/${chosen.sheetId}/mark-present`,"POST",{rows:chosen.rows},attendanceChanges);validateChanges(receipt,chosen.rows.map(row=>row.rowId));}
  else{const response=await command(`/attendance/lesson-sheets/${chosen.sheetId}/approve`,"POST",{approvalRevision:chosen.approvalRevision,expectedRows:chosen.rows},lessonAttendanceSheet);validSheet(response);if(response.lesson.sheetId!==chosen.sheetId||response.lesson.state!=="approved")throw new Error("Unconfirmed approval");}
 });}
 function startReview(value:LessonAttendanceSheet,kind:Review["kind"]){if(!current||!value.lesson.sheetId||!value.approvalRevision||value.lesson.state!=="open"||(kind==="bulk"?!value.lesson.canMark:!value.lesson.canApprove||value.rows.some(row=>row.status===null)))return;const rows=kind==="bulk"?value.rows.filter(row=>row.status===null&&!row.locked&&!row.confirmedArrivalAt):value.rows;if(kind==="bulk"&&!rows.length)return;setReview({kind,sheetId:value.lesson.sheetId,approvalRevision:value.approvalRevision,rows:rows.map(row=>({rowId:row.id,revision:row.revision}))});}
 function confirmRow(value:LessonAttendanceSheet){const action=rowAction;if(!action||!current)return;const row=value.rows.find(row=>row.id===action.id&&row.revision===action.revision);if(!row)return;
  if(action.mode==="arrival"&&(!canConfirmLessonArrival(value.lesson,row)||!(action.status==="present"||action.status==="late")))return;
  if(action.mode==="correct"&&(!value.lesson.canCorrect||!action.reason.trim()||action.status===row.status))return;
  void act(async()=>{const response=await command(`/attendance/lesson-rows/${row.id}/${action.mode}`,"POST",action.mode==="arrival"?{revision:row.revision,status:action.status,confirm:true}:{revision:row.revision,status:action.status,reason:action.reason.trim()},lessonAttendanceRowResult);
   if(response.row.id!==row.id||response.row.status!==action.status||response.row.revision<=row.revision||response.lesson.slotId!==occurrence.slotId||response.lesson.schoolDate!==occurrence.schoolDate||response.lesson.sheetId!==value.lesson.sheetId)throw new Error("Unconfirmed occurrence row");});}
 return <section className={styles.roster} data-lesson-roster={occurrence.slotId}><h3><bdi>{occurrenceTitle(occurrence,locale)}</bdi></h3><p><time dateTime={occurrence.schoolDate}>{new Intl.DateTimeFormat(locale,{dateStyle:"medium",timeZone:"UTC"}).format(new Date(occurrence.schoolDate+"T12:00:00Z"))}</time> · <bdi>{occurrenceMeta(occurrence,locale)}</bdi></p>
  {!authority&&!result.value?.data?<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"roster"}}/>:<TimetableRead locale={locale} result={result} shape="roster" showRefresh>{value=>{
   const lesson=value.lesson,showEditable=!readOnly&&actor.persona==="teacher"&&lesson.canMark&&lesson.state==="open",editable=current&&showEditable;
   const approvable=current&&!readOnly&&actor.persona==="teacher"&&lesson.canApprove&&lesson.state==="open"&&value.rows.every(row=>row.status!==null);
   const correctable=current&&!readOnly&&actor.persona==="teacher"&&lesson.canCorrect&&lesson.state==="approved";
   return <><p role="status">{t[lesson.state]}</p>{readOnly&&lesson.state!=="approved"?null:<>{lesson.counts&&!studentId&&<div className={styles.counts}>{(["present","late","absent_unexcused","absent_excused","unmarked"] as const).map(key=><span key={key} data-lesson-status={key}>{t[key]} <bdi>{lesson.counts![key]}</bdi></span>)}</div>}
   {lesson.state==="unstarted"&&!readOnly&&lesson.canMark&&<NativeButton variant="primary" disabled={!current||busy} onClick={()=>void act(async()=>{const opened=await command(`${path}/open`,"POST",{},lessonAttendanceSheet);validSheet(opened);if(opened.lesson.state!=="open"||!opened.lesson.sheetId)throw new Error("Unconfirmed open");})}>{t.openSheet}</NativeButton>}
   {lesson.state!=="unstarted"&&lesson.state!=="cancelled"&&(!value.rows.some(row=>!studentId||row.studentId===studentId)?<p>{t.noRows}</p>:<ul className="group-list">{value.rows.filter(row=>!studentId||row.studentId===studentId).map(row=><li key={row.id} className={`${styles.row} ${styles.rosterRow}`} data-lesson-mark-row={row.id} data-lesson-editable={showEditable&&!row.locked&&!row.confirmedArrivalAt||undefined}><div><strong><bdi>{row.displayName}</bdi></strong><small><bdi>{row.officialNumber??row.studentNumber}</bdi></small></div>
    {showEditable&&!row.locked&&!row.confirmedArrivalAt?<NativeScopeSelect data-lesson-status={(pendingRow?.id===row.id?pendingRow.status:row.status)??"unmarked"} data-lesson-pending={pendingRow?.id===row.id||undefined} aria-label={`${row.displayName}: ${t[(pendingRow?.id===row.id?pendingRow.status:row.status)??"unmarked"]}`} disabled={!current||busy||!!review||!!rowAction} value={(pendingRow?.id===row.id?pendingRow.status:row.status)??""} onChange={event=>changeRow(row,(event.target.value||null) as AttendanceStatus|null)}><option value="">{t.unmarked}</option>{statusKeys.map(status=><option key={status} value={status}>{t[status]}</option>)}</NativeScopeSelect>:<span className={styles.statusBadge} data-lesson-status={row.status??"unmarked"}>{t[row.status??"unmarked"]}</span>}
    {pendingRow?.id===row.id&&<small className={styles.pendingMark} role="status">{pendingRow.confirmedRevision===undefined?(locale==="ar"?"جارٍ الحفظ":"Wird gespeichert"):(locale==="ar"?"جارٍ تحديث الكشف":"Liste wird aktualisiert")}</small>}{row.locked&&<small>{t.locked}</small>}{!readOnly&&actor.persona==="teacher"&&row.locked&&<LessonPrivateReason locale={locale} row={row} lesson={lesson} authority={current&&!busy}/>}{editable&&canConfirmLessonArrival(lesson,row)&&<NativeButton disabled={busy||!!review||!!rowAction} onClick={()=>setRowAction({id:row.id,revision:row.revision,mode:"arrival",status:"present",reason:""})}>{t.arrival}</NativeButton>}
    {correctable&&<NativeButton disabled={busy||!!review||!!rowAction} onClick={()=>setRowAction({id:row.id,revision:row.revision,mode:"correct",status:row.status??"present",reason:""})}>{t.correct}</NativeButton>}</li>)}</ul>)}
   {showEditable&&!review&&!rowAction&&value.rows.some(row=>row.status===null&&!row.locked&&!row.confirmedArrivalAt)&&<NativeButton disabled={!editable||busy} onClick={()=>startReview(value,"bulk")}>{t.markAll}</NativeButton>}
   {lesson.canApprove&&!readOnly&&!review&&!rowAction&&<NativeButton variant="primary" disabled={busy||!approvable} onClick={()=>startReview(value,"approve")}>{t.approve}</NativeButton>}
   {review&&<><ActiveTask/><fieldset disabled={busy}><legend>{review.kind==="approve"?t.approve:t.markAll}</legend><p>{review.rows.length} · {occurrenceTitle(lesson,locale)}</p>{!reviewCurrent(value)&&<p role="alert">{t.changed}</p>}<NativeActionGroup><NativeButton onClick={()=>setReview(undefined)}>{t.cancel}</NativeButton><NativeButton variant="primary" disabled={!reviewCurrent(value)||busy} onClick={()=>confirm(value)}>{t.confirm}</NativeButton></NativeActionGroup></fieldset></>}
   {rowAction&&<><ActiveTask/><fieldset disabled={busy}><legend>{rowAction.mode==="arrival"?t.arrival:t.correct}</legend><p>{value.rows.find(row=>row.id===rowAction.id)?.displayName}</p><NativeScopeSelect value={rowAction.status} onChange={event=>setRowAction({...rowAction,status:event.target.value as AttendanceStatus})}>{(rowAction.mode==="arrival"?["present","late"] as const:statusKeys).map(status=><option key={status} value={status}>{t[status]}</option>)}</NativeScopeSelect>{rowAction.mode==="correct"&&<label>{t.reason}<textarea required maxLength={500} value={rowAction.reason} onChange={event=>setRowAction({...rowAction,reason:event.target.value})}/></label>}
   <NativeActionGroup><NativeButton onClick={()=>setRowAction(undefined)}>{t.cancel}</NativeButton><NativeButton variant="primary" disabled={!current||busy||!value.rows.some(r=>r.id===rowAction.id&&r.revision===rowAction.revision&&(rowAction.mode==="arrival"?canConfirmLessonArrival(lesson,r):lesson.canCorrect&&lesson.state==="approved"&&r.status!==rowAction.status))||rowAction.mode==="correct"&&!rowAction.reason.trim()} onClick={()=>confirmRow(value)}>{t.confirm}</NativeButton></NativeActionGroup></fieldset></>}
   </>}{notice&&<p role={notice.error?"alert":"status"}>{notice.text}</p>}</>;
  }}</TimetableRead>}
 </section>;
}

export function LessonAdminAttendance({locale,date,classId,studentId,legacy,onDateChange}:{locale:Locale;date?:string;classId?:string;studentId?:string;legacy:ReactNode;onDateChange?:(date:string)=>void}){
 const t=lessonAttendanceCopy[locale],[revision,setRevision]=useState(0),[opened,setOpened]=useState<string>(),[localDate,setLocalDate]=useState<string>(),actor=useAccountScope();
 const view=useLessonDay(localDate??date,actor.persona==="admin",revision),current=!!view.value?.data&&!view.pending&&!view.value.error&&view.value.readRevision===revision;
 useEffect(()=>{setOpened(undefined);setLocalDate(undefined)},[date,classId,studentId]);
 return <TimetableRead locale={locale} result={view} showRefresh shape="roster">{day=>{
  const lessons=day.lessons.filter(row=>!classId||row.classId===classId).sort((a,b)=>a.start-b.start||a.slotId.localeCompare(b.slotId)),progress=approvedProgress(lessons),selected=lessons.find(row=>row.slotId===opened&&row.state==="approved");
  const historical=!day.active||!!day.cutoverDate&&day.schoolDate<day.cutoverDate;
  return <section className={styles.root} data-lesson-admin><form key={day.schoolDate} className={styles.toolbar} onSubmit={event=>{event.preventDefault();const valid=schoolDateSchema.safeParse(new FormData(event.currentTarget).get("date"));if(valid.success&&current){setOpened(undefined);if(onDateChange)onDateChange(valid.data);else setLocalDate(valid.data)}}}><label>{t.date}<input name="date" type="date" defaultValue={day.schoolDate} required/></label><NativeButton type="submit" disabled={!current}>{t.show}</NativeButton></form>
   {historical?<div><h3>{t.legacy}</h3>{legacy}</div>:<><h3>{locale==="ar"?"الحصص الدراسية":"Unterrichtsstunden"}</h3><p>{t.count}: <strong>{progress.approved}/{progress.scheduled}</strong></p><p>{t.readonly}</p>
   {selected?<><NativeButton onClick={()=>setOpened(undefined)}>{t.back}</NativeButton><LessonRoster locale={locale} occurrence={selected} authority={current} readOnly historyOnly studentId={studentId}/></>:lessons.length?<ul className="group-list">{lessons.map(row=><li key={row.slotId} className={styles.row}><div><strong><bdi>{occurrenceTitle(row,locale)}</bdi></strong><small><bdi>{occurrenceMeta(row,locale)}</bdi></small></div><span className={styles.adminStatus} data-admin-lesson-state={row.state}>{row.state==="approved"?t.approved:row.state==="cancelled"?t.cancelled:row.state==="open"?t.open:t.unstarted}</span>{row.state==="approved"&&<NativeButton disabled={!current} onClick={()=>setOpened(row.slotId)}>{t.confirmed}</NativeButton>}</li>)}</ul>:<AsyncSurface locale={locale} state={{kind:"empty",message:t.empty}}/>}</>}
   <NativeButton disabled={view.pending} onClick={()=>setRevision(n=>n+1)}>{t.refresh}</NativeButton></section>;
 }}</TimetableRead>;
}

function LessonPrivateReason({locale,row,lesson,authority}:{locale:Locale;row:AttendanceRow;lesson:LessonAttendanceLesson;authority:boolean}){
 const [open,setOpen]=useState(false),actor=useAccountScope(),t=lessonAttendanceCopy[locale];
 const load=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<ReturnType<typeof lessonAttendancePrivateRow.parse>>>)=>{const {data}=await read(path);if(data.row.id!==row.id||data.row.revision!==row.revision||data.lesson.sheetId!==lesson.sheetId||data.lesson.slotId!==lesson.slotId||data.lesson.schoolDate!==lesson.schoolDate)throw new ApiResponseError(422,"unavailable","error.unavailable");return data},[row.id,row.revision,lesson.slotId,lesson.schoolDate,lesson.sheetId]);
 const read=useTimetableRead(open&&authority&&actor.persona==="teacher"?`/attendance/lesson-rows/${row.id}?detail=private`:null,lessonAttendancePrivateRow,row.revision,load);
 return <div className={styles.privateReason}><NativeButton disabled={!authority} aria-expanded={open} onClick={()=>setOpen(!open)}>{locale==="ar"?"تفاصيل العذر":"Entschuldigung ansehen"}</NativeButton>{open&&authority&&<TimetableRead locale={locale} result={read} shape="detail">{value=><div>{value.excuseReason?<p><bdi>{value.excuseReason}</bdi></p>:<p>{t.locked}</p>}{value.excuseNote&&<p><bdi>{value.excuseNote}</bdi></p>}{value.excuseDocument&&<ScopedAttachmentDownload locale={locale} namespace="lesson-attendance" entity={row.id} document={value.excuseDocument}/>}</div>}</TimetableRead>}</div>
}
