import {financeFamilyKey,financeFamilyDetailQuery} from "@madrasty/contracts";
import {academicQuery} from "@/server/academics/route-params";
import {api,data,ApiError} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
import {readFinanceFamily} from "@/server/finance/families";
export const GET=api(async(request,context,route:{params:Promise<{id:string}>})=>{
 const actor=await requireActor(request,context);
 const key=financeFamilyKey.safeParse((await route.params).id);
 if(!key.success)throw new ApiError("not_found");
 return data(await readFinanceFamily(actor,key.data,academicQuery(request,financeFamilyDetailQuery)));
});
