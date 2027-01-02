import {api,data,ApiError,readJson} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
import {z} from "zod";
import {attendanceCorrectionInput} from "@madrasty/contracts";
import {changeLessonRow} from "@/server/attendance/lessons";
const params=z.object({rowId:z.uuid()});
type Route={params:Promise<Record<"rowId",string>>};
export const POST=api(async(request,context,route:Route)=>{
 const actor=await requireActor(request,context);
 const parsed=params.safeParse(await route.params);if(!parsed.success)throw new ApiError("not_found");const {rowId}=parsed.data;
 const input=await readJson(request,attendanceCorrectionInput);return data((await changeLessonRow(actor,rowId,request.headers.get("idempotency-key"),input,"correct")).data);
});
