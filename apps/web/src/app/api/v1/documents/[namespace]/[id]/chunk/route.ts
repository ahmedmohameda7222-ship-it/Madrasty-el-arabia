import {z} from "zod";
import {api,ApiError,data} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
import {scopedDocumentChunk,scopedRead,scopedNamespace} from "@/server/documents/scoped";
export const GET=api(async(request,context,route:{params:Promise<{namespace:string;id:string}>})=>{const actor=await requireActor(request,context),ids=z.object({namespace:scopedNamespace,id:z.uuid()}).safeParse(await route.params);if(!ids.success)throw new ApiError("not_found");const query=scopedRead.safeParse(Object.fromEntries(new URL(request.url).searchParams));if(!query.success)throw new ApiError("validation");return data(await scopedDocumentChunk(actor,ids.data.namespace,ids.data.id,query.data));});
