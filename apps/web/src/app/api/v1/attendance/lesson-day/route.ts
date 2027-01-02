import {api,data,ApiError} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
import {lessonAttendanceDate} from "@madrasty/contracts";
import {readLessonDay} from "@/server/attendance/lessons";
export const GET=api(async(request,context)=>{
 const actor=await requireActor(request,context);
 const input=lessonAttendanceDate.safeParse(Object.fromEntries(new URL(request.url).searchParams));if(!input.success)throw new ApiError("validation");return data(await readLessonDay(actor,input.data.date));
});
