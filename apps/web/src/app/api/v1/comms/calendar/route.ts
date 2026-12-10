import {communicationCalendarQuery,calendarWorkspaceQuery} from "@madrasty/contracts";
import {academicQuery} from "@/server/academics/route-params";
import {communicationCalendar,readCalendarWorkspace} from "@/server/comms/schoolPublishing";
import {api,data} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
export const GET=api(async(request,context)=>{
  const actor=await requireActor(request,context);
  if(new URL(request.url).searchParams.get("projection")==="workspace")
    return data(await readCalendarWorkspace(actor,academicQuery(request,calendarWorkspaceQuery)));
  return data(await communicationCalendar(actor,academicQuery(request,communicationCalendarQuery)));
});
