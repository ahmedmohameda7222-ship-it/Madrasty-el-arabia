import {z} from "zod";
import {documentNamespace,privateDocumentChunk,privateDocumentChunkSize,privateDocumentExtension,privateDocumentGrant,
  privateDocumentLimit,privateDocumentMetadata,privateDocumentMime,type DocumentNamespace,type PrivateDocumentGrant,
  type PrivateDocumentMetadata,type PrivateDocumentChunk} from "@madrasty/contracts";
import {requestApi} from "@/api/client";

/** Domain owner supplies a newly authorized write-only grant and owns abort
 * / retry / finalize decisions. Never use a returned URL for document reads. */
export async function putPrivateDocument(namespace:DocumentNamespace,rawGrant:PrivateDocumentGrant,file:Blob,signal?:AbortSignal):Promise<boolean>{
  const grant=privateDocumentGrant.parse(rawGrant),mime=privateDocumentMime.parse(file.type);
  documentNamespace.parse(namespace);
  if(file.size<1||file.size>privateDocumentLimit||Date.parse(grant.expiresAt)<=Date.now())throw Error("invalid document grant");
  const {data}=await requestApi("/auth/config",z.object({origin:z.url()}),{signal});
  const provider=new URL(data.origin),url=new URL(grant.url);
  const expected=`/storage/v1/object/upload/sign/madrasty-${namespace}-document-staging/${grant.uploadId}.${privateDocumentExtension[mime]}`;
  if(provider.protocol!=="https:"||provider.origin!==url.origin||url.username||url.password||url.hash||url.pathname!==expected||
    url.searchParams.getAll("token").length!==1||!url.searchParams.get("token")||Array.from(url.searchParams.keys()).some(key=>key!=="token"))
    throw Error("invalid document grant");
  const response=await fetch(url,{method:"PUT",body:file,headers:{"Content-Type":mime},signal,credentials:"omit",redirect:"error",cache:"no-store"});
  await response.body?.cancel().catch(()=>undefined);return response.ok;
}

/** All chunks must be obtained through the domain's authenticated current
 * ownership route. The caller must revalidate current scope before saving. */
export async function downloadPrivateDocument(rawMetadata:PrivateDocumentMetadata,readChunk:(offset:number)=>Promise<PrivateDocumentChunk>,signal?:AbortSignal):Promise<Blob>{
  const metadata=privateDocumentMetadata.parse(rawMetadata),bytes=new Uint8Array(metadata.bytes);
  for(let offset=0;offset<metadata.bytes;offset+=privateDocumentChunkSize){
    if(signal?.aborted)throw signal.reason;
    const chunk=privateDocumentChunk.parse(await readChunk(offset));
    if(signal?.aborted)throw signal.reason;
    if(chunk.id!==metadata.id||chunk.mime!==metadata.mime||chunk.bytes!==metadata.bytes||chunk.offset!==offset)
      throw Error("document scope changed");
    const part=atob(chunk.data),expected=Math.min(privateDocumentChunkSize,metadata.bytes-offset);
    if(part.length!==expected||btoa(part)!==chunk.data)throw Error("document chunk length changed");
    for(let i=0;i<part.length;i++)bytes[offset+i]=part.charCodeAt(i);
  }
  return new Blob([bytes.buffer],{type:metadata.mime});
}
