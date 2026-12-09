import "server-only";
import {automaticBillingSettings,type automaticBillingInput} from "@madrasty/contracts";
import type {z} from "zod";
import {withActor,type ActorContext} from "@/server/db/scoped";
import {requireCapability} from "@/server/access/policies";
import {commitCommand,hashCommand} from "@/server/db/commands";
import {appendAudit} from "@/server/db/outbox";
import {ApiError} from "@/server/http";
export function readAutomaticBilling(actor:ActorContext){
  return withActor(actor,async tx=>{
    await requireCapability(tx,actor,"finance.issue");
    const [row]=await tx`select enabled,to_char(start_month,'YYYY-MM') as "startMonth",to_char(school_month,'YYYY-MM') as "schoolMonth",revision,missing_payers::float8 as "missingPayers",issue_day as "issueDay",left(issue_time::text,5) as "issueTime",timezone,due_day as "dueDay",
      to_char(next_issue_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') as "nextIssueAt",
      to_char(current_issue_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') as "currentIssueAt"
      from app.automatic_billing_schedule_settings()`;
    if(!row)throw new ApiError("unavailable");
    const payerIssues=await tx`select student_id as "studentId",student_name as "studentName",student_number as "studentNumber",reason from app.finance_payer_delivery_health()`;
    return automaticBillingSettings.parse({...row,payerIssues});
  });
}
export async function saveAutomaticBilling(actor:ActorContext,key:string|null,input:z.infer<typeof automaticBillingInput>){
  await commitCommand(actor,"finance.automatic_billing",key,hashCommand(input),{
    authorize:tx=>requireCapability(tx,actor,"finance.issue"),
    mutate:async tx=>{
      const [row]=await tx<{revision:number|null}[]>`select app.set_automatic_billing(${input.enabled},${input.startMonth+"-01"}::date,${input.revision},${input.issueDay??null}::integer,${input.issueTime??null}::time) as revision`;
      if(row.revision===null)throw new ApiError("stale_revision");
      await appendAudit(tx,{action:"finance.automatic_billing_changed",aggregateId:actor.accountId,metadata:{enabled:input.enabled,startMonth:input.startMonth,issueDay:input.issueDay??null,issueTime:input.issueTime??null,revision:row.revision}});
      return {revision:row.revision};
    },
  });
  return readAutomaticBilling(actor);
}
