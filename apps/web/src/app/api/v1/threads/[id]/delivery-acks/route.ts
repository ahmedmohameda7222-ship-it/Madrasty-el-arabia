import {deliveryAckInput} from "@madrasty/contracts";
import {academicId,type AcademicIdRoute} from "@/server/academics/route-params";
import {acknowledgeMessageDelivery} from "@/server/comms/messages";
import {api,data,readJson} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
export const POST=api(async(request,context,route:AcademicIdRoute)=>{
 const actor=await requireActor(request,context),id=await academicId(route),input=await readJson(request,deliveryAckInput);
 return data(await acknowledgeMessageDelivery(actor,id,input));
});
