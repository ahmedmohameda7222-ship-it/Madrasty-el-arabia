import {api,data,ApiError,readJson} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
import {z} from "zod";
import {attendanceApproveInput} from "@madrasty/contracts";
import {approveLesson} from "@/server/attendance/lessons";
const params=z.object({sheetId:z.uuid()});
type Route={params:Promise<Record<"sheetId",string>>};
export const POST=api(async(request,context,route:Route)=>{
 const actor=await requireActor(request,context);
 const parsed=params.safeParse(await route.params);if(!parsed.success)throw new ApiError("not_found");const {sheetId}=parsed.data;
 const input=await readJson(request,attendanceApproveInput);return data((await approveLesson(actor,sheetId,request.headers.get("idempotency-key"),input)).data);
});
