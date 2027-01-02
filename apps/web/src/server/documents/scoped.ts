import "server-only";
import {z} from "zod";
import {idempotencyKeySchema,privateDocumentInput,privateDocumentGrant,privateDocumentMetadata,privateDocumentState,privateDocumentChunkSize,schoolDateSchema,type PrivateDocumentMime} from "@madrasty/contracts";
import {withActor,withRuntime,type ActorContext} from "@/server/db/scoped";
import {ApiError} from "@/server/http";
import {readAndValidateDocument,signDocumentUpload,saveReadyDocument,readDocumentChunk,removeDocument} from "./storage";
export const scopedNamespace=z.enum(["attendance","homework","lesson-attendance"]);
type Namespace=z.infer<typeof scopedNamespace>;
export const scopedIssue=privateDocumentInput.extend({scopeId:z.uuid(),schoolDate:schoolDateSchema}).strict();
export const scopedAction=z.object({action:z.enum(["finalize","cancel"])}).strict();
export const scopedRead=z.object({entity:z.uuid(),child:z.uuid().optional(),offset:z.coerce.number().int().min(0).max(10*1024*1024-1).refine(n=>n%privateDocumentChunkSize===0)}).strict();
export async function issueScopedDocument(actor:ActorContext,ns:Namespace,key:string|null,input:z.infer<typeof scopedIssue>){
 const idem=idempotencyKeySchema.safeParse(key);if(!idem.success)throw new ApiError("invalid_idempotency_key");
 const item=await withActor(actor,async tx=>{const [row]=await tx<{uploadId:string;expiresAt:string}[]>`select upload_id as "uploadId",to_char(expires_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "expiresAt" from app.scoped_document_issue(${ns},${input.scopeId},${input.schoolDate}::date,${idem.data},${input.mime},${input.bytes})`;if(!row)throw new ApiError("not_found");return row;});
 return privateDocumentGrant.parse({...item,url:await signDocumentUpload(ns,item.uploadId,input.mime),maxBytes:10*1024*1024});
}
export async function updateScopedDocument(actor:ActorContext,ns:Namespace,upload:string,action:"finalize"|"cancel"){
 if(action==="cancel"){await withActor(actor,async tx=>{await tx`select app.scoped_document_cancel(${ns},${upload})`;});return privateDocumentState.parse({state:"cancelled"});}
 const claim=await withActor(actor,async tx=>{const [row]=await tx<{outcome:string;mime:PrivateDocumentMime;declared_bytes:number;bytes:number|null;lease:string|null}[]>`select * from app.scoped_document_claim(${ns},${upload})`;if(!row)throw new ApiError("not_found");return row;});
 const state=(value:string,bytes:number|null=null)=>privateDocumentState.parse(value==="ready"?{state:value,document:{id:upload,mime:claim.mime,bytes}}:{state:value});
 if(!claim.lease)return state(claim.outcome,claim.bytes);
 const finish=async(value:"ready"|"staged"|"failed",bytes:number|null=null)=>{await withActor(actor,async tx=>{await tx`select app.scoped_document_finish(${ns},${upload},${claim.lease},${value},${bytes})`;});return state(value,bytes);};
 let cleaned:Buffer|null;
 try{cleaned=await readAndValidateDocument(ns,upload,claim.mime,claim.declared_bytes);if(!cleaned)return finish("staged");await saveReadyDocument(ns,upload,claim.mime,cleaned);}
 catch(error){if(error instanceof ApiError&&error.code==="validation")return finish("failed");await finish("staged").catch(()=>undefined);throw error instanceof ApiError?error:new ApiError("unavailable");}
 return finish("ready",cleaned.length);
}
export async function scopedDocumentChunk(actor:ActorContext,ns:Namespace,upload:string,query:z.infer<typeof scopedRead>){
 const visible=()=>withActor(actor,async tx=>{const [row]=await tx`select * from app.scoped_document_visible(${ns},${query.entity},${query.child??null}::uuid,${upload})`;if(!row)throw new ApiError("not_found");return privateDocumentMetadata.parse(row);});
 const item=await visible();const chunk=await readDocumentChunk(ns,upload,item.mime,item.bytes,query.offset);const current=await visible();if(item.id!==current.id||item.bytes!==current.bytes||item.mime!==current.mime)throw new ApiError("not_found");return chunk;
}
export async function cleanupScopedDocuments(){
 const rows=await withRuntime(tx=>tx<{id:string;namespace:Namespace;mime:PrivateDocumentMime;lease:string;delete_raw:boolean;delete_ready:boolean}[]>`select * from app.claim_scoped_document_cleanup(20)`);let cleaned=0;
 for(let i=0;i<rows.length;i+=4){const results=await Promise.allSettled(rows.slice(i,i+4).map(async row=>{const [raw,ready]=await Promise.all([row.delete_raw?removeDocument(row.namespace,row.id,row.mime,true).catch(()=>false):false,row.delete_ready?removeDocument(row.namespace,row.id,row.mime,false).catch(()=>false):false]);await withRuntime(async tx=>{await tx`select app.finish_scoped_document_cleanup(${row.id},${row.lease},${raw},${ready})`;});return (!row.delete_raw||raw)&&(!row.delete_ready||ready);}));cleaned+=results.filter(row=>row.status==="fulfilled"&&row.value).length;}
 return {claimed:rows.length,cleaned};
}
