import {examChangePublished} from "@madrasty/contracts";
import {savePublishedExam} from "@/server/academics/exams";
import {academicId,type AcademicIdRoute} from "@/server/academics/route-params";
import {readDecimalJson} from "@/server/academics/decimal-json";
import {api,data} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
export const PATCH=api(async(request,context,route:AcademicIdRoute)=>{
 const actor=await requireActor(request,context),id=await academicId(route),input=await readDecimalJson(request,examChangePublished,["maxScore"]);
 return data((await savePublishedExam(actor,request.headers.get("idempotency-key"),input,id)).data);
});
