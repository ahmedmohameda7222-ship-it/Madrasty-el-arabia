import {api,data,ApiError} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
import {z} from "zod";
import {readPrivateLessonRow} from "@/server/attendance/lessons";
const params=z.object({rowId:z.uuid()});
type Route={params:Promise<Record<"rowId",string>>};
export const GET=api(async(request,context,route:Route)=>{
 const actor=await requireActor(request,context);
 const parsed=params.safeParse(await route.params);if(!parsed.success)throw new ApiError("not_found");const {rowId}=parsed.data;
 return data(await readPrivateLessonRow(actor,rowId,new URL(request.url).searchParams.get("detail")==="private"));
});
