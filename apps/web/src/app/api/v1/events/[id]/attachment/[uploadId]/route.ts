import { z } from "zod";
import { api,ApiError,data,readJson } from "@/server/http";
import { requireActor } from "@/server/identity/actor";
import { updatePublicationDocument,publicationDocumentAction } from "@/server/comms/publicationDocuments";
export const PATCH=api(async(request,context,route:{params:Promise<{id:string;uploadId:string}>})=>{
  const actor=await requireActor(request,context),ids=z.object({id:z.uuid(),uploadId:z.uuid()}).safeParse(await route.params);
  if(!ids.success)throw new ApiError("not_found");
  return data(await updatePublicationDocument(actor,"event",ids.data.id,ids.data.uploadId,await readJson(request,publicationDocumentAction)));
});
