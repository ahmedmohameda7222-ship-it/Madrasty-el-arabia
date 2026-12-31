import "server-only";
import {homeworkSubmissionInput,homeworkSubmissionReceipt} from "@madrasty/contracts";
import {z} from "zod";
import {commitCommand,hashCommand} from "@/server/db/commands";
import {appendAudit} from "@/server/db/outbox";
import {type ActorContext} from "@/server/db/scoped";
import {ApiError} from "@/server/http";
import {academicReadScope} from "./curriculum";

export function recordHomeworkSubmission(actor:ActorContext,id:string,pupil:string,key:string|null,input:z.infer<typeof homeworkSubmissionInput>){
  if(actor.persona!=="teacher")throw new ApiError("forbidden");
  return commitCommand(actor,"academics.homework.submission",key,hashCommand({id,pupil,...input}),{
    authorize:async tx=>{
      await academicReadScope(tx,actor);
      const [row]=await tx`select 1 from app.homework_grade_rows(${id}) where student_id=${pupil} and can_edit`;
      if(!row)throw new ApiError("not_found");
    },
    mutate:async tx=>{
      const [result]=await tx`select app.write_homework_submission(${id},${pupil},${input.state},${input.revision}) as receipt`;
      if(!result?.receipt)throw new ApiError("stale_revision");
      const receipt=homeworkSubmissionReceipt.parse(result.receipt);
      if(receipt.changed)await appendAudit(tx,{action:"academics.homework_submission_recorded",aggregateId:receipt.rosterId,
        metadata:{state:receipt.state,revision:receipt.revision}});
      return receipt;
    },
  });
}
