import {pageQuerySchema} from "@madrasty/contracts";
import {z} from "zod";
import {ApiError,api,data} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
import {listAdminCandidates} from "@/server/access/admin-membership";
const querySchema=pageQuerySchema.extend({q:z.string().trim().max(120).optional(),cursor:z.uuid().optional()});
export const GET=api(async(request,context)=>{
 const actor=await requireActor(request,context);
 const parsed=querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
 if(!parsed.success)throw new ApiError("validation");
 const {rows,nextCursor}=await listAdminCandidates(actor,parsed.data.q??null,parsed.data.limit,parsed.data.cursor??null);
 return data(rows,200,nextCursor?{nextCursor}:undefined);
});
