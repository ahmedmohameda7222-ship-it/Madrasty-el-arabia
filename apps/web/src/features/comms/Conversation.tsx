"use client";

import {gestureAxis,recentGestureSamples,releaseHorizontal,type GestureSample} from "../../ui/NativeMotion";
import {guardHistoryExit} from "@/ui/history-exit";
import {NativeAnchoredMenu,NativeOverlay} from "../../ui/NativeOverlays";
import { Fragment,useEffect,useRef,useState,type FormEvent,type PointerEvent,type ReactNode } from "react";
import {
  chatMessage,deliveryAckReceipt,messageReaction,postMessageInput,reactionEmoji,threadReaderState,
  type ChatMessage,type Locale,type ThreadSummary,
} from "@madrasty/contracts";
import { ApiResponseError,requestApi } from "@/api/client";
import { webHeaders } from "@/features/identity/SessionControls";
import { timetableError } from "@/features/school/timetable/shared";
import { useAccountScope } from "@/ui/AccountScope";
import { AsyncSurface } from "@/ui/AsyncSurface";
import { MediaComposer } from "./MediaComposer";
import { Icon } from "@/ui/Icon";
import {usePathname,useSearchParams} from "next/navigation";
import {SchoolLink} from "@/ui/SchoolLink";
import {profileReturn} from "@/ui/contextual-back";
import { SharedChatMedia } from "./SharedChatMedia";
import { projectReaction } from "./chat-state";
import { chatDrafts } from "./chat-drafts";
import { PrivateChatMedia,ReportMessage,reportCopy } from "./ReportQueue";

const copy={
  ar:{search:"ابحث في المحادثة",find:"بحث",clear:"مسح البحث",older:"رسائل أقدم",body:"رسالتك",send:"إرسال",
    sending:"جارٍ الإرسال",failed:"الإرسال تعذّر. المسودة محفوظة هنا.",retry:"أعد الإرسال",reply:"رد",cancelReply:"إلغاء الرد",
    reactions:"التفاعلات",school:"المدرسة",seen:"قُرئت",delivered:"تم التوصيل",sent:"أُرسلت",archive:"الأرشفة لديّ",restore:"إعادة إلى المحادثات",
    archived:"مؤرشفة لديك",closed:"المحادثة للعرض فقط.",photo:"صورة",voice:"رسالة صوتية",target:"افتح الرسالة المقتبسة"},
  de:{search:"Unterhaltung durchsuchen",find:"Suchen",clear:"Suche zurücksetzen",older:"Ältere Nachrichten",body:"Nachricht",send:"Senden",
    sending:"Wird gesendet",failed:"Nachricht konnte nicht gesendet werden. Der Entwurf ist hier verfügbar.",retry:"Erneut senden",reply:"Antworten",
    cancelReply:"Antwort verwerfen",reactions:"Reaktionen",school:"Schule",seen:"Gelesen",delivered:"Zugestellt",sent:"Gesendet",archive:"Für mich archivieren",
    restore:"In Unterhaltungen zurückholen",archived:"Für dich archiviert",closed:"Du kannst diese Unterhaltung lesen.",photo:"Foto",
    voice:"Sprachnachricht",target:"Zitierte Nachricht öffnen"},
} as const;
const messageList=chatMessage.array(),reactions=messageReaction.array();
type Proposed=ReturnType<typeof postMessageInput.parse>;
const unavailable=(problem:unknown)=>problem instanceof ApiResponseError&&[401,403,404].includes(problem.status);
const newer=(a:string,b:string)=>BigInt(a)>BigInt(b);
function merge(older:ChatMessage[],incoming:ChatMessage[]){
  const byId=new Map(older.map((item)=>[item.id,item]));
  incoming.forEach((item)=>byId.set(item.id,item));
  return [...byId.values()].sort((a,b)=>a.sequence===b.sequence?0:newer(a.sequence,b.sequence)?1:-1);
}

export function Conversation({locale,thread,changed,toolbar,context}:{locale:Locale;thread:ThreadSummary;changed:()=>void;toolbar:ReactNode;context?:ReactNode}){
  const actor=useAccountScope(),{persona}=actor,text=copy[locale],root=`/threads/${thread.id}` as const;
  const pathname=usePathname(),params=useSearchParams();
  const returnTo=profileReturn(locale,pathname+(params.size?"?"+params.toString():""));
  const [restored]=useState(()=>chatDrafts.read(actor,thread.id));
  const consumedMediaTransfer=useRef(false);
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
    const observer=new ResizeObserver(update);observer.observe(area);
    const timeline=area.querySelector(".comms-timeline");if(timeline)observer.observe(timeline);
    const mutations=new MutationObserver(()=>{const target=area.querySelector(".comms-timeline");if(target)observer.observe(target);update();});
    mutations.observe(area,{childList:true,subtree:true});
    return ()=>{area.removeEventListener("scroll",track);observer.disconnect();mutations.disconnect();};
  },[]);
  const [body,setBody]=useState(restored?.body??""),[quote,setQuote]=useState<ChatMessage|undefined>(restored?.quote);
  function editDraft(next:string,nextQuote:ChatMessage|undefined=quote){setBody(next);setQuote(nextQuote);chatDrafts.write(actor,thread.id,{body:next,quote:nextQuote});}
  const inputRef=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{
    const field=inputRef.current;if(!field)return;
    let lastWidth=field.offsetWidth;
    const resize=()=>{
      lastWidth=field.offsetWidth;
      field.style.height="auto";
      // scrollHeight includes padding, not the border-box border.
      const border=field.offsetHeight-field.clientHeight;
      field.style.height=`${Math.min(140,Math.max(44,field.scrollHeight+border))}px`;
    };
    resize();
    // A selected thread can switch between single and split panes without
    // changing the draft. Refit only when the actual field width changes.
    const refit=()=>{if(field.offsetWidth!==lastWidth)resize();};
    if(typeof ResizeObserver==="undefined"){
      window.addEventListener("resize",refit);
      return ()=>window.removeEventListener("resize",refit);
    }
    const observer=new ResizeObserver(refit);
    observer.observe(field);
    return ()=>observer.disconnect();
  },[body,thread.canReply]);
  const [attempt,setAttempt]=useState<{payload:Proposed;pending:boolean;failed:boolean}|undefined>(restored?.retry?{payload:restored.retry,pending:false,failed:true}:undefined);
  const [ack,setAck]=useState<ChatMessage>(),[lost,setLost]=useState(false);
  const [attachment,setAttachment]=useState<string>(),[consumed,setConsumed]=useState<string>(),[preparing,setPreparing]=useState(false);
  const protectComposer=!lost&&(preparing||!!attachment||attempt?.pending===true);
  const [exitWarning,setExitWarning]=useState(false);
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
  const archiveBusy=useRef(false);
  const [pinned,setPinned]=useState(thread.pinned),[muted,setMuted]=useState(thread.muted),[preferenceBusy,setPreferenceBusy]=useState(false);
  useEffect(()=>{setPinned(thread.pinned);setMuted(thread.muted);},[thread.pinned,thread.muted]);
  const live=useRef(false),sending=useRef(false),confirmed=useRef<string|undefined>(undefined);
  useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
  useEffect(()=>setArchived(thread.archived),[thread.archived]);
  function deny(){chatDrafts.remove(actor,thread.id);setLost(true);setBody("");setQuote(undefined);setAttempt(undefined);setAck(undefined);setAttachment(undefined);changed();}
  function clearSent(payload:Proposed){
    confirmed.current=payload.clientMessageId;
    chatDrafts.acknowledge(actor,thread.id,payload.clientMessageId);
    setAttempt(undefined);setBody("");setQuote(undefined);
    if(payload.attachmentIds?.[0]){
      setConsumed(payload.attachmentIds[0]);setAttachment(undefined);
    }
  }
  function recognize(rows:ChatMessage[]){
    const payload=attempt?.payload;
    if(payload&&rows.some((item)=>item.clientMessageId===payload.clientMessageId))clearSent(payload);
  }
  async function send(payload:Proposed){
    if(sending.current||lost||!thread.canReply)return;
    sending.current=true;
    setActiveMenu(undefined);
    followTail.current=true;
    setAttempt({payload,pending:true,failed:false});
    chatDrafts.write(actor,thread.id,{body,quote,requestId:payload.clientMessageId,retry:payload.attachmentIds?.length?undefined:payload});
    try{
      const result=await requestApi(`${root}/messages`,chatMessage,{
        method:"POST",headers:{...webHeaders(persona),"Idempotency-Key":payload.clientMessageId},body:JSON.stringify(payload),
      });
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
      else {setAttempt({payload,pending:false,failed:true});if(problem instanceof ApiResponseError&&problem.status===409)changed();}
    }finally{sending.current=false;}
  }
  function sendAttachment(id:string){
    if(sending.current||lost||!thread.canReply)return;
    const payload=postMessageInput.safeParse({clientMessageId:crypto.randomUUID(),body:body.trim()||undefined,attachmentIds:[id],replyToId:quote?.id});
    if(payload.success)void send(payload.data);
  }
  function compose(event:FormEvent){
    event.preventDefault();
    if(preparing)return;
    if(attempt?.failed&&attempt.payload.attachmentIds?.[0]===attachment){void send(attempt.payload);return;}
    const message=postMessageInput.safeParse({clientMessageId:crypto.randomUUID(),body:body.trim()||undefined,
      attachmentIds:attachment?[attachment]:undefined,replyToId:quote?.id});
    if(message.success)void send(message.data);
  }
  async function archive(){
    if(archiveBusy.current)return;
    archiveBusy.current=true;
    const next=!archived;setArchived(next);
    try{
      const state=await requestApi(`${root}/state`,threadReaderState,{
        method:"PATCH",headers:webHeaders(persona),body:JSON.stringify({archived:next}),
      });
      setArchived(state.data.archived);setNotice("");changed();
    }catch(problem){
      if(unavailable(problem))deny();
      else {setArchived(!next);setNotice(timetableError(locale,problem));}
    }finally{archiveBusy.current=false;}
  }
  async function changePreference(key:"pinned"|"muted",next:boolean){
    if(preferenceBusy||archiveBusy.current)return;
    setPreferenceBusy(true);setNotice("");
    try{
      const state=await requestApi(`${root}/state`,threadReaderState,{method:"PATCH",headers:webHeaders(persona),body:JSON.stringify({[key]:next})});
      setPinned(state.data.pinned);setMuted(state.data.muted);changed();
    }catch(error){if(unavailable(error))deny();else setNotice(timetableError(locale,error));}
    finally{setPreferenceBusy(false);}
  }
  const header=<header className="comms-thread-toolbar">{toolbar}
    {!lost&&<button ref={optionsTrigger} type="button" className="comms-icon-button comms-thread-options-trigger" aria-label={optionsLabel} aria-haspopup="dialog"
      aria-expanded={optionsOpen} onClick={()=>setOptionsOpen(true)}><Icon name="more"/></button>}
  </header>;
  if(lost)return <>{header}<AsyncSurface locale={locale} state={{kind:"forbidden"}}/></>;
  return <>{header}{context}<section className="comms-conversation auth-form" aria-label={text.search}>
    <NativeOverlay open={optionsOpen} trigger={optionsTrigger} className="scope-sheet comms-chat-options" aria-label={optionsLabel} onDismiss={()=>setOptionsOpen(false)}>
    <div className="sheet-header"><h2>{optionsLabel}</h2><button type="button" className="plain-button" onClick={()=>setOptionsOpen(false)}>{locale==="ar"?"إغلاق":"Schließen"}</button></div>
    <div className="header-actions">
      <button type="button" className="plain-button" onClick={changed}><Icon name="retry"/>{locale==="ar"?"تحديث":"Aktualisieren"}</button>
      <button type="button" className="plain-button" disabled={preferenceBusy} aria-pressed={pinned} onClick={()=>void changePreference("pinned",!pinned)}><Icon name="pin"/>{pinned?(locale==="ar"?"إلغاء التثبيت":"Nicht mehr anheften"):(locale==="ar"?"تثبيت المحادثة":"Chat anheften")}</button>
      <button type="button" className="plain-button" disabled={preferenceBusy} aria-pressed={muted} onClick={()=>void changePreference("muted",!muted)}><Icon name="mute"/>{muted?(locale==="ar"?"إلغاء الكتم":"Stummschaltung aufheben"):(locale==="ar"?"كتم المحادثة":"Chat stummschalten")}</button>
      <button type="button" className="plain-button" disabled={preferenceBusy} onClick={()=>void archive()}>{archived?text.restore:text.archive}</button>
      <SharedChatMedia locale={locale} thread={thread.id} denied={deny}/>
      <SchoolLink className="plain-button comms-profile-menu-action" href={`/${locale}/account/profile?returnTo=${encodeURIComponent(returnTo)}`} onClick={()=>setOptionsOpen(false)}>{locale==="ar"?"الملف الشخصي":"Profil"}</SchoolLink>
      {archived&&<p>{text.archived}</p>}{notice&&<p role="alert">{notice}</p>}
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
    <Timeline key={actor.accountId+":"+actor.sessionId+":"+persona+":"+thread.id+":"+term} locale={locale} thread={thread} term={term} ack={ack} reply={(message)=>{if(!sending.current){editDraft(body,message);setAttempt(undefined);inputRef.current?.focus();}}} deny={deny}
      recognize={recognize} updateArchive={setArchived} activeMenu={activeMenu} setActiveMenu={setActiveMenu} pauseFollow={()=>{followTail.current=false;}}/>
    {attempt&&<div className="comms-message comms-pending" data-own="true" role={attempt.failed?"alert":"status"}>
      <p dir="auto">{attempt.payload.body}</p>
      <small>{attempt.pending?text.sending:text.failed}</small>
    </div>}
    </div>
    {away&&!term&&<button type="button" className="comms-tail-action" onClick={jumpToLatest}>{locale==="ar"?"أحدث الرسائل ↓":"Neueste Nachrichten ↓"}</button>}
    {thread.canReply?<form className="comms-composer auth-form" data-action-motion={process.env.NEXT_PUBLIC_MADRASTY_G3_MOTION==="verified"} onSubmit={compose}>
      {protectComposer&&exitWarning&&<p className="notice" role="alert">{locale==="ar"?"أكمل إرسال المرفق أو ألغِه قبل المغادرة.":"Schließe den Versand ab oder entferne den Anhang, bevor du den Chat verlässt."}</p>}
      {quote&&<div className="notice comms-reply-draft">
        <span>{text.reply} · <bdi>{quote.authorName??text.school}</bdi></span>
        {quote.body&&<p dir="auto">{quote.body.slice(0,140)}</p>}
        <button className="plain-button" type="button" disabled={attempt?.pending} onClick={()=>{setQuote(undefined);chatDrafts.write(actor,thread.id,{body});setAttempt(undefined);}}>{text.cancelReply}</button>
      </div>}
      <div className="comms-input-bar">
        <MediaComposer locale={locale} persona={persona} thread={thread.id} initialExpanded={restored?.openMedia===true} locked={attempt?.pending===true} consumed={consumed}
          onReady={setAttachment} onBusy={setPreparing} onSendReady={sendAttachment}
          showVoiceAction={!body.trim()&&!attachment&&!attempt&&!preparing}
          inputField={<label className="comms-input-field"><textarea ref={inputRef} aria-label={text.body} placeholder={locale==="ar"?"اكتب رسالة…":"Nachricht schreiben…"} dir="auto" value={body} maxLength={4000} rows={1} disabled={attempt?.pending}
            onChange={(event)=>{editDraft(event.target.value);setAttempt(undefined);}}/></label>}
          primaryAction={<button className="comms-icon-button comms-send-button" type="submit" aria-label={attempt?.failed?text.retry:text.send} disabled={(!body.trim()&&!attachment)||preparing||attempt?.pending}>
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

function Timeline({locale,thread,term,ack,reply,deny,recognize,updateArchive,pauseFollow,activeMenu,setActiveMenu}:{locale:Locale;thread:ThreadSummary;term:string;ack?:ChatMessage;
  reply:(value:ChatMessage)=>void;deny:()=>void;recognize:(rows:ChatMessage[])=>void;updateArchive:(archived:boolean)=>void;pauseFollow:()=>void;activeMenu?:string;setActiveMenu:(id?:string)=>void}){
  const text=copy[locale],{persona}=useAccountScope(),headers={"X-School-Persona":persona};
  const [rows,setRows]=useState<ChatMessage[]>(),[cursor,setCursor]=useState<string>();
  const [failure,setFailure]=useState(""),[initialAttempt,setInitialAttempt]=useState(0),[highlight,setHighlight]=useState<string>();
  const deliveredIds=useRef(new Set<string>());
  // Merged, validated records only; ACK failures retry on the existing polling refresh.
  useEffect(()=>{
    if(!rows)return;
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
  },[rows,persona,thread.id]);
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
    window.addEventListener("blur",cancelGesture);
    return()=>{window.removeEventListener("blur",cancelGesture);cancelGesture();};
  },[]);
  function beginPress(event:PointerEvent<HTMLParagraphElement>,id:string){
    cancelGesture();
    if(!event.isPrimary||event.button!==0||(event.pointerType!=="touch"&&event.pointerType!=="pen")||
      event.clientX<20||event.clientX>innerWidth-20)return;
    const node=event.currentTarget;
    swipe.current={pointerId:event.pointerId,x:event.clientX,y:event.clientY,node,samples:[{x:event.clientX,time:event.timeStamp}]};
    const timer=window.setTimeout(()=>{cancelGesture();if(node.isConnected){pauseFollow();setActiveMenu(id);}},450);
    press.current={pointerId:event.pointerId,x:event.clientX,y:event.clientY,timer};
  }
  function movePress(event:PointerEvent<HTMLParagraphElement>,eligible:boolean){
    const from=swipe.current;
    if(!from||from.pointerId!==event.pointerId)return;
    const dx=event.clientX-from.x,dy=event.clientY-from.y;
    if(Math.hypot(dx,dy)>=10)cancelPress();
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
    if(from?.pointerId!==event.pointerId||from.axis!=="horizontal"||!thread.canReply||!message.replyable)return;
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
  const liveActions=useRef({deny,recognize,updateArchive});liveActions.current={deny,recognize,updateArchive};
  const highest=useRef<string|undefined>(undefined);
  const path=`/threads/${thread.id}/messages?limit=30&timeline=true${term?`&q=${encodeURIComponent(term)}`:""}` as const;

  useEffect(()=>{
    if(ack&&!term)setRows((old)=>merge(old??[],[ack]));
  },[ack,term]);
  useEffect(()=>{
    const abort=new AbortController();
    let working=false,dirty=false,failures=0,nextPoll=0;
    async function poll(){
      if(working||abort.signal.aborted||document.hidden||!navigator.onLine)return;
      working=true;
      try{
        const result=await requestApi(path,messageList,{signal:abort.signal,headers:{"X-School-Persona":persona}});
        if(abort.signal.aborted)return;
        const newest=(items:ChatMessage[])=>items.reduce<string|undefined>((max,item)=>!max||newer(item.sequence,max)?item.sequence:max,undefined);
        const visible=newest(result.data);
        let readVisible=newest(result.data.filter(message=>!message.broadcastHistorical));
        if(!term&&highest.current&&visible&&newer(visible,highest.current)){
          let after=highest.current;
          while(visible&&newer(visible,after)){
            const gap=await requestApi(`/threads/${thread.id}/messages?limit=100&timeline=true&after=${after}`,messageList,{
              signal:abort.signal,headers:{"X-School-Persona":persona},
            });
            const last=gap.data.at(-1)?.sequence;
            if(abort.signal.aborted||!last||!newer(last,after))break;
            setRows((old)=>merge(old??[],gap.data));
            liveActions.current.recognize(gap.data);
            if(!readVisible||newer(last,readVisible))readVisible=last;
            after=last;
          }
        }
        if(visible&&(!highest.current||newer(visible,highest.current)))highest.current=visible;
        setRows((old)=>merge(old??[],result.data));
        liveActions.current.recognize(result.data);
        if(!expanded.current)setCursor(result.meta?.nextCursor);
        failures=0;nextPoll=0;setFailure("");
        if(!term&&readVisible&&newer(readVisible,acknowledged.current)){
          const saved=await requestApi(`/threads/${thread.id}/state`,threadReaderState,{
            method:"PATCH",headers:webHeaders(persona),signal:abort.signal,body:JSON.stringify({readThroughSeq:readVisible}),
          });
          acknowledged.current=saved.data.readThroughSeq;
          window.dispatchEvent(new Event("madrasty-notices-changed"));
          liveActions.current.updateArchive(saved.data.archived);
        }
      }catch(problem){
        if(!abort.signal.aborted){
          if(unavailable(problem)){setRows(undefined);liveActions.current.deny();}
          else {failures++;nextPoll=Date.now()+Math.min(60000,5000*2**Math.min(failures,4));setFailure(timetableError(locale,problem));}
        }
      }finally{working=false;if(dirty&&!abort.signal.aborted){dirty=false;void poll();}}
    }
    const wake=()=>{if(working)dirty=true;else void poll();};
    const timer=window.setInterval(()=>{if(Date.now()>=nextPoll)void poll();},5000);
    window.addEventListener("online",poll);
    window.addEventListener("focus",poll);window.addEventListener("madrasty-communication-wake",wake);
    document.addEventListener("visibilitychange",poll);
    void poll();
    return ()=>{
      abort.abort();window.clearInterval(timer);window.removeEventListener("online",poll);
      window.removeEventListener("focus",poll);window.removeEventListener("madrasty-communication-wake",wake);document.removeEventListener("visibilitychange",poll);
    };
  },[path,persona,thread.id,term,initialAttempt]);

  async function older(){
    if(paging||!cursor)return;
    setPaging(true);
    try{
      const page=await requestApi(`${path}&before=${cursor}`,messageList,{headers});
      expanded.current=true;
      setRows((old)=>merge(old??[],page.data));setCursor(page.meta?.nextCursor);setFailure("");
    }catch(problem){if(unavailable(problem))deny();else setFailure(timetableError(locale,problem));}
    finally{setPaging(false);}
  }
  async function jump(quote:NonNullable<ChatMessage["reply"]>){
    if(!rows?.some((row)=>row.id===quote.id)){
      try{
        const result=await requestApi(`/threads/${thread.id}/messages?limit=20&timeline=true&at=${quote.sequence}`,messageList,{headers});
        setRows((old)=>merge(old??[],result.data));
      }catch(problem){if(unavailable(problem))deny();else setFailure(timetableError(locale,problem));return;}
    }
    jumpPending.current=quote.id;
    setHighlight(quote.id);
    focusMessage(quote.id);
  }
  function focusMessage(id:string){
    const item=document.getElementById(`message-${id}`);
    if(!item)return;
    jumpPending.current=undefined;
    item.focus();
    item.scrollIntoView({block:"center"});
  }
  useEffect(()=>{
    if(jumpPending.current)focusMessage(jumpPending.current);
  },[rows]);
  async function react(message:ChatMessage,emoji:typeof reactionEmoji.options[number]){
    if(reactionBusy.current.has(message.id))return;
    const mine=message.reactions.some((value)=>value.emoji===emoji&&value.mine);
    const choice=mine?null:emoji;
    reactionBusy.current.add(message.id);
    setOptimistic(old=>({...old,[message.id]:choice}));
    try{
      const result=await requestApi(`/threads/${thread.id}/messages/${message.id}/reaction`,reactions,{
        method:"PUT",headers:webHeaders(persona),body:JSON.stringify({emoji:choice}),
      });
      setRows((old)=>old?.map((item)=>item.id===message.id?{...item,reactions:result.data}:item));
    }catch(problem){if(unavailable(problem))deny();else setFailure(timetableError(locale,problem));}
    finally{
      reactionBusy.current.delete(message.id);
      setOptimistic(old=>{const next={...old};delete next[message.id];return next;});
    }
  }

  if(!rows)return <AsyncSurface locale={locale} state={failure?{kind:"error",message:failure,retry:()=>setInitialAttempt((n)=>n+1)}:{kind:"initialLoading",shape:"timeline"}}/>;
  const timeline = [...rows].sort((a,b)=>a.createdAt.localeCompare(b.createdAt));
  return <>
    {cursor&&<button type="button" className="plain-button" onClick={()=>void older()} disabled={paging}>{text.older}</button>}
    {failure&&<p role="alert">{failure}</p>}
    {!rows.length&&<p className="comms-empty-thread" role="status">{term?(locale==="ar"?"لا توجد رسائل مطابقة":"Keine passenden Nachrichten"):(locale==="ar"?"لا توجد رسائل بعد":"Noch keine Nachrichten")}</p> }
    <ol className="comms-timeline">{timeline.map((original,index)=>{const pending=Object.prototype.hasOwnProperty.call(optimistic,original.id);const message=pending?{...original,reactions:projectReaction(original.reactions,optimistic[original.id]??null)}:original;const date=new Date(message.createdAt);const stamp=date.toLocaleTimeString(locale==="ar"?"ar":"de-DE",{hour:"2-digit",minute:"2-digit"});const delivered=message.counterpartDelivered===true||message.counterpartRead===true;const status=message.own?(delivered?text.delivered:text.sent):"";const newDay=index===0||new Date(timeline[index-1]!.createdAt).toDateString()!==date.toDateString();return <Fragment key={message.id}>{newDay&&<li className="comms-day-divider">{date.toLocaleDateString(locale==="ar"?"ar":"de-DE",{day:"numeric",month:"long",year:"numeric"})}</li>}<li id={`message-${message.id}`} tabIndex={-1} data-own={message.own}
      data-previous-same={sameMessageGroup(timeline[index-1],message,thread.kind==="direct")}
      data-next-same={sameMessageGroup(message,timeline[index+1],thread.kind==="direct")}
      data-media={message.attachments.length>0} data-highlight={highlight===message.id} className="comms-message">
      {!message.own&&(thread.kind!=="direct"||message.source==="system")&&<strong className="comms-message-author"><bdi>{message.authorName??text.school}</bdi></strong>}
      {message.reply&&<button type="button" className="plain-button comms-message-quote" aria-label={text.target} onClick={()=>{
        if(message.reply)void jump(message.reply);
      }}><bdi>{message.reply.authorName??text.school}</bdi>{message.reply.preview&&<bdi className="comms-quote-preview">{message.reply.preview}</bdi>}</button>}
      {message.broadcastTitle&&<strong dir="auto">{message.broadcastTitle}</strong>}
      {message.body&&<p dir="auto" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}
        className="comms-gesture-message" data-short-emoji={!message.attachments.length&&isShortEmojiMessage(message.body)}
        onPointerDown={event=>beginPress(event,message.id)}
        onPointerMove={event=>movePress(event,thread.canReply&&message.replyable)}
        onPointerUp={event=>finishPress(event,message)}
        onPointerCancel={cancelGesture} onLostPointerCapture={event=>{if(event.target===event.currentTarget)cancelGesture();}}
        onPointerLeave={event=>{if(!event.currentTarget.hasPointerCapture(event.pointerId))cancelGesture();}}
        onContextMenu={(event)=>{
          event.preventDefault();cancelGesture();
          pauseFollow();setActiveMenu(message.id);
        }}>{message.body}</p>}
      {message.broadcastId&&<small className="comms-broadcast-marker">{locale==="ar"?"رسالة جماعية":"Broadcast"}</small>}
      {message.attachments.map((file)=><PrivateChatMedia key={file.id} locale={locale} kind={file.kind} durationMs={file.durationMs}
        path={`/api/v1/threads/${thread.id}/media/${file.id}`}/>)}
      {message.source==="human"&&!message.body&&!message.attachments.length&&<p>{reportCopy[locale].removed}</p>}
      {message.reactions.length>0&&<div className="comms-reaction-strip" role="group" aria-label={text.reactions}>
        {message.reactions.map((entry)=><button type="button" className="comms-reaction-chip" key={entry.emoji} aria-pressed={entry.mine} disabled={pending}
          onClick={()=>void react(message,entry.emoji)}>{entry.emoji} {entry.count}</button>)}
      </div>}
      <div className="comms-message-footer">
      <MessageMenu open={activeMenu===message.id}
        show={visible=>{if(visible)pauseFollow();setActiveMenu(visible?message.id:undefined);}}
        label={[locale==="ar"?"إجراءات الرسالة":"Nachrichtenoptionen",stamp,status].filter(Boolean).join(" · ")}
        caption={<small className="comms-message-time"><bdi>{stamp}</bdi>{status&&<svg aria-label={status} role="img" width="18" height="14" viewBox="0 0 18 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{verticalAlign:"middle",marginInlineStart:4}}><path d="M1 7l4 4 8-8"/>{delivered&&<path d="M7 9l2 2 8-8"/>}</svg>}</small>}>
      <div className="native-menu-actions">
        {thread.canReply&&message.replyable&&<button type="button" className="plain-button" onClick={()=>{setActiveMenu(undefined);reply(message);}}>{text.reply}</button>}
        {message.body&&<button type="button" className="plain-button" onClick={()=>void copyBody(message)}>{locale==="ar"?"نسخ النص":"Text kopieren"}</button>}
        {clipboardNotice?.id===message.id&&<small role="status">{clipboardNotice.ok?(locale==="ar"?"تم النسخ":"Kopiert"):(locale==="ar"?"تعذّر نسخ النص":"Text konnte nicht kopiert werden")}</small>}
        {(message.body||message.attachments.length>0)&&<ReportMessage locale={locale} thread={thread.id} message={message.id}/>}
      </div>
      {(message.source==="system"||message.body||message.attachments.length>0)&&<details>
        <summary>{text.reactions}</summary>
        <div className="header-actions">{reactionEmoji.options.map((emoji)=><button type="button" className="plain-button" key={emoji}
          disabled={pending} aria-label={`${text.reactions} ${emoji}`} aria-pressed={message.reactions.some((entry)=>entry.emoji===emoji&&entry.mine)}
          onClick={()=>void react(message,emoji)}>{emoji}</button>)}</div>
      </details>}
      </MessageMenu></div>
    </li></Fragment>})}</ol>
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
