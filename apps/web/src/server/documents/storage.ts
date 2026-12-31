import "server-only";
import {createClient} from "@supabase/supabase-js";
import {z} from "zod";
import {documentNamespace,privateDocumentMime,privateDocumentExtension,privateDocumentLimit,privateDocumentChunkSize,
  privateDocumentChunk,type DocumentNamespace,type PrivateDocumentMime,type PrivateDocumentChunk} from "@madrasty/contracts";
import {ApiError} from "@/server/http";
import {validatePrivateDocument} from "./validation";

function configuration(){
  const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_MEDIA_ADMIN_KEY;
  if(!url||!key)throw new ApiError("unavailable");
  const parsed=new URL(url);
  if(parsed.protocol!=="https:"||parsed.username||parsed.password||parsed.search||parsed.hash||parsed.pathname!=="/")
    throw new ApiError("unavailable");
  return {origin:parsed.origin,key};
}
function storage(){
  const {origin,key}=configuration();
  return createClient(origin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}).storage;
}
function target(namespace:DocumentNamespace,id:string,mime:PrivateDocumentMime,stage:boolean){
  if(!documentNamespace.safeParse(namespace).success||!z.uuid().safeParse(id).success||
    !privateDocumentMime.safeParse(mime).success)throw new ApiError("not_found");
  return {bucket:"madrasty-"+namespace+(stage?"-document-staging":"-documents"),name:id+"."+privateDocumentExtension[mime]};
}
export async function signDocumentUpload(namespace:DocumentNamespace,id:string,mime:PrivateDocumentMime){
  const {bucket,name}=target(namespace,id,mime,true),{origin}=configuration();
  const {data,error}=await storage().from(bucket).createSignedUploadUrl(name,{upsert:false});
  if(error||!data)throw new ApiError("unavailable");
  const url=new URL(data.signedUrl);
  if(url.origin!==origin||url.username||url.password||url.hash||url.pathname!==`/storage/v1/object/upload/sign/${bucket}/${name}`||
    url.searchParams.getAll("token").length!==1||!url.searchParams.get("token")||Array.from(url.searchParams.keys()).some(key=>key!=="token"))
    throw new ApiError("unavailable");
  return url.toString();
}
async function providerDocument(namespace:DocumentNamespace,id:string,mime:PrivateDocumentMime,stage:boolean,range?:string){
  const {bucket,name}=target(namespace,id,mime,stage),{origin,key}=configuration();
  try{return await fetch(`${origin}/storage/v1/object/authenticated/${bucket}/${name}`,{
    redirect:"error",cache:"no-store",signal:AbortSignal.timeout(20000),headers:{
      apikey:key,Authorization:`Bearer ${key}`,"Accept-Encoding":"identity",...(range?{Range:range}:{})},
  });}catch{throw new ApiError("unavailable");}
}
async function bounded(response:Response,expected:number){
  const size=response.headers.get("content-length");
  if(!Number.isSafeInteger(expected)||expected<1||expected>privateDocumentLimit||!response.body||
    (size!==null&&Number(size)!==expected)){
    await response.body?.cancel().catch(()=>undefined);throw new ApiError("validation");
  }
  const reader=response.body.getReader(),pieces:Uint8Array[]=[];let total=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;
      if(total>expected)throw new ApiError("validation");pieces.push(value);}
    if(total!==expected)throw new ApiError("validation");
    return Buffer.concat(pieces,total);
  }finally{await reader.cancel().catch(()=>undefined);reader.releaseLock();}
}
export async function readAndValidateDocument(namespace:DocumentNamespace,id:string,mime:PrivateDocumentMime,declaredBytes:number):Promise<Buffer|null>{
  const source=await providerDocument(namespace,id,mime,true);
  if(!source.ok){
    let missing=source.status===404||source.headers.get("x-error-code")==="NoSuchKey";
    if(source.status===400&&Number(source.headers.get("content-length"))>0&&Number(source.headers.get("content-length"))<=2048){
      const reason=await source.json().catch(()=>null) as {code?:string;error?:string;message?:string}|null;
      missing=reason?.code==="NoSuchKey"||reason?.error==="not_found"&&reason.message==="Object not found";
    }else await source.body?.cancel().catch(()=>undefined);
    if(missing)return null;
    throw new ApiError("unavailable");
  }
  const raw=await bounded(source,declaredBytes);
  try{return await validatePrivateDocument(mime,raw);}catch{throw new ApiError("validation");}
}
export async function saveReadyDocument(namespace:DocumentNamespace,id:string,mime:PrivateDocumentMime,buffer:Buffer){
  if(!buffer.length||buffer.length>privateDocumentLimit)throw new ApiError("validation");
  const {bucket,name}=target(namespace,id,mime,false);
  // Only a domain-owned finalization lease may call this. Staging objects
  // are immutable; retrying the same validated file is therefore safe.
  const {error}=await storage().from(bucket).upload(name,buffer,{contentType:mime,cacheControl:"0",upsert:true});
  if(error)throw new ApiError("unavailable");
}
export async function readDocumentChunk(namespace:DocumentNamespace,id:string,mime:PrivateDocumentMime,bytes:number,offset:number):Promise<PrivateDocumentChunk>{
  if(!Number.isSafeInteger(bytes)||bytes<1||bytes>privateDocumentLimit||!Number.isSafeInteger(offset)||offset<0||
    offset>=bytes||offset%privateDocumentChunkSize!==0)throw new ApiError("validation");
  const last=Math.min(bytes-1,offset+privateDocumentChunkSize-1),length=last-offset+1;
  const partial=offset!==0||length!==bytes;
  const response=await providerDocument(namespace,id,mime,false,partial?`bytes=${offset}-${last}`:undefined);
  let buffer:Buffer;
  try{
    if(response.status===(partial?206:200)&&(!partial||response.headers.get("content-range")===`bytes ${offset}-${last}/${bytes}`))
      buffer=await bounded(response,length);
    else if(partial&&response.status===200)buffer=(await bounded(response,bytes)).subarray(offset,last+1);
    else{await response.body?.cancel().catch(()=>undefined);throw new ApiError("unavailable");}
  }catch{throw new ApiError("unavailable");}
  return privateDocumentChunk.parse({id,mime,bytes,offset,data:buffer.toString("base64")});
}
export async function removeDocument(namespace:DocumentNamespace,id:string,mime:PrivateDocumentMime,stage:boolean){
  const {bucket,name}=target(namespace,id,mime,stage);
  const {error}=await storage().from(bucket).remove([name]);return !error;
}
