"use client";
import {AsyncSurface,type AsyncState} from "@/ui/AsyncSurface";
import {NativeActionGroup,NativeButton,NativeSurface} from "@/ui/NativeControls";
import { useEffect,useLayoutEffect,useRef,useState,type FormEvent,type RefObject } from "react";
import { invitationSchema, type Invitation, type Locale } from "@madrasty/contracts";
import { ApiResponseError,requestScopedRead } from "@/api/client";
import { useAdminCommand } from "@/api/commands";
import { dictionary, localizedError } from "@/i18n";
import {useAccountScope} from "@/ui/AccountScope";
const list = invitationSchema.array();
const wording = {
  ar:{title:"حساب ولي الأمر",active:"الحساب مفعل",activated:"الحساب مفعل",notInvited:"لم تُرسل دعوة بعد",pending:"دعوة بانتظار التفعيل",
    expired:"انتهت الدعوة",replaced:"تم استبدال الدعوة",revoked:"دعوة ملغاة",send:"إرسال دعوة",
    reissue:"إعادة إصدار الدعوة",correct:"تصحيح البريد (اختياري)",save:"تأكيد",noEmail:"يجب تسجيل البريد أولًا."},
  de:{title:"Elternzugang",active:"Konto aktiviert",activated:"Konto aktiviert",notInvited:"Noch keine Einladung",pending:"Einladung ausstehend",
    expired:"Einladung abgelaufen",replaced:"Einladung ersetzt",revoked:"Einladung widerrufen",
    send:"Einladung senden",reissue:"Einladung neu ausstellen",
    correct:"Korrigierte E-Mail (optional)",save:"Bestätigen",noEmail:"Bitte zuerst eine E-Mail-Adresse hinterlegen."},
} as const;
const message=(locale:Locale,e:unknown)=>e instanceof ApiResponseError?localizedError(locale,e.messageKey):dictionary(locale)["error.unavailable"];
type InviteRead={scope:string;rows?:Invitation[];at?:string;forbidden?:boolean;error?:unknown};
type LocalExit=(origin:HTMLElement|null,commit:()=>void,close?:boolean,local?:{dirty:()=>boolean;clear:()=>void})=>void;

export function GuardianInviteManager({locale,id,contactEmail,correspondenceLocale,linkedAccount,ready,flight,onDirty,requestExit,onConfirmed}:{
 locale:Locale;id:string;contactEmail:string;correspondenceLocale:Locale;linkedAccount:boolean;ready:boolean;flight:RefObject<symbol|null>;
 onDirty:(dirty:boolean)=>void;requestExit:LocalExit;onConfirmed:()=>void;
}){
 const w=wording[locale],labels=dictionary(locale),ar=locale==="ar",command=useAdminCommand(),actor=useAccountScope();
 const path=`/school/guardians/${id}/invitations` as const,scope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona,path]);
 const [result,setResult]=useState<InviteRead>(),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[problem,setProblem]=useState("");
 const [reissue,setReissue]=useState<Pick<Invitation,"id"|"revision">>(),[correction,setCorrection]=useState(""),[receipt,setReceipt]=useState(""),[generation,setGeneration]=useState(0);
 const current=result?.scope===scope?result:undefined,latest=current?.rows?.[0];
 const correctTarget=!!latest&&!!reissue&&reissue.id===latest.id&&reissue.revision===latest.revision&&["expired","pending"].includes(latest.validity);
 const canWrite=ready&&!loading&&!current?.forbidden&&!current?.error&&!!current?.rows&&!linkedAccount&&!!contactEmail;
 const ownFlight=useRef<symbol|null>(null),reissueOpener=useRef<HTMLButtonElement>(null),heading=useRef<HTMLHeadingElement>(null);
 const field=useRef<HTMLInputElement>(null),feedback=useRef<HTMLParagraphElement>(null);
 const retainDirty=useRef(onDirty);
 useLayoutEffect(()=>{retainDirty.current=onDirty;},[onDirty]);
 useEffect(()=>()=>{if(flight.current===ownFlight.current)flight.current=null;ownFlight.current=null;retainDirty.current(false);},[flight]);
 useEffect(()=>{
   const ctrl=new AbortController();
   setResult(previous=>previous?.scope===scope&&!previous.forbidden?{...previous,error:undefined}:undefined);
   requestScopedRead(scope,path,list,actor.persona,ctrl.signal,generation===0)
     .then(({data})=>{if(ctrl.signal.aborted)return;if(!data.every(row=>row.recipientId===id&&row.kind==="guardian")){setResult({scope,forbidden:true});setReissue(undefined);setCorrection("");retainDirty.current(false);setReceipt("");return;}setResult({scope,rows:data,at:new Date().toISOString()});})
     .catch(error=>{
       if(ctrl.signal.aborted)return;
       if(error instanceof ApiResponseError&&[401,403,404].includes(error.status)){
         setResult({scope,forbidden:true});setReissue(undefined);setCorrection("");retainDirty.current(false);setReceipt("");
       }else setResult(previous=>previous?.scope===scope?{...previous,error}:{scope,error});
     }).finally(()=>{if(!ctrl.signal.aborted)setLoading(false);});
   return()=>ctrl.abort();
 },[scope,path,actor.persona,generation,id]);
 useLayoutEffect(()=>{if(reissue)field.current?.focus({preventScroll:true});},[reissue]);
 useLayoutEffect(()=>{if(!busy&&(problem||receipt))feedback.current?.focus({preventScroll:!problem});},[busy,problem,receipt]);
 const retry=()=>{setLoading(true);setGeneration(value=>value+1);};
 function clearCorrection(){setCorrection("");setReissue(undefined);retainDirty.current(false);}
 function dismiss(origin:HTMLElement){
   requestExit(origin,()=>{clearCorrection();(reissueOpener.current??heading.current)?.focus({preventScroll:true});},false,
     {dirty:()=>!!correction.trim(),clear:clearCorrection});
 }
 async function run(write:()=>Promise<Invitation>,expectedEmail:string,previous?:Invitation){
   if(!canWrite||flight.current)return;
   const token=Symbol();flight.current=token;ownFlight.current=token;setBusy(true);setProblem("");setReceipt("");
   try{
     const confirmed=await write();
     if(flight.current!==token)return;
     if(confirmed.recipientId!==id||confirmed.kind!=="guardian"||confirmed.validity!=="pending"||confirmed.email.toLowerCase()!==expectedEmail.toLowerCase()||
       (previous?confirmed.id===previous.id||confirmed.generation!==previous.generation+1:confirmed.generation!==1))throw new ApiResponseError(409,"conflict","error.conflict");
     clearCorrection();setReceipt(ar?"تم تسجيل الدعوة.":"Einladung gespeichert.");retry();onConfirmed();
   }catch(error){if(flight.current===token)setProblem(message(locale,error));}
   finally{if(flight.current===token){flight.current=null;ownFlight.current=null;setBusy(false);}}
 }
 const start=()=>{if(!latest)void run(()=>command("/invitations","POST",{recipientId:id,kind:"guardian",locale:correspondenceLocale},invitationSchema),contactEmail);};
 const resend=(event:FormEvent<HTMLFormElement>)=>{
   event.preventDefault();
   if(!latest||!correctTarget)return;
   const email=correction.trim();
   void run(()=>command(`/invitations/${latest.id}/reissue`,"POST",{revision:latest.revision,...(email?{correctedEmail:email}:{})},invitationSchema),email||contactEmail,latest);
 };
 const stateText=linkedAccount?w.active:latest?w[latest.validity]:w.notInvited;
 const deliveryText=latest?({
   ready:ar?"الدعوة جاهزة للإرسال":"Zum Versand vorbereitet",
   queued:ar?"الإرسال مجدول":"Versand eingeplant",
   sent:ar?"أُرسلت، لم يُؤكد التسليم":"Versand bestätigt, Zustellung nicht bestätigt",
   bounced:ar?"تعذّر تسليم الدعوة":"Einladung konnte nicht zugestellt werden",
 }[latest.delivery]):undefined;
 const content=<NativeSurface><p role="status">{stateText}</p>{deliveryText&&<p role="status">{deliveryText}</p>}</NativeSurface>;
 const state:AsyncState=current?.forbidden?{kind:"forbidden"}
   :loading&&current?.at?{kind:"refreshing",content,lastConfirmed:current.at}
   :loading||!current?{kind:"initialLoading",shape:"detail"}
   :current.error&&current.at?{kind:"stale",content,lastConfirmed:current.at,retry}
   :current.error?{kind:typeof navigator!=="undefined"&&!navigator.onLine?"offline":"error",message:message(locale,current.error),retry}
   :{kind:"ready",content};
 return <section className="auth-form family-guardian-invitation">
   <h3 ref={heading} tabIndex={-1}>{w.title}</h3>
   <AsyncSurface locale={locale} state={state}/>
   {canWrite&&!latest&&<NativeButton busy={busy} busyLabel={labels.pending} onClick={start}>{w.send}</NativeButton>}
   {canWrite&&latest&&["expired","pending"].includes(latest.validity)&&<button type="button" className="plain-button" ref={reissueOpener} disabled={busy}
     aria-expanded={!!reissue} onClick={event=>{if(reissue)dismiss(event.currentTarget);else{setProblem("");setReceipt("");setReissue({id:latest.id,revision:latest.revision});}}}>{w.reissue}</button>}
   {reissue&&<form className="auth-form" onSubmit={resend} aria-busy={busy}>
     <label>{w.correct}<input ref={field} name="email" type="email" dir="ltr" value={correction} disabled={busy||!correctTarget}
       onChange={event=>{setCorrection(event.target.value);retainDirty.current(!!event.target.value.trim());}}/></label>
     {!correctTarget&&<p role="alert">{labels.conflict}</p>}
     <NativeActionGroup><NativeButton type="submit" variant="primary" busy={busy} disabled={!canWrite||!correctTarget} busyLabel={labels.pending}>{w.save}</NativeButton>
       <NativeButton disabled={busy} onClick={event=>dismiss(event.currentTarget)}>{labels.close}</NativeButton></NativeActionGroup>
   </form>}
   {problem&&<p ref={feedback} tabIndex={-1} role="alert" className="notice">{problem}</p>}
   {receipt&&!problem&&<p ref={feedback} tabIndex={-1} role="status" className="notice">{receipt}</p>}
 </section>;
}
