"use client";

import {gestureAxis,recentGestureSamples,releaseHorizontal,type GestureSample} from "../../ui/NativeMotion";
import {guardHistoryExit} from "@/ui/history-exit";
import {NativeAnchoredMenu,NativeOverlay} from "../../ui/NativeOverlays";
import { Fragment,useEffect,useLayoutEffect,useRef,useState,type RefObject,type FormEvent,type PointerEvent,type ReactNode } from "react";
import {
  chatMessage,deliveryAckReceipt,messageReaction,postMessageInput,reactionEmoji,threadReaderState,
  type ChatMessage,type Locale,type ThreadSummary,
} from "@madrasty/contracts";
import { ApiResponseError,requestApi } from "@/api/client";
import { webHeaders } from "@/features/identity/SessionControls";
import { timetableError } from "@/features/school/timetable/shared";
import { useAccountScope } from "@/ui/AccountScope";
import { AsyncSurface } from "@/ui/AsyncSurface";
import { NativeButton } from "@/ui/NativeControls";
import { ConfirmedAt } from "@/ui/RecordValues";
import { dictionary } from "@/i18n";
import { MediaComposer } from "./MediaComposer";
import { useComposerHeight } from "./useComposerHeight";
import { Icon } from "@/ui/Icon";
import {usePathname,useSearchParams} from "next/navigation";
import {SchoolLink} from "@/ui/SchoolLink";
import {profileReturn} from "@/ui/contextual-back";
import { SharedChatMedia } from "./SharedChatMedia";
import { projectReaction } from "./chat-state";
import { chatDrafts } from "./chat-drafts";
import {takeVoiceIntent} from "./voice-intent";
import { PrivateChatMedia,ReportMessage,reportCopy } from "./ReportQueue";

const copy={
  ar:{thread:"المحادثة",search:"ابحث في المحادثة",find:"بحث",clear:"مسح البحث",older:"رسائل أقدم",body:"رسالتك",send:"إرسال",
    sending:"جارٍ الإرسال",failed:"الإرسال تعذّر. المسودة محفوظة هنا.",retry:"أعد الإرسال",reply:"رد",cancelReply:"إلغاء الرد",
    reactions:"التفاعلات",school:"المدرسة",seen:"قُرئت",delivered:"تم التوصيل",sent:"أُرسلت",archive:"الأرشفة لديّ",restore:"إعادة إلى المحادثات",
    archived:"مؤرشفة لديك",closed:"المحادثة للعرض فقط.",photo:"صورة",voice:"رسالة صوتية",target:"افتح الرسالة المقتبسة"},
  de:{thread:"Unterhaltung",search:"Unterhaltung durchsuchen",find:"Suchen",clear:"Suche zurücksetzen",older:"Ältere Nachrichten",body:"Nachricht",send:"Senden",
    sending:"Wird gesendet",failed:"Nachricht konnte nicht gesendet werden. Der Entwurf ist hier verfügbar.",retry:"Erneut senden",reply:"Antworten",
    cancelReply:"Antwort verwerfen",reactions:"Reaktionen",school:"Schule",seen:"Gelesen",delivered:"Zugestellt",sent:"Gesendet",archive:"Für mich archivieren",
    restore:"In Unterhaltungen zurückholen",archived:"Für dich archiviert",closed:"Du kannst diese Unterhaltung lesen.",photo:"Foto",
    voice:"Sprachnachricht",target:"Zitierte Nachricht öffnen"},
} as const;
const messageList=chatMessage.array(),reactions=messageReaction.array();
type Proposed=ReturnType<typeof postMessageInput.parse>;
type SendAttempt={payload:Proposed;pending:boolean;failed:boolean};
function isOwnMessageReceipt(value:ChatMessage,threadId:string,clientMessageId:string){
  return value.threadId===threadId&&value.clientMessageId===clientMessageId&&value.own&&value.source==="human";
}
function scopedTimeline(rows:ChatMessage[],id:string){
  if(rows.some(row=>row.threadId!==id)||new Set(rows.map(row=>row.id)).size!==rows.length)
    throw new ApiResponseError(404,"not_found","error.notFound");
  return rows;
}
function threadReceiptMatches<T extends "pinned"|"muted"|"archived">(value:Record<T,boolean>,key:T,expected:boolean){
  return value[key]===expected;
}
const unavailable=(problem:unknown)=>problem instanceof ApiResponseError&&[401,403,404].includes(problem.status);
const newer=(a:string,b:string)=>BigInt(a)>BigInt(b);
function merge(older:ChatMessage[],incoming:ChatMessage[]){
  const byId=new Map(older.map((item)=>[item.id,item]));
  incoming.forEach((item)=>byId.set(item.id,item));
  return [...byId.values()].sort((a,b)=>a.sequence===b.sequence?0:newer(a.sequence,b.sequence)?1:-1);
}

export function Conversation({locale,thread,changed,readable,back,toolbar,context}:{
  locale:Locale;thread:ThreadSummary;changed:()=>void;readable:boolean;back:ReactNode;toolbar:ReactNode;context?:ReactNode;
}){
  const actor=useAccountScope(),{persona}=actor,text=copy[locale],root=`/threads/${thread.id}` as const;
  const pathname=usePathname(),params=useSearchParams();
  const returnTo=profileReturn(locale,pathname+(params.size?"?"+params.toString():""));
  const [restored]=useState(()=>chatDrafts.read(actor,thread.id));
  const consumedMediaTransfer=useRef(false);
  const [initialVoice,setInitialVoice]=useState(false);
  const checkedVoiceIntent=useRef(false);
  useEffect(()=>{if(!checkedVoiceIntent.current){checkedVoiceIntent.current=true;setInitialVoice(takeVoiceIntent(actor,thread.id));}},[actor,thread.id]);
  useEffect(()=>{if(!consumedMediaTransfer.current&&restored?.openMedia){consumedMediaTransfer.current=true;const current=chatDrafts.read(actor,thread.id);if(current?.openMedia)chatDrafts.write(actor,thread.id,{...current,openMedia:false});}},[restored,actor,thread.id]);
  const [term,setTerm]=useState(""),[query,setQuery]=useState("");
  const [optionsOpen,setOptionsOpen]=useState(false);
  const optionsTrigger=useRef<HTMLButtonElement>(null);
  const optionsLabel=locale==="ar"?"خيارات المحادثة":"Chat-Optionen";
  const messageArea=useRef<HTMLDivElement>(null);
  const followTail=useRef(true);
  const [away,setAway]=useState(false);
  const [activeMenu,setActiveMenu]=useState<string>();
  function jumpToLatest(){const area=messageArea.current;if(!area)return;followTail.current=true;area.scrollTop=area.scrollHeight;setAway(false);}
  useEffect(()=>{
    const area=messageArea.current;if(!area)return;
    const track=()=>{followTail.current=area.scrollHeight-area.scrollTop-area.clientHeight<80;setAway(!followTail.current);};
    const update=()=>{if(followTail.current&&!area.querySelector(".comms-message-actions[open]"))area.scrollTop=area.scrollHeight;setAway(area.scrollHeight-area.scrollTop-area.clientHeight>=80);};
    area.addEventListener("scroll",track,{passive:true});
    const observer=typeof ResizeObserver==="function"?new ResizeObserver(update):undefined;observer?.observe(area);
    const timeline=area.querySelector(".comms-timeline");if(timeline)observer?.observe(timeline);
    const mutations=new MutationObserver(()=>{const target=area.querySelector(".comms-timeline");if(target)observer?.observe(target);update();});
    mutations.observe(area,{childList:true,subtree:true});
    return ()=>{area.removeEventListener("scroll",track);observer?.disconnect();mutations.disconnect();};
  },[]);
  const [body,setBody]=useState(restored?.body??""),[quote,setQuote]=useState<ChatMessage|undefined>(restored?.quote);
  function editDraft(next:string,nextQuote:ChatMessage|undefined=quote){setBody(next);setQuote(nextQuote);chatDrafts.write(actor,thread.id,{body:next,quote:nextQuote});}
  const inputRef=useRef<HTMLTextAreaElement>(null);
  useComposerHeight(inputRef,body,thread.canReply);
  const [attempt,setAttempt]=useState<SendAttempt|undefined>(restored?.retry?{payload:restored.retry,pending:false,failed:true}:undefined);
  const activeSend=useRef(attempt);
  function setSendAttempt(value:SendAttempt|undefined){activeSend.current=value;setAttempt(value);}
  const [timelineRetry,setTimelineRetry]=useState(0);
  const [ack,setAck]=useState<ChatMessage>(),[lost,setLost]=useState(false);
  const [attachment,setAttachment]=useState<string|undefined>(restored?.retry?.attachmentIds?.[0]),[consumed,setConsumed]=useState<string>(),[preparing,setPreparing]=useState(false);
  const uncertainAttachment=attempt?.failed===true&&!!attempt.payload.attachmentIds?.length;
  const composerFrozen=preparing||!!attachment||attempt?.pending===true;
  // An already finalized failed message can be left safely: its exact retry remains in scoped document memory.
  const protectComposer=!lost&&(preparing||!!attachment&&!uncertainAttachment||attempt?.pending===true);
  const canWrite=readable&&!lost&&thread.canReply;
  const canWriteRef=useRef(canWrite);
  canWriteRef.current=canWrite;
  const guardNotice=useRef<HTMLParagraphElement>(null);
  const [exitWarning,setExitWarning]=useState(false);
  useLayoutEffect(()=>{if(exitWarning)guardNotice.current?.focus({preventScroll:true});},[exitWarning]);
  useEffect(()=>{
    if(!protectComposer){setExitWarning(false);return;}
    const beforeUnload=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    const showGuard=()=>setExitWarning(true);
    const detachHistory=guardHistoryExit((window as Window&{navigation?:EventTarget}).navigation,showGuard);
    const blockLink=(event:MouseEvent)=>{
      if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;
      const link=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!link||link.hasAttribute("download")||link.target==="_blank"||link.getAttribute("href")?.startsWith("#"))return;
      event.preventDefault();event.stopPropagation();
      showGuard();
    };
    window.addEventListener("beforeunload",beforeUnload);
    document.addEventListener("click",blockLink,true);
    return ()=>{detachHistory();window.removeEventListener("beforeunload",beforeUnload);document.removeEventListener("click",blockLink,true);};
  },[protectComposer]);
  const [archived,setArchived]=useState(thread.archived),[notice,setNotice]=useState("");
  const preferenceInFlight=useRef(false);
  const [pinned,setPinned]=useState(thread.pinned),[muted,setMuted]=useState(thread.muted),[preferencePending,setPreferencePending]=useState(false);
  useEffect(()=>{if(!readable){setOptionsOpen(false);setActiveMenu(undefined);}},[readable]);
  useEffect(()=>{setPinned(thread.pinned);setMuted(thread.muted);},[thread.pinned,thread.muted]);
  const live=useRef(false),sending=useRef(false),confirmed=useRef<string|undefined>(undefined);
  useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
  useEffect(()=>setArchived(thread.archived),[thread.archived]);
  function deny(){chatDrafts.remove(actor,thread.id);setLost(true);setBody("");setQuote(undefined);setSendAttempt(undefined);setAck(undefined);setAttachment(undefined);changed();}
  function clearSent(payload:Proposed){
    confirmed.current=payload.clientMessageId;
    chatDrafts.acknowledge(actor,thread.id,payload.clientMessageId);
    if(activeSend.current?.payload.clientMessageId!==payload.clientMessageId)return;
    setSendAttempt(undefined);setBody("");setQuote(undefined);
    if(payload.attachmentIds?.[0]){
      setConsumed(payload.attachmentIds[0]);setAttachment(undefined);
    }
  }
  function recognize(rows:ChatMessage[]){
    const payload=activeSend.current?.payload;
    if(payload&&rows.some(item=>isOwnMessageReceipt(item,thread.id,payload.clientMessageId)))clearSent(payload);
  }
  async function send(payload:Proposed){
    if(sending.current||!canWriteRef.current)return;
    sending.current=true;
    setActiveMenu(undefined);
    followTail.current=true;
    setSendAttempt({payload,pending:true,failed:false});
    chatDrafts.write(actor,thread.id,{body,quote,requestId:payload.clientMessageId,retry:payload});
    try{
      const result=await requestApi(`${root}/messages`,chatMessage,{
        method:"POST",headers:{...webHeaders(persona),"Idempotency-Key":payload.clientMessageId},body:JSON.stringify(payload),
      });
      if(!isOwnMessageReceipt(result.data,thread.id,payload.clientMessageId))
        throw new ApiResponseError(422,"unavailable","error.unavailable");
      chatDrafts.acknowledge(actor,thread.id,payload.clientMessageId);
      if(!live.current)return;
      setAck(result.data);
      if(confirmed.current!==payload.clientMessageId){
        clearSent(payload);
      }
    }catch(problem){
      if(unavailable(problem))chatDrafts.remove(actor,thread.id);
      if(!live.current||confirmed.current===payload.clientMessageId)return;
      if(unavailable(problem))deny();
      else {setSendAttempt({payload,pending:false,failed:true});if(problem instanceof ApiResponseError&&problem.status===409)changed();}
    }finally{sending.current=false;}
  }
  function sendAttachment(id:string){
    if(sending.current||!canWriteRef.current||activeSend.current?.payload.attachmentIds?.length)return;
    const payload=postMessageInput.safeParse({clientMessageId:crypto.randomUUID(),body:body.trim()||undefined,attachmentIds:[id],replyToId:quote?.id});
    if(payload.success)void send(payload.data);
  }
  function compose(event:FormEvent){
    event.preventDefault();
    if(preparing||!canWriteRef.current)return;
    if(attempt?.failed&&attempt.payload.attachmentIds?.[0]===attachment){retrySend();return;}
    const message=postMessageInput.safeParse({clientMessageId:crypto.randomUUID(),body:body.trim()||undefined,
      attachmentIds:attachment?[attachment]:undefined,replyToId:quote?.id});
    if(message.success)void send(message.data);
  }
  async function writePreference(key:"pinned"|"muted"|"archived",next:boolean){
    if(preferenceInFlight.current||!readable||lost||persona==="guardian"&&key==="archived")return;
    preferenceInFlight.current=true;setPreferencePending(true);setNotice("");
    try{
      const {data:receipt}=await requestApi(`${root}/state`,threadReaderState,{
        method:"PATCH",headers:webHeaders(persona),body:JSON.stringify({[key]:next}),
      });
      if(!threadReceiptMatches(receipt,key,next))throw new ApiResponseError(422,"unavailable","error.unavailable");
      if(!live.current)return;
      setPinned(receipt.pinned);setMuted(receipt.muted);setArchived(receipt.archived);
      changed();window.dispatchEvent(new Event("madrasty-notices-changed"));
    }catch(problem){
      if(!live.current)return;
      if(unavailable(problem))deny();else setNotice(timetableError(locale,problem));
    }finally{preferenceInFlight.current=false;if(live.current)setPreferencePending(false);}
  }
  function retrySend(){
    if(activeSend.current?.failed&&canWriteRef.current)void send(activeSend.current.payload);
  }
  const header=<header className="comms-thread-toolbar">{back}{!lost&&toolbar}
    {!lost&&readable&&<button ref={optionsTrigger} type="button" className="comms-icon-button comms-thread-options-trigger" aria-label={optionsLabel} aria-haspopup="dialog"
      aria-expanded={optionsOpen} onClick={()=>setOptionsOpen(true)}><Icon name="more"/></button>}
  </header>;
  if(lost)return <>{header}<AsyncSurface locale={locale} state={{kind:"forbidden"}}/></>;
  return <>{header}{context}<section className="comms-conversation auth-form" aria-label={text.thread}>
    <NativeOverlay open={optionsOpen&&readable} restoreFallback trigger={optionsTrigger} className="scope-sheet comms-chat-options" aria-label={optionsLabel} onDismiss={()=>setOptionsOpen(false)}>
    <div className="sheet-header"><h2>{optionsLabel}</h2><button type="button" className="plain-button" onClick={()=>setOptionsOpen(false)}>{locale==="ar"?"إغلاق":"Schließen"}</button></div>
    <div className="header-actions">
      <button type="button" className="plain-button" onClick={()=>{changed();setTimelineRetry(n=>n+1);}}><Icon name="retry"/>{locale==="ar"?"تحديث":"Aktualisieren"}</button>
      <button type="button" className="plain-button" disabled={preferencePending} aria-pressed={pinned} onClick={()=>void writePreference("pinned",!pinned)}><Icon name="pin"/>{pinned?(locale==="ar"?"إلغاء التثبيت":"Nicht mehr anheften"):(locale==="ar"?"تثبيت المحادثة":"Chat anheften")}</button>
      <button type="button" className="plain-button" disabled={preferencePending} aria-pressed={muted} onClick={()=>void writePreference("muted",!muted)}><Icon name="mute"/>{muted?(locale==="ar"?"إلغاء الكتم":"Stummschaltung aufheben"):(locale==="ar"?"كتم المحادثة":"Chat stummschalten")}</button>
      {persona!=="guardian"&&<button type="button" className="plain-button" disabled={preferencePending} onClick={()=>void writePreference("archived",!archived)}>{archived?text.restore:text.archive}</button>}
      {readable&&<SharedChatMedia locale={locale} thread={thread.id} denied={deny}/>}
      <SchoolLink className="plain-button comms-profile-menu-action" href={`/${locale}/account/profile?returnTo=${encodeURIComponent(returnTo)}`} onClick={()=>setOptionsOpen(false)}>{locale==="ar"?"الملف الشخصي":"Profil"}</SchoolLink>
      {preferencePending&&<p role="status">{dictionary(locale).pending}</p>}{persona!=="guardian"&&archived&&<p>{text.archived}</p>}{notice&&<p role="alert">{notice}</p>}
    </div>
    <form className="auth-form" onSubmit={(event)=>{event.preventDefault();setTerm(query.trim());setOptionsOpen(false);}}>
      <label>{text.search}<input type="search" maxLength={120} value={query} onChange={(event)=>setQuery(event.target.value)}/></label>
      <div className="header-actions">
        <button type="submit" className="plain-button">{text.find}</button>
        {term&&<button type="button" className="plain-button" onClick={()=>{setTerm("");setQuery("");setOptionsOpen(false);}}>{text.clear}</button>}
      </div>
    </form>
    </NativeOverlay>
    <div className="comms-message-area" ref={messageArea}>
    <Timeline scrollOwner={messageArea} readable={readable} retryTimeline={timelineRetry} key={actor.accountId+":"+actor.sessionId+":"+persona+":"+thread.id+":"+term} locale={locale} thread={thread} term={term} ack={ack} reply={(message)=>{if(!sending.current&&!composerFrozen&&!uncertainAttachment&&canWriteRef.current){editDraft(body,message);setSendAttempt(undefined);inputRef.current?.focus({preventScroll:true});}}} deny={deny}
      recognize={recognize} activeMenu={activeMenu} setActiveMenu={setActiveMenu} pauseFollow={()=>{followTail.current=false;}}/>
    {attempt&&<div className="comms-message comms-pending" data-own="true" role={attempt.failed?"alert":"status"}>
      <p dir="auto">{attempt.payload.body??(locale==="ar"?"مرفق":"Anhang")}</p>
      <small>{attempt.pending?text.sending:text.failed}</small>
    </div>}
    </div>
    {away&&!term&&<button type="button" className="comms-tail-action" onClick={jumpToLatest}>{locale==="ar"?"أحدث الرسائل ↓":"Neueste Nachrichten ↓"}</button>}
    {thread.canReply?<form className="comms-composer auth-form" data-action-motion={process.env.NEXT_PUBLIC_MADRASTY_G3_MOTION==="verified"} onSubmit={compose}>
      {protectComposer&&exitWarning&&<p ref={guardNotice} tabIndex={-1} className="notice" role="alert">{locale==="ar"?"أكمل إرسال المرفق أو ألغِه قبل المغادرة.":"Schließe den Versand ab oder entferne den Anhang, bevor du den Chat verlässt."}</p>}
      {quote&&<div className="notice comms-reply-draft">
        <span>{text.reply} · <bdi>{quote.authorName??text.school}</bdi></span>
        {quote.body&&<p dir="auto">{quote.body.slice(0,140)}</p>}
        <button className="plain-button" type="button" disabled={!canWrite||composerFrozen||uncertainAttachment} onClick={()=>{setQuote(undefined);chatDrafts.write(actor,thread.id,{body});setSendAttempt(undefined);}}>{text.cancelReply}</button>
      </div>}
      <div className="comms-input-bar">
        <MediaComposer locale={locale} persona={persona} thread={thread.id} initialExpanded={restored?.openMedia===true} initialVoice={initialVoice} locked={!canWrite||attempt?.pending===true||uncertainAttachment} consumed={consumed}
          onReady={setAttachment} onBusy={setPreparing} onSendReady={sendAttachment}
          showVoiceAction={canWrite&&!body.trim()&&!attachment&&!attempt&&!preparing}
          inputField={<label className="comms-input-field"><textarea ref={inputRef} aria-label={text.body} placeholder={locale==="ar"?"اكتب رسالة…":"Nachricht schreiben…"} dir="auto" value={body} maxLength={4000} rows={1} disabled={!canWrite||composerFrozen||uncertainAttachment}
            onChange={(event)=>{editDraft(event.target.value);setSendAttempt(undefined);}}/></label>}
          primaryAction={<button className="comms-icon-button comms-send-button" type="submit" aria-label={attempt?.failed?text.retry:text.send} aria-busy={attempt?.pending||undefined} disabled={!canWrite||(!body.trim()&&!attachment)||preparing||attempt?.pending}>
            <span className="comms-primary-icon" key={attempt?.failed?"retry":"send"}><Icon name={attempt?.failed?"retry":"sendUp"}/></span>
          </button>}/>
      </div>
    </form>:<p>{text.closed}</p>}
  </section></>;
}

function sameMessageGroup(first:ChatMessage|undefined,second:ChatMessage|undefined,direct:boolean) {
  // A shared inbox does not expose a stable sender identifier for inbound messages.
  return Boolean(first&&second&&first.source==="human"&&second.source==="human"&&
    first.own===second.own&&(first.own||direct)&&
    new Date(first.createdAt).toDateString()===new Date(second.createdAt).toDateString());
}

function isShortEmojiMessage(body:string) {
  if(typeof Intl.Segmenter!=="function")return false;
  const clusters=Array.from(new Intl.Segmenter(undefined,{granularity:"grapheme"}).segment(body.trim()),part=>part.segment).filter(part=>part.trim());
  return clusters.length>0&&clusters.length<=3&&clusters.every(part=>
    /^(?:\p{Emoji_Presentation}|\p{Regional_Indicator})/u.test(part)||
    /^\p{Extended_Pictographic}\uFE0F/u.test(part)||/^[#*0-9]\uFE0F?\u20E3$/u.test(part));
}

type TimelineAnchor={id:string;offset:number};
function captureTimelineAnchor(area:HTMLElement|null):TimelineAnchor|undefined {
  if(!area)return;
  const top=area.getBoundingClientRect().top;
  const first=Array.from(area.querySelectorAll<HTMLElement>(".comms-timeline > li[id]"))
    .find(node=>node.getBoundingClientRect().bottom>top);
  return first&&{id:first.id,offset:first.getBoundingClientRect().top-top};
}

function restoreTimelineAnchor(area:HTMLElement|null,anchor:TimelineAnchor){
  const node=document.getElementById(anchor.id);
  if(!area||!node||!area.contains(node))return;
  area.scrollTop+=node.getBoundingClientRect().top-area.getBoundingClientRect().top-anchor.offset;
}

function Timeline({locale,thread,term,ack,reply,deny,recognize,pauseFollow,activeMenu,setActiveMenu,
  scrollOwner,readable,retryTimeline}:{
  locale:Locale;thread:ThreadSummary;term:string;ack?:ChatMessage;scrollOwner:RefObject<HTMLDivElement|null>;
  readable:boolean;retryTimeline:number;reply:(value:ChatMessage)=>void;deny:()=>void;recognize:(rows:ChatMessage[])=>void;
  pauseFollow:()=>void;activeMenu?:string;setActiveMenu:(id?:string)=>void;
}){
  const text=copy[locale],{persona}=useAccountScope(),headers={"X-School-Persona":persona};
  const [rows,setRows]=useState<ChatMessage[]>(),[cursor,setCursor]=useState<string>();
  const [failure,setFailure]=useState(""),[initialAttempt,setInitialAttempt]=useState(0),[highlight,setHighlight]=useState<string>();
  const [connectionLost,setConnectionLost]=useState(false),[confirmedAt,setConfirmedAt]=useState<string>();
  const canRead=useRef(readable),timelineAlive=useRef(false);
  canRead.current=readable;
  const readInFlight=useRef(false),olderPending=useRef(false),requestedQuote=useRef<string|null>(null);
  const wakeTimeline=useRef<(() => void)|null>(null),externalRetry=useRef(retryTimeline);
  const previousAnchor=useRef<TimelineAnchor|undefined>(undefined);
  const deliveredIds=useRef(new Set<string>());
  useEffect(()=>{timelineAlive.current=true;return()=>{timelineAlive.current=false;};},[]);
  useEffect(()=>{
    const sync=()=>setConnectionLost(!navigator.onLine);
    sync();window.addEventListener("online",sync);window.addEventListener("offline",sync);
    return ()=>{window.removeEventListener("online",sync);window.removeEventListener("offline",sync);};
  },[]);
  useEffect(()=>{
    if(externalRetry.current!==retryTimeline){externalRetry.current=retryTimeline;wakeTimeline.current?.();}
  },[retryTimeline]);
  useLayoutEffect(()=>{
    if(previousAnchor.current){restoreTimelineAnchor(scrollOwner.current,previousAnchor.current);previousAnchor.current=undefined;}
  },[rows,scrollOwner]);
  function requestOlderRetry(){
    if(!readInFlight.current)setInitialAttempt(n=>n+1);
  }
  // Merged, validated records only; ACK failures retry on the existing polling refresh.
  useEffect(()=>{
    if(!rows||!readable||connectionLost)return;
    const controller=new AbortController();
    const ids=rows.filter(m=>m.source==="human"&&!m.own&&!deliveredIds.current.has(m.id)).map(m=>m.id);
    async function acknowledge(){
      for(let i=0;i<ids.length&&!controller.signal.aborted;i+=100){
        const batch=ids.slice(i,i+100);
        try{
          await requestApi(`/threads/${thread.id}/delivery-acks`,deliveryAckReceipt,{
            method:"POST",headers:webHeaders(persona),signal:controller.signal,body:JSON.stringify({messageIds:batch})
          });
          if(!controller.signal.aborted)batch.forEach(id=>deliveredIds.current.add(id));
        }catch{return;}
      }
    }
    void acknowledge();
    return()=>controller.abort();
  },[rows,persona,thread.id,readable,connectionLost]);
  const [paging,setPaging]=useState(false);
  const [optimistic,setOptimistic]=useState<Record<string,typeof reactionEmoji.options[number]|null>>({});
  const reactionBusy=useRef(new Set<string>());
  const swipe=useRef<{pointerId:number;x:number;y:number;axis?:ReturnType<typeof gestureAxis>;samples:GestureSample[];node:HTMLElement}|null>(null);
  const press=useRef<{pointerId:number;x:number;y:number;timer:number}|null>(null);
  const [clipboardNotice,setClipboardNotice]=useState<{id:string;ok:boolean}>();
  function cancelPress(){
    if(press.current){window.clearTimeout(press.current.timer);press.current=null;}
  }
  function cancelGesture(){
    swipe.current?.node.removeAttribute("data-reply-drag");
    swipe.current=null;cancelPress();
  }
  useEffect(()=>{
    const cancelExtraPointer=(event:globalThis.PointerEvent)=>{if(!event.isPrimary)cancelGesture();};
    const cancelOnScroll=()=>{if(swipe.current)cancelGesture();};
    const area=scrollOwner.current;
    window.addEventListener("blur",cancelGesture);
    window.addEventListener("pointerdown",cancelExtraPointer,true);
    area?.addEventListener("scroll",cancelOnScroll,{passive:true});
    return()=>{
      window.removeEventListener("blur",cancelGesture);
      window.removeEventListener("pointerdown",cancelExtraPointer,true);
      area?.removeEventListener("scroll",cancelOnScroll);
      cancelGesture();
    };
  },[scrollOwner]);
  useEffect(()=>{if(!readable)cancelGesture();},[readable]);
  function beginPress(event:PointerEvent<HTMLParagraphElement>,id:string){
    cancelGesture();
    if(!event.isPrimary||event.button!==0||(event.pointerType!=="touch"&&event.pointerType!=="pen")||
      event.clientX<20||event.clientX>innerWidth-20||window.getSelection()?.isCollapsed===false)return;
    const node=event.currentTarget;
    swipe.current={pointerId:event.pointerId,x:event.clientX,y:event.clientY,node,samples:[{x:event.clientX,time:event.timeStamp}]};
    const timer=window.setTimeout(()=>{cancelGesture();if(node.isConnected&&window.getSelection()?.isCollapsed!==false){pauseFollow();setActiveMenu(id);}},450);
    press.current={pointerId:event.pointerId,x:event.clientX,y:event.clientY,timer};
  }
  function movePress(event:PointerEvent<HTMLParagraphElement>,eligible:boolean){
    const from=swipe.current;
    if(!from||from.pointerId!==event.pointerId)return;
    const dx=event.clientX-from.x,dy=event.clientY-from.y;
    if(window.getSelection()?.isCollapsed===false){cancelGesture();return;}
    if(Math.hypot(dx,dy)>10)cancelPress();
    from.axis??=gestureAxis(dx,dy);
    if(from.axis==="vertical"){cancelGesture();return;}
    if(from.axis!=="horizontal"||!eligible)return;
    from.samples=recentGestureSamples(from.samples,{x:event.clientX,time:event.timeStamp});
    from.node.setAttribute("data-reply-drag",dx<0?"left":"right");
    if(!event.currentTarget.hasPointerCapture(event.pointerId)) {
      try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* No capture for synthetic events. */ }
    }
  }
  function finishPress(event:PointerEvent<HTMLParagraphElement>,message:ChatMessage){
    const from=swipe.current;cancelGesture();
    if(from?.pointerId!==event.pointerId||from.axis!=="horizontal"||!canRead.current||!thread.canReply||!message.replyable||window.getSelection()?.isCollapsed===false)return;
    const dx=event.clientX-from.x;
    const samples=recentGestureSamples(from.samples,{x:event.clientX,time:event.timeStamp});
    if(releaseHorizontal(dx,samples,64,32))reply(message);
  }
  async function copyBody(message:ChatMessage){
    if(!message.body)return;
    try{
      await navigator.clipboard.writeText(message.body);
      setClipboardNotice({id:message.id,ok:true});
    }catch{setClipboardNotice({id:message.id,ok:false});}
  }
  const expanded=useRef(false),acknowledged=useRef(thread.readThroughSeq),jumpPending=useRef<string|undefined>(undefined);
  const liveActions=useRef({deny,recognize});liveActions.current={deny,recognize};
  const highest=useRef<string|undefined>(undefined);
  const path=`/threads/${thread.id}/messages?limit=30&timeline=true${term?`&q=${encodeURIComponent(term)}`:""}` as const;

  useEffect(()=>{
    if(ack&&!term&&ack.threadId===thread.id)setRows((old)=>merge(old??[],[ack]));
  },[ack,term,thread.id]);
  useEffect(()=>{
    if(!readable)return;
    const abort=new AbortController();
    let dirty=false,failures=0,nextPoll=0;
    async function poll(){
      if(readInFlight.current||abort.signal.aborted||document.hidden||!navigator.onLine)return;
      readInFlight.current=true;
      try{
        const result=await requestApi(path,messageList,{signal:abort.signal,headers:{"X-School-Persona":persona}});
        if(abort.signal.aborted)return;
        const newest=(items:ChatMessage[])=>items.reduce<string|undefined>((max,item)=>!max||newer(item.sequence,max)?item.sequence:max,undefined);
        const received=scopedTimeline(result.data,thread.id);
        const visible=newest(received);
        let readVisible=newest(received.filter(message=>!message.broadcastHistorical));
        if(!term&&highest.current&&visible&&newer(visible,highest.current)){
          let after=highest.current;
          while(visible&&newer(visible,after)){
            const gap=await requestApi(`/threads/${thread.id}/messages?limit=100&timeline=true&after=${after}`,messageList,{
              signal:abort.signal,headers:{"X-School-Persona":persona},
            });
            if(abort.signal.aborted)return;
            const receivedGap=scopedTimeline(gap.data,thread.id);
            const last=newest(receivedGap);
            if(!last||!newer(last,after))throw new Error("The conversation gap did not advance");
            setRows((old)=>merge(old??[],receivedGap));
            liveActions.current.recognize(receivedGap);
            const lastVisible=newest(receivedGap.filter(message=>!message.broadcastHistorical));
            if(lastVisible&&(!readVisible||newer(lastVisible,readVisible)))readVisible=lastVisible;
            after=last;highest.current=last;
          }
        }
        if(visible&&(!highest.current||newer(visible,highest.current)))highest.current=visible;
        setRows((old)=>merge(old??[],received));
        liveActions.current.recognize(received);
        if(!expanded.current)setCursor(result.meta?.nextCursor);
        failures=0;nextPoll=0;setFailure("");setConfirmedAt(new Date().toISOString());
        if(!term&&canRead.current&&readVisible&&newer(readVisible,acknowledged.current)){
          const saved=await requestApi(`/threads/${thread.id}/state`,threadReaderState,{
            method:"PATCH",headers:webHeaders(persona),signal:abort.signal,body:JSON.stringify({readThroughSeq:readVisible}),
          });
          if(abort.signal.aborted)return;
          acknowledged.current=saved.data.readThroughSeq;
          window.dispatchEvent(new Event("madrasty-notices-changed"));
        }
      }catch(problem){
        if(!abort.signal.aborted){
          if(unavailable(problem)){setRows(undefined);liveActions.current.deny();}
          else {failures++;nextPoll=Date.now()+Math.min(60000,5000*2**Math.min(failures,4));setFailure(timetableError(locale,problem));}
        }
      }finally{if(!abort.signal.aborted){readInFlight.current=false;if(dirty){dirty=false;void poll();}}}
    }
    const wake=()=>{if(readInFlight.current)dirty=true;else void poll();};
    wakeTimeline.current=wake;
    const timer=window.setInterval(()=>{if(Date.now()>=nextPoll)void poll();},5000);
    window.addEventListener("online",poll);
    window.addEventListener("focus",poll);window.addEventListener("madrasty-communication-wake",wake);
    document.addEventListener("visibilitychange",poll);
    void poll();
    return ()=>{
      abort.abort();readInFlight.current=false;wakeTimeline.current=null;window.clearInterval(timer);window.removeEventListener("online",poll);
      window.removeEventListener("focus",poll);window.removeEventListener("madrasty-communication-wake",wake);document.removeEventListener("visibilitychange",poll);
    };
  },[path,persona,thread.id,term,initialAttempt,readable,locale]);

  async function older(){
    if(olderPending.current||!cursor||!canRead.current)return;
    olderPending.current=true;setPaging(true);
    const before=cursor;
    pauseFollow();
    try{
      const page=await requestApi(`${path}&before=${encodeURIComponent(before)}`,messageList,{headers});
      if(!timelineAlive.current||!canRead.current)return;
      if(page.meta?.nextCursor===before)throw new Error("The conversation cursor did not advance");
      const earlier=scopedTimeline(page.data,thread.id);
      pauseFollow();
      previousAnchor.current=captureTimelineAnchor(scrollOwner.current);
      expanded.current=true;
      setRows((old)=>merge(old??[],earlier));setCursor(page.meta?.nextCursor);setFailure("");setConfirmedAt(new Date().toISOString());
    }catch(problem){if(timelineAlive.current){if(unavailable(problem))deny();else setFailure(timetableError(locale,problem));}}
    finally{olderPending.current=false;if(timelineAlive.current)setPaging(false);}
  }
  async function jump(quote:NonNullable<ChatMessage["reply"]>){
    if(requestedQuote.current||!canRead.current)return;
    requestedQuote.current=quote.id;
    pauseFollow();
    try{
      if(!rows?.some(row=>row.id===quote.id)){
        const result=await requestApi(`/threads/${thread.id}/messages?limit=20&timeline=true&at=${quote.sequence}`,messageList,{headers});
        if(!timelineAlive.current||!canRead.current)return;
        const nearby=scopedTimeline(result.data,thread.id);
        if(!nearby.some(row=>row.id===quote.id)){
          setFailure(locale==="ar"?"الرسالة المقتبسة غير متاحة.":"Die zitierte Nachricht ist nicht verfügbar.");
          return;
        }
        setRows((old)=>merge(old??[],nearby));
      }
      jumpPending.current=quote.id;setHighlight(quote.id);
      focusMessage(quote.id);
    }catch(problem){if(timelineAlive.current){if(unavailable(problem))deny();else setFailure(timetableError(locale,problem));}}
    finally{requestedQuote.current=null;}
  }
  function focusMessage(id:string){
    const item=document.getElementById(`message-${id}`);
    const area=scrollOwner.current;
    if(!item||!area?.contains(item))return;
    jumpPending.current=undefined;
    pauseFollow();
    item.focus({preventScroll:true});
    const bounds=item.getBoundingClientRect();
    area.scrollTop+=bounds.top-area.getBoundingClientRect().top-(area.clientHeight-bounds.height)/2;
  }
  useLayoutEffect(()=>{
    if(jumpPending.current)focusMessage(jumpPending.current);
  },[rows]);
  async function react(message:ChatMessage,emoji:typeof reactionEmoji.options[number]){
    if(!canRead.current||message.threadId!==thread.id||reactionBusy.current.has(message.id))return;
    const mine=message.reactions.some((value)=>value.emoji===emoji&&value.mine);
    const choice=mine?null:emoji;
    reactionBusy.current.add(message.id);
    setOptimistic(old=>({...old,[message.id]:choice}));
    try{
      const result=await requestApi(`/threads/${thread.id}/messages/${message.id}/reaction`,reactions,{
        method:"PUT",headers:webHeaders(persona),body:JSON.stringify({emoji:choice}),
      });
      if(timelineAlive.current&&canRead.current)setRows((old)=>old?.map((item)=>item.id===message.id?{...item,reactions:result.data}:item));
    }catch(problem){if(timelineAlive.current){if(unavailable(problem))deny();else setFailure(timetableError(locale,problem));}}
    finally{
      reactionBusy.current.delete(message.id);
      if(timelineAlive.current)setOptimistic(old=>{const next={...old};delete next[message.id];return next;});
    }
  }

  if(!rows)return <AsyncSurface locale={locale} state={connectionLost?{kind:"offline",retry:requestOlderRetry}
    :failure?{kind:"error",message:failure,retry:requestOlderRetry}:{kind:"initialLoading",shape:"timeline"}}/>;
  const timeline=[...rows].sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||(a.sequence===b.sequence?0:newer(a.sequence,b.sequence)?1:-1));
  return <>
    {cursor&&<NativeButton onClick={()=>void older()} busy={paging} busyLabel={dictionary(locale).loading} disabled={!readable||connectionLost}>{text.older}</NativeButton>}
    {!rows.length&&<p className="comms-empty-thread" role="status">{term?(locale==="ar"?"لا توجد رسائل مطابقة":"Keine passenden Nachrichten"):(locale==="ar"?"لا توجد رسائل بعد":"Noch keine Nachrichten")}</p> }
    <ol className="comms-timeline">{timeline.map((original,index)=>{const pending=Object.prototype.hasOwnProperty.call(optimistic,original.id);const message=pending?{...original,reactions:projectReaction(original.reactions,optimistic[original.id]??null)}:original;const date=new Date(message.createdAt);const stamp=date.toLocaleTimeString(locale==="ar"?"ar":"de-DE",{hour:"2-digit",minute:"2-digit"});const delivered=message.counterpartDelivered===true||message.counterpartRead===true;const status=message.own?(delivered?text.delivered:text.sent):"";const newDay=index===0||new Date(timeline[index-1]!.createdAt).toDateString()!==date.toDateString();return <Fragment key={message.id}>{newDay&&<li className="comms-day-divider">{date.toLocaleDateString(locale==="ar"?"ar":"de-DE",{day:"numeric",month:"long",year:"numeric"})}</li>}<li id={`message-${message.id}`} tabIndex={-1} data-own={message.own}
      data-previous-same={sameMessageGroup(timeline[index-1],message,thread.kind==="direct")}
      data-next-same={sameMessageGroup(message,timeline[index+1],thread.kind==="direct")}
      data-media={message.attachments.length>0} data-highlight={highlight===message.id} className="comms-message">
      {!message.own&&(thread.kind!=="direct"||message.source==="system")&&<strong className="comms-message-author"><bdi>{message.authorName??text.school}</bdi></strong>}
      {message.reply&&<button type="button" className="plain-button comms-message-quote" aria-label={text.target} disabled={!readable||connectionLost} onClick={()=>{
        if(message.reply)void jump(message.reply);
      }}><bdi>{message.reply.authorName??text.school}</bdi>{message.reply.preview&&<bdi className="comms-quote-preview">{message.reply.preview}</bdi>}</button>}
      {message.broadcastTitle&&<strong dir="auto">{message.broadcastTitle}</strong>}
      {message.body&&<p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}
        className="comms-gesture-message" data-short-emoji={!message.attachments.length&&isShortEmojiMessage(message.body)}
        onPointerDown={event=>beginPress(event,message.id)}
        onPointerMove={event=>movePress(event,readable&&thread.canReply&&message.replyable)}
        onPointerUp={event=>finishPress(event,message)}
        onPointerCancel={cancelGesture} onLostPointerCapture={event=>{if(event.target===event.currentTarget)cancelGesture();}}
        onPointerLeave={event=>{if(!event.currentTarget.hasPointerCapture(event.pointerId))cancelGesture();}}
        onContextMenu={(event)=>{
          if(window.getSelection()?.isCollapsed===false)return;
          event.preventDefault();cancelGesture();
          pauseFollow();setActiveMenu(message.id);
        }}>{message.body}</p>}
      {message.broadcastId&&<small className="comms-broadcast-marker">{locale==="ar"?"رسالة جماعية":"Broadcast"}</small>}
      {readable&&message.attachments.map((file)=><PrivateChatMedia key={file.id} locale={locale} kind={file.kind} durationMs={file.durationMs}
        path={`/api/v1/threads/${thread.id}/media/${file.id}`}/>)}
      {message.source==="human"&&!message.body&&!message.attachments.length&&<p>{reportCopy[locale].removed}</p>}
      {message.reactions.length>0&&<div className="comms-reaction-strip" role="group" aria-label={text.reactions}>
        {message.reactions.map((entry)=><button type="button" className="comms-reaction-chip" key={entry.emoji} aria-pressed={entry.mine} disabled={pending||!readable||connectionLost}
          onClick={()=>void react(message,entry.emoji)}>{entry.emoji} {entry.count}</button>)}
      </div>}
      <div className="comms-message-footer">
      <MessageMenu open={activeMenu===message.id}
        show={visible=>{if(visible)pauseFollow();setActiveMenu(visible?message.id:undefined);}}
        label={[locale==="ar"?"إجراءات الرسالة":"Nachrichtenoptionen",stamp,status].filter(Boolean).join(" · ")}
        caption={<small className="comms-message-time"><bdi>{stamp}</bdi>{status&&<svg aria-label={status} role="img" width="18" height="14" viewBox="0 0 18 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{verticalAlign:"middle",marginInlineStart:4}}><path d="M1 7l4 4 8-8"/>{delivered&&<path d="M7 9l2 2 8-8"/>}</svg>}</small>}>
      <div className="native-menu-actions">
        {readable&&thread.canReply&&message.replyable&&<button type="button" className="plain-button" onClick={()=>{setActiveMenu(undefined);reply(message);}}>{text.reply}</button>}
        {message.body&&<button type="button" className="plain-button" onClick={()=>void copyBody(message)}>{locale==="ar"?"نسخ النص":"Text kopieren"}</button>}
        {clipboardNotice?.id===message.id&&<small role="status">{clipboardNotice.ok?(locale==="ar"?"تم النسخ":"Kopiert"):(locale==="ar"?"تعذّر نسخ النص":"Text konnte nicht kopiert werden")}</small>}
        {readable&&(message.body||message.attachments.length>0)&&<ReportMessage locale={locale} thread={thread.id} message={message.id}/>}
      </div>
      {readable&&(message.source==="system"||message.body||message.attachments.length>0)&&<details>
        <summary>{text.reactions}</summary>
        <div className="header-actions">{reactionEmoji.options.map((emoji)=><button type="button" className="plain-button" key={emoji}
          disabled={pending||connectionLost} aria-label={`${text.reactions} ${emoji}`} aria-pressed={message.reactions.some((entry)=>entry.emoji===emoji&&entry.mine)}
          onClick={()=>void react(message,emoji)}>{emoji}</button>)}</div>
      </details>}
      </MessageMenu></div>
    </li></Fragment>})}</ol>
    {(failure||connectionLost)&&<div className="notice">
      {connectionLost&&<p role="status">{dictionary(locale).offline}</p>}
      {failure&&<p role="alert">{failure}</p>}
      {confirmedAt&&<ConfirmedAt locale={locale} value={confirmedAt}/>}
      <NativeButton onClick={requestOlderRetry}>{dictionary(locale).retry}</NativeButton>
    </div>}
  </>;
}

function MessageMenu({ open, show, label, caption, children }: {
  open: boolean; show: (value:boolean) => void; label: string; caption: ReactNode; children:ReactNode;
}) {
  const anchor=useRef<HTMLElement>(null);
  return <details className="comms-message-actions" data-anchored-actions open={open}>
    <summary ref={anchor} className="comms-message-menu-trigger" aria-label={label}
      aria-expanded={open} onClick={event=>{event.preventDefault();show(!open);}}>{caption}</summary>
    <NativeAnchoredMenu opener={anchor} open={open} onDismiss={()=>show(false)} label={label}>{children}</NativeAnchoredMenu>
  </details>;
}
