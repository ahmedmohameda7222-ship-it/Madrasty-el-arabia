"use client";

import { NativeActionGroup, NativeButton } from "../../ui/NativeControls";
import { NativeOverlay } from "@/ui/NativeOverlays";
import {AsyncSurface} from "@/ui/AsyncSurface";
import {dictionary} from "@/i18n";
import type {z} from "zod";
import css from "./FinanceWorkspace.module.css";

import {useEffect,useId,useLayoutEffect,useRef,useState,type FormEvent,type RefObject} from "react";
import {useRouter} from "next/navigation";
import {
  bankChangeReceipt,bankProposal,bankStepUpProof,schoolBank,receiptOptions,
  type BankProposal,type Locale,
} from "@madrasty/contracts";
import {ApiResponseError,requestApi} from "@/api/client";
import {webHeaders} from "@/api/client-headers";
import {useSchoolCommand} from "@/api/commands";
import {TimetableRead,timetableError,useTimetableRead} from "@/features/school/timetable/shared";
import {PasswordField} from "@/features/identity/PasswordField";
import {useAccountScope} from "@/ui/AccountScope";
import {ConfirmedAt,CopyValue} from "@/ui/RecordValues";
import {displayIban,transferCopy} from "./TransferDetails";

const copy={
  ar:{title:"الحساب البنكي وطرق الدفع",current:"الحساب النشط",empty:"لم يُسجَّل حساب التحصيل بعد.",propose:"حساب التحصيل الجديد",
    review:"مراجعة البيانات",edit:"تعديل البيانات",
    password:"كلمة السر الحالية",wrongPassword:"كلمة السر غير صحيحة.",apply:"اعتماد حساب التحصيل",retry:"أعد المحاولة",
    saved:"تم تحديث حساب التحصيل",busy:"جارٍ التنفيذ",expired:"ابدأ تحققًا جديدًا لاعتماد التغيير.",
    stale:"تغيّرت بيانات حساب التحصيل. أنشئ معاينة جديدة.",invalidIban:"راجع صيغة الآيبان وأرقام التحقق.",
    discard:"تجاهل التغييرات غير المحفوظة؟",cancel:"إلغاء",discardAction:"تجاهل التغييرات",waitExit:"انتظر انتهاء معالجة حساب التحصيل قبل المغادرة."},
  de:{title:"Bankverbindung & Zahlungsarten",current:"Aktives Zahlungskonto",empty:"Das Zahlungskonto ist noch nicht eingerichtet.",propose:"Neues Zahlungskonto",
    review:"Daten prüfen",edit:"Daten bearbeiten",
    password:"Aktuelles Passwort",wrongPassword:"Das Passwort ist falsch.",apply:"Zahlungskonto freigeben",retry:"Erneut versuchen",
    saved:"Zahlungskonto aktualisiert",busy:"Wird verarbeitet",expired:"Starte eine neue Verifizierung, um die Änderung zu bestätigen.",
    stale:"Das Zahlungskonto wurde geändert. Prüfe die Daten erneut.",invalidIban:"Prüfe das IBAN-Format und die Prüfziffern.",
    discard:"Nicht gespeicherte Änderungen verwerfen?",cancel:"Abbrechen",discardAction:"Änderungen verwerfen",waitExit:"Warte, bis das Zahlungskonto fertig verarbeitet wurde, bevor du die Seite verlässt."},
} as const;
type Settings=ReturnType<typeof schoolBank.parse>;
type Proof=ReturnType<typeof bankStepUpProof.parse>;
type BankExit={href:string;replace:boolean}|{traverse:()=>void};
type BankNavigation=EventTarget&{traverseTo:(key:string)=>{committed:Promise<unknown>;finished:Promise<unknown>}};
type BankHistoryEvent=Event&{navigationType?:string;destination?:{sameDocument?:boolean;key?:string}};

type BankClaim={actor:string;revision:number;current:boolean};
function sameBankProposal(a:BankProposal,b:BankProposal){
  return a.beneficiary===b.beneficiary&&a.iban===b.iban&&a.revision===b.revision;
}
function maskedBankIban(iban:string){return iban.slice(0,2)+" •••• "+iban.slice(-4);}
function matchingBankReceipt(receipt:z.infer<typeof bankChangeReceipt>,proposal:BankProposal,previous:string|null){
  return receipt.previousVersionId===previous&&receipt.versionId!==previous&&receipt.revision===proposal.revision+1&&
    receipt.maskedIban===maskedBankIban(proposal.iban);
}
function validBankProof(proof:Proof|undefined,now=Date.now()){
  return !!proof&&Date.parse(proof.expiresAt)>now;
}
function isBankClaimCurrent(value:BankClaim,expected:BankClaim){
  return value.current&&value.actor===expected.actor&&value.revision===expected.revision;
}

export function BankSettings({locale}:{locale:Locale}){
  const labels=copy[locale],{persona,accountId,sessionId}=useAccountScope();
  const bankActorKey=`${accountId}:${sessionId}:${persona}`;
  const [version,setVersion]=useState(0),[receipt,setReceipt]=useState<{actor:string;masked:string}>();
  const draftState=useRef({dirty:false,busy:false});
  const settings=useTimetableRead(persona==="guardian"?null:"/finance/bank",schoolBank,version);
  const bankSettingsCurrent=!!settings.value?.data&&settings.value.readRevision===version&&!settings.pending&&!settings.value.error;
  const bankOffline=!settings.value?.data&&!!settings.value?.error&&typeof navigator!=="undefined"&&!navigator.onLine&&
    !(settings.value.error instanceof ApiResponseError&&[401,403,404].includes(settings.value.error.status));
  useEffect(()=>{
    const refresh=()=>{if(!draftState.current.dirty&&!draftState.current.busy)setVersion(n=>n+1);};
    window.addEventListener("focus",refresh);window.addEventListener("online",refresh);
    return ()=>{window.removeEventListener("focus",refresh);window.removeEventListener("online",refresh);};
  },[]);
  return <section className={`${css.workspace} auth-form`}>
    <h1>{labels.title}</h1>
    {receipt?.actor===bankActorKey&&<p role="status">{labels.saved} · <bdi dir="ltr">{receipt.masked}</bdi></p>}
    {bankOffline?<AsyncSurface locale={locale} state={{kind:"offline",retry:settings.retry}}/>:
      <TimetableRead locale={locale} result={settings} shape="settings" showRefresh>{value=><BankEditor key={bankActorKey} locale={locale} settings={value}
        current={bankSettingsCurrent} bankActorKey={bankActorKey} draftState={draftState}
        saved={masked=>{setReceipt({actor:bankActorKey,masked});setVersion(current=>current+1);}}
        reload={()=>setVersion(current=>current+1)}/>}</TimetableRead>}
  </section>;
}

function BankEditor({locale,settings,saved,reload,current,bankActorKey,draftState}:{
  locale:Locale;settings:Settings;saved:(masked:string)=>void;reload:()=>void;current:boolean;bankActorKey:string;
  draftState:RefObject<{dirty:boolean;busy:boolean}>;
}){
  const text=copy[locale],fields=transferCopy[locale],labels=dictionary(locale),{persona}=useAccountScope();
  const command=useSchoolCommand(persona),router=useRouter();
  const [initial,setInitial]=useState(()=>({beneficiary:settings.active?.beneficiary??"",iban:settings.active?.iban??"",revision:settings.revision}));
  const initialBeneficiary=initial.beneficiary,initialIban=initial.iban;
  const [beneficiary,setBeneficiary]=useState(initialBeneficiary),[iban,setIban]=useState(initialIban);
  const [editing,setEditing]=useState(false);
  const methods=useTimetableRead(persona==="guardian"?null:"/finance/receipt-options",receiptOptions);
  const [proposal,setProposal]=useState<BankProposal>(),[proof,setProof]=useState<Proof>();
  const [password,setPassword]=useState("");
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[fieldError,setFieldError]=useState<string>();
  const [submittedLabel,setSubmittedLabel]=useState("");
  const [discardExit,setDiscardExit]=useState<BankExit>(),[exitBlocked,setExitBlocked]=useState(false);
  const exitOrigin=useRef<HTMLElement|null>(null),detachExit=useRef<(()=>void)|null>(null);
  const bankFlight=useRef(false),bankProposalHeading=useRef<HTMLHeadingElement>(null),formHeading=useRef<HTMLHeadingElement>(null),errorFocus=useRef<HTMLParagraphElement>(null);
  const errorId=useId(),bankCurrentRevision=settings.revision;
  const dirty=beneficiary!==initialBeneficiary||iban!==initialIban||!!proposal;
  const last=useRef<BankClaim>({actor:bankActorKey,revision:bankCurrentRevision,current});last.current={actor:bankActorKey,revision:bankCurrentRevision,current};
  useLayoutEffect(()=>{
    last.current={actor:bankActorKey,revision:bankCurrentRevision,current};
    return ()=>{last.current={...last.current,current:false};};
  },[bankActorKey,bankCurrentRevision,current]);
  const candidate=bankProposal.safeParse({beneficiary,iban,revision:bankCurrentRevision});
  const request=(body:unknown)=>({method:"POST",headers:webHeaders(persona),body:JSON.stringify(body)});
  const bankReadOnly=!current||persona==="guardian";
  function closeVerification(){setProof(undefined);setPassword("");}
  function saveBankError(message:string,field?:string){
    setError(message);setFieldError(field);
    requestAnimationFrame(()=>{const node=field?document.getElementById(field):null;(node??errorFocus.current)?.focus();});
  }
  useLayoutEffect(()=>{
    draftState.current={dirty,busy};
    return ()=>{draftState.current={dirty:false,busy:false};};
  },[dirty,busy,draftState]);
  useLayoutEffect(()=>{
    if(proposal)bankProposalHeading.current?.focus({preventScroll:true});
  },[!!proposal]);
  useEffect(()=>{
    if(bankCurrentRevision===initial.revision)return;
    const newInitial={beneficiary:settings.active?.beneficiary??"",iban:settings.active?.iban??"",revision:bankCurrentRevision};
    setBeneficiary(newInitial.beneficiary);setIban(newInitial.iban);
    if(dirty){setProposal(undefined);setEditing(false);closeVerification();saveBankError(text.stale);}
    setInitial(newInitial);
  },[bankCurrentRevision]);
  useEffect(()=>{
    if(!proof)return;
    const timer=window.setTimeout(()=>{if(!bankFlight.current){closeVerification();saveBankError(text.expired);}},Math.max(0,Date.parse(proof.expiresAt)-Date.now()+10));
    return ()=>window.clearTimeout(timer);
  },[proof,busy]);

  useLayoutEffect(()=>{
    if(!dirty&&!busy)return;
    const unload=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    function requestExit(exit:BankExit,anchor?:HTMLAnchorElement){
      if(bankFlight.current||busy){setExitBlocked(true);return;}
      const focused=document.activeElement;
      exitOrigin.current=focused instanceof HTMLElement&&focused!==document.body?focused:anchor??null;
      setDiscardExit(current=>current??exit);
    }
    const link=(event:MouseEvent)=>{
      if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||!(event.target instanceof Element))return;
      const anchor=event.target.closest<HTMLAnchorElement>("a[href]");
      if(!anchor||anchor.target&&anchor.target!=="_self"||anchor.hasAttribute("download")||anchor.getAttribute("href")?.startsWith("#"))return;
      const target=new URL(anchor.href);
      if(target.origin!==window.location.origin||target.href===window.location.href)return;
      event.preventDefault();event.stopPropagation();
      requestExit({href:target.pathname+target.search+target.hash,replace:anchor.classList.contains("more-back-link")},anchor);
    };
    // Like guardHistoryExit, intercept only cancelable same-document
    // traversals; keep the exact history key rather than guessing the caller
    // or issuing a second Back that could target a different entry.
    const navigation=(window as Window&{navigation?:BankNavigation}).navigation;
    const traverse=(event:Event)=>{
      const {navigationType,destination}=event as BankHistoryEvent;
      if(!navigation||!event.cancelable||navigationType!=="traverse"||!destination?.sameDocument||!destination.key)return;
      const key=destination.key;
      event.preventDefault();
      requestExit({traverse:()=>{
        const {committed,finished}=navigation.traverseTo(key);
        void Promise.all([committed,finished]).catch(()=>{});
      }});
    };
    navigation?.addEventListener("navigate",traverse);
    window.addEventListener("beforeunload",unload);
    document.addEventListener("click",link,true);
    const detach=()=>{
      navigation?.removeEventListener("navigate",traverse);
      window.removeEventListener("beforeunload",unload);
      document.removeEventListener("click",link,true);
    };
    detachExit.current=detach;
    return ()=>{detach();detachExit.current=null;};
  },[dirty,busy]);
  function discard(){
    if(!discardExit||bankFlight.current||busy||!detachExit.current)return;
    detachExit.current();
    detachExit.current=null;
    setDiscardExit(undefined);
    setBeneficiary(initialBeneficiary);setIban(initialIban);
    setProposal(undefined);closeVerification();
    setError("");
    if("traverse" in discardExit)discardExit.traverse();
    else if(discardExit.replace)router.replace(discardExit.href);
    else router.push(discardExit.href);
  }

  async function review(event:FormEvent){
    event.preventDefault();
    if(!candidate.success||bankFlight.current||bankReadOnly)return;
    const expected=last.current;
    bankFlight.current=true;draftState.current.busy=true;
    setBusy(true);setError("");setFieldError(undefined);setExitBlocked(false);
    try{
      const {data}=await requestApi("/finance/bank/preview",bankProposal.refine(result=>sameBankProposal(result,candidate.data)),request(candidate.data));
      if(isBankClaimCurrent(last.current,expected)){setProposal(data);closeVerification();}
    }catch(problem){
      if(!isBankClaimCurrent(last.current,expected))return;
      if(problem instanceof ApiResponseError&&problem.status===409){saveBankError(text.stale);reload();}
      else if(problem instanceof ApiResponseError&&problem.fields?.iban)saveBankError(text.invalidIban,"bank-iban");
      else saveBankError(timetableError(locale,problem));
    }finally{bankFlight.current=false;setBusy(false);setExitBlocked(false);}
  }
  async function apply(event:FormEvent){
    event.preventDefault();
    if(!proposal||bankFlight.current||bankReadOnly||proposal.revision!==bankCurrentRevision||!proof&&!password)return;
    const expected=last.current,previous=settings.active?.versionId??null;
    let verified=proof;
    if(verified&&!validBankProof(verified)){closeVerification();saveBankError(text.expired);return;}
    setSubmittedLabel(proof?text.retry:text.apply);
    bankFlight.current=true;draftState.current.busy=true;
    setBusy(true);setError("");setFieldError(undefined);setExitBlocked(false);
    try{
      if(!verified){
        const {data}=await requestApi("/finance/bank/step-up",bankStepUpProof,request({...proposal,currentPassword:password}));
        if(!isBankClaimCurrent(last.current,expected))return;
        if(!validBankProof(data)){closeVerification();saveBankError(text.expired);return;}
        verified=data;setProof(data);setPassword("");
      }
      if(!isBankClaimCurrent(last.current,expected))return;
      const confirmation=await command("/finance/bank","PUT",{...proposal,stepUpProof:verified.stepUpProof},
        bankChangeReceipt.refine(receipt=>matchingBankReceipt(receipt,proposal,previous)));
      if(isBankClaimCurrent(last.current,expected)){
        setBeneficiary(proposal.beneficiary);setIban(proposal.iban);setInitial({beneficiary:proposal.beneficiary,iban:proposal.iban,revision:confirmation.revision});setProposal(undefined);setEditing(false);closeVerification();saved(confirmation.maskedIban);
        requestAnimationFrame(()=>formHeading.current?.focus({preventScroll:true}));
      }
    }catch(problem){
      if(!isBankClaimCurrent(last.current,expected))return;
      if(problem instanceof ApiResponseError&&problem.status===409){
        setProposal(undefined);closeVerification();saveBankError(text.stale);reload();
      }else{
        if(!verified||problem instanceof ApiResponseError&&[401,403,422].includes(problem.status))closeVerification();
        if(!verified&&problem instanceof ApiResponseError&&problem.status===401)saveBankError(text.wrongPassword,"bank-current-password");
        else saveBankError(verified&&problem instanceof ApiResponseError&&problem.status===403?text.expired:timetableError(locale,problem));
      }
    }finally{bankFlight.current=false;setBusy(false);setExitBlocked(false);}
  }
  return <div className="auth-form">
    <h2 ref={formHeading} tabIndex={-1}>{text.current}</h2>
    {bankReadOnly&&<p role="status">{labels.readOnly}</p>}
    {settings.active?<section className="timetable-day auth-form">
      {bankReadOnly?<p><bdi dir="ltr">{maskedBankIban(settings.active.iban)}</bdi></p>:<>
        <CopyValue locale={locale} label={fields.beneficiary} value={settings.active.beneficiary}/>
        <CopyValue locale={locale} label={fields.iban} value={settings.active.iban} display={displayIban(settings.active.iban)}/>
      </>}
      <ConfirmedAt locale={locale} value={settings.active.effectiveAt}/>
    </section>:<p>{text.empty}</p>}
    {error&&<p id={errorId} ref={errorFocus} role="alert" tabIndex={-1}>{error}</p>}
    {exitBlocked&&<p role="status">{text.waitExit}</p>}
    {!editing&&<><h2>{locale==="ar"?"طرق الدفع":"Zahlungsarten"}</h2>
      <TimetableRead locale={locale} result={methods}>{value=><dl className={css.valueRows}>
        <div><dt>{locale==="ar"?"نقدًا":"Barzahlung"}</dt><dd>{value.cashEnabled?(locale==="ar"?"متاح":"Aktiv"):(locale==="ar"?"غير متاح":"Aus")}</dd></div>
        <div><dt>{locale==="ar"?"تحويل بنكي":"Überweisung"}</dt><dd>{settings.active?(locale==="ar"?"متاح":"Aktiv"):(locale==="ar"?"الحساب غير مهيأ":"Bankverbindung fehlt")}</dd></div>
      </dl>}</TimetableRead>
      <NativeButton disabled={bankReadOnly} onClick={()=>{setBeneficiary(initialBeneficiary);setIban(initialIban);setEditing(true);setError("");}}>{locale==="ar"?"تعديل":"Bearbeiten"}</NativeButton>
    </>}
    {editing&&(proposal?<section className="notice auth-form">
      <h2 ref={bankProposalHeading} tabIndex={-1}>{text.review}</h2>
      <dl className="auth-form">
        <div><dt>{fields.beneficiary}</dt><dd dir="auto">{proposal.beneficiary}</dd></div>
        <div><dt>{fields.iban}</dt><dd><bdi dir="ltr">{displayIban(proposal.iban)}</bdi></dd></div>
      </dl>
      <form className="auth-form" onSubmit={(event)=>void apply(event)}>
        {!proof&&<div className="account-preference-field">
          <label htmlFor="bank-current-password">{text.password}</label>
          <PasswordField locale={locale} id="bank-current-password" autoComplete="current-password" value={password}
            maxLength={1024} required disabled={busy||bankReadOnly} aria-invalid={fieldError==="bank-current-password"||undefined} aria-describedby={fieldError==="bank-current-password"?errorId:undefined} onChange={(event)=>setPassword(event.target.value)}/>
        </div>}
        <NativeButton type="submit" variant="primary" busy={busy} busyLabel={text.busy} disabled={bankReadOnly||proposal.revision!==bankCurrentRevision||!proof&&!password}>{busy&&submittedLabel?submittedLabel:proof?text.retry:text.apply}</NativeButton>
      </form>
      <button type="button" className="plain-button" disabled={busy} onClick={()=>{setProposal(undefined);closeVerification();setError("");}}>{text.edit}</button>
    </section>:<form className="auth-form" onSubmit={(event)=>void review(event)}>
      <h2>{text.propose}</h2>
      <label>{fields.beneficiary}<input id="bank-beneficiary" dir="auto" value={beneficiary} maxLength={140} required disabled={busy}
        onChange={(event)=>setBeneficiary(event.target.value)}/></label>
      <label>{fields.iban}<input id="bank-iban" aria-invalid={fieldError==="bank-iban"||undefined} aria-describedby={fieldError==="bank-iban"?errorId:undefined} dir="ltr" value={iban} maxLength={80} autoCapitalize="characters" spellCheck={false} required disabled={busy}
        onChange={(event)=>setIban(event.target.value)}/></label>
      <NativeButton type="submit" variant="primary" busy={busy} busyLabel={text.busy} disabled={bankReadOnly||!candidate.success||!dirty}>{text.review}</NativeButton>
      <NativeButton disabled={busy} onClick={()=>{setBeneficiary(initialBeneficiary);setIban(initialIban);setEditing(false);setError("");}}>{text.cancel}</NativeButton>
    </form>)}
    <NativeOverlay open={!!discardExit} trigger={exitOrigin} restoreFallback className="scope-sheet" aria-label={text.discard} onDismiss={()=>setDiscardExit(undefined)}>
      <h2>{text.discard}</h2>
      <NativeActionGroup>
        <NativeButton autoFocus onClick={()=>setDiscardExit(undefined)}>{text.cancel}</NativeButton>
        <NativeButton variant="destructive" onClick={discard}>{text.discardAction}</NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
  </div>;
}
