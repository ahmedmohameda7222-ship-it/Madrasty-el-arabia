import {api,ApiError,data,readJson} from "@/server/http";
import {requireActor} from "@/server/identity/actor";
import {issueScopedDocument,scopedIssue,scopedNamespace} from "@/server/documents/scoped";
export const POST=api(async(request,context,route:{params:Promise<{namespace:string}>})=>{const actor=await requireActor(request,context),ns=scopedNamespace.safeParse((await route.params).namespace);if(!ns.success)throw new ApiError("not_found");return data(await issueScopedDocument(actor,ns.data,request.headers.get("idempotency-key"),await readJson(request,scopedIssue)),201);});
