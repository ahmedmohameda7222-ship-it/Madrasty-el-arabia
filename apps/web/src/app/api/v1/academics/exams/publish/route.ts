import {examCreatePublished} from "@madrasty/contracts";
import {savePublishedExam} from "@/server/academics/exams";
import {readDecimalJson} from "@/server/academics/decimal-json";
import {api,data} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
export const POST=api(async(request,context)=>{
 const actor=await requireActor(request,context),input=await readDecimalJson(request,examCreatePublished,["maxScore"]);
 return data((await savePublishedExam(actor,request.headers.get("idempotency-key"),input)).data,201);
});
