import {cleanupScopedDocuments} from "@/server/documents/scoped";
import {cleanupPublicationDocuments} from "@/server/comms/publicationDocuments";
import {cleanupChatMedia} from "@/server/comms/media";
import {requireSchoolWorker} from "@/server/comms/worker-auth";
import {api,data} from "@/server/http";

export const POST=api(async(request)=>{
  requireSchoolWorker(request);
  const chat=await cleanupChatMedia();
  const [documents,publications]=await Promise.all([cleanupScopedDocuments(),cleanupPublicationDocuments()]);
  return data({...chat,documents,publications});
});
