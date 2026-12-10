import "server-only";
import {adminCandidate,adminMembershipResult,type AdminMembershipInput} from "@madrasty/contracts";
import {withActor,type ActorContext,type Transaction} from "@/server/db/scoped";
import {commitCommand,hashCommand} from "@/server/db/commands";
import {appendAudit,appendEvent} from "@/server/db/outbox";
import {ApiError} from "@/server/http";

async function requireRoot(tx:Transaction){
 const [row]=await tx<{allowed:boolean}[]>`select app.is_hauptadmin() as allowed`;
 if(!row?.allowed)throw new ApiError("forbidden");
}
export function listAdminCandidates(actor:ActorContext,q:string|null,limit:number,cursor:string|null){
 return withActor(actor,async tx=>{
  await requireRoot(tx);
  const rows=adminCandidate.array().parse(await tx`
   select account_id as "accountId",display_name as "displayName",email,to_jsonb(personas) as personas,verified_mfa as "verifiedMfa",revision
   from app.admin_candidates(${q},${limit+1},${cursor}::uuid)`);
  return {rows:rows.slice(0,limit),nextCursor:rows.length>limit?rows[limit-1].accountId:undefined};
 });
}
export async function changeAdminMembership(actor:ActorContext,id:string,key:string|null,input:AdminMembershipInput){
 const result=await commitCommand(actor,"identity.admin_membership",key,hashCommand({id,...input}),{
  authorize:async tx=>{await requireRoot(tx);if(id===actor.accountId)throw new ApiError("forbidden");},
  mutate:async tx=>{
   const [row]=await tx<{revision:number|null}[]>`select app.change_admin_membership(${id}::uuid,${input.enabled},${input.revision}) as revision`;
   if(row.revision===null)throw new ApiError("not_found");
   if(row.revision===-1)throw new ApiError("stale_revision");
   if(row.revision<0)throw new ApiError("validation");
   if(row.revision!==input.revision){
    await appendAudit(tx,{action:"access.grants_updated",aggregateId:id,metadata:{revision:row.revision,adminEnabled:input.enabled}});
    await appendEvent(tx,{type:"access.grants_updated",actorId:actor.accountId,aggregateId:id,payload:{revision:row.revision}});
   }
   const [state]=await tx<{detail:unknown}[]>`select app.admin_membership_result(${id}::uuid) as detail`;
   return adminMembershipResult.parse(state.detail);
  },
 });
 return adminMembershipResult.parse(result.data);
}
