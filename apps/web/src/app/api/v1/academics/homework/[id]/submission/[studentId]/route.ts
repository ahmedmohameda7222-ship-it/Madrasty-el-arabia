import {homeworkSubmissionInput} from "@madrasty/contracts";
import {recordHomeworkSubmission} from "@/server/academics/submission";
import {academicPupil,type AcademicPupilRoute} from "@/server/academics/route-params";
import {api,data,readJson} from "@/server/http";
import {requireActor} from "@/server/identity/actor";

export const PATCH=api(async(request,context,route:AcademicPupilRoute)=>{
 const actor=await requireActor(request,context),{id,studentId}=await academicPupil(route);
 const input=await readJson(request,homeworkSubmissionInput);
 return data((await recordHomeworkSubmission(actor,id,studentId,request.headers.get("idempotency-key"),input)).data);
});
