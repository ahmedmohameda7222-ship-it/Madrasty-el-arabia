import "server-only";
import type { SchoolSession } from "@madrasty/contracts";
import { listInvitations } from "./invitations";
import { readGuardian } from "@/server/school/families";

/** Resolve only one exact guardian invitation under current actor authority. */
export async function resolveGuardianInvitationOwner(session:SchoolSession,id:string){
  if(session.activePersona!=="admin")return null;
  const actor={accountId:session.accountId,sessionId:session.sessionId,persona:session.activePersona,assurance:session.assurance,requestId:crypto.randomUUID()};
  const {rows}=await listInvitations(actor,{id,limit:1});
  const item=rows.length===1&&rows[0].id===id&&rows[0].kind==="guardian"?rows[0]:null;
  if(!item)return null;
  const guardian=await readGuardian(actor,item.recipientId);
  return guardian.id===item.recipientId?guardian.id:null;
}
