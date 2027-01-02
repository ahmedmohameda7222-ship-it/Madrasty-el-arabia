import {api,data,ApiError} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
import {z} from "zod";
import {lessonAttendanceHistoryQuery} from "@madrasty/contracts";
import {readLessonHistory} from "@/server/attendance/lessons";
const params=z.object({childId:z.uuid()});
type Route={params:Promise<Record<"childId",string>>};
export const GET=api(async(request,context,route:Route)=>{
 const actor=await requireActor(request,context);
 const parsed=params.safeParse(await route.params);if(!parsed.success)throw new ApiError("not_found");const {childId}=parsed.data;
 const input=lessonAttendanceHistoryQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));if(!input.success)throw new ApiError("validation");const result=await readLessonHistory(actor,childId,input.data);return data(result.page,200,result.nextCursor?{nextCursor:result.nextCursor}:undefined);
});
