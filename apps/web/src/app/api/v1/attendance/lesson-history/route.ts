import {teacherLessonAttendanceHistoryQuery} from "@madrasty/contracts";
import {ApiError,api,data} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
import {readTeacherLessonHistory} from "@/server/attendance/lessons";
export const GET=api(async(request,context)=>{
 const actor=await requireActor(request,context),input=teacherLessonAttendanceHistoryQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
 if(!input.success)throw new ApiError("validation");
 const result=await readTeacherLessonHistory(actor,input.data);return data(result.page,200,result.nextCursor?{nextCursor:result.nextCursor}:undefined);
});
