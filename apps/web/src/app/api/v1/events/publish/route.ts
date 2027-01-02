import {eventPublishNow} from "@madrasty/contracts";
import {publishSchoolEventNow} from "@/server/comms/schoolPublishing";
import {api,data,readJson} from "@/server/http";
import {requireActor} from "@/server/identity/actor";

export const POST=api(async(request,context)=>{
  const actor=await requireActor(request,context);
  return data(await publishSchoolEventNow(actor,request.headers.get("idempotency-key"),await readJson(request,eventPublishNow)));
});
