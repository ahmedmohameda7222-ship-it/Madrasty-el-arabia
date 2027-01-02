import {examScheduleOptionsQuery} from "@madrasty/contracts";
import {listExamScheduleOptions} from "@/server/academics/exams";
import {academicQuery} from "@/server/academics/route-params";
import {api,data} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
export const GET=api(async(request,context)=>data(await listExamScheduleOptions(await requireActor(request,context),academicQuery(request,examScheduleOptionsQuery))));
