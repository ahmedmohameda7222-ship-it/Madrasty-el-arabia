import type {receiptDetail,receiptMutation} from "@madrasty/contracts";

// This is an outcome pointer, never a financial outbox: no body, amount,
// reference, pupil identity or invoice identifier is written to storage.
// One actor/session lock covers every payment entry, including another invoice
// or the advanced form, so an unresolved attempt cannot be routed around.
type ActorScope={accountId:string;sessionId:string;persona:string};
type StoragePort=Pick<Storage,"getItem"|"setItem"|"removeItem">;
export type PaymentRecoveryPartition={prefix:string;storageKey:string};
type Marker={kind:"empty"}|{kind:"recover";key:string}|{kind:"unavailable"};
type Reservation={kind:"ready";key:string}|Exclude<Marker,{kind:"empty"}>;
const uuidV4=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
async function sha256(value:string){
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
}
export async function paymentRecoveryPartition(actor:ActorScope):Promise<PaymentRecoveryPartition>{
  const binding=await sha256(actor.accountId+":"+actor.sessionId+":"+actor.persona);
  return {prefix:"w05."+binding+".",storageKey:"madrasty:payment-recovery:v1:"+await sha256(binding+":receipt-record")};
}
function validKey(partition:PaymentRecoveryPartition,key:string){
  return key.startsWith(partition.prefix)&&uuidV4.test(key.slice(partition.prefix.length));
}
export function readPaymentRecovery(storage:StoragePort,partition:PaymentRecoveryPartition):Marker{
  try{
    const key=storage.getItem(partition.storageKey);
    return key===null?{kind:"empty"}:validKey(partition,key)?{kind:"recover",key}:{kind:"unavailable"};
  }catch{return {kind:"unavailable"};}
}
export function reservePaymentRecovery(storage:StoragePort,partition:PaymentRecoveryPartition,mounted?:string,nonce=crypto.randomUUID()):Reservation{
  const existing=readPaymentRecovery(storage,partition);
  if(existing.kind==="recover")return existing.key===mounted?{kind:"ready",key:existing.key}:existing;
  if(existing.kind==="unavailable"||mounted||!uuidV4.test(nonce))return {kind:"unavailable"};
  const key=partition.prefix+nonce;
  try{
    storage.setItem(partition.storageKey,key);
    return storage.getItem(partition.storageKey)===key?{kind:"ready",key}:{kind:"unavailable"};
  }catch{return {kind:"unavailable"};}
}
export function clearPaymentRecovery(storage:StoragePort,partition:PaymentRecoveryPartition,key:string){
  try{
    if(!validKey(partition,key)||storage.getItem(partition.storageKey)!==key)return false;
    storage.removeItem(partition.storageKey);
    return storage.getItem(partition.storageKey)===null;
  }catch{return false;}
}
type Posting=ReturnType<typeof receiptMutation.parse>;
type Detail=ReturnType<typeof receiptDetail.parse>;
type CurrentInvoice={id:string;revision:number;balanceMinor:number;currency:string};
// The stored pointer cannot establish success. Confirm exact immutable outcome,
// current authorized receipt identity/revision/state, and all live allocations.
export function recoveredPaymentMatches(result:Posting,proof:Detail,current?:CurrentInvoice){
  if(proof.scope!=="staff"||proof.id!==result.id||proof.receiptNumber!==result.receiptNumber||
    proof.revision!==result.revision||proof.state!==result.state||proof.remainderMinor!==result.remainderMinor||
    proof.amountMinor!==proof.activeMinor||result.state==="voided")return false;
  const live=proof.allocations.filter(row=>row.reversedAt===null);
  const total=live.reduce((sum,row)=>sum+row.amountMinor,0);
  if(!Number.isSafeInteger(total)||total!==proof.appliedMinor||proof.amountMinor-total!==result.remainderMinor||
    live.length!==result.items.length||new Set(result.items.map(row=>row.allocationId)).size!==result.items.length||
    new Set(result.items.map(row=>row.invoiceId)).size!==result.items.length||
    !result.items.every(row=>live.some(line=>line.id===row.allocationId&&line.invoiceId===row.invoiceId)))return false;
  if(current){
    const row=result.items[0];
    return result.revision===2&&result.state==="allocated"&&result.remainderMinor===0&&result.items.length===1&&
      !!row&&row.invoiceId===current.id&&row.invoiceRevision===current.revision&&row.balanceMinor===current.balanceMinor&&proof.currency===current.currency;
  }
  return result.state===(result.remainderMinor>0?"needs_matching":"allocated");
}
