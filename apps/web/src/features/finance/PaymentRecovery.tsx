"use client";

import Link from "next/link";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {receiptDetail,receiptMutation,invoiceDetail,type Locale} from "@madrasty/contracts";
import {requestApi} from "@/api/client";
import {webHeaders} from "@/api/client-headers";
import {useAccountScope} from "@/ui/AccountScope";
import {NativeButton} from "@/ui/NativeControls";
import {financeAmount} from "./invoice-ui";
import {clearPaymentRecovery,paymentRecoveryPartition,readPaymentRecovery,recoveredPaymentMatches,reservePaymentRecovery,type PaymentRecoveryPartition} from "./payment-recovery";

type Phase={kind:"loading"}|{kind:"unavailable"}|{kind:"ready";partition:PaymentRecoveryPartition}|{kind:"recover";partition:PaymentRecoveryPartition;key:string};
export type PaymentRecoveryOwner={
  phase:Phase;
  reserve:()=>Promise<string|undefined>;
  complete:()=>Promise<void>;
  inspect:()=>void;
  clearRecovered:(key:string)=>Promise<boolean>;
};
// Serialize storage read/write/CAS across tabs. If a browser cannot provide
// this guarantee, fail closed rather than allowing competing cash commands.
async function withReceiptLock<T>(partition:PaymentRecoveryPartition,action:()=>T):Promise<T>{
  if(!navigator.locks)throw new Error("receipt recovery lock unavailable");
  return navigator.locks.request(partition.storageKey,{mode:"exclusive"},action);
}
// The scope is bound to the current signed account/session, not to whichever
// payment screen happens to be mounted. No stored body can be replayed.
export function usePaymentRecovery():PaymentRecoveryOwner{
  const actor=useAccountScope(),scope=JSON.stringify([actor.accountId,actor.sessionId,actor.persona]);
  const [state,setState]=useState<{scope:string;phase:Phase}>({scope,phase:{kind:"loading"}});
  const mounted=useRef<{scope:string;key:string}|undefined>(undefined);
  const live=useRef(scope);
  useLayoutEffect(()=>{live.current=scope;return()=>{live.current="";};},[scope]);
  const phase:Phase=state.scope===scope?state.phase:{kind:"loading"};
  function publish(value:Phase){if(live.current===scope)setState({scope,phase:value});}
  useEffect(()=>{
    let cancelled=false;
    void (async()=>{
      try{
        const partition=await paymentRecoveryPartition(actor);
        if(cancelled||live.current!==scope)return;
        const marker=await withReceiptLock(partition,()=>readPaymentRecovery(window.localStorage,partition));
        publish(marker.kind==="recover"?{...marker,partition}:marker.kind==="empty"?{kind:"ready",partition}:{kind:"unavailable"});
      }catch{if(!cancelled)publish({kind:"unavailable"});}
    })();
    return()=>{cancelled=true;};
  },[scope]); // exact account partition remount: no payment PII in durable storage
  async function reserve(){
    if(live.current!==scope||phase.kind!=="ready")return undefined;
    try{
      const result=await withReceiptLock(phase.partition,()=>{
        if(live.current!==scope)return {kind:"unavailable"} as const;
        const current=mounted.current?.scope===scope?mounted.current.key:undefined;
        const reserved=reservePaymentRecovery(window.localStorage,phase.partition,current);
        if(reserved.kind==="ready")mounted.current={scope,key:reserved.key};
        return reserved;
      });
      if(live.current!==scope)return undefined;
      if(result.kind==="ready")return result.key;
      publish(result.kind==="recover"?{...result,partition:phase.partition}:{kind:"unavailable"});
    }catch{publish({kind:"unavailable"});}
    return undefined;
  }
  function inspect(){
    if(live.current!==scope||phase.kind!=="ready"||mounted.current?.scope!==scope)return;
    publish({kind:"recover",partition:phase.partition,key:mounted.current.key});
  }
  async function complete(){
    if(live.current!==scope||phase.kind!=="ready"||mounted.current?.scope!==scope)return;
    const key=mounted.current.key;
    // Never clear a newer marker. A storage failure blocks a further payment.
    try{
      const cleared=await withReceiptLock(phase.partition,()=>live.current===scope&&clearPaymentRecovery(window.localStorage,phase.partition,key));
      if(!cleared){inspect();return;}
      if(mounted.current?.key===key)mounted.current=undefined;
    }catch{inspect();}
  }
  async function clearRecovered(key:string){
    if(live.current!==scope||phase.kind!=="recover"||phase.key!==key)return false;
    try{return await withReceiptLock(phase.partition,()=>live.current===scope&&clearPaymentRecovery(window.localStorage,phase.partition,key));}
    catch{return false;}
  }
  return {phase,reserve,complete,inspect,clearRecovered};
}
type Posting=ReturnType<typeof receiptMutation.parse>;
export function PaymentRecoveryNotice({locale,owner,invoice,listHref,onPending}:{locale:Locale;owner:PaymentRecoveryOwner;invoice?:string;listHref:string;onPending:(value:boolean)=>void}){
  const ar=locale==="ar",actor=useAccountScope(),root=`/${locale}/school/more`;
  const phase=owner.phase;
  const [result,setResult]=useState<{posting:Posting;currency:string;amount:number}>();
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const flight=useRef(false),active=useRef(true);
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  async function checkReceipt(){
    if(phase.kind!=="recover"||flight.current||result)return;
    flight.current=true;setBusy(true);onPending(true);setError("");
    try{
      // Lookup only, followed by a fresh independently authorized receipt.
      // No automatic POST, and no success on a missing or changed outcome.
      const {data:posting}=await requestApi("/finance/receipts/recovery",receiptMutation,{headers:{...webHeaders(actor.persona),"Idempotency-Key":phase.key},cache:"no-store"});
      const {data:proof}=await requestApi(`/finance/receipts/${posting.id}`,receiptDetail,{headers:webHeaders(actor.persona),cache:"no-store"});
      const current=invoice?(await requestApi(`/finance/invoices/${invoice}`,invoiceDetail,{headers:webHeaders(actor.persona),cache:"no-store"})).data:undefined;
      if(!active.current)return;
      if(proof.scope!=="staff"||!proof.canPost||!recoveredPaymentMatches(posting,proof,current)||invoice&&current?.id!==invoice)
        throw new Error("unconfirmed payment outcome");
      await owner.clearRecovered(phase.key);
      if(!active.current)return;
      setResult({posting,currency:proof.currency,amount:proof.amountMinor});
    }catch{if(active.current)setError(ar?"تعذّر تأكيد نتيجة السداد السابقة. راجع سجل المدفوعات أو أعد التحقق فقط؛ لا تسجل دفعة جديدة قبل حسم النتيجة.":"Die vorherige Zahlung konnte nicht eindeutig bestätigt werden. Prüfe den Zahlungsverlauf oder erneut den Beleg. Erfasse keine neue Zahlung, bevor der Vorgang geklärt ist.");}
    finally{flight.current=false;onPending(false);if(active.current)setBusy(false);}
  }
  if(phase.kind==="loading")return <p role="status">{ar?"جارٍ التحقق من محاولة السداد السابقة…":"Vorheriger Zahlungsvorgang wird geprüft…"}</p>;
  if(phase.kind==="unavailable")return <div className="notice auth-form"><p role="alert">{ar?"لا يمكن تأمين مرجع التحقق على هذا الجهاز. راجع سجل المدفوعات قبل تسجيل أي دفعة.":"Der sichere Prüfverweis ist auf diesem Gerät nicht verfügbar. Prüfe zuerst den Zahlungsverlauf."}</p><Link className="plain-button" href={root+"/receipts?view=cashbook"}>{ar?"الخزنة والبنك":"Kasse & Bank"}</Link></div>;
  if(result)return <div className="notice auth-form" role="status">
    <h2>{ar?"تم التحقق من السداد السابق":"Vorherige Zahlung bestätigt"}</h2>
    <p><bdi>{result.posting.receiptNumber}</bdi> · <bdi>{financeAmount(result.amount,result.currency,locale)}</bdi></p>
    {invoice&&<p>{ar?"المتبقي":"Offener Betrag"} · <bdi>{financeAmount(result.posting.items[0].balanceMinor,result.currency,locale)}</bdi></p>}
    <Link className="primary-button" href={root+"/receipts?receipt="+result.posting.id+(invoice?"&invoice="+invoice:"")}>{ar?"عرض إيصال السداد":"Zahlungsbeleg ansehen"}</Link>
    <Link className="plain-button" href={listHref}>{ar?"العودة إلى الفواتير":"Zu Rechnungen"}</Link>
  </div>;
  return <div className="notice auth-form">
    <h2>{ar?"تحقق من السداد السابق":"Vorherige Zahlung prüfen"}</h2>
    <p>{ar?"توجد محاولة سداد لم تُحسم على هذا الجهاز. التحقق لا يسجل دفعة جديدة.":"Auf diesem Gerät ist ein Zahlungsvorgang noch nicht geklärt. Die Prüfung erfasst keine weitere Zahlung."}</p>
    {error&&<p role="alert">{error}</p>}
    <NativeButton variant="primary" busy={busy} busyLabel={ar?"جارٍ التحقق…":"Wird geprüft…"} onClick={()=>void checkReceipt()}>{ar?"تحقق من الإيصال":"Beleg prüfen"}</NativeButton>
    <Link className="plain-button" href={root+"/receipts?view=cashbook"}>{ar?"الخزنة والبنك":"Kasse & Bank"}</Link>
  </div>;
}
