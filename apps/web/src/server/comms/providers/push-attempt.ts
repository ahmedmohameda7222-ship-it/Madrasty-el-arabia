import {providerDelay,type TransportResult} from "./result";

export type PushEnvelope={noticeId:string;deviceGuard:string;locale:"ar"|"de";title:string;body:string};
export type PushOutcome=TransportResult|{state:"suppressed";failure:"scope_changed"|"destination_unapproved"};
export function genericPushEnvelope(locale:PushEnvelope["locale"],noticeId:string,deviceGuard:string):PushEnvelope{
  return {locale,noticeId,deviceGuard,
    title:locale==="ar"?"مدرستي العربية":"Madrasty El Arabia",
    body:locale==="ar"?"إشعار من المدرسة":"Mitteilung der Schule"};
}

// A single, persisted submission boundary; no provider call before currentness
// and allowlist checks. Exceptions after submission are uncertain, not retryable.
export async function runPushAttempt(input:{
  approved:boolean;configured:boolean;start:()=>Promise<boolean>;
  send:()=>Promise<TransportResult>;finish:(result:PushOutcome)=>Promise<void>;
}){
  let result:PushOutcome;
  if(!input.approved)result={state:"suppressed",failure:"destination_unapproved"};
  else if(!input.configured)result={state:"failed",failure:"provider_config",retryable:true};
  else if(!await input.start())result={state:"suppressed",failure:"scope_changed"};
  else {
    try{result=await input.send();}
    catch{result={state:"uncertain",failure:"confirmation_lost"};}
  }
  await input.finish(result);
  return result.state==="retry"?result.after??0:undefined;
}

export function classifyPushFailure(platform:"web"|"android",status:number,retryAfter?:string|null,unregistered=false):TransportResult{
  if((platform==="web"&&(status===404||status===410))||(platform==="android"&&status===404&&unregistered))
    return {state:"failed",failure:"provider_rejected",invalidInstallation:true};
  if(status===429)return {state:"retry",failure:"provider_throttled",after:providerDelay(retryAfter)};
  if(status===401||status===403)return {state:"failed",failure:"provider_config",retryable:true};
  if(status>=500)return {state:"uncertain",failure:"confirmation_lost"};
  return {state:"failed",failure:"provider_rejected"};
}

export function androidPushRequest(token:string,envelope:PushEnvelope){
  // Data-only: the application must validate the current guard before display.
  // High priority is for these user-visible messages, not background sync.
  return {message:{token,data:envelope,android:{ttl:"86400s",priority:"HIGH"}}};
}
