import {api,data,ApiError,readJson} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
import {z} from "zod";
import {withdrawExcuseInput} from "@madrasty/contracts";
import {withdrawLessonExcuse} from "@/server/attendance/lessons";
const params=z.object({childId:z.uuid(),id:z.uuid()});
type Route={params:Promise<Record<"childId"|"id",string>>};
export const POST=api(async(request,context,route:Route)=>{
 const actor=await requireActor(request,context);
 const parsed=params.safeParse(await route.params);if(!parsed.success)throw new ApiError("not_found");const {childId,id}=parsed.data;
 const input=await readJson(request,withdrawExcuseInput);return data((await withdrawLessonExcuse(actor,childId,id,request.headers.get("idempotency-key"),input.revision)).data);
});
