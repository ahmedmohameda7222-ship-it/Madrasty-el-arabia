import { academicId,type AcademicIdRoute } from "@/server/academics/route-params";
import { api,data,readJson } from "@/server/http";
import { requireActor } from "@/server/identity/actor";
import { issuePublicationDocument,publicationDocumentIssue } from "@/server/comms/publicationDocuments";
export const POST=api(async(request,context,route:AcademicIdRoute)=>data(await issuePublicationDocument(await requireActor(request,context),"event",await academicId(route),request.headers.get("idempotency-key"),await readJson(request,publicationDocumentIssue)),201));
