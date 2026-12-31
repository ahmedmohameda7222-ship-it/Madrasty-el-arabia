"use client";

import { AsyncRegion } from "@/ui/AsyncSurface";
import { NativeActionGroup, NativeButton, NativeScopeSelect, NativeSearchField } from "../../ui/NativeControls";
import {ActiveTask} from "@/ui/ScreenMode";
import {NativeOverlay} from "@/ui/NativeOverlays";
import {SchoolLink} from "@/ui/SchoolLink";
import {z} from "zod";
import {useRouter,useSearchParams} from "next/navigation";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import {
  attendanceChanges, attendanceClasses, attendancePendingSchema, attendanceSheetSchema, attendanceStatus, schoolDateSchema,
  type AttendanceChanges, type AttendanceRow, type AttendanceSheet, type AttendanceStatus, type Locale,
} from "@madrasty/contracts";
import { ApiResponseError, requestApi } from "@/api/client";
import { useSchoolCommand } from "@/api/commands";
import { dictionary, localizedError } from "@/i18n";
import { useAccountScope } from "@/ui/AccountScope";
import { AsyncSurface } from "@/ui/AsyncSurface";
import { TimetableRead, useTimetableRead } from "@/features/school/timetable/shared";
import { RowDetails } from "./RowDetails";
import { useLiveAttendance } from "./LiveAttendance";
import { CachedAttendance } from "./CachedAttendance";
import { sheetSlot } from "./draft-store";
import { useAttendanceDrafts } from "./useAttendanceDrafts";
import {readDailyAttendanceContext,writeDailyAttendanceContext,type DailyAttendanceContext} from "./daily-context";
import {soleAttendanceClass} from "./sole-class";
import {attendanceLiveLease} from "./live-lease";
import styles from "./DailyRoster.module.css";

const words={
  ar:{title:"الحضور اليومي",date:"يوم الحضور",apply:"اعرض اليوم",select:"اختر الفصل",pending:"كشوف بانتظار الاعتماد",
    noPending:"لا توجد كشوف بانتظار الاعتماد في هذا اليوم.",open:"افتح كشف الحضور",draft:"مسودة الحضور",
    approved:"تم اعتماد الكشف",unstarted:"لم يُفتح الكشف بعد.",readonly:"الكشف للعرض فقط.",closed:"اليوم مغلق للتسجيل.",
    present:"حاضر",late:"متأخر",absent_unexcused:"غائب بدون عذر",absent_excused:"غائب بعذر",unmarked:"بدون تسجيل",
    markAll:"سجّل حضور الطلبة الذين لم تُحدّد حالتهم بعد",confirmAll:"تأكيد التسجيل الجماعي",save:"حفظ المسودة",
    approve:"اعتماد الحضور",confirmApproval:"اعتماد الكشف النهائي",locked:"الحالة مقفولة بسبب عذر الأسرة.",
    arrival:"حضور فعلي مؤكد",stale:"تغيّرت الحالة على الخادم.",outside:"الطالب خرج من كشف الفصل لليوم ده.",
    useServer:"استخدم الحالة المحفوظة",reapply:"احتفظ بتعديلي بالمراجعة الجديدة",tally:"كشف الحضور",refresh:"تحديث الكشف",
    rosterSearch:"ابحث بالاسم أو رقم الطالب",allRows:"الكل",absentRows:"غائب",noMatch:"لا توجد نتائج تطابق البحث.",shownRows:"الطلاب المعروضون",allRosterScope:"الحفظ والتسجيل الجماعي والاعتماد يشملون الكشف كله، وليس نتائج البحث فقط.",
    conflicts:"بعض الحالات تحتاج مراجعة.",lockedCount:"صفوف مقفولة لم تتغيّر",more:"عرض المزيد",offline:"مسودات الحضور على الجهاز",
    pendingSend:"المسودة محفوظة على الجهاز وبانتظار المزامنة.",closedDraft:"الكشف مقفول. أي تعديلات غير مُرسلة لن تُحفظ لدى المدرسة."},
  de:{title:"Tägliche Anwesenheit",date:"Anwesenheitstag",apply:"Tag anzeigen",select:"Klasse auswählen",pending:"Listen zur Freigabe",
    noPending:"Für diesen Tag sind keine Freigaben offen.",open:"Anwesenheitsliste öffnen",draft:"Anwesenheitsentwurf",
    approved:"Liste bestätigt",unstarted:"Die Liste wurde noch nicht geöffnet.",readonly:"Die Liste kann nur gelesen werden.",closed:"Der Tag ist für die Erfassung geschlossen.",
    present:"Anwesend",late:"Verspätet",absent_unexcused:"Unentschuldigt abwesend",absent_excused:"Entschuldigt abwesend",unmarked:"Ohne Eintrag",
    markAll:"Alle ohne Eintrag als anwesend markieren",confirmAll:"Sammelerfassung bestätigen",save:"Entwurf speichern",
    approve:"Anwesenheit freigeben",confirmApproval:"Endgültige Anwesenheit bestätigen",locked:"Der Status ist durch eine Entschuldigung gesperrt.",
    arrival:"Ankunft bestätigt",stale:"Der gespeicherte Status hat sich geändert.",outside:"Das Kind gehört für diesen Tag nicht mehr zur Liste.",
    useServer:"Gespeicherten Status übernehmen",reapply:"Eigene Auswahl mit der neuen Version übernehmen",tally:"Anwesenheitsliste",refresh:"Liste aktualisieren",
    rosterSearch:"Name oder Schülernummer suchen",allRows:"Alle",absentRows:"Abwesend",noMatch:"Keine passenden Schüler gefunden.",shownRows:"Angezeigte Schüler",allRosterScope:"Speichern, Sammelerfassung und Freigabe betreffen die gesamte Liste, nicht nur die Suchergebnisse.",
    conflicts:"Einige Einträge müssen geprüft werden.",lockedCount:"Gesperrte Einträge blieben unverändert",more:"Weitere anzeigen",offline:"Anwesenheitsentwürfe auf dem Gerät",
    pendingSend:"Der Entwurf wurde auf dem Gerät gespeichert und wartet auf Abgleich.",closedDraft:"Die Liste ist geschlossen. Ungesendete Änderungen werden nicht bei der Schule gespeichert."},
} as const;

type Conflict=AttendanceChanges["conflicts"][number];
type Outcome={notice:string;problem?:boolean};

function explain(locale:Locale,error:unknown){
  return error instanceof ApiResponseError?localizedError(locale,error.messageKey):dictionary(locale)["error.unavailable"];
}

type DailyEditingStatus={owner:string;dirty:boolean;pending:boolean;unsafe:boolean;recover:boolean};
type ScopeDecision={apply:()=>void;blocked:boolean};
const cleanDailyStatus:DailyEditingStatus={owner:"",dirty:false,pending:false,unsafe:false,recover:false};

function validateDailyAttendanceSheet(value:AttendanceSheet,classId:string,day:string){
  if(value.classroom.id!==classId||value.schoolDate!==day
    ||new Set(value.rows.map(row=>row.id)).size!==value.rows.length){
    throw new ApiResponseError(404,"not_found","error.notFound");
  }
  return value;
}

export function DailyAttendance({locale,initialClass,initialDate}:{
  locale:Locale;initialClass?:string;initialDate?:string;
}){
  const text=words[locale],common=dictionary(locale),{accountId,sessionId,persona}=useAccountScope();
  const actorKey=JSON.stringify([accountId,sessionId,persona]);
  const routeParams=useSearchParams(),router=useRouter();
  const [selected,setSelected]=useState(initialClass??"");
  const [date,setDate]=useState(initialDate??"");
  const [dateInput,setDateInput]=useState<string>();
  const [version,setVersion]=useState(0);
  const [editorStatus,setEditorStatus]=useState(cleanDailyStatus);
  const scopeLease=useRef(cleanDailyStatus);
  const manualClassSelection=useRef(false);
  const previouslyAuthorized=useRef<{actorKey:string;classId:string;day:string}|undefined>(undefined);
  const [scopeAfter,setScopeAfter]=useState<ScopeDecision>();
  const scopeTrigger=useRef<HTMLElement|null>(null);
  const confirmId=useId();
  const dateId="daily-attendance-date";
  const context=readDailyAttendanceContext(routeParams);
  const paramClass=z.uuid().safeParse(context.classId).data??"";
  const paramDate=schoolDateSchema.safeParse(context.date).data??"";
  useEffect(()=>{setSelected(paramClass);},[paramClass]);
  useEffect(()=>{setDate(paramDate);setDateInput(undefined);},[paramDate]);
  const onEditorStatus=useCallback((status:DailyEditingStatus,owner:string)=>{
    const previous=scopeLease.current;
    if(!status.owner&&previous.owner!==owner)return;
    if(previous.owner===status.owner&&previous.dirty===status.dirty&&previous.pending===status.pending&&
      previous.unsafe===status.unsafe&&previous.recover===status.recover)return;
    scopeLease.current=status;
    setEditorStatus(status);
  },[]);
  function persist(patch:Partial<DailyAttendanceContext>){
    const current=new URLSearchParams(window.location.search);
    const next=writeDailyAttendanceContext(current,patch);
    if(next.toString()===current.toString())return;
    window.history.replaceState(null,"",window.location.pathname+(next.size?`?${next}`:"")+window.location.hash);
  }
  function requestScopeChange(apply:()=>void,origin?:HTMLElement){
    if(scopeLease.current.pending)return;
    if(scopeLease.current.dirty){
      scopeTrigger.current=origin??(document.activeElement instanceof HTMLElement?document.activeElement:null);
      setScopeAfter({apply,blocked:scopeLease.current.unsafe});
    }else apply();
  }
  function chooseClass(id:string,origin?:HTMLElement){
    if(id===selected)return;
    requestScopeChange(()=>{manualClassSelection.current=true;setSelected(id);persist({classId:id});},origin);
  }
  const loadClasses=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<ReturnType<typeof attendanceClasses.parse>>>)=>{
    const {data}=await read(path);
    if(date&&data.date!==date||new Set(data.classes.map(room=>room.id)).size!==data.classes.length)
      throw new ApiResponseError(404,"not_found","error.notFound");
    return data;
  },[date]);
  const classes=useTimetableRead(persona==="teacher"?`/attendance/classes${date?`?date=${date}`:""}`:null,attendanceClasses,version,loadClasses);
  const chosen=classes.value?.data?.classes.find((row)=>row.id===selected);
  const exactDay=classes.value?.data?.date;
  const catalogReady=!!classes.value?.data&&!classes.pending&&!classes.value.error&&classes.value.readRevision===version;
  const suggestedClass=soleAttendanceClass({ready:catalogReady,selected,explicit:!!context.classId,manual:manualClassSelection.current,dirty:editorStatus.dirty,pending:editorStatus.pending,classes:classes.value?.data?.classes??[]});
  useEffect(()=>{
    // Do not act on an obsolete render after a click or while changing scope.
    if(scopeLease.current.dirty||scopeLease.current.pending||manualClassSelection.current)return;
    if(suggestedClass){setSelected(suggestedClass);persist({classId:suggestedClass});}
  },[suggestedClass]);
  // The original authorized deep-link fetch may run in parallel with the
  // catalog. Rendering and the private draft owner still require the match.
  const directClass=persona==="teacher"?z.uuid().safeParse(selected).data:undefined;
  const directDay=schoolDateSchema.safeParse(date).data;
  const prior=previouslyAuthorized.current;
  const remembered=prior?.actorKey===actorKey&&prior.classId===selected&&(!date||date===prior.day)&&(!exactDay||exactDay===prior.day)?prior:undefined;
  const sheetClass=directClass&&directDay?directClass:chosen?.id??remembered?.classId;
  const sheetDay=directClass&&directDay?directDay:exactDay??remembered?.day;
  const sheetPath=persona==="teacher"&&sheetClass&&sheetDay&&(!!chosen||!!directDay)?`/attendance/classes/${sheetClass}/days/${sheetDay}` as const:null;
  const loadSheet=useCallback(async(path:`/${string}`,read:(path:`/${string}`)=>ReturnType<typeof requestApi<AttendanceSheet>>)=>{
    const {data}=await read(path);
    return validateDailyAttendanceSheet(data,sheetClass??"",sheetDay??"");
  },[sheetClass,sheetDay]);
  const current=useTimetableRead(sheetPath,attendanceSheetSchema,version,loadSheet);
  const catalogDenied=classes.value?.error instanceof ApiResponseError&&[401,403,404].includes(classes.value.error.status);
  const authorizedRoster=!!chosen&&!!exactDay&&sheetClass===chosen.id&&sheetDay===exactDay&&!catalogDenied;
  useLayoutEffect(()=>{
    if(authorizedRoster&&catalogReady&&sheetClass&&sheetDay)previouslyAuthorized.current={actorKey,classId:sheetClass,day:sheetDay};
  },[actorKey,authorizedRoster,catalogReady,sheetClass,sheetDay]);
  const revokedRoster=(catalogDenied||catalogReady&&!authorizedRoster)&&!!sheetClass&&!!sheetDay
    &&remembered?.classId===sheetClass&&remembered?.day===sheetDay;
  const refresh=useCallback((force=false)=>{
    if(force||!scopeLease.current.dirty&&!scopeLease.current.pending)setVersion(value=>value+1);
  },[]);
  useEffect(()=>{
    const focus=()=>refresh(scopeLease.current.recover&&!scopeLease.current.pending);
    const online=()=>refresh(scopeLease.current.recover&&!scopeLease.current.pending);
    const beforeunload=(event:BeforeUnloadEvent)=>{
      const editor=scopeLease.current;
      if(editor.pending||editor.dirty&&editor.unsafe){event.preventDefault();event.returnValue="";}
    };
    window.addEventListener("focus",focus);
    window.addEventListener("online",online);
    window.addEventListener("beforeunload",beforeunload);
    return ()=>{
      window.removeEventListener("focus",focus);
      window.removeEventListener("online",online);
      window.removeEventListener("beforeunload",beforeunload);
    };
  },[refresh]);

  const classPicker=<TimetableRead locale={locale} result={classes} showRefresh shape="roster">{catalog=>catalog.classes.length?
    <label>{text.select}<NativeScopeSelect id="daily-attendance-class" disabled={editorStatus.pending||!catalogReady}
      value={chosen?.id??""} onChange={event=>chooseClass(event.target.value,event.currentTarget)}>
      <option value="">{text.select}</option>
      {catalog.classes.map(room=><option value={room.id} key={room.id}>{room.code} · {locale==="ar"?room.nameAr:room.nameDe}</option>)}
    </NativeScopeSelect></label>:<AsyncSurface locale={locale} state={{kind:"empty"}}/>}</TimetableRead>;
  const historyHref=`/${locale}/school/more/attendance/history?historyCaller=attendance${authorizedRoster?`&class=${sheetClass}&returnDate=${sheetDay}`:""}`;
  const attendanceLinks=<>
    <a id="daily-attendance-offline" className="plain-button" href="/offline/attendance.html" onClick={event=>{
      if(editorStatus.pending||editorStatus.dirty){event.preventDefault();requestScopeChange(()=>window.location.assign("/offline/attendance.html"),event.currentTarget);}
    }}>{text.offline}</a>
    <SchoolLink id="daily-attendance-history" className="plain-button" href={historyHref} onClick={event=>{
      if(editorStatus.pending||editorStatus.dirty){event.preventDefault();requestScopeChange(()=>router.push(historyHref),event.currentTarget);}
    }}>{locale==="ar"?"تاريخ الحضور":"Anwesenheitsverlauf"}</SchoolLink>
  </>;
  return <>
    <section className="auth-card teacher-attendance-controls">
      <form className="auth-form" onSubmit={event=>{
        event.preventDefault();
        const next=schoolDateSchema.safeParse(dateInput??exactDay??date).data;
        if(!next||next===date)return;
        requestScopeChange(()=>{setDate(next);setDateInput(undefined);persist({date:next});},document.activeElement instanceof HTMLElement?document.activeElement:undefined);
      }}>
        <label htmlFor={dateId}>{text.date}<input id={dateId} type="date" disabled={editorStatus.pending} aria-describedby="date-format-attendance-day"
          value={dateInput??exactDay??date} onChange={event=>setDateInput(event.target.value)}/>
          <small className="date-format-hint" id="date-format-attendance-day">{locale==="ar"
            ?"تنسيق التاريخ المعروض يعتمد على المتصفح. مثال: ٣١/١٢/٢٠٢٦؛ يمكنك الاختيار من التقويم."
            :"Das angezeigte Datumsformat hängt vom Browser ab. Beispiel: 31.12.2026; Datum im Kalender wählen."}</small></label>
        <NativeButton type="submit" variant="primary" busy={classes.pending} busyLabel={common.loading} disabled={editorStatus.pending}>{text.apply}</NativeButton>
      </form>
      {classPicker}
      <div className="teacher-attendance-links">{attendanceLinks}</div>
    </section>
    {persona==="admin"&&exactDay&&<Pending locale={locale} day={exactDay} version={version} choose={chooseClass}/>}
    {(authorizedRoster||revokedRoster)&&sheetClass&&sheetDay&&<Sheet key={JSON.stringify([actorKey,sheetClass,sheetDay])} locale={locale} classId={sheetClass} day={sheetDay}
      current={current} version={version} catalogReady={catalogReady} catalogDenied={revokedRoster} update={refresh} onEditorStatus={onEditorStatus}/>}
    {!revokedRoster&&!authorizedRoster&&selected&&catalogReady&&classes.value?.data?.classes.length?<AsyncSurface locale={locale} state={{kind:"forbidden"}}/>:null}
    <NativeOverlay open={!!scopeAfter} trigger={scopeTrigger} role="alertdialog" aria-labelledby={confirmId}
      dismissOutside={false} onDismiss={()=>setScopeAfter(undefined)} restoreFallback>
      <h2 id={confirmId}>{locale==="ar"?"لا تزال مسودة الحضور موجودة":"Der Anwesenheitsentwurf ist noch offen"}</h2>
      <p>{scopeAfter?.blocked?(locale==="ar"?"الحفظ على الجهاز متعذّر. احفظ التعديلات أو راجعها قبل ما تغيّر الكشف.":"Der Entwurf konnte nicht lokal gespeichert werden. Speichern oder prüfen Sie die Änderungen vor dem Wechsel.")
        :(locale==="ar"?"تقدر تغيّر الكشف من غير ما تمسح المسودة المحلية.":"Sie können wechseln, ohne den lokalen Entwurf zu verwerfen.")}</p>
      <NativeActionGroup>
        <NativeButton autoFocus onClick={()=>setScopeAfter(undefined)}>{locale==="ar"?"متابعة التعديل":"Weiter bearbeiten"}</NativeButton>
        {!scopeAfter?.blocked?<NativeButton variant="primary" onClick={()=>{const after=scopeAfter;setScopeAfter(undefined);after?.apply();}}>
          {locale==="ar"?"غيّر الكشف من غير حذف المسودة":"Wechseln, Entwurf behalten"}
        </NativeButton>:null}
      </NativeActionGroup>
    </NativeOverlay>
  </>;
}

function Pending({locale,day,version,choose}:{locale:Locale;day:string;version:number;choose:(id:string)=>void}){
  const text=words[locale],{persona}=useAccountScope();
  type PendingItem=ReturnType<typeof attendancePendingSchema.parse>["items"][number];
  const [result,setResult]=useState<{day:string;error?:unknown;items?:PendingItem[];cursor?:string}>();
  const [attempt,setAttempt]=useState(0);
  const [busy,setBusy]=useState(false);
  const [moreError,setMoreError]=useState("");
  const path=`/attendance/sheets?date=${day}` as const;
  const current=result?.day===day?result:undefined;

  useEffect(()=>{
    const abort=new AbortController();
    requestApi(path,attendancePendingSchema,{signal:abort.signal,headers:{"X-School-Persona":persona}})
      .then(({data,meta})=>{if(!abort.signal.aborted)setResult({day,items:data.items,cursor:meta?.nextCursor});})
      .catch((error)=>{if(!abort.signal.aborted)setResult({day,error});});
    return ()=>abort.abort();
  },[attempt,day,path,persona,version]);

  async function more(){
    if(!current?.cursor||busy)return;
    setBusy(true);
    setMoreError("");
    try{
      const page=await requestApi(`${path}&cursor=${current.cursor}`,attendancePendingSchema,{headers:{"X-School-Persona":persona}});
      setResult((old)=>old===current?{day,items:[...(old.items??[]),...page.data.items],cursor:page.meta?.nextCursor}:old);
    }catch(error){
      if(error instanceof ApiResponseError&&[401,403,404].includes(error.status))setResult({day,error});
      else setMoreError(explain(locale,error));
    }finally{setBusy(false);}
  }
  return <section className="auth-card">
    <h2>{text.pending}</h2>
    <AsyncSurface locale={locale} state={current?.error
      ? current.error instanceof ApiResponseError&&[401,403,404].includes(current.error.status)?{kind:"forbidden"}
        :{kind:"error",message:explain(locale,current.error),retry:()=>setAttempt((count)=>count+1)}
      :current?.items?{kind:"ready",content:<>
        {!current.items.length&&<p>{text.noPending}</p>}
        <ul className="group-list">{current.items.map((row)=><li key={row.id}>
          <button type="button" className="group-row" onClick={()=>choose(row.classId)}>
            <bdi>{row.classCode}</bdi><bdi>{locale==="ar"?row.nameAr:row.nameDe}</bdi>
          </button>
        </li>)}</ul>
        {current.cursor&&<button type="button" className="plain-button" disabled={busy} onClick={()=>void more()}>{text.more}</button>}
        {moreError&&<p role="alert">{moreError}</p>}
      </>}:{kind:"initialLoading"}}/>
  </section>;
}

type RosterReview={kind:"bulk"|"approve";sheetId:string;rows:{rowId:string;revision:number}[];approvalRevision?:number};

function reviewIsCurrent(review:RosterReview,confirmedRoster:AttendanceSheet,drafts:Readonly<Record<string,unknown>>){
  if(!confirmedRoster.id||review.sheetId!==confirmedRoster.id||confirmedRoster.state!=="open"||!confirmedRoster.teachingDay
    ||new Set(review.rows.map(row=>row.rowId)).size!==review.rows.length)return false;
  if(review.kind==="approve"&&(!confirmedRoster.canApprove||review.approvalRevision!==confirmedRoster.approvalRevision
      ||review.rows.length!==confirmedRoster.rows.length||Object.keys(drafts).length>0))return false;
  if(review.kind==="bulk"&&(!confirmedRoster.canMark||review.rows.length===0))return false;
  return review.rows.every(expected=>{
    const row=confirmedRoster.rows.find(candidate=>candidate.id===expected.rowId);
    if(!row||row.revision!==expected.revision)return false;
    return review.kind==="approve"?row.status!==null:row.status===null&&!row.confirmedArrivalAt&&!drafts[row.id];
  });
}

function Sheet({locale,classId,day,current,version,catalogReady,catalogDenied,update,onEditorStatus}:{
  locale:Locale;classId:string;day:string;current:ReturnType<typeof useTimetableRead<AttendanceSheet>>;version:number;
  catalogReady:boolean;catalogDenied:boolean;update:(force?:boolean)=>void;onEditorStatus:(status:DailyEditingStatus,owner:string)=>void;
}){
  const text=words[locale],actor=useAccountScope(),{persona}=actor,command=useSchoolCommand(persona);
  const privateDraft=useAttendanceDrafts(actor,locale,sheetSlot(classId,day));
  const {drafts,setDrafts}=privateDraft;
  const [connection,setConnection]=useState(0);
  const [rosterSearch,setRosterSearch]=useState("");
  const [openRosterDetails,setOpenRosterDetails]=useState<ReadonlySet<string>>(()=>new Set());
  const [rosterFilter,setRosterFilter]=useState<"all"|"unmarked"|"absent">("all");
  const lastSync=useRef<string | undefined>(undefined);
  const [patches,setPatches]=useState<Record<string,AttendanceRow>>({});
  const [issues,setIssues]=useState<Conflict[]>([]);
  const [operation,setOperation]=useState<"save"|"approve"|"other">();
  const inFlight=useRef(false);
  const pending=operation!==undefined;
  const [outcome,setOutcome]=useState<Outcome>();
  const [confirm,setConfirm]=useState<RosterReview>();
  const opener=useRef<HTMLElement|null>(null);
  const path=`/attendance/classes/${classId}/days/${day}` as const;
  const sheet=current.value?.data;
  const error=current.value?.error;
  const lost=catalogDenied||error instanceof ApiResponseError&&[401,403,404].includes(error.status);
  const authoritative=!!sheet&&catalogReady&&!lost&&!error&&current.value?.readRevision===version&&!current.pending;
  const authorityRef=useRef(false);
  authorityRef.current=authoritative;
  const owner=`${actor.accountId}/${actor.sessionId}/${classId}/${day}`;
  // Retain only the already-authorized same-roster transport during a read.
  // Closing and reopening SSE on every snapshot-triggered refresh otherwise
  // causes the initial empty snapshot to restart that read indefinitely.
  const streamLease=useRef<string|null>(null);
  const streamKey=sheet?.state==="open"&&sheet.id?JSON.stringify([owner,actor.persona,sheet.id]):null;
  streamLease.current=attendanceLiveLease(streamLease.current,streamKey,authoritative,lost);
  const dirty=Object.keys(drafts).length>0;
  const recover=!!privateDraft.local&&!authorityRef.current&&!lost&&(typeof navigator!=="undefined"&&!navigator.onLine||privateDraft.local.sync);
  const unsafe=privateDraft.storageUnavailable;
  useLayoutEffect(()=>{
    onEditorStatus({owner,dirty,pending,unsafe,recover},owner);
  },[owner,dirty,pending,unsafe,recover,onEditorStatus]);
  useLayoutEffect(()=>()=>onEditorStatus(cleanDailyStatus,owner),[owner,onEditorStatus]);
  function restoreReviewFocus(){
    const button=opener.current;
    opener.current=null;
    requestAnimationFrame(()=>{
      const active=document.activeElement;
      if(active&&active!==document.body&&active.isConnected)return;
      const heading=document.getElementById("daily-attendance-sheet-heading");
      (button?.isConnected&&!button.matches(":disabled")?button:heading)?.focus({preventScroll:true});
    });
  }
  function cancelConfirm(){setConfirm(undefined);restoreReviewFocus();}
  function startReview(review:RosterReview,button:HTMLElement){opener.current=button;setConfirm(review);}
  function patchRows(rows:AttendanceRow[]){
    if(rows.some((row)=>!sheet?.rows.some((saved)=>saved.id===row.id))){update();return;}
    setPatches((old)=>{
      const changes={...old};
      for(const row of rows)if(!changes[row.id]||changes[row.id].revision<row.revision)changes[row.id]=row;
      return changes;
    });
  }
  useLiveAttendance(path,streamLease.current?sheet?.id??null:null,persona,{patch:patchRows,refresh:()=>update()});
  useEffect(()=>{
    if(lost){privateDraft.forget();setPatches({});setIssues([]);setConfirm(undefined);}
  },[lost,privateDraft.forget]);

  useEffect(()=>{
    if(sheet&&privateDraft.ready&&authoritative)privateDraft.accept(sheet);
  },[sheet,authoritative,privateDraft.accept,privateDraft.ready]);

  useEffect(()=>{
    const connected=()=>setConnection((count)=>count+1);
    window.addEventListener("online",connected);
    window.addEventListener("focus",connected);
    return ()=>{window.removeEventListener("online",connected);window.removeEventListener("focus",connected);};
  },[]);

  useEffect(()=>{
    if(!authoritative||!privateDraft.ready||!privateDraft.local?.sync||!sheet?.id||pending||!navigator.onLine)return;
    const key=`${sheet.id}/${connection}`;
    if(lastSync.current===key)return;
    lastSync.current=key;
    void action(async()=>{
      const {data}=await requestApi(path,attendanceSheetSchema,{headers:{"X-School-Persona":persona}});
      const confirmedRoster=validateDailyAttendanceSheet(data,classId,day);
      if(!authorityRef.current)return;
      const result=await privateDraft.send(confirmedRoster,true);
      if(result.changes)applyChanges(result.changes);
      else if(!confirmedRoster.canMark||confirmedRoster.state!=="open")update(true);
    });
  },[authoritative,connection,pending,persona,privateDraft.ready,privateDraft.local?.sync,sheet?.id]);

  async function action(run:()=>Promise<void>,kind:"save"|"approve"|"other"="other"){
    if(inFlight.current||!authorityRef.current)return;
    inFlight.current=true;
    onEditorStatus({owner,dirty,pending:true,unsafe,recover:false},owner);
    setOperation(kind);
    setOutcome(undefined);
    try {await run();}
    catch(error){
      if(error instanceof ApiResponseError&&[401,403,404,409].includes(error.status))update(true);
      setOutcome({notice:explain(locale,error),problem:true});
    }finally{
      inFlight.current=false;setOperation(undefined);setConfirm(undefined);
      if(opener.current)restoreReviewFocus();
    }
  }
  function discard(id:string){
    setDrafts((current)=>{const after={...current};delete after[id];return after;});
    setIssues((current)=>current.filter((item)=>item.rowId!==id));
  }
  function draft(row:AttendanceRow,status:AttendanceStatus|null){
    if(!authorityRef.current||inFlight.current||row.locked||row.confirmedArrivalAt)return;
    if(row.status===status){discard(row.id);return;}
    setDrafts((current)=>({...current,[row.id]:{status,revision:row.revision}}));
    setIssues((current)=>current.filter((item)=>item.rowId!==row.id));
  }
  function applyChanges(changes:AttendanceChanges){
    setIssues(changes.conflicts);
    const notice=changes.conflicts.length?text.conflicts:changes.skippedLocked.length
      ?`${text.lockedCount} · ${changes.skippedLocked.length}`:dictionary(locale).saved;
    setOutcome({notice,problem:changes.conflicts.length>0});
    update(true);
  }

  if(lost)return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
  if(!lost&&error&&privateDraft.local&&privateDraft.local.schoolDate===day&&privateDraft.local.classroom.id===classId)return <>
    {(dirty||pending)&&<ActiveTask/>}
    <CachedAttendance locale={locale} entry={privateDraft.local} error={unsafe} blocked={pending}
      retry={()=>update(true)} edit={(row,status)=>{if(!inFlight.current)setDrafts((existing)=>{
        const next={...existing};
        if(row.status===status)delete next[row.id];
        else next[row.id]={status,revision:row.revision};
        return next;
      },true);}}/>
  </>;
  return <AsyncRegion shape="roster"><TimetableRead locale={locale} result={{...current,retry:()=>update(true)}} showRefresh>{(confirmed:AttendanceSheet)=>{
    const rows=confirmed.rows.map((row)=>patches[row.id]?.revision>row.revision?patches[row.id]:row);
    const counts={unmarked:0,present:0,late:0,absent_unexcused:0,absent_excused:0};
    for(const row of rows)counts[row.status??"unmarked"]++;
    const value={...confirmed,rows,counts};
    const sheetIsEditable=value.state==="open"&&value.teachingDay&&value.canMark;
    const editable=authoritative&&sheetIsEditable;
    const rowsById=new Map(value.rows.map((row)=>[row.id,row]));
    const remaining=Object.keys(drafts).filter((id)=>!rowsById.has(id));
    const search=rosterSearch.trim().toLocaleLowerCase(locale);
    const visibleRows=value.rows.filter(row=>{
      const local=drafts[row.id];
      const status=local?local.status:row.status;
      // Conflicting records must stay visible even when filtering.
      if(openRosterDetails.has(row.id)||(local&&local.revision!==row.revision)||issues.some(issue=>issue.rowId===row.id))return true;
      const matches=!search||[row.displayName,row.studentNumber,row.officialNumber??""].some(part=>part.toLocaleLowerCase(locale).includes(search));
      return matches&&(rosterFilter==="all"||(rosterFilter==="unmarked"?status===null:status==="absent_excused"||status==="absent_unexcused"));
    });
    const bulk=value.rows.filter((row)=>row.status===null&&!drafts[row.id]&&!row.confirmedArrivalAt);
    const edits=Object.entries(drafts).map(([rowId,edit])=>({rowId,...edit}));
    const id=value.id;
    const approvalReady=Boolean(authoritative&&value.teachingDay&&value.canApprove&&value.approvalRevision&&!value.counts.unmarked&&!edits.length);
    const reviewValid=!!confirm&&authoritative&&reviewIsCurrent(confirm,value,drafts);
    return <section className={persona === "teacher" ? "auth-card auth-form teacher-attendance-sheet" : "auth-card auth-form"} data-approval-ready={persona==="teacher"?approvalReady:undefined}>
      {/* The initial Open and approve-only actions are not editable yet,
          but their authoritative result must not race a persona or tab exit. */}
      {(editable||sheetIsEditable&&streamLease.current!==null||pending||!!confirm||dirty) && <ActiveTask/>}
      <div className="header-actions">
        <h2 id="daily-attendance-sheet-heading" tabIndex={-1}><bdi>{locale==="ar"?value.classroom.nameAr:value.classroom.nameDe}</bdi></h2>
        <time dateTime={value.schoolDate}><bdi>{new Intl.DateTimeFormat(locale,{dateStyle:"long",timeZone:"UTC"}).format(new Date(value.schoolDate+"T12:00:00Z"))}</bdi></time>
        <NativeButton disabled={pending||!!confirm} busy={current.pending} busyLabel={dictionary(locale).loading} onClick={()=>update(true)}>{text.refresh}</NativeButton>
      </div>
      {!value.teachingDay&&<p className="notice">{text.closed}{value.closedReason&&<> <bdi>{value.closedReason}</bdi></>}</p>}
      {value.state==="unstarted"&&<>
        <p>{text.unstarted}</p>
        {(value.canMark||value.canApprove)&&<NativeButton variant="primary" busy={operation==="other"} busyLabel={dictionary(locale).pending}
          disabled={pending||!authoritative} onClick={()=>void action(async()=>{
            const opened=await command(`${path}/open`,"POST",{},attendanceSheetSchema);
            validateDailyAttendanceSheet(opened,confirmed.classroom.id,day);
            update(true);
          })}>{text.open}</NativeButton>}
      </>}
      {id&&<>
        <h3>{value.state==="approved"?text.approved:text.draft}</h3>
        {(value.state!=="open"||!value.teachingDay||!value.canMark)&&edits.length>0&&<p role="status">{text.closedDraft}</p>}
        {value.approvedAt&&<bdi>{new Date(value.approvedAt).toLocaleString(locale==="ar"?"ar":"de-DE")}</bdi>}
        {value.state==="open"&&!editable&&!value.canApprove&&value.teachingDay&&<p>{text.readonly}</p>}
        <ul className={styles.tally} aria-label={text.tally}>
          {Object.entries(value.counts).map(([status,count])=><li key={status} className={styles.metric}>
            <span>{text[status as keyof typeof value.counts]}</span><bdi className="confirmed-number">{new Intl.NumberFormat(locale).format(count)}</bdi>
          </li>)}
        </ul>
        <NativeSearchField locale={locale} label={text.rosterSearch} maxLength={100} value={rosterSearch} onValueChange={setRosterSearch} clear={()=>setRosterSearch("")} disabled={pending||!!confirm}/>
        <div className={styles.filters} aria-label={text.tally} role="group">
          {(["all","unmarked","absent"] as const).map(filter=><NativeButton key={filter} aria-pressed={rosterFilter===filter} disabled={pending||!!confirm} onClick={()=>setRosterFilter(filter)}>{filter==="all"?text.allRows:filter==="unmarked"?text.unmarked:text.absentRows}</NativeButton>)}
        </div>
        <p className={styles.summary} role="status">{text.shownRows}: {new Intl.NumberFormat(locale).format(visibleRows.length)} / {new Intl.NumberFormat(locale).format(value.rows.length)}</p>
        {(rosterSearch.trim()||rosterFilter!=="all")&&openRosterDetails.size>0&&<p className={styles.summary}>{locale==="ar"?"تبقى تفاصيل الطالب المفتوحة ظاهرة عند التصفية.":"Geöffnete Schülerdetails bleiben beim Filtern sichtbar."}</p>}
        {visibleRows.length===0&&<p>{text.noMatch}</p>}
        <ul className={`group-list attendance-roster ${styles.responsiveRoster}`}>
          {visibleRows.map((row)=>{
            const local=drafts[row.id];
            const race=issues.find((entry)=>entry.rowId===row.id);
            const conflict=(local&&local.revision!==row.revision)||Boolean(race);
            return <li key={row.id} className={`timetable-day ${styles.responsiveRow}`}>
              <div className={styles.rowIdentity} data-attendance-row-identity><strong><bdi>{row.displayName}</bdi></strong> <small><bdi dir="ltr">{row.officialNumber??row.studentNumber}</bdi></small></div>
              <div className={styles.rowMark} data-attendance-row-mark>{editable&&!row.locked&&!row.confirmedArrivalAt?<label>
                <span className="screen-reader-only">{row.displayName}</span>
                <NativeScopeSelect disabled={pending||!privateDraft.ready} value={(local?local.status:row.status)??""} onChange={(event)=>{
                  const status=event.target.value?attendanceStatus.parse(event.target.value):null;
                  draft(row,status);
                }}>
                  <option value="">{text.unmarked}</option>
                  {attendanceStatus.options.map((status)=><option key={status} value={status}>{text[status]}</option>)}
                </NativeScopeSelect>
              </label>:<p>{text[row.status??"unmarked"]}</p>}</div>
              {authoritative&&value.state==="approved"&&<SchoolLink id={`attendance-details-${row.id}`} className="plain-button" href={`/${locale}/school/more/attendance/history?historyCaller=attendance&class=${classId}&returnDate=${day}&row=${row.id}`}>
                {locale==="ar"?"تفاصيل الاعتماد":"Bestätigung anzeigen"}
              </SchoolLink>}
              {row.locked&&<p>{text.locked}</p>}
              {row.confirmedArrivalAt&&<p>{text.arrival}</p>}
              {(row.locked||value.state==="open"&&value.teachingDay&&value.canMark)&&<RowDetails locale={locale} id={row.id} sheetId={id}
                authority={authoritative} canOpen={row.locked||!row.confirmedArrivalAt}
                revision={row.revision} markable={editable} inheritedBusy={pending} dispatch={action}
                onOpenChange={open=>{setOpenRosterDetails(previous=>{const next=new Set(previous);if(open)next.add(row.id);else next.delete(row.id);return next;});if(!open)requestAnimationFrame(()=>{if(document.activeElement===document.body)document.getElementById("daily-attendance-sheet-heading")?.focus({preventScroll:true});});}}
                changed={changed=>{discard(changed.id);patchRows([changed]);update(true);}}/>}
              {conflict&&<div className="notice">
                <p>{row.locked?text.locked:row.confirmedArrivalAt?text.arrival:text.stale} · {text[row.status??"unmarked"]}</p>
                <button type="button" className="plain-button" disabled={pending} onClick={()=>discard(row.id)}>{text.useServer}</button>
                {local&&editable&&!row.locked&&!row.confirmedArrivalAt&&<button type="button" className="plain-button"
                  disabled={pending} onClick={()=>draft(row,local.status)}>{text.reapply}</button>}
              </div>}
            </li>;
          })}
          {remaining.map((id)=><li className="notice" key={id}>{text.outside}
            <NativeButton disabled={pending} onClick={()=>discard(id)}>{text.useServer}</NativeButton>
          </li>)}
        </ul>
        {(editable||value.canApprove)&&(rosterSearch.trim()||rosterFilter!=="all")&&<p className={styles.summary}>{text.allRosterScope}</p>}
        {editable&&<div className="header-actions attendance-save-actions">
          <NativeButton variant={persona==="teacher"&&approvalReady?"secondary":"primary"} busy={operation==="save"} busyLabel={dictionary(locale).pending} disabled={pending||!edits.length} onClick={()=>void action(async()=>{
            const result=await privateDraft.send(value);
            if(result.changes)applyChanges(result.changes);
            else if(result.queued)setOutcome({notice:text.pendingSend});
          }, "save")}>{text.save}</NativeButton>
          <NativeButton disabled={pending||!bulk.length} onClick={event=>startReview({
            kind:"bulk",sheetId:id,rows:bulk.map(({id,revision})=>({rowId:id,revision})),
          },event.currentTarget)}>{text.markAll}</NativeButton>
        </div>}
        {value.canApprove&&value.approvalRevision&&confirm?.kind!=="approve"&&<div className="header-actions attendance-approval-actions">
          <NativeButton variant={approvalReady?"primary":"secondary"} disabled={pending||!approvalReady} onClick={event=>startReview({
            kind:"approve",sheetId:id,approvalRevision:value.approvalRevision??undefined,rows:value.rows.map(({id,revision})=>({rowId:id,revision})),
          },event.currentTarget)}>{text.approve}</NativeButton>
        </div>}
        {confirm&&<fieldset className="attendance-inplace-confirm" disabled={pending}>
          <legend>{confirm.kind==="approve"?text.confirmApproval:text.confirmAll}</legend>
          <p role="status">{reviewValid?`${new Intl.NumberFormat(locale).format(confirm.rows.length)} · ${text.tally}. ${text.allRosterScope}`:text.stale}</p>
          <NativeActionGroup>
            <NativeButton autoFocus onClick={cancelConfirm}>{dictionary(locale).close}</NativeButton>
            <NativeButton variant="primary" busy={operation==="approve"||operation==="other"} busyLabel={dictionary(locale).pending}
              disabled={!reviewValid||pending} onClick={()=>{
                if(!authorityRef.current||!reviewIsCurrent(confirm,value,drafts))return;
                if(confirm.kind==="bulk")void action(async()=>{
                  applyChanges(await command(`/attendance/sheets/${id}/mark-present`,"POST",{rows:confirm.rows},attendanceChanges));
                });
                else void action(async()=>{
                  const verified=await command(`/attendance/sheets/${id}/approve`,"POST",{
                    approvalRevision:confirm.approvalRevision,expectedRows:confirm.rows,
                  },attendanceSheetSchema);
                  validateDailyAttendanceSheet(verified,classId,day);
                  if(verified.id!==id||verified.state!=="approved")throw new ApiResponseError(422,"unavailable","error.unavailable");
                  setOutcome({notice:text.approved});
                  update(true);
                },"approve");
              }}>{confirm.kind==="approve"?text.confirmApproval:text.confirmAll}</NativeButton>
          </NativeActionGroup>
        </fieldset>}
      </>}
      {outcome&&<p role={outcome.problem?"alert":"status"}>{outcome.notice}</p>}
    </section>;
  }}</TimetableRead></AsyncRegion>;
}
