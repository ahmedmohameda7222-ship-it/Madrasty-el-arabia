"use client";

import {ActiveTask} from "@/ui/ScreenMode";
import {NativeActionGroup,NativeButton,NativeScopeSelect} from "@/ui/NativeControls";
import {NativeOverlay} from "@/ui/NativeOverlays";
import {guardHistoryExit} from "@/ui/history-exit";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useEffect,useLayoutEffect,useRef,useState,type FormEvent} from "react";
import {billingMonth,childSummarySchema,enrollmentStop,stopOptions,stopSubmit,type Locale} from "@madrasty/contracts";
import {useSchoolCommand} from "@/api/commands";
import {AcademicPageItems,useAcademicPage} from "@/features/academics/shared";
import {TimetableRead,timetableError,useTimetableRead} from "@/features/school/timetable/shared";
import {nextBillingMonth,stopCopy,StopMonths} from "./stop-ui";
import css from "./FinanceWorkspace.module.css";

const pupils=childSummarySchema.array();
export function StopRequest({locale,initialStudent,returnChild,submitted,closeRequest}:{locale:Locale;initialStudent?:string;returnChild?:string;submitted:()=>void;closeRequest:()=>void}){
  const text=stopCopy[locale],options=useTimetableRead("/enrollment-stops/options",stopOptions);
  const heading=useRef<HTMLHeadingElement>(null);
  const requestClose=useRef<(()=>void)|null>(null);
  const back=useRef<HTMLButtonElement>(null);
  const [busy,setBusy]=useState(false);
  useLayoutEffect(()=>{heading.current?.focus({preventScroll:true});},[]);
  const optionsAvailable=!!options.value?.data&&!options.pending&&!options.value.error;
  return <section className="auth-form guardian-stop-request">
    <ActiveTask/>
    <div className={css.stopTaskHeader}>
      <button type="button" className="plain-button" id="stop-request-back" ref={back} disabled={busy} onClick={()=>requestClose.current?requestClose.current():closeRequest()}>{text.back}</button>
      <h1 ref={heading} id="stop-request-heading" tabIndex={-1}>{text.newRequest}</h1>
    </div>
    <TimetableRead locale={locale} result={options} shape="records" showRefresh>
      {(data)=><RequestForm locale={locale} initialStudent={initialStudent} returnChild={returnChild} month={data.schoolMonth} optionsAvailable={optionsAvailable}
        submitted={submitted} closeRequest={closeRequest} back={back} requestClose={requestClose} setBusy={setBusy}/>}
    </TimetableRead>
  </section>;
}

function RequestForm({locale,initialStudent,returnChild,month,optionsAvailable,submitted,closeRequest,back,requestClose,setBusy}:{
  locale:Locale;initialStudent?:string;returnChild?:string;month:string;optionsAvailable:boolean;submitted:()=>void;closeRequest:()=>void;
  back:React.RefObject<HTMLButtonElement|null>;requestClose:React.RefObject<(()=>void)|null>;setBusy:(value:boolean)=>void;
}){
  const text=stopCopy[locale],ar=locale==="ar",command=useSchoolCommand("guardian"),router=useRouter();
  const [student,setStudent]=useState(initialStudent??""),[busy,setPending]=useState(false),[error,setError]=useState("");
  const [saved,setSaved]=useState<ReturnType<typeof enrollmentStop.parse>>();
  const [pendingExit,setPendingExit]=useState<"close"|{href:string}>();
  const submitting=useRef(false),active=useRef(true),discardRef=useRef<HTMLElement>(null),discardAccepted=useRef(false);
  const confirmationFocus=useRef<HTMLParagraphElement>(null),errorFocus=useRef<HTMLParagraphElement>(null);
  const choices=useAcademicPage("/me/children?limit=50",pupils,0);
  const confirmedChild=!choices.visible?.error&&!choices.notice&&!choices.refreshing&&!!choices.visible?.items?.some(item=>item.id===student);
  const start=billingMonth.safeParse(month).success?nextBillingMonth(month):undefined;
  const end=start?nextBillingMonth(start):undefined;
  const input=stopSubmit.safeParse({studentId:student,lastAttendanceMonth:month,duration:"one_month",reason:ar?"توقف مؤقت":"Teilnahmepause"});
  const valid=input.success&&!!start&&!!end&&confirmedChild&&optionsAvailable;
  const dirty=!saved&&student!==(initialStudent??"");
  const root=`/${locale}/school/more/enrollment-stops`;
  useEffect(()=>{active.current=true;return()=>{active.current=false;setBusy(false);};},[setBusy]);
  useLayoutEffect(()=>{if(saved)confirmationFocus.current?.focus({preventScroll:true});else if(error)errorFocus.current?.focus();},[error,saved]);
  useLayoutEffect(()=>{
    requestClose.current=()=>{
      if(submitting.current)return;
      if(dirty){discardAccepted.current=false;discardRef.current=back.current;setPendingExit("close");}else closeRequest();
    };
    return()=>{requestClose.current=null;};
  },[back,closeRequest,dirty,requestClose]);
  useEffect(()=>{
    if(!dirty&&!busy)return;
    function unload(event:BeforeUnloadEvent){event.preventDefault();event.returnValue="";}
    function link(event:MouseEvent){
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;
      const anchor=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download")||anchor.getAttribute("href")?.startsWith("#"))return;
      const target=new URL(anchor.href);
      if(target.origin!==window.location.origin||target.href===window.location.href)return;
      event.preventDefault();event.stopPropagation();
      if(submitting.current)return;
      discardAccepted.current=false;discardRef.current=anchor;setPendingExit({href:target.pathname+target.search+target.hash});
    }
    const stopHistory=guardHistoryExit((window as Window&{navigation?:EventTarget}).navigation,()=>{
      if(submitting.current)return;
      discardAccepted.current=false;discardRef.current=back.current;setPendingExit("close");
    });
    window.addEventListener("beforeunload",unload);
    document.addEventListener("click",link,true);
    return()=>{window.removeEventListener("beforeunload",unload);document.removeEventListener("click",link,true);stopHistory();};
  },[back,busy,dirty]);
  async function save(event:FormEvent){
    event.preventDefault();
    if(submitting.current||saved||!optionsAvailable)return;
    if(!confirmedChild){setError(text.childUnavailable);document.getElementById("stop-request-child")?.focus();return;}
    if(!input.success||!valid)return;
    if(!navigator.onLine){setError(ar?"الاتصال بالإنترنت غير متاح. أعد المحاولة بعد الاتصال.":"Keine Internetverbindung. Versuche es nach dem Verbinden erneut.");return;}
    submitting.current=true;setPending(true);setBusy(true);setError("");
    try{
      const result=await command("/enrollment-stops","POST",input.data,enrollmentStop);
      if(!active.current)return;
      if(result.studentId!==input.data.studentId||result.lastAttendanceMonth!==month||result.duration!=="one_month"||
        result.startMonth!==start||result.endMonthExclusive!==end||result.state!=="approved"||result.canDecide||result.canWithdraw)throw new Error("Stop receipt mismatch");
      setSaved(result);submitted();
    }catch(problem){if(active.current)setError(timetableError(locale,problem));}
    finally{submitting.current=false;if(active.current){setPending(false);setBusy(false);}}
  }
  if(saved)return <div className="notice auth-form" role="status"><p ref={confirmationFocus} tabIndex={-1}>{text.pauseSaved}</p>
    <StopMonths locale={locale} last={saved.lastAttendanceMonth} start={saved.startMonth} end={saved.endMonthExclusive} grouped/>
    <Link className="plain-button" href={`${root}?request=${saved.id}${initialStudent?"&student="+encodeURIComponent(initialStudent):""}${returnChild?"&returnChild="+encodeURIComponent(returnChild):""}`}>{text.title}</Link></div>;
  return <>
    <form className="auth-form" onSubmit={(event)=>void save(event)}>
      {error&&<p id="stop-request-error" ref={errorFocus} tabIndex={-1} role="alert">{error}</p>}
      <AcademicPageItems locale={locale} page={choices}>{(items)=><label htmlFor="stop-request-child">{text.child}<NativeScopeSelect
        id="stop-request-child" value={confirmedChild?student:""} aria-invalid={error===text.childUnavailable||undefined}
        aria-describedby={error===text.childUnavailable?"stop-request-error":undefined} onChange={(event)=>{setStudent(event.target.value);setError("");}} disabled={busy||!optionsAvailable}>
        <option value="">{text.choose}</option>{items.map((item)=><option key={item.id} value={item.id}>{item.displayName} · {item.studentNumber}</option>)}
      </NativeScopeSelect></label>}</AcademicPageItems>
      {start&&end&&<StopMonths locale={locale} last={month} start={start} end={end} grouped/>}
      <p id="stop-request-warning">{ar?"التوقف للشهر القادم فقط ويُسجَّل تلقائيًا دون موافقة. رسوم الشهر الحالي لا تتغير، ولا تُستحق رسوم المشاركة الشهرية خلال شهر التوقف. بعد شهر التوقف تُستأنف المشاركة تلقائيًا. إذا سبق دفع رسوم شهر التوقف، تتولى المدرسة تسويتها.":"Die Pause gilt nur für den nächsten Monat und wird ohne Genehmigung erfasst. Der Beitrag für diesen Monat bleibt unverändert. Für den Pausenmonat fällt kein regulärer Monatsbeitrag an. Danach beginnt die Teilnahme automatisch wieder. Bereits gezahlte Beiträge für den Pausenmonat klärt die Schule."}</p>
      <NativeButton type="submit" variant="primary" disabled={!valid} busy={busy}
        aria-describedby="stop-request-warning" busyLabel={ar?"جارٍ الحفظ":"Wird gespeichert"}>{text.submit}</NativeButton>
    </form>
    <NativeOverlay open={!!pendingExit} className={css.paymentDiscardConfirmation} trigger={discardRef}
      shouldRestoreFocus={()=>!discardAccepted.current} onDismiss={()=>setPendingExit(undefined)} aria-label={text.discardEdit}>
      <h2>{text.discardEdit}</h2>
      <NativeActionGroup>
        <NativeButton autoFocus onClick={()=>setPendingExit(undefined)}>{text.keepEditing}</NativeButton>
        <NativeButton variant="destructive" onClick={()=>{
          const exit=pendingExit;
          if(!exit||submitting.current)return;
          discardAccepted.current=true;setPendingExit(undefined);
          if(exit==="close")closeRequest();else router.push(exit.href);
        }}>{text.discardChanges}</NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
  </>;
}
