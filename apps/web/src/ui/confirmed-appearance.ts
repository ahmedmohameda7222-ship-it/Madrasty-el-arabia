"use client";
import {useLayoutEffect,useSyncExternalStore} from "react";
import type {Preferences} from "@madrasty/contracts";
import type {AccountPartition} from "./AccountScope";

type Appearance=Pick<Preferences,"theme"|"revision">;
const partition=(actor:AccountPartition)=>JSON.stringify([actor.accountId,actor.sessionId,actor.persona]);

// A document-local, single-account presentation cache. No credentials, disk
// storage or cross-session writes. An older response cannot overwrite a more
// recent confirmed revision or any other active account.
export function createAppearanceStore(){
 let current:{scope:string;value:Appearance}|undefined;
 const listeners=new Set<()=>void>();
 const emit=()=>listeners.forEach(listener=>listener());
 return {
  activate(scope:string,value:Appearance){
   if(current?.scope===scope&&current.value.revision>=value.revision)return;
   current={scope,value:{...value}};emit();
  },
  publish(scope:string,value:Appearance){
   if(current?.scope!==scope||current.value.revision>value.revision)return false;
   if(current.value.revision===value.revision)return current.value.theme===value.theme;
   current={scope,value:{...value}};emit();return true;
  },
  theme(scope:string,server:Appearance){
   return current?.scope===scope&&current.value.revision>=server.revision?current.value.theme:server.theme;
  },
  subscribe(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener)};},
 };
}
const store=createAppearanceStore();
export function publishConfirmedAppearance(actor:AccountPartition,value:Appearance){
 if(typeof window!=="undefined")store.publish(partition(actor),{theme:value.theme,revision:value.revision});
}
export function useConfirmedAppearance(actor:AccountPartition,theme:Appearance["theme"],revision:number){
 const scope=partition(actor);
 useLayoutEffect(()=>store.activate(scope,{theme,revision}),[scope,theme,revision]);
 return useSyncExternalStore(store.subscribe,()=>store.theme(scope,{theme,revision}),()=>theme);
}
