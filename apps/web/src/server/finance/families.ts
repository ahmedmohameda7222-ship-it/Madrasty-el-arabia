import "server-only";
import {financeFamilySummary,financeFamilyDetail,financeFamilyChild,type financeFamilyQuery,type financeFamilyDetailQuery} from "@madrasty/contracts";
import {withActor,type ActorContext,type Transaction} from "@/server/db/scoped";
import {ApiError} from "@/server/http";
import type {z} from "zod";

async function context(tx:Transaction,actor:ActorContext,period?:string){
 if(actor.persona!=="admin")throw new ApiError("forbidden");
 const [row]=await tx<{allowed:boolean;period:string}[]> `select app.finance_family_access() as allowed,to_char(app.billing_school_month(),'YYYY-MM') as period`;
 if(!row?.allowed)throw new ApiError("forbidden");
 if(!period&&!row.period)throw new ApiError("unavailable");
 return period??row.period;
}
export function listFinanceFamilies(actor:ActorContext,input:z.infer<typeof financeFamilyQuery>){
 return withActor(actor,async tx=>{
  const period=await context(tx,actor,input.period);
  const items=financeFamilySummary.array().parse(await tx`select family_key as id,display_name as "displayName",
   child_count::float8 as "childCount",${period}::text as period,totals
   from app.finance_family_page(${period+"-01"}::date,${input.q||null},${input.cursor??null},${input.limit+1},null)`);
  return {items:items.slice(0,input.limit),nextCursor:items.length>input.limit?items[input.limit-1].id:undefined};
 });
}
export function readFinanceFamily(actor:ActorContext,id:string,input:z.infer<typeof financeFamilyDetailQuery>){
 return withActor(actor,async tx=>{
  const period=await context(tx,actor,input.period);
  const [family]=await tx`select family_key as id,display_name as "displayName",child_count::float8 as "childCount",
   ${period}::text as period,totals from app.finance_family_page(${period+"-01"}::date,null,null,1,${id})`;
  if(!family)throw new ApiError("not_found");
  const children=financeFamilyChild.array().parse(await tx`select id,student_number as "studentNumber",student_name as "studentName",
   state,enrolled,stopped,payer_id as "payerId",approved_guardians as "approvedGuardians"
   from app.finance_family_children(${id},${period+"-01"}::date,${input.childCursor??null}::uuid,51)`);
  return financeFamilyDetail.parse({...family,children:children.slice(0,50),nextChildCursor:children.length>50?children[49].id:null});
 });
}
