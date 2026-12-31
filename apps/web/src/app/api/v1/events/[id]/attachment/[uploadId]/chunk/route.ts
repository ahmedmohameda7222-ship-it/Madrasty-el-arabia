import { z } from "zod";
import { api,ApiError,data } from "@/server/http";
import { requireActor } from "@/server/identity/actor";
import { publicationDocumentChunk,publicationDocumentOffset } from "@/server/comms/publicationDocuments";
export const GET=api(async(request,context,route:{params:Promise<{id:string;uploadId:string}>})=>{
  const actor=await requireActor(request,context),ids=z.object({id:z.uuid(),uploadId:z.uuid()}).safeParse(await route.params);
  if(!ids.success)throw new ApiError("not_found");
  const query=new URL(request.url).searchParams;
  const offset=publicationDocumentOffset.safeParse(query.get("offset")??"0");
  if(!offset.success)throw new ApiError("validation");
  return data(await publicationDocumentChunk(actor,"event",ids.data.id,ids.data.uploadId,offset.data));
});
