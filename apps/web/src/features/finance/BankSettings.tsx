"use client";

import { NativeActionGroup, NativeButton } from "../../ui/NativeControls";
import { NativeOverlay } from "@/ui/NativeOverlays";
import css from "./FinanceWorkspace.module.css";

import {useLayoutEffect,useRef,useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import {
  bankChangeReceipt,bankProposal,bankStepUpProof,schoolBank,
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
  ar:{title:"حساب التحصيل",current:"الحساب النشط",empty:"لم يُسجَّل حساب التحصيل بعد.",propose:"حساب التحصيل الجديد",
    review:"مراجعة البيانات",edit:"تعديل البيانات",
    password:"كلمة السر الحالية",wrongPassword:"كلمة السر غير صحيحة.",apply:"اعتماد حساب التحصيل",retry:"أعد المحاولة",
    saved:"تم التحديث حساب التحصيل",busy:"جارٍ التنفيذ",expired:"ابدأ تحققًا جديدًا لاعتماد التغيير.",
    stale:"تغيّرت بيانات حساب التحصيل. أنشئ معاينة جديدة.",invalidIban:"راجع صيغة الآيبان وأرقام التحقق.",
    discard:"تجاهل التعديلات غير المحفوظة؟",cancel:"إلغاء",discardAction:"تجاهل التعديلات",waitExit:"انتظر انتهاء معالجة حساب التحصيل قبل المغادرة."},
  de:{title:"Zahlungskonto",current:"Aktives Zahlungskonto",empty:"Das Zahlungskonto ist noch nicht eingerichtet.",propose:"Neues Zahlungskonto",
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

export function BankSettings({locale}:{locale:Locale}){
  const labels=copy[locale];
  const [version,setVersion]=useState(0),[receipt,setReceipt]=useState<string>();
  const settings=useTimetableRead("/finance/bank",schoolBank,version);
  return <section className={`${css.workspace} auth-form`}>
    <h1>{labels.title}</h1>
    {receipt&&<p role="status">{labels.saved} · <bdi dir="ltr">{receipt}</bdi></p>}
    <TimetableRead locale={locale} result={settings} shape="settings">{(value)=><BankEditor key={value.revision} locale={locale} settings={value}
      saved={(masked)=>{setReceipt(masked);setVersion((current)=>current+1);}}
      reload={()=>setVersion((current)=>current+1)}/>}</TimetableRead>
  </section>;
}

function BankEditor({locale,settings,saved,reload}:{locale:Locale;settings:Settings;saved:(masked:string)=>void;reload:()=>void}){
  const text=copy[locale],fields=transferCopy[locale],{persona}=useAccountScope();
  const command=useSchoolCommand(persona),router=useRouter();
  const initialBeneficiary=settings.active?.beneficiary??"",initialIban=settings.active?.iban??"";
  const [beneficiary,setBeneficiary]=useState(initialBeneficiary),[iban,setIban]=useState(initialIban);
  const [proposal,setProposal]=useState<BankProposal>(),[proof,setProof]=useState<Proof>();
  const [password,setPassword]=useState("");
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const [submittedLabel,setSubmittedLabel]=useState("");
  const [discardExit,setDiscardExit]=useState<BankExit>();
  const [exitBlocked,setExitBlocked]=useState(false);
  const exitOrigin=useRef<HTMLElement|null>(null);
  const detachExit=useRef<(()=>void)|null>(null);
  const dirty=beneficiary!==initialBeneficiary||iban!==initialIban||!!proposal;
  const candidate=bankProposal.safeParse({beneficiary,iban,revision:settings.revision});
  const request=(body:unknown)=>({method:"POST",headers:webHeaders(persona),body:JSON.stringify(body)});
  function closeVerification(){setProof(undefined);setPassword("");}

  useLayoutEffect(()=>{
    if(!dirty&&!busy)return;
    const unload=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};
    function requestExit(exit:BankExit,anchor?:HTMLAnchorElement){
      if(busy){setExitBlocked(true);return;}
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
    if(!discardExit||busy||!detachExit.current)return;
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
    if(!candidate.success||busy)return;
    setBusy(true);setError("");setExitBlocked(false);
    try{
      const {data}=await requestApi("/finance/bank/preview",bankProposal,request(candidate.data));
      setProposal(data);closeVerification();
    }catch(problem){
      if(problem instanceof ApiResponseError&&problem.status===409){setError(text.stale);reload();}
      else setError(problem instanceof ApiResponseError&&problem.fields?.iban?text.invalidIban:timetableError(locale,problem));
    }finally{setBusy(false);setExitBlocked(false);}
  }
  async function apply(event:FormEvent){
    event.preventDefault();
    if(!proposal||busy||!proof&&!password)return;
    let verified=proof;
    setSubmittedLabel(proof?text.retry:text.apply);
    setBusy(true);setError("");setExitBlocked(false);
    try{
      if(!verified){
        const {data}=await requestApi("/finance/bank/step-up",bankStepUpProof,request({...proposal,currentPassword:password}));
        verified=data;setProof(data);setPassword("");
      }
      const confirmation=await command("/finance/bank","PUT",{...proposal,stepUpProof:verified.stepUpProof},bankChangeReceipt);
      setProposal(undefined);closeVerification();saved(confirmation.maskedIban);
    }catch(problem){
      if(problem instanceof ApiResponseError&&problem.status===409){
        setProposal(undefined);closeVerification();setError(text.stale);reload();
      }else{
        if(!verified||problem instanceof ApiResponseError&&[401,403,422].includes(problem.status))closeVerification();
        if(!verified&&problem instanceof ApiResponseError&&problem.status===401)setError(text.wrongPassword);
        else setError(verified&&problem instanceof ApiResponseError&&problem.status===403?text.expired:timetableError(locale,problem));
      }
    }finally{setBusy(false);setExitBlocked(false);}
  }

  return <div className="auth-form">
    <h2>{text.current}</h2>
    {settings.active?<section className="timetable-day auth-form">
      <CopyValue locale={locale} label={fields.beneficiary} value={settings.active.beneficiary}/>
      <CopyValue locale={locale} label={fields.iban} value={settings.active.iban} display={displayIban(settings.active.iban)}/>
      <ConfirmedAt locale={locale} value={settings.active.effectiveAt}/>
    </section>:<p>{text.empty}</p>}
    {error&&<p role="alert">{error}</p>}
    {exitBlocked&&<p role="status">{text.waitExit}</p>}
    {proposal?<section className="notice auth-form">
      <h2>{text.review}</h2>
      <dl className="auth-form">
        <div><dt>{fields.beneficiary}</dt><dd dir="auto">{proposal.beneficiary}</dd></div>
        <div><dt>{fields.iban}</dt><dd><bdi dir="ltr">{displayIban(proposal.iban)}</bdi></dd></div>
      </dl>
      <form className="auth-form" onSubmit={(event)=>void apply(event)}>
        {!proof&&<div className="account-preference-field">
          <label htmlFor="bank-current-password">{text.password}</label>
          <PasswordField locale={locale} id="bank-current-password" autoComplete="current-password" value={password}
            maxLength={1024} required disabled={busy} onChange={(event)=>setPassword(event.target.value)}/>
        </div>}
        <NativeButton type="submit" variant="primary" busy={busy} busyLabel={text.busy} disabled={!proof&&!password}>{busy&&submittedLabel?submittedLabel:proof?text.retry:text.apply}</NativeButton>
      </form>
      <button type="button" className="plain-button" disabled={busy} onClick={()=>{setProposal(undefined);closeVerification();setError("");}}>{text.edit}</button>
    </section>:<form className="auth-form" onSubmit={(event)=>void review(event)}>
      <h2>{text.propose}</h2>
      <label>{fields.beneficiary}<input dir="auto" value={beneficiary} maxLength={140} required disabled={busy}
        onChange={(event)=>setBeneficiary(event.target.value)}/></label>
      <label>{fields.iban}<input dir="ltr" value={iban} maxLength={80} autoCapitalize="characters" spellCheck={false} required disabled={busy}
        onChange={(event)=>setIban(event.target.value)}/></label>
      <NativeButton type="submit" variant="primary" busy={busy} busyLabel={text.busy} disabled={!candidate.success}>{text.review}</NativeButton>
    </form>}
    <NativeOverlay open={!!discardExit} trigger={exitOrigin} className="scope-sheet" aria-label={text.discard} onDismiss={()=>setDiscardExit(undefined)}>
      <h2>{text.discard}</h2>
      <NativeActionGroup>
        <NativeButton autoFocus onClick={()=>setDiscardExit(undefined)}>{text.cancel}</NativeButton>
        <NativeButton variant="destructive" onClick={discard}>{text.discardAction}</NativeButton>
      </NativeActionGroup>
    </NativeOverlay>
  </div>;
}
