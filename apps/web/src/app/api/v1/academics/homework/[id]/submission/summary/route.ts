import {gradingSubmissionCounts} from "@/server/academics/gradebook";
import {academicId,type AcademicIdRoute} from "@/server/academics/route-params";
import {api,data} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
export const GET=api(async(request,context,route:AcademicIdRoute)=>data(await gradingSubmissionCounts(await requireActor(request,context),await academicId(route))));
