import { evaluationPeriodRosterQuery,evaluationPeriodPublish } from "@madrasty/contracts";
import { evaluationPeriodRoster,publishPeriodEvaluation } from "@/server/academics/evaluations";
import { academicQuery } from "@/server/academics/route-params";
import { api,data,readJson } from "@/server/http";
import { requireActor } from "@/server/identity/actor";
export const GET=api(async(request,context)=>{
  const page=await evaluationPeriodRoster(await requireActor(request,context),academicQuery(request,evaluationPeriodRosterQuery));
  return data(page.items,200,{nextCursor:page.nextCursor});
});
export const POST=api(async(request,context)=>{
  const actor=await requireActor(request,context),input=await readJson(request,evaluationPeriodPublish,80*1024);
  return data((await publishPeriodEvaluation(actor,request.headers.get("idempotency-key"),input)).data,201);
});
