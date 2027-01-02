import {directNewsPublishInput} from "@madrasty/contracts";
import {publishSchoolNews} from "@/server/comms/schoolPublishing";
import {api,data,readJson} from "@/server/http";
import {requireActor} from "@/server/identity/actor";

export const POST=api(async(request,context)=>{
  const actor=await requireActor(request,context);
  const input=await readJson(request,directNewsPublishInput);
  return data(await publishSchoolNews(actor,request.headers.get("idempotency-key"),input),input.target?200:201);
});
