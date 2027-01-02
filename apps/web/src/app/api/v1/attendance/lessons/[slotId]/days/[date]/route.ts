import {api,data,ApiError} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
import {z} from "zod";
import {schoolDateSchema} from "@madrasty/contracts";
import {readLessonSheet} from "@/server/attendance/lessons";
const params=z.object({slotId:z.uuid(),date:schoolDateSchema});
type Route={params:Promise<Record<"slotId"|"date",string>>};
export const GET=api(async(request,context,route:Route)=>{
 const actor=await requireActor(request,context);
 const parsed=params.safeParse(await route.params);if(!parsed.success)throw new ApiError("not_found");const {slotId,date}=parsed.data;
 return data(await readLessonSheet(actor,slotId,date));
});
