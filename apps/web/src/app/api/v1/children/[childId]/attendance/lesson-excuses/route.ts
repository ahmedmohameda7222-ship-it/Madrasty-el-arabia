import {api,data,ApiError,readJson} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
import {z} from "zod";
import {lessonAttendanceDate,lessonExcuseInput} from "@madrasty/contracts";
import {readLessonExcuses,submitLessonExcuse} from "@/server/attendance/lessons";
const params=z.object({childId:z.uuid()});
type Route={params:Promise<Record<"childId",string>>};
export const GET=api(async(request,context,route:Route)=>{
 const actor=await requireActor(request,context);
 const parsed=params.safeParse(await route.params);if(!parsed.success)throw new ApiError("not_found");const {childId}=parsed.data;
 const input=lessonAttendanceDate.safeParse(Object.fromEntries(new URL(request.url).searchParams));if(!input.success)throw new ApiError("validation");return data(await readLessonExcuses(actor,childId,input.data.date));
});
export const POST=api(async(request,context,route:Route)=>{
 const actor=await requireActor(request,context);
 const parsed=params.safeParse(await route.params);if(!parsed.success)throw new ApiError("not_found");const {childId}=parsed.data;
 const input=await readJson(request,lessonExcuseInput);return data((await submitLessonExcuse(actor,childId,request.headers.get("idempotency-key"),input)).data,201);
});
