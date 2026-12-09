import {financeFamilyQuery} from "@madrasty/contracts";
import {academicQuery} from "@/server/academics/route-params";
import {api,data} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
import {listFinanceFamilies} from "@/server/finance/families";
export const GET=api(async(request,context)=>{
 const page=await listFinanceFamilies(await requireActor(request,context),academicQuery(request,financeFamilyQuery));
 return data(page.items,200,{nextCursor:page.nextCursor});
});
