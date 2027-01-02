import type {AccountPartition} from "@/ui/AccountScope";

// One transient explicit mic gesture only. Never persist it in a URL or storage,
// and never consume across account, session, role, thread or delayed navigation.
let pending:{scope:string;thread:string;expires:number}|undefined;
const identity=(actor:AccountPartition)=>JSON.stringify([actor.accountId,actor.sessionId,actor.persona]);
export function rememberVoiceIntent(actor:AccountPartition,thread:string){
  pending={scope:identity(actor),thread,expires:Date.now()+5000};
}
export function takeVoiceIntent(actor:AccountPartition,thread:string){
  const intent=pending;pending=undefined;
  return !!intent&&intent.expires>=Date.now()&&intent.scope===identity(actor)&&intent.thread===thread;
}
