"use client";

import {z} from "zod";
import {pushOptions,pushReceipt,pushStatus} from "@madrasty/contracts";
import {webHeaders} from "@/api/client-headers";
import {ApiResponseError,requestApi} from "@/api/client";
import type {AccountPartition} from "@/ui/AccountScope";

const installationKey="madrasty.push.installation";
const storageKey="madrasty.push.binding";
const marker=z.object({owner:z.string(),guard:z.uuid(),confirmed:z.number()});
const path="/me/push-subscriptions" as const;

let bindingEpoch=0;
let guardWrites:Promise<void>=Promise.resolve();
let detaching=false;
const dismissed=new Set<string>();
function serializedGuard(task:()=>Promise<void>){
  const result=guardWrites.then(task);
  guardWrites=result.catch(()=>undefined);
  return result;
}

function installation(){
  const existing=z.uuid().safeParse(localStorage.getItem(installationKey));
  if(existing.success)return existing.data;
  const id=crypto.randomUUID();
  localStorage.setItem(installationKey,id);
  return id;
}
async function owner(actor:AccountPartition){
  const hashed=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([
    actor.accountId,actor.sessionId,actor.persona,
  ])));
  return Array.from(new Uint8Array(hashed),(part)=>part.toString(16).padStart(2,"0")).join("");
}
function readMarker(){
  try{const state=marker.safeParse(JSON.parse(localStorage.getItem(storageKey)??"null"));return state.success?state.data:null;}
  catch{return null;}
}

// The root service worker reads the same device store before displaying a queued push.
function writeDeliveryGuard(guard:string|null){
  return new Promise<void>((resolve,reject)=>{
    const opening=indexedDB.open("madrasty-push",1);
    opening.onupgradeneeded=()=>{opening.result.createObjectStore("device");};
    opening.onerror=()=>reject(opening.error);
    opening.onblocked=()=>reject(new Error("Push storage is unavailable"));
    opening.onsuccess=()=>{
      const database=opening.result;
      const tx=database.transaction("device","readwrite");
      const devices=tx.objectStore("device");
      if(guard)devices.put(guard,"deliveryGuard");else devices.delete("deliveryGuard");
      tx.oncomplete=()=>{database.close();resolve();};
      tx.onerror=tx.onabort=()=>{database.close();reject(tx.error);};
    };
  });
}

function registration(){
  return navigator.serviceWorker?.getRegistration("/").then((found)=>found?.active?found:undefined);
}
export function standaloneOnIPhone(){
  const ios=/iPhone|iPad|iPod/i.test(navigator.userAgent)||navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1;
  return !ios||window.matchMedia("(display-mode: standalone)").matches||(navigator as Navigator&{standalone?:boolean}).standalone===true;
}
export function browserPushSupported(){
  return "Notification" in window&&"PushManager" in window&&"serviceWorker" in navigator&&
    typeof crypto.subtle!=="undefined"&&"indexedDB" in window;
}

function decodePublicKey(base64:string){
  const padded=(base64+"=".repeat((4-base64.length%4)%4)).replace(/-/g,"+").replace(/_/g,"/");
  return Uint8Array.from(atob(padded),(symbol)=>symbol.charCodeAt(0));
}

async function bind(actor:AccountPartition,subscription:PushSubscription,signal?:AbortSignal,epoch=bindingEpoch){
  const identity=await owner(actor),installationId=installation();
  if(signal?.aborted||epoch!==bindingEpoch||detaching)throw new Error("Push account changed");
  const keys=subscription.toJSON().keys;
  if(!keys?.p256dh||!keys.auth)throw new Error("Subscription keys missing");
  const {data}=await requestApi(path,pushReceipt,{
    method:"PUT",headers:webHeaders(actor.persona),signal,
    body:JSON.stringify({installationId,sessionId:actor.sessionId,platform:"web",subscription:{
      endpoint:subscription.endpoint,expirationTime:subscription.expirationTime,keys,
    }}),
  });
  if(signal?.aborted)throw signal.reason;
  if(epoch!==bindingEpoch)throw new Error("Push account changed");
  await serializedGuard(async()=>{
    if(signal?.aborted||epoch!==bindingEpoch||detaching)throw new Error("Push account changed");
    await writeDeliveryGuard(data.guard);
    if(signal?.aborted||epoch!==bindingEpoch||detaching){await writeDeliveryGuard(null);throw new Error("Push account changed");}
    localStorage.setItem(storageKey,JSON.stringify({owner:identity,guard:data.guard,confirmed:Date.now()}));
  });
}
export async function prepareBrowserPush(actor:AccountPartition,signal:AbortSignal){
  if(!browserPushSupported()||!standaloneOnIPhone())return null;
  const [{data},service]=await Promise.all([
    requestApi(path,pushOptions,{headers:{"X-School-Persona":actor.persona},signal}),
    navigator.serviceWorker.register("/school-sw.js").then(()=>navigator.serviceWorker.ready),
  ]);
  if(signal.aborted||!service.active||!data.web)return null;
  const applicationServerKey=decodePublicKey(data.web.publicKey);
  const previous=await service.pushManager.getSubscription();
  const oldKey=previous?.options.applicationServerKey?new Uint8Array(previous.options.applicationServerKey):undefined;
  const needsRotation=!!previous&&(!oldKey||oldKey.length!==applicationServerKey.length||oldKey.some((byte,index)=>byte!==applicationServerKey[index]));
  return {service,applicationServerKey,needsRotation};
}
export async function activateBrowserPush(actor:AccountPartition,option:NonNullable<Awaited<ReturnType<typeof prepareBrowserPush>>>){
  if(Notification.permission==="denied")return "denied" as const;
  const epoch=bindingEpoch;
  if(detaching)throw new Error("Push account changed");
  try{
    if(option.needsRotation){
      // Provider key rotation is performed only after explicit user opt-in.
      const old=await option.service.pushManager.getSubscription();
      if(epoch!==bindingEpoch||detaching)throw new Error("Push account changed");
      await old?.unsubscribe();
    }
    if(epoch!==bindingEpoch||detaching)throw new Error("Push account changed");
    const subscription=await option.service.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:option.applicationServerKey});
    if(epoch!==bindingEpoch||detaching)throw new Error("Push account changed");
    await bind(actor,subscription,undefined,epoch);
    return "enabled" as const;
  }catch(error){
    if(error instanceof DOMException&&error.name==="NotAllowedError")return "denied" as const;
    throw error;
  }
}

export async function reconcileBrowserPush(actor:AccountPartition,signal?:AbortSignal,rotate=false){
  const current=readMarker();
  if(!current)return false;
  if(!browserPushSupported()||current.owner!==await owner(actor)){
    if(!signal?.aborted)await detachBrowserPush(false);
    return false;
  }
  const service=await registration();
  const subscription=await service?.pushManager.getSubscription();
  if(!subscription||Notification.permission!=="granted"){
    if(!signal?.aborted)await disableBrowserPush(actor);
    return false;
  }
  try{
    const {data}=await requestApi(`${path}?platform=web&installationId=${installation()}`,pushStatus,
      {headers:{"X-School-Persona":actor.persona},signal});
    if(signal?.aborted)return false;
    if(!data.enabled){await detachBrowserPush(false);return false;}
    if(rotate||Date.now()-current.confirmed>=86400000)await bind(actor,subscription,signal);
    return true;
  }catch(error){
    if(signal?.aborted)return false;
    if(error instanceof ApiResponseError&&[401,403].includes(error.status))await detachBrowserPush(false);
    throw error;
  }
}

export async function detachBrowserPush(unsubscribe=true){
  bindingEpoch++;
  const epoch=bindingEpoch;
  detaching=true;
  try{localStorage.removeItem(storageKey);}catch{ /* local provider storage is optional */ }
  const badge=navigator as Navigator&{clearAppBadge?:()=>Promise<void>};
  void badge.clearAppBadge?.().catch(()=>undefined);
  try{
    await serializedGuard(()=>writeDeliveryGuard(null)).catch(()=>undefined);
    if(unsubscribe&&epoch===bindingEpoch){
      const service=await registration();
      const subscription=await service?.pushManager.getSubscription();
      if(epoch===bindingEpoch)await subscription?.unsubscribe().catch(()=>undefined);
    }
  }finally{if(epoch===bindingEpoch)detaching=false;}
}
export async function disableBrowserPush(actor:AccountPartition){
  const payload={installationId:installation(),platform:"web"};
  await Promise.all([
    detachBrowserPush(),
    requestApi(path,pushStatus,{method:"DELETE",headers:webHeaders(actor.persona),body:JSON.stringify(payload)}),
  ]);
}

async function onboardingKey(actor:AccountPartition){
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([actor.accountId,actor.persona])));
  return "madrasty.push.onboarding."+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
}
export async function dismissPushOnboarding(actor:AccountPartition){
  const key=await onboardingKey(actor);dismissed.add(key);
  try{localStorage.setItem(key,"dismissed");}catch{ /* in-memory dismissal remains effective */ }
}
export async function pushOnboardingState(actor:AccountPartition,signal:AbortSignal){
  if(typeof crypto.subtle==="undefined")return null;
  const key=await onboardingKey(actor);
  if(dismissed.has(key)||localStorage.getItem(key)==="dismissed")return null;
  const {data}=await requestApi(path,pushOptions,{headers:{"X-School-Persona":actor.persona},signal});
  if(signal.aborted||!data.web)return null;
  if(!standaloneOnIPhone())return "install" as const;
  if(!browserPushSupported()||Notification.permission==="denied")return null;
  return await reconcileBrowserPush(actor,signal) ? null : "offer" as const;
}
