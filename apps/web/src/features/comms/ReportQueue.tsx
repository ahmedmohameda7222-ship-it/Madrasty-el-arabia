"use client";

import {useRouter} from "next/navigation";
import {Icon} from "@/ui/Icon";
import {dictionary} from "@/i18n";
import { ActiveTask } from "@/ui/ScreenMode";
import { NativeOverlay } from "@/ui/NativeOverlays";
import { NativeActionGroup,NativeButton,NativeMultiline,NativeSurface } from "@/ui/NativeControls";
import {useCallback,useEffect,useLayoutEffect,useRef,useState,type FormEvent} from "react";
import {messageReportEntry,messageReportReceipt,type Locale,type MessageReport} from "@madrasty/contracts";
import {ApiResponseError,requestApi} from "@/api/client";
import {webHeaders} from "@/features/identity/SessionControls";
import {timetableError} from "@/features/school/timetable/shared";
import {useAccountScope} from "@/ui/AccountScope";
import {useReportBrowse,type ReportBrowseAnchor} from "@/ui/Shell";
import {AsyncSurface} from "@/ui/AsyncSurface";
import {ConfirmedAt} from "@/ui/RecordValues";
import {VoiceDraftPreview} from "./VoiceDraftPreview";

export const reportCopy={
  ar:{title:"بلاغات الرسائل",report:"الإبلاغ عن الرسالة",reason:"سبب البلاغ",submit:"إرسال البلاغ",cancel:"إلغاء",sent:"سُجّل البلاغ للمراجعة.",
    pending:"بانتظار المراجعة",in_review:"قيد المراجعة",resolved:"تمت المراجعة",dismissed:"تم رفض البلاغ",mark:"بدء المراجعة",
    close:"إغلاق البلاغ",dismiss:"رفض البلاغ",redact:"إخفاء الرسالة وإغلاق البلاغ",confirm:"إخفاء الرسالة من المحادثة؟",
    back:"العودة إلى البلاغات",more:"بلاغات أقدم",open:"مراجعة البلاغ",school:"المدرسة",photo:"مرفق صورة",voice:"رسالة صوتية",
    mediaError:"تعذّر فتح المرفق.",removed:"أُخفيت الرسالة.",none:"لا توجد بلاغات مخصصة لك حاليًا."},
  de:{title:"Gemeldete Nachrichten",report:"Nachricht melden",reason:"Grund der Meldung",submit:"Meldung senden",cancel:"Abbrechen",
    sent:"Die Meldung wurde zur Prüfung eingereicht.",pending:"Wartet auf Prüfung",in_review:"In Prüfung",resolved:"Geprüft",dismissed:"Abgewiesen",
    mark:"Prüfung beginnen",close:"Meldung abschließen",dismiss:"Meldung abweisen",redact:"Nachricht ausblenden und Meldung abschließen",
    confirm:"Nachricht in der Unterhaltung ausblenden?",back:"Zurück zu den Meldungen",more:"Ältere Meldungen",open:"Meldung prüfen",
    school:"Schule",photo:"Fotoanhang",voice:"Sprachnachricht",mediaError:"Der Anhang konnte nicht geöffnet werden.",
    removed:"Die Nachricht wurde ausgeblendet.",none:"Dir sind derzeit keine Meldungen zugewiesen."},
} as const;

export function PrivateChatMedia({locale,path,kind,durationMs,focusId}:{locale:Locale;path:string;kind:"photo"|"voice";durationMs?:number|null;focusId?:string}){
  const text=reportCopy[locale];
  const [failed,setFailed]=useState(false);
  return <div>
    {failed?<p role="status">{text.mediaError}</p>:kind==="photo"?
      <img src={path} alt={text.photo} width={280} loading="lazy" style={{maxWidth:"100%",height:"auto",objectFit:"contain"}} onError={()=>setFailed(true)}/>:
      <VoiceDraftPreview key={path} src={path} label={text.voice} locale={locale} durationMs={durationMs} focusId={focusId}/>}
  </div>;
}

export function ReportMessage({locale,thread,message}:{locale:Locale;thread:string;message:string}){
  const text=reportCopy[locale],{persona}=useAccountScope();
  const [open,setOpen]=useState(false),[reason,setReason]=useState(""),[error,setError]=useState("");
  const [key,setKey]=useState<string>(),[sent,setSent]=useState(false),[busy,setBusy]=useState(false);
  const reportForm=useRef<HTMLFormElement>(null);
  useEffect(()=>{if(open)reportForm.current?.scrollIntoView({block:"center",inline:"nearest"});},[open]);
  async function submit(event:FormEvent){
    event.preventDefault();
    if(busy||!reason.trim())return;
    const command=key??crypto.randomUUID();
    setKey(command);setBusy(true);setError("");
    try{
      await requestApi("/message-reports",messageReportReceipt,{
        method:"POST",headers:{...webHeaders(persona),"Idempotency-Key":command},body:JSON.stringify({threadId:thread,messageId:message,reason}),
      });
      setSent(true);setOpen(false);setReason("");
    }catch(problem){setError(timetableError(locale,problem));}
    finally{setBusy(false);}
  }
  if(sent)return <small role="status">{text.sent}</small>;
  if(!open)return <button type="button" className="plain-button" onClick={()=>setOpen(true)}>{text.report}</button>;
  return <form ref={reportForm} className="auth-form comms-report-form" onSubmit={(event)=>void submit(event)}>
    <label>{text.reason}<NativeMultiline value={reason} rows={2} maxLength={500} disabled={busy}
      onChange={(event)=>{setReason(event.target.value);setKey(undefined);}}/></label>
    <div className="header-actions">
      <button type="submit" className="primary-button" disabled={busy||!reason.trim()}>{text.submit}</button>
      <button type="button" className="plain-button" disabled={busy} onClick={()=>{setOpen(false);setError("");}}>{text.cancel}</button>
    </div>
    {error&&<p role="alert">{error}</p>}
  </form>;
}

function ReportRefreshSlot({locale,reading,confirmedAt}:{locale:Locale;reading:boolean;confirmedAt?:string}){
  const text=dictionary(locale);
  return <div className="comms-report-refresh">
    <span className="comms-report-refresh-measure" aria-hidden="true">{text.refreshing}</span>
    <span className="comms-report-refresh-measure" aria-hidden="true">{text.stillLoading}</span>
    {reading&&<AsyncSurface locale={locale} state={{kind:"refreshing",content:null,lastConfirmed:confirmedAt}}/>}
  </div>;
}

export function ReportQueue({locale,exactReport}:{locale:Locale;exactReport?:string}){
  const text=reportCopy[locale],{persona}=useAccountScope();
  const router=useRouter();
  const browse=useReportBrowse();
  const [initialBrowse]=useState(()=>exactReport?undefined:browse?.peek());
  const [rows,setRows]=useState<MessageReport[]>(),[selected,setSelected]=useState<string|undefined>(exactReport??initialBrowse?.selected);
  const [report,setReport]=useState<MessageReport>(),[cursor,setCursor]=useState<string>(),[readReload,setReadReload]=useState(0);
  const [reading,setReading]=useState(true),[readError,setReadError]=useState("");
  const [confirmedAt,setConfirmedAt]=useState<string>(),[detailConfirmedAt,setDetailConfirmedAt]=useState<string>();
  const loadedCount=useRef(initialBrowse?.loadedCount??0);
  const returnAnchor=useRef<ReportBrowseAnchor["returnAnchor"]>(initialBrowse?.returnAnchor??null);
  const resumeAnchor=useRef(initialBrowse);
  const lastReportFocus=useRef<string|null>(initialBrowse?.focus??null);
  const [error,setError]=useState(""),[forbidden,setForbidden]=useState(false),[pendingAction,setPendingAction]=useState<"more"|"in_review"|"resolved"|"dismissed"|"redact">();
  const busy=!!pendingAction;
  const decisionDisabled=busy||reading||!!readError;
  const [command,setCommand]=useState<{intent:string;key:string}>();
  const [redaction,setRedaction]=useState<{id:string;revision:number}>();
  const redactionTrigger=useRef<HTMLButtonElement>(null);
  const receiptFocus=useRef(false);
  const confirmOpen=!!redaction&&redaction.id===report?.id&&redaction.revision===report?.revision;
  const denyView=useCallback(()=>{
    setRows(undefined);setReport(undefined);setCursor(undefined);setRedaction(undefined);
    setConfirmedAt(undefined);setDetailConfirmedAt(undefined);loadedCount.current=0;returnAnchor.current=null;
    receiptFocus.current=false;resumeAnchor.current=undefined;setForbidden(true);
  },[]);
  useEffect(()=>{browse?.consume();},[browse]);
  useLayoutEffect(()=>{
    browse?.setLocalDetail(!!selected&&!forbidden);
    return ()=>browse?.setLocalDetail(false);
  },[browse,selected,forbidden]);
  useLayoutEffect(()=>browse?.register(()=>{
    if(forbidden||confirmOpen||busy&&pendingAction!=="more")return undefined;
    if(reading&&!rows&&!report&&resumeAnchor.current)return resumeAnchor.current;
    const area=document.getElementById("school-content");
    if(!area)return undefined;
    const active=area.contains(document.activeElement)?document.activeElement?.id:lastReportFocus.current;
    const viewport=area.getBoundingClientRect();
    const visible=selected?undefined:Array.from(area.querySelectorAll<HTMLButtonElement>(".comms-report-row")).find(row=>{
      const box=row.getBoundingClientRect();return box.bottom>viewport.top&&box.top<viewport.bottom;
    });
    const focusNode=active?document.getElementById(active):null;
    return {selected:selected&&(!readError||report)?selected:undefined,loadedCount:loadedCount.current,
      returnAnchor:returnAnchor.current,top:area.scrollTop,focus:active?.startsWith("report-")&&focusNode&&area.contains(focusNode)?active:null,
      listKey:visible?.id,listOffset:visible?visible.getBoundingClientRect().top-viewport.top:undefined};
  }),[browse,forbidden,confirmOpen,busy,pendingAction,reading,rows,report,selected,readError]);
  function checkCursor(previous:string,next:string|undefined){
    if(next===previous)throw new Error("Pagination cursor did not advance");
  }
  function retryRead(){
    if(reading)return;
    setReading(true);setReadError("");setReadReload(value=>value+1);
  }
  useEffect(()=>{
    const abort=new AbortController();
    setReading(true);setReadError("");
    async function read(){
      try{
        if(selected){
          const {data}=await requestApi(`/message-reports/${selected}`,messageReportEntry,{signal:abort.signal,headers:{"X-School-Persona":persona}});
          if(abort.signal.aborted)return;
          if(data.id!==selected)throw new Error("Report target mismatch");
          setReport(data);setDetailConfirmedAt(new Date().toISOString());
        }else{
          const target=loadedCount.current;
          const first=await requestApi("/message-reports?limit=24",messageReportEntry.array(),{signal:abort.signal,headers:{"X-School-Persona":persona}});
          let data=first.data,nextCursor=first.meta?.nextCursor;
          const cursors=new Set<string>();
          while(data.length<target&&nextCursor){
            if(cursors.has(nextCursor))throw new Error("Pagination cursor did not advance");
            cursors.add(nextCursor);
            const next=await requestApi(`/message-reports?limit=24&cursor=${encodeURIComponent(nextCursor)}`,messageReportEntry.array(),{signal:abort.signal,headers:{"X-School-Persona":persona}});
            checkCursor(nextCursor,next.meta?.nextCursor);
            data=Array.from(new Map([...data,...next.data].map(entry=>[entry.id,entry])).values());
            nextCursor=next.meta?.nextCursor;
          }
          if(abort.signal.aborted)return;
          loadedCount.current=data.length;setRows(data);setCursor(nextCursor);setConfirmedAt(new Date().toISOString());
        }
      }catch(problem){
        if(abort.signal.aborted)return;
        if(problem instanceof ApiResponseError&&[401,403].includes(problem.status))denyView();
        else{
          if(selected&&problem instanceof ApiResponseError&&problem.status===404){setReport(undefined);setDetailConfirmedAt(undefined);setRedaction(undefined);}
          setReadError(timetableError(locale,problem));
        }
      }finally{if(!abort.signal.aborted)setReading(false);}
    }
    void read();return ()=>abort.abort();
  },[selected,readReload,locale,persona,denyView]);
  useEffect(()=>{
    if(!selected||resumeAnchor.current)return;
    const area=document.getElementById("school-content");
    if(area)area.scrollTop=0;
    document.getElementById("report-detail-heading")?.focus({preventScroll:true});
  },[selected]);
  useEffect(()=>{
    if(selected||reading||forbidden||!rows)return;
    const anchor=returnAnchor.current;if(!anchor)return;
    returnAnchor.current=null;
    const area=document.getElementById("school-content");if(!area)return;
    area.scrollTop=anchor.top;
    const origin=document.getElementById(`report-open-${anchor.id}`);
    const target=origin&&!origin.matches(":disabled")?origin:document.getElementById("report-queue-heading");
    if(target&&area.contains(target)){
      target.focus({preventScroll:true});
      const viewport=area.getBoundingClientRect(),box=target.getBoundingClientRect();
      if(box.top<viewport.top||box.bottom>viewport.bottom)target.scrollIntoView({block:"nearest",inline:"nearest"});
    }
  },[selected,reading,forbidden,rows]);

  useEffect(()=>{
    const saved=resumeAnchor.current;
    if(!saved||reading||forbidden)return;
    if(selected?!report:!rows)return;
    const frame=requestAnimationFrame(()=>{
      const area=document.getElementById("school-content");if(!area)return;
      area.scrollTop=saved.top;
      if(!selected&&saved.listKey&&saved.listOffset!==undefined){
        const anchor=document.getElementById(saved.listKey);
        if(anchor&&area.contains(anchor))area.scrollTop+=anchor.getBoundingClientRect().top-area.getBoundingClientRect().top-saved.listOffset;
      }
      const candidate=saved.focus?document.getElementById(saved.focus):null;
      const target=!saved.focus?null:candidate&&area.contains(candidate)&&candidate.getClientRects().length&&!candidate.matches(":disabled")&&!candidate.closest("[inert],[hidden],[aria-hidden=true]")?candidate:document.getElementById(selected?"report-detail-state":"report-queue-heading");
      if(target&&!target.matches(":disabled")){
        target.focus({preventScroll:true});
        const viewport=area.getBoundingClientRect(),box=target.getBoundingClientRect();
        if(box.top<viewport.top||box.bottom>viewport.bottom)target.scrollIntoView({block:"nearest",inline:"nearest"});
      }
      resumeAnchor.current=undefined;
    });
    return ()=>cancelAnimationFrame(frame);
  },[selected,reading,forbidden,rows,report]);
  useEffect(()=>{
    if(busy||confirmOpen||!receiptFocus.current)return;
    const frame=requestAnimationFrame(()=>{
      document.getElementById("report-detail-state")?.focus({preventScroll:true});
      receiptFocus.current=false;
    });
    return ()=>cancelAnimationFrame(frame);
  },[busy,confirmOpen,report]);

  async function page(){
    if(!cursor||busy||reading||readError)return;
    setPendingAction("more");setError("");
    try{
      const {data,meta}=await requestApi(`/message-reports?limit=24&cursor=${encodeURIComponent(cursor)}`,messageReportEntry.array(),
        {headers:{"X-School-Persona":persona}});
      checkCursor(cursor,meta?.nextCursor);
      const merged=Array.from(new Map([...(rows??[]),...data].map(entry=>[entry.id,entry])).values());
      loadedCount.current=merged.length;setRows(merged);setCursor(meta?.nextCursor);setConfirmedAt(new Date().toISOString());
    }catch(problem){
      if(problem instanceof ApiResponseError&&[401,403].includes(problem.status))denyView();
      else setError(timetableError(locale,problem));
    }finally{setPendingAction(undefined);}
  }
  async function review(state:"in_review"|"resolved"|"dismissed",redact=false){
    if(!report||decisionDisabled||redact&&!confirmOpen)return;
    const intent=`${report.id}/${report.revision}/${state}/${redact}`;
    const key=command?.intent===intent?command.key:crypto.randomUUID();
    setCommand({intent,key});setPendingAction(redact?"redact":state);setError("");
    try{
      const result=await requestApi(`/message-reports/${report.id}`,messageReportEntry,{
        method:"PATCH",headers:{...webHeaders(persona),"Idempotency-Key":key},
        body:JSON.stringify({state,revision:report.revision,action:redact?"redact":undefined}),
      });
      if(result.data.id!==report.id||result.data.revision!==report.revision+1||result.data.state!==state||result.data.action!==(state==="in_review"?null:redact?"redact":"none"))throw new Error("Report receipt mismatch");
      receiptFocus.current=true;setReport(result.data);setRows(current=>current?.map(entry=>entry.id===result.data.id?result.data:entry));
      setDetailConfirmedAt(new Date().toISOString());setCommand(undefined);setRedaction(undefined);
    }catch(problem){
      setError(timetableError(locale,problem));
      if(problem instanceof ApiResponseError&&[401,403].includes(problem.status))denyView();
      else if(problem instanceof ApiResponseError&&problem.status===404){
        setReport(undefined);setDetailConfirmedAt(undefined);setRedaction(undefined);setReadError(timetableError(locale,problem));setError("");
      }else if(problem instanceof ApiResponseError&&problem.code==="stale_revision"){
        setRedaction(undefined);retryRead();
      }
    }finally{setPendingAction(undefined);}
  }
  if(forbidden)return <AsyncSurface locale={locale} state={{kind:"forbidden"}}/>;
  return <section className="comms-report-queue" onFocusCapture={event=>{
    const target=event.target;
    lastReportFocus.current=target instanceof HTMLElement&&target.id.startsWith("report-")?target.id:null;
  }}>
    {selected?<div className="comms-report-header">
      <button type="button" className="plain-button" id="report-detail-back" disabled={busy} onClick={()=>{if(exactReport){router.replace(`/${locale}/school/more/notifications`);return;}resumeAnchor.current=undefined;setSelected(undefined);setReport(undefined);setDetailConfirmedAt(undefined);setRedaction(undefined);setError("");setReadError("");setReading(true);}}><Icon name="back"/>{exactReport?(locale==="ar"?"العودة إلى الإشعارات":"Zurück zu den Benachrichtigungen"):text.back}</button>
      <h1 id="report-detail-heading" tabIndex={-1}>{text.title}</h1>
    </div>:<h1 id="report-queue-heading" tabIndex={-1}>{text.title}</h1>}
    {error&&!confirmOpen&&<p role="alert">{error}</p>}
    {(confirmOpen||busy&&pendingAction!=="more")&&<ActiveTask/>}
    <NativeOverlay open={confirmOpen} onDismiss={()=>{if(!busy)setRedaction(undefined);}} trigger={redactionTrigger}
      className="comms-report-confirmation" aria-label={text.confirm} restoreFallback shouldRestoreFocus={()=>!receiptFocus.current}>
      <h2>{text.confirm}</h2>
      {error&&<p role="alert">{error}</p>}
      <NativeActionGroup>
        <NativeButton autoFocus disabled={busy} onClick={()=>setRedaction(undefined)}>{text.cancel}</NativeButton>
        <NativeButton variant="destructive" busy={pendingAction==="redact"} busyLabel={dictionary(locale).pending} disabled={decisionDisabled} onClick={()=>void review("resolved",true)}>{text.redact}</NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
    {selected?<div className="comms-report-detail">
      {!report&&reading&&<AsyncSurface locale={locale} state={{kind:"initialLoading",shape:"detail"}}/>}
      {report&&<ReportRefreshSlot locale={locale} reading={reading} confirmedAt={detailConfirmedAt}/>}
      {readError&&<AsyncSurface locale={locale} state={{kind:"error",message:readError,retry:retryRead}}/>}
      {readError&&report&&detailConfirmedAt&&<ConfirmedAt locale={locale} value={detailConfirmedAt}/>}
      {report&&<NativeSurface variant="content" className="comms-report-evidence">
        <p className="comms-report-state" id="report-detail-state" tabIndex={-1} role="status">{text[report.state]}</p>
        <h2>{text.reason}</h2><p dir="auto">{report.reason}</p>
        <p className="comms-report-meta"><bdi>{report.authorName??text.school}</bdi> · <bdi>{new Date(report.messageCreatedAt).toLocaleString(locale==="ar"?"ar":"de-DE")}</bdi></p>
        {report.messageBody&&<p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{report.messageBody}</p>}
        {report.attachments.map((item)=><PrivateChatMedia key={item.id} locale={locale} kind={item.kind} durationMs={item.durationMs} focusId={`report-media-${item.id}`}
          path={`/api/v1/message-reports/${report.id}/media/${item.id}`}/>)}
        {(report.state==="pending"||report.state==="in_review")&&<NativeActionGroup>
          {report.state==="pending"&&<NativeButton id="report-review" variant="primary" disabled={decisionDisabled} busy={pendingAction==="in_review"} busyLabel={dictionary(locale).pending} onClick={()=>void review("in_review")}>{text.mark}</NativeButton>}
          <NativeButton id="report-resolve" variant={report.state==="pending"?"secondary":"primary"} disabled={decisionDisabled} busy={pendingAction==="resolved"} busyLabel={dictionary(locale).pending} onClick={()=>void review("resolved")}>{text.close}</NativeButton>
          <NativeButton id="report-dismiss" disabled={decisionDisabled} busy={pendingAction==="dismissed"} busyLabel={dictionary(locale).pending} onClick={()=>void review("dismissed")}>{text.dismiss}</NativeButton>
          <button type="button" id="report-redact" ref={redactionTrigger} className="plain-button native-button" data-variant="destructive" disabled={decisionDisabled} onClick={()=>{setError("");setRedaction({id:report.id,revision:report.revision});}}>{text.redact}</button>
        </NativeActionGroup>}
      </NativeSurface>}
    </div>:rows?<div className="comms-report-browse">
      <ReportRefreshSlot locale={locale} reading={reading} confirmedAt={confirmedAt}/>
      {readError&&<AsyncSurface locale={locale} state={{kind:"error",message:readError,retry:retryRead}}/>}
      {readError&&confirmedAt&&<ConfirmedAt locale={locale} value={confirmedAt}/>}
      {!rows.length?<AsyncSurface locale={locale} state={{kind:"empty",message:text.none}}/>:
        <ul className="comms-report-list">{rows.map((entry)=><li key={entry.id}>
          <button type="button" className="comms-report-row" id={`report-open-${entry.id}`} disabled={busy||reading||!!readError}
            onClick={()=>{resumeAnchor.current=undefined;returnAnchor.current={id:entry.id,top:document.getElementById("school-content")?.scrollTop??0};setSelected(entry.id);setReport(undefined);setDetailConfirmedAt(undefined);setReadError("");setReading(true);setError("");}}>
            <span className="comms-report-copy"><strong>{text[entry.state]}</strong><small><bdi><time dateTime={entry.createdAt}>{new Date(entry.createdAt).toLocaleString(locale==="ar"?"ar":"de-DE")}</time></bdi></small></span>
            <span className="screen-reader-only">{text.open}</span><Icon name="chevron"/>
          </button>
        </li>)}</ul>}
      {cursor&&<NativeButton id="report-more" disabled={decisionDisabled} busy={pendingAction==="more"} busyLabel={dictionary(locale).loading} onClick={()=>void page()}>{text.more}</NativeButton>}
    </div>:<AsyncSurface locale={locale} state={readError?{kind:"error",message:readError,retry:retryRead}:{kind:"initialLoading",shape:"queue"}}/>}
  </section>;
}
