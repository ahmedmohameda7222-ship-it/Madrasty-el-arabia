import {adminMembershipInput} from "@madrasty/contracts";
import {z} from "zod";
import {ApiError,api,data,readJson} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
import {requireFreshFactor} from "@/server/identity/assurance";
import {requestCredential} from "@/server/identity/session";
import {changeAdminMembership} from "@/server/access/admin-membership";
export const PATCH=api(async(request,context,route:{params:Promise<{id:string}>})=>{
 const actor=await requireActor(request,context);
 const id=z.uuid().safeParse((await route.params).id);
 if(!id.success)throw new ApiError("not_found");
 await requireFreshFactor(requestCredential(request).token);
 return data(await changeAdminMembership(actor,id.data,request.headers.get("idempotency-key"),await readJson(request,adminMembershipInput,2048)));
});
