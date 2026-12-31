import {z} from "zod";
import {api,ApiError,data,readJson} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
import {updateScopedDocument,scopedAction,scopedNamespace} from "@/server/documents/scoped";
export const PATCH=api(async(request,context,route:{params:Promise<{namespace:string;id:string}>})=>{const actor=await requireActor(request,context),ids=z.object({namespace:scopedNamespace,id:z.uuid()}).safeParse(await route.params);if(!ids.success)throw new ApiError("not_found");return data(await updateScopedDocument(actor,ids.data.namespace,ids.data.id,(await readJson(request,scopedAction)).action));});
