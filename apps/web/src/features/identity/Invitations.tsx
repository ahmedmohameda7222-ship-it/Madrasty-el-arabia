"use client";
import {PasswordChecklist} from "@/features/identity/PasswordChecklist";

import {NativeActionGroup,NativeButton,NativeChoiceRow} from "@/ui/NativeControls";
import {useRouter} from "next/navigation";
import {useAccountScope} from "@/ui/AccountScope";
import {AsyncSurface,type AsyncState} from "@/ui/AsyncSurface";
import {ActiveTask} from "@/ui/ScreenMode";
import {NativeOverlay} from "@/ui/NativeOverlays";
import type {ZodType} from "zod";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import {
  activatedInvitationSchema, batchChoiceSchema, batchOutputSchema, invitationSchema, invitationToken,
  newPasswordMinimum, newPasswordMaximum, newPasswordSchema, providerInviteProof, type Invitation, type Locale,
} from "@madrasty/contracts";
import { ApiResponseError, requestApi } from "@/api/client";
import { useAdminCommand } from "@/api/commands";
import { dictionary, localizedError } from "@/i18n";
import { webHeaders } from "./SessionControls";
import {PasswordField} from "./PasswordField";

const names = {
  ar: {
    title: "الدعوات", invited: "دعوة إلى مدرستي العربية",
    newPassword: "كلمة سر جديدة", newAccount:"إنشاء كلمة سر جديدة", confirmed:"تم تأكيد بريدك الإلكتروني وتعيين كلمة السر بنجاح.", repeat: "تأكيد كلمة السر", activate: "تفعيل الحساب",
    current: "عندي حساب بالفعل", email: "البريد الإلكتروني", password: "كلمة السر", verify: "تأكيد الدعوة",
    expired: "الدعوة غير متاحة. تواصل مع المدرسة لطلب رابط جديد.", success: "تم تفعيل الدعوة. سجّل الدخول للمتابعة.",
    signIn: "تسجيل الدخول", mismatch: "كلمتا السر غير متطابقتين.",
    staff: "دعوة مدرس", name: "الاسم", language: "لغة المراسلات", send: "جدولة إرسال الدعوة",
    guardian: "ولي أمر", teacher: "مدرس", batch: "دعوات ملف الأسر", select: "اختر المستلمين",
    pending: "صالحة للتفعيل", expiredState: "منتهية", replaced: "مستبدلة", revoked: "ملغاة", activated: "مفعّلة",
    queued: "في قائمة الإرسال", sent: "قبلها مزود البريد", bounced: "ارتدت", ready: "جاهزة", any: "الكل",
    reissue: "إعادة إصدار", correct: "عنوان مصحح (اختياري)", save: "تأكيد", more: "عرض المزيد",
    done: "تمت جدولة الدعوة.", batchQueued: "دعوات جديدة", alreadyPending: "دعوات صالحة موجودة بالفعل",
  },
  de: {
    title: "Einladungen", invited: "Einladung zu Madrasty El Arabia",
    newPassword: "Neues Passwort", newAccount:"Neues Passwort festlegen", confirmed:"Deine E-Mail-Adresse wurde bestätigt und dein Passwort erfolgreich festgelegt.", repeat: "Passwort bestätigen", activate: "Konto aktivieren",
    current: "Ich habe bereits ein Konto", email: "E-Mail-Adresse", password: "Passwort", verify: "Einladung bestätigen",
    expired: "Die Einladung ist nicht verfügbar. Bitten Sie die Schule um einen neuen Link.",
    success: "Die Einladung wurde aktiviert. Melden Sie sich an.",
    signIn: "Anmelden", mismatch: "Die Passwörter stimmen nicht überein.",
    staff: "Lehrkraft einladen", name: "Name", language: "Sprache für Mitteilungen", send: "Einladung zum Versand vormerken",
    guardian: "Sorgeberechtigte", teacher: "Lehrkraft", batch: "Einladungen aus dem Familienimport", select: "Empfänger auswählen",
    pending: "Aktivierbar", expiredState: "Abgelaufen", replaced: "Ersetzt", revoked: "Widerrufen", activated: "Aktiviert",
    queued: "In der Warteschlange", sent: "Vom E-Mail-Anbieter angenommen", bounced: "Unzustellbar", ready: "Bereit", any: "Alle",
    reissue: "Neu ausstellen", correct: "Korrigierte Adresse (optional)", save: "Bestätigen", more: "Weitere anzeigen",
    done: "Die Einladung wurde vorgemerkt.", batchQueued: "Neue Einladungen", alreadyPending: "Gültige Einladungen vorhanden",
  },
} as const;

function failure(locale: Locale, error: unknown) {
  return error instanceof ApiResponseError ? localizedError(locale, error.messageKey) : dictionary(locale)["error.unavailable"];
}

type InvitationSecret={token:string;proof?:string};
type InvitationRealm={generation:number;secret?:InvitationSecret;completed?:{existing:boolean}};

export function InvitationLanding({ locale }: { locale: Locale }) {
  const text = names[locale];
  const [realm,setRealm]=useState<InvitationRealm>();
  const generation=useRef(0);
  const selected=useRef<InvitationSecret|undefined>(undefined);
  const mounted=useRef(false);
  const initialized=useRef(false);
  useEffect(()=>{
    mounted.current=true;
    function consume(){
      const fragment=window.location.hash;
      if(!fragment&&initialized.current)return;
      initialized.current=true;
      const params=new URLSearchParams(fragment.slice(1));
      const token=invitationToken.safeParse(params.get("token"));
      const proof=providerInviteProof.safeParse(params.get("proof"));
      // Remove the credential fragment before rendering or starting any claim.
      // replaceState does not dispatch hashchange.
      if(fragment)window.history.replaceState(window.history.state,"",window.location.pathname);
      const exact=params.getAll("token").length===1&&params.getAll("proof").length<=1&&(!params.has("proof")||proof.success)&&[...params.keys()].every(key=>key==="token"||key==="proof");
      const secret=exact&&token.success?{token:token.data,proof:proof.success?proof.data:undefined}:undefined;
      const previous=selected.current;
      // Reopening the same invitation while it is active must retain its attempt.
      if(secret&&previous&&secret.token===previous.token)return;
      const next=++generation.current;
      selected.current=secret;
      setRealm({generation:next,secret});
    }
    consume();
    window.addEventListener("hashchange",consume);
    return()=>{mounted.current=false;window.removeEventListener("hashchange",consume);};
  },[]);
  const isCurrent=(number:number)=>mounted.current&&generation.current===number&&selected.current!==undefined;
  const complete=(number:number,existing:boolean)=>{
    if(!isCurrent(number))return;
    selected.current=undefined;
    setRealm({generation:number,completed:{existing}});
  };
  const signin=<Link className="plain-button" href={`/${locale}/account/sign-in`}>{text.signIn}</Link>;
  return <section className="auth-card">
    <h1>{text.invited}</h1>
    {!realm?<div className="auth-form"><p role="status">{dictionary(locale).loading}</p></div>:
      realm.completed?<div className="auth-form"><p role="status" style={{color:"var(--success)"}}>{realm.completed.existing?text.success:text.confirmed}</p><Link className="primary-button" href={`/${locale}/account/sign-in`}>{dictionary(locale)["password.continue"]}</Link></div>:
      !realm.secret?<div className="auth-form"><p role="alert">{text.expired}</p>{signin}</div>:
      <InvitationClaim key={realm.generation} locale={locale} secret={realm.secret}
        isCurrent={()=>isCurrent(realm.generation)} complete={existing=>complete(realm.generation,existing)}/>}
  </section>;
}

// Form and idempotency ownership belongs to one invitation realm. Opening
// another fragment remounts this owner, clearing all credentials and errors.
// An already accepted HTTP mutation cannot be undone by navigation; its late
// response is simply forbidden from changing the newly selected realm.
function InvitationClaim({locale,secret,isCurrent,complete}:{locale:Locale;secret:InvitationSecret;isCurrent:()=>boolean;complete:(existing:boolean)=>void}){
  const text=names[locale];
  const [existing,setExisting]=useState(!secret.proof);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const [invalidField,setInvalidField]=useState<"email"|"password"|"repeat"|null>(null);
  const attempt=useRef<{key?:string;pending:boolean}>({pending:false});
  useEffect(()=>{
    if(isCurrent()&&!pending&&invalidField)document.getElementById(`invite-${invalidField}`)?.focus();
  },[pending,invalidField,isCurrent]);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!isCurrent()||attempt.current.pending)return;
    const form=event.currentTarget;
    const fields=new FormData(form);
    setInvalidField(null);
    if(!existing&&fields.get("password")!==fields.get("repeat")){
      setError(text.mismatch);setInvalidField("repeat");form.querySelector<HTMLInputElement>('input[name="repeat"]')?.focus();return;
    }
    if(!existing&&!newPasswordSchema.safeParse(fields.get("password")).success){
      setError(dictionary(locale)["password.requirements"]);setInvalidField("password");form.querySelector<HTMLInputElement>('input[name="password"]')?.focus();return;
    }
    const key=attempt.current.key??crypto.randomUUID();
    attempt.current={key,pending:true};
    setPending(true);setError("");
    try{
      await requestApi(existing||!secret.proof?"/invitations/existing":"/invitations/activate",activatedInvitationSchema,{
        method:"POST",headers:{...webHeaders(),"Idempotency-Key":key},
        body:JSON.stringify({token:secret.token,password:fields.get("password"),
          ...(existing||!secret.proof?{email:fields.get("email")}:{proof:secret.proof})}),
      });
      if(isCurrent())complete(existing);
    }catch(cause){
      if(!isCurrent())return;
      if(cause instanceof ApiResponseError&&[401,403,404].includes(cause.status))setError(text.expired);
      else{
        if(cause instanceof ApiResponseError&&cause.code==="validation"){
          if(existing&&cause.fields?.email)setInvalidField("email");
          else if(cause.fields?.password)setInvalidField("password");
        }
        setError(failure(locale,cause));
      }
    }finally{
      attempt.current.pending=false;
      if(isCurrent())setPending(false);
    }
  }
  return <div className="auth-form">
        <form className="auth-form" method="post" onSubmit={submit} aria-busy={pending} key={String(existing)}>
          {existing && <div className="account-preference-field"><label htmlFor="invite-email">{text.email}</label><input id="invite-email" name="email" type="email" dir="ltr" inputMode="email" autoCapitalize="none" spellCheck={false} required autoComplete="username" disabled={pending} aria-invalid={invalidField==="email"} aria-describedby={error&&(!invalidField||invalidField==="email")?"invite-error":undefined}/>{error&&invalidField==="email"&&<p id="invite-error" role="alert">{error}</p>}</div>}
          <div className="account-preference-field"><label htmlFor="invite-password">{existing ? text.password : text.newPassword}</label><PasswordField locale={locale} id="invite-password" name="password" required disabled={pending}
            aria-invalid={invalidField === "password"} aria-describedby={[existing?undefined:"invite-password-hint",error&&(!invalidField||invalidField==="password")?"invite-error":undefined].filter(Boolean).join(" ")||undefined} minLength={existing ? 1 : newPasswordMinimum} maxLength={existing ? 1024 : newPasswordMaximum} autoComplete={existing ? "current-password" : "new-password"} />{error && invalidField === "password" && <p id="invite-error" role="alert">{error}</p>}{!existing && <PasswordChecklist locale={locale} id="invite-password-hint" passwordName="password" confirmationName="repeat"/>}</div>
          {!existing && <div className="account-preference-field"><label htmlFor="invite-repeat">{text.repeat}</label><PasswordField locale={locale} id="invite-repeat" name="repeat" aria-invalid={invalidField === "repeat"} aria-describedby={invalidField==="repeat"?"invite-password-hint-match invite-error":"invite-password-hint-match"} required disabled={pending} minLength={newPasswordMinimum} maxLength={newPasswordMaximum} autoComplete="new-password" />{error && invalidField === "repeat" && <p id="invite-error" role="alert">{error}</p>}</div>}
          {error && !invalidField && <p id="invite-error" role="alert">{error}</p>}
          <NativeButton type="submit" variant="primary" busy={pending} busyLabel={dictionary(locale).loading}>{existing ? text.verify : text.activate}</NativeButton>
        </form>
        {secret.proof && <button className="plain-button" disabled={pending} onClick={() => { if(!isCurrent()||attempt.current.pending)return;setExisting(value=>!value); setError(""); setInvalidField(null); }}>{existing?text.newAccount:text.current}</button>}
      </div>;
}

const list = invitationSchema.array();
const choices = batchChoiceSchema.array();

type InvitePath=`/${string}`;
type InviteRecipient=import("zod").infer<typeof batchChoiceSchema>;
type InviteRead<T>={key:string;rows?:T[];next?:string;state:"ready"|"forbidden"|"offline"|"error"};
type InviteOperation={controller:AbortController;kind:"recipients"|"batch"|"list"|"reissue"};
type WorkspaceInvitationProps={locale:Locale;guardians:boolean;batchId?:string;invitationId?:string;registerExit?:(guard:InvitationExit|undefined)=>void};
export type InvitationExit=(origin:HTMLElement|null,commit:()=>void)=>void;
type InvitationTraverse=Event&{navigationType?:string;destination?:{sameDocument?:boolean;key?:string}};
type InvitationNavigation=EventTarget&{traverseTo:(key:string)=>{committed:Promise<unknown>;finished:Promise<unknown>}};

function useInviteRegion<T extends {id:string}>(path:InvitePath|null,schema:ZodType<T[]>,epoch:number,filtered:boolean,locale:Locale){
  const [record,setRecord]=useState<InviteRead<T>>();
  const [reload,retry]=useState(0);
  const loaded=useRef<{path:InvitePath;pages:number}|undefined>(undefined);
  const key=JSON.stringify([path,epoch,reload]);
  const visible=record?.key===key?record:undefined;
  useEffect(()=>{
    if(!path)return;
    const controller=new AbortController();
    const depth=loaded.current?.path===path?loaded.current.pages:1;
    void (async()=>{
      try{
        const first=await requestApi(path,schema,{signal:controller.signal});
        let rows=first.data,next=first.meta?.nextCursor,pages=1;
        while(next&&pages<depth&&!controller.signal.aborted){
          const more=await requestApi(`${path}&cursor=${encodeURIComponent(next)}`,schema,{signal:controller.signal});
          const previous=rows;
          rows=[...previous,...more.data.filter(row=>!previous.some(old=>old.id===row.id))];
          pages++;
          if(next===more.meta?.nextCursor){next=undefined;break;}
          next=more.meta?.nextCursor;
        }
        if(controller.signal.aborted)return;
        loaded.current={path,pages};
        setRecord({key,state:"ready",rows,next});
      }catch(error){
        if(controller.signal.aborted)return;
        if(error instanceof ApiResponseError&&[401,403,404].includes(error.status))setRecord({key,state:"forbidden"});
        else setRecord({key,state:navigator.onLine?"error":"offline"});
      }
    })();
    return()=>controller.abort();
  },[key,path,schema]);
  const status:AsyncState|undefined=!path?undefined:!visible?{kind:"initialLoading",shape:"directory"}
    :visible.state==="forbidden"?{kind:"forbidden"}
    :visible.state==="error"?{kind:"error",message:dictionary(locale).error,retry:()=>retry(value=>value+1)}
    :visible.state==="offline"?{kind:"offline",retry:()=>retry(value=>value+1)}
    :visible.rows?.length?undefined:{kind:"empty",filtered};
  return {rows:visible?.rows??[],next:visible?.next,ready:visible?.state==="ready",status,
    refuse:()=>setRecord({key,state:"forbidden"}),
    append:(page:T[],next?:string)=>{
      if(loaded.current?.path===path)loaded.current.pages++;
      setRecord(current=>{
        if(current?.key!==key||!current.rows||current.state!=="ready")return current;
        const previous=current.rows;
        return {...current,rows:[...previous,...page.filter(row=>!previous.some(old=>old.id===row.id))],next:current.next===next?undefined:next};
      });
    }};
}
export function InviteWorkspace(props:WorkspaceInvitationProps){
  const actor=useAccountScope();
  return <ScopedInviteWorkspace key={JSON.stringify([actor.accountId,actor.sessionId,actor.persona,props.batchId,props.invitationId,props.guardians])} {...props}/>;
}
function ScopedInviteWorkspace({locale,guardians,batchId,invitationId,registerExit}:WorkspaceInvitationProps){
  const text=names[locale],t=dictionary(locale),command=useAdminCommand(),router=useRouter();
  const ar=locale==="ar",tr=(de:string,arabic:string)=>ar?arabic:de;
  const [selected,setSelected]=useState<string[]>([]),[filter,setFilter]=useState(""),[generation,reload]=useState(0);
  const [pendingAction,setPendingAction]=useState<InviteOperation["kind"]>();
  const [error,setError]=useState(""),[saved,setSaved]=useState("");
  const [change,setChange]=useState<Invitation>(),[correction,setCorrection]=useState(""),[reissueStale,setReissueStale]=useState(false);
  const [discard,setDiscard]=useState<{commit:()=>void}>();
  const mounted=useRef(false),flight=useRef<InviteOperation|null>(null),discardOpener=useRef<HTMLElement>(null),didDiscard=useRef(false);
  const reissueOpener=useRef<HTMLButtonElement>(null),editor=useRef<HTMLInputElement>(null);
  const draft=useRef({all:false,editor:false,selection:false});
  const selection=selected,selectionRef=useRef(selected);selectionRef.current=selection;
  draft.current={all:selection.length>0||correction.length>0,editor:!!change&&correction.length>0,selection:selection.length>0};
  const pending=!!pendingAction,writing=pendingAction==="batch"||pendingAction==="reissue";
  const endpoint=`/invitations?limit=25${invitationId?`&id=${invitationId}`:""}${filter?`&status=${filter}`:""}${batchId?`&batchId=${batchId}`:""}` as const;
  const batchPath=batchId&&guardians?`/invitations/batches/${batchId}?limit=50` as const:null;
  const invitationRead=useInviteRegion(endpoint,list,generation,!!(filter||invitationId||batchId),locale);
  const recipientRead=useInviteRegion<InviteRecipient>(batchPath,choices,generation,!!batchId,locale);
  const discardLabel=tr("Nicht gespeicherte Änderungen verwerfen?","تجاهل التغييرات غير المحفوظة؟");
  useEffect(()=>{
    mounted.current=true;
    return()=>{mounted.current=false;flight.current?.controller.abort();flight.current=null;};
  },[]);
  useEffect(()=>{
    if(invitationRead.status?.kind==="forbidden"){setChange(undefined);setCorrection("");}
    if(recipientRead.status?.kind==="forbidden")setSelected([]);
  },[invitationRead.status?.kind,recipientRead.status?.kind]);
  useLayoutEffect(()=>{if(change)editor.current?.focus({preventScroll:true});},[change]);
  useLayoutEffect(()=>{
    if(!pending){
      if(error)document.getElementById("family-invite-error")?.focus();
      else if(saved)document.getElementById("family-invite-receipt")?.focus({preventScroll:true});
    }
  },[pending,error,saved]);
  function requestExit(origin:HTMLElement|null,commit:()=>void,part:"all"|"editor"|"selection"="all"){
    if(flight.current?.kind==="batch"||flight.current?.kind==="reissue")return;
    if(!draft.current[part]){commit();return;}
    didDiscard.current=false;discardOpener.current=origin;
    setDiscard(value=>value??{commit:()=>{
      if(part!=="editor")setSelected([]);
      if(part!=="selection")setCorrection("");
      const keepEditor=part==="selection"&&draft.current.editor,keepSelection=part==="editor"&&selectionRef.current.length>0;
      draft.current={editor:keepEditor,selection:keepSelection,all:keepEditor||keepSelection};commit();
    }});
  }
  useEffect(()=>{
    registerExit?.(requestExit);
    const guarded=()=>draft.current.all||flight.current?.kind==="batch"||flight.current?.kind==="reissue";
    const unload=(event:BeforeUnloadEvent)=>{if(guarded()){event.preventDefault();event.returnValue="";}};
    const link=(event:MouseEvent)=>{
      if(!guarded()||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||!(event.target instanceof Element))return;
      const anchor=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download")||anchor.getAttribute("href")?.startsWith("#"))return;
      const url=new URL(anchor.href);
      if(url.origin!==window.location.origin||url.href===window.location.href)return;
      event.preventDefault();event.stopPropagation();
      requestExit(anchor,()=>router.push(url.pathname+url.search+url.hash));
    };
    const nav=(window as Window&{navigation?:InvitationNavigation}).navigation;
    const traverse=(raw:Event)=>{
      const event=raw as InvitationTraverse;
      if(!guarded()||event.navigationType!=="traverse"||!event.cancelable||!event.destination?.sameDocument||!event.destination.key)return;
      const key=event.destination.key;
      event.preventDefault();
      requestExit(document.activeElement instanceof HTMLElement?document.activeElement:null,()=>{
        const move=nav?.traverseTo(key);void move?.committed.catch(()=>undefined);void move?.finished.catch(()=>undefined);
      });
    };
    window.addEventListener("beforeunload",unload);document.addEventListener("click",link,true);nav?.addEventListener("navigate",traverse);
    return()=>{
      registerExit?.(undefined);
      window.removeEventListener("beforeunload",unload);document.removeEventListener("click",link,true);nav?.removeEventListener("navigate",traverse);
    };
  },[router,registerExit]);

  function stillCurrent(operation:InviteOperation){return mounted.current&&flight.current===operation&&!operation.controller.signal.aborted;}
  async function run(kind:InviteOperation["kind"],action:(operation:InviteOperation)=>Promise<void>){
    if(flight.current)return;
    const operation={controller:new AbortController(),kind};
    flight.current=operation;setPendingAction(kind);setError("");setSaved("");
    try{await action(operation);}
    catch(cause){
      if(!stillCurrent(operation))return;
      if(cause instanceof ApiResponseError){
        if([401,403,404].includes(cause.status)&&kind==="list")invitationRead.refuse();
        if([401,403,404].includes(cause.status)&&kind==="recipients")recipientRead.refuse();
        if(kind==="reissue"&&(cause.code==="stale_revision"||[401,403,404].includes(cause.status)))setReissueStale(true);
      }
      setError(failure(locale,cause));
    }finally{if(stillCurrent(operation)){flight.current=null;setPendingAction(undefined);}}
  }

  const status=(row:Invitation)=>row.validity==="expired"?text.expiredState:text[row.validity];
  const recipientEligible=recipientRead.ready&&selected.length>0&&selected.length<=100&&
    selected.every(id=>recipientRead.rows.some(option=>option.id===id));
  const canReissue=!!change&&!reissueStale&&invitationRead.ready&&invitationRead.rows.some(row=>
    row.id===change.id&&row.revision===change.revision&&["pending","expired"].includes(row.validity));
  function submitBatch(){
    if(!batchId||!recipientEligible||flight.current)return;
    const chosen=[...selected];
    void run("batch",async operation=>{
      const receipt=await command("/invitations/batches","POST",{committedBatchId:batchId,recipientIds:chosen},batchOutputSchema);
      if(!stillCurrent(operation))return;
      setSelected([]);reload(value=>value+1);
      setSaved(`${text.batchQueued} ${receipt.issued} · ${text.alreadyPending} ${receipt.alreadyPending}`);
    });
  }

  return <section className="family-inline-invitations" aria-labelledby="family-invite-heading">
    {(writing||change||selected.length>0)&&<ActiveTask/>}
    <h2 id="family-invite-heading">{text.title}</h2>
    {batchPath&&<section className="auth-card" aria-busy={pendingAction==="batch"}>
      <h3>{text.batch}</h3><p>{text.select}</p>
      {recipientRead.status&&<AsyncSurface locale={locale} state={recipientRead.status}/>}
      {recipientRead.rows.length>0&&<div className="auth-form family-invite-candidates">{recipientRead.rows.map(option=>
        <NativeChoiceRow key={option.id} checked={selected.includes(option.id)} disabled={pending||!recipientRead.ready}
          onChange={event=>{const checked=event.currentTarget.checked;
            setSelected(current=>checked?[...new Set([...current,option.id])]:current.filter(id=>id!==option.id));
          }}>
          <bdi>{option.name}</bdi> · <bdi dir="ltr">{option.email}</bdi> · <bdi>{option.locale==="ar"?"العربية":"Deutsch"}</bdi>
        </NativeChoiceRow>)}</div>}
      {recipientRead.next&&<NativeButton disabled={pending} busy={pendingAction==="recipients"} busyLabel={t.loading} onClick={()=>void run("recipients",async operation=>{
        const page=await requestApi(`${batchPath}&cursor=${encodeURIComponent(recipientRead.next??"")}`,choices,{signal:operation.controller.signal});
        if(stillCurrent(operation))recipientRead.append(page.data,page.meta?.nextCursor);
      })}>{text.more}</NativeButton>}
      {selected.length>0&&!recipientEligible&&recipientRead.ready&&<p role="status">{selected.length>100
        ?tr("Wählen Sie höchstens 100 Empfänger aus.","اختَر ١٠٠ مستلم بحد أقصى.")
        :tr("Einige ausgewählte Empfänger sind nicht mehr verfügbar.","بعض المستلمين المختارين لم يعودوا متاحين.")}</p>}
      <NativeActionGroup>
        <NativeButton variant="primary" disabled={!recipientEligible||pending} busy={pendingAction==="batch"} busyLabel={t.pending} onClick={submitBatch}>
          {text.send} · {selected.length}
        </NativeButton>
        {selected.length>0&&<NativeButton disabled={pending} onClick={event=>
          requestExit(event.currentTarget,()=>setSelected([]),"selection")}>{tr("Auswahl aufheben","إلغاء التحديد")}</NativeButton>}
      </NativeActionGroup>
    </section>}

    <section className="auth-card" aria-busy={pendingAction==="list"||pendingAction==="reissue"}>
      <div className="auth-form">
        <label>{tr("Status","الحالة")}<select aria-label={tr("Einladungsstatus","حالة الدعوة")} value={filter} disabled={writing}
          onChange={event=>{
            const trigger=event.currentTarget,value=trigger.value;
            requestExit(trigger,()=>{setFilter(value);setChange(undefined);setCorrection("");setReissueStale(false);},"editor");
          }}>
          <option value="">{text.any}</option>
          {(["pending","expired","replaced","revoked","activated"] as const).map(value=>
            <option key={value} value={value}>{value==="expired"?text.expiredState:text[value]}</option>)}
        </select></label>
        {invitationRead.status&&<AsyncSurface locale={locale} state={invitationRead.status}/>}
        <ul className="group-list family-invite-list">{invitationRead.rows.map(row=><li key={row.id} className="group-row">
          <div className="family-invite-identity"><bdi dir="ltr">{row.email}</bdi><span>{text[row.kind]} · {status(row)} · {text[row.delivery]}</span></div>
          {["pending","expired"].includes(row.validity)&&<NativeButton disabled={pending} onClick={event=>{
            const opener=event.currentTarget;
            requestExit(opener,()=>{
              reissueOpener.current=opener;setChange(row);setCorrection("");setReissueStale(false);setError("");
            },"editor");
          }}>{text.reissue}</NativeButton>}
        </li>)}</ul>
        {invitationRead.next&&<NativeButton disabled={pending} busy={pendingAction==="list"} busyLabel={t.loading} onClick={()=>void run("list",async operation=>{
          const page=await requestApi(`${endpoint}&cursor=${encodeURIComponent(invitationRead.next??"")}`,list,{signal:operation.controller.signal});
          if(stillCurrent(operation))invitationRead.append(page.data,page.meta?.nextCursor);
        })}>{text.more}</NativeButton>}
      </div>
      {change&&invitationRead.status?.kind!=="forbidden"&&<form className="auth-form family-invite-editor" key={change.id} onSubmit={event=>{
        event.preventDefault();
        if(!canReissue||flight.current)return;
        const input=correction.trim().length?correction:undefined;
        void run("reissue",async operation=>{
          await command(`/invitations/${change.id}/reissue`,"POST",
            {revision:change.revision,...(input&&{correctedEmail:input})},invitationSchema);
          if(!stillCurrent(operation))return;
          setChange(undefined);setCorrection("");setSaved(text.done);reload(value=>value+1);
        });
      }}>
        <h3>{text.reissue}</h3>
        <p><bdi dir="ltr">{change.email}</bdi></p>
        <label>{text.correct}<input ref={editor} name="email" type="email" dir="ltr" maxLength={254} value={correction} disabled={writing}
          onChange={event=>setCorrection(event.target.value)}/></label>
        {reissueStale&&<NativeButton disabled={pending} onClick={event=>requestExit(event.currentTarget,()=>{
          setChange(undefined);setCorrection("");setReissueStale(false);setError("");reload(value=>value+1);
        },"editor")}>{tr("Einladung neu laden","إعادة تحميل الدعوة")}</NativeButton>}
        <NativeActionGroup>
          <NativeButton type="submit" variant="primary" disabled={pending||!canReissue} busy={pendingAction==="reissue"} busyLabel={t.pending}>{text.save}</NativeButton>
          <NativeButton disabled={writing} onClick={event=>requestExit(event.currentTarget,()=>{
            setChange(undefined);setCorrection("");setError("");
            requestAnimationFrame(()=>reissueOpener.current?.focus());
          },"editor")}>{t.close}</NativeButton>
        </NativeActionGroup>
      </form>}
    </section>
    {error&&<p id="family-invite-error" role="alert" tabIndex={-1} className="notice">{error}</p>}
    {saved&&<p id="family-invite-receipt" role="status" tabIndex={-1} className="notice">{saved}</p>}
    <NativeOverlay open={!!discard} trigger={discardOpener} restoreFallback shouldRestoreFocus={()=>!didDiscard.current}
      onDismiss={()=>setDiscard(undefined)} className="family-invite-discard" aria-label={discardLabel}>
      <h3>{discardLabel}</h3>
      <NativeActionGroup>
        <NativeButton autoFocus onClick={()=>setDiscard(undefined)}>{tr("Weiter bearbeiten","متابعة التعديل")}</NativeButton>
        <NativeButton variant="destructive" onClick={()=>{if(!discard)return;didDiscard.current=true;setDiscard(undefined);discard.commit();}}>
          {tr("Änderungen verwerfen","تجاهل التغييرات")}
        </NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
  </section>;
}

export function InviteGuardianButton({ locale, id, correspondenceLocale }: { locale: Locale; id: string; correspondenceLocale: Locale }) {
  const text = names[locale], send = useAdminCommand();
  const [working, setWorking] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  return <>
    <button className="plain-button" disabled={working} onClick={() => {
      setWorking(true); setStatus(""); setError("");
      void send("/invitations", "POST", { recipientId: id, kind: "guardian", locale: correspondenceLocale }, invitationSchema)
        .then(() => setStatus(text.done)).catch((cause) => setError(failure(locale, cause))).finally(() => setWorking(false));
    }}>{text.send}</button>
    {status && <p role="status">{status}</p>}
    {error && <p role="alert">{error}</p>}
  </>;
}
