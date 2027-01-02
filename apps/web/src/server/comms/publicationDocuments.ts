import "server-only";
import { z } from "zod";
import { idempotencyKeySchema,privateDocumentInput,privateDocumentGrant,privateDocumentMetadata,privateDocumentState,privateDocumentChunkSize,revisionSchema } from "@madrasty/contracts";
import { withActor,withRuntime,type ActorContext } from "@/server/db/scoped";
import { ApiError } from "@/server/http";
import { readAndValidateDocument,signDocumentUpload,saveReadyDocument,readDocumentChunk,removeDocument } from "@/server/documents/storage";
import { readSchoolPublishing } from "./schoolPublishing";

type Kind="news"|"event";
type Mime=z.infer<typeof privateDocumentMetadata>["mime"];
const ns="publication";
export const publicationDocumentIssue=privateDocumentInput.extend({revision:revisionSchema});
export const publicationDocumentAction=z.object({action:z.enum(["finalize","cancel","remove"]),revision:revisionSchema}).strict();
export const publicationDocumentOffset=z.coerce.number().int().min(0).max(10*1024*1024).refine(value=>value%privateDocumentChunkSize===0);
const format="YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"";
export async function issuePublicationDocument(actor:ActorContext,kind:Kind,target:string,key:string|null,input:z.infer<typeof publicationDocumentIssue>){
  if(actor.persona!=="admin")throw new ApiError("forbidden");
  const idem=idempotencyKeySchema.safeParse(key);
  if(!idem.success)throw new ApiError("invalid_idempotency_key");
  const entry=await withActor(actor,async tx=>{
    const [row]=await tx<{uploadId:string;expiresAt:string}[]>`select upload_id as "uploadId",to_char(expires_at at time zone 'UTC',${format}) as "expiresAt"
      from app.publication_document_issue(${kind},${target},${input.revision},${idem.data},${input.mime},${input.bytes})`;
    if(!row)throw new ApiError("not_found");return row;
  });
  return privateDocumentGrant.parse({...entry,url:await signDocumentUpload(ns,entry.uploadId,input.mime),maxBytes:10*1024*1024});
}
export async function updatePublicationDocument(actor:ActorContext,kind:Kind,target:string,upload:string,input:z.infer<typeof publicationDocumentAction>){
  if(actor.persona!=="admin")throw new ApiError("forbidden");
  if(input.action!=="finalize"){
    await withActor(actor,async tx=>{await tx`select app.publication_document_cancel(${kind},${target},${upload},${input.revision},${input.action==="remove"})`;});
    return {transfer:privateDocumentState.parse({state:"cancelled"}),publication:await readSchoolPublishing(actor,kind,target)};
  }
  const claim=await withActor(actor,async tx=>{
    const [row]=await tx<{outcome:string;mime:Mime;declared_bytes:number;lease:string|null}[]>`select * from app.publication_document_claim(${kind},${target},${upload},${input.revision})`;
    if(!row)throw new ApiError("not_found");return row;
  });
  const result=async(state:string)=>{
    const publication=await readSchoolPublishing(actor,kind,target);
    const transfer=privateDocumentState.parse(state==="ready"?{state,document:publication.document}:{state});
    return {transfer,publication};
  };
  if(!claim.lease)return result(claim.outcome);
  const finish=async(state:"staged"|"failed"|"ready",bytes:number|null=null)=>withActor(actor,async tx=>{
    await tx`select app.publication_document_finish(${kind},${target},${upload},${claim.lease},${input.revision},${state},${bytes})`;
  });
  let cleaned:Buffer|null;
  try{
    cleaned=await readAndValidateDocument(ns,upload,claim.mime,claim.declared_bytes);
    if(!cleaned){await finish("staged");return result("staged");}
    await saveReadyDocument(ns,upload,claim.mime,cleaned);
  }catch(error){
    if(error instanceof ApiError&&error.code==="validation"){await finish("failed");return result("failed");}
    await finish("staged").catch(()=>undefined);
    throw error instanceof ApiError?error:new ApiError("unavailable");
  }
  await finish("ready",cleaned.length);
  return result("ready");
}
export async function publicationDocumentChunk(actor:ActorContext,kind:Kind,target:string,upload:string,offset:number){
  const document=await withActor(actor,async tx=>{
    const [row]=await tx`select id,mime,bytes from app.publication_document_visible(${kind},${target},${upload})`;
    if(!row)throw new ApiError("not_found");return privateDocumentMetadata.parse(row);
  });
  if(offset>=document.bytes)throw new ApiError("validation");
  const chunk=await readDocumentChunk(ns,upload,document.mime,document.bytes,offset);
  // Recheck the exact grant after provider I/O so a withdrawn or revoked
  // publication cannot continue delivering bytes under a previously read grant.
  await withActor(actor,async tx=>{
    const [current]=await tx`select id,mime,bytes from app.publication_document_visible(${kind},${target},${upload})`;
    if(!current||current.id!==document.id||current.mime!==document.mime||current.bytes!==document.bytes)throw new ApiError("not_found");
  });
  return chunk;
}
export async function cleanupPublicationDocuments(){
  const rows=await withRuntime(tx=>tx<{id:string;mime:Mime;lease:string;delete_raw:boolean;delete_ready:boolean}[]>`select * from app.claim_publication_document_cleanup(20)`);
  let cleaned=0;
  for(let i=0;i<rows.length;i+=4){
    const results=await Promise.allSettled(rows.slice(i,i+4).map(async row=>{
      const [raw,ready]=await Promise.all([row.delete_raw?removeDocument(ns,row.id,row.mime,true).catch(()=>false):false,row.delete_ready?removeDocument(ns,row.id,row.mime,false).catch(()=>false):false]);
      await withRuntime(async tx=>{await tx`select app.finish_publication_document_cleanup(${row.id},${row.lease},${raw},${ready})`;});
      return (!row.delete_raw||raw)&&(!row.delete_ready||ready);
    }));
    cleaned+=results.filter(row=>row.status==="fulfilled"&&row.value).length;
  }
  return {claimed:rows.length,cleaned};
}
