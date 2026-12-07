import {examRoomQuery} from "@madrasty/contracts";
import {listExamRooms} from "@/server/academics/exams";
import {academicQuery} from "@/server/academics/route-params";
import {api,data} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
export const GET=api(async(request,context)=>data(await listExamRooms(await requireActor(request,context),academicQuery(request,examRoomQuery))));
