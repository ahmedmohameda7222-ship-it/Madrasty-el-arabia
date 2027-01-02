import {z} from "zod";

/** Shared byte protocol only. Entity-specific upload/read authority belongs to
 * each server route; a UUID or this metadata never grants document access. */
export const privateDocumentLimit=10*1024*1024;
export const privateDocumentChunkSize=512*1024;
export const privateDocumentMime=z.enum(["application/pdf","image/jpeg","image/png"]);
export const documentNamespace=z.enum(["attendance","homework","publication","lesson-attendance"]);
export type DocumentNamespace=z.infer<typeof documentNamespace>;
export type PrivateDocumentMime=z.infer<typeof privateDocumentMime>;
export const privateDocumentInput=z.object({mime:privateDocumentMime,bytes:z.int().min(1).max(privateDocumentLimit)});
export const privateDocumentMetadata=privateDocumentInput.extend({id:z.uuid()});
export const privateDocumentGrant=z.object({
  uploadId:z.uuid(),url:z.url(),expiresAt:z.iso.datetime(),maxBytes:z.literal(privateDocumentLimit),
});
export const privateDocumentState=z.discriminatedUnion("state",[
  z.object({state:z.literal("ready"),document:privateDocumentMetadata}),
  z.object({state:z.enum(["staged","processing","failed","cancelled"])}),
]);
export const privateDocumentChunk=privateDocumentMetadata.extend({
  offset:z.int().min(0).max(privateDocumentLimit-1),
  data:z.string().min(4).max(Math.ceil(privateDocumentChunkSize/3)*4)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/).refine(value=>value.length%4===0),
}).refine(value=>value.offset<value.bytes&&value.offset%privateDocumentChunkSize===0);
export type PrivateDocumentInput=z.infer<typeof privateDocumentInput>;
export type PrivateDocumentMetadata=z.infer<typeof privateDocumentMetadata>;
export type PrivateDocumentGrant=z.infer<typeof privateDocumentGrant>;
export type PrivateDocumentState=z.infer<typeof privateDocumentState>;
export type PrivateDocumentChunk=z.infer<typeof privateDocumentChunk>;
export const privateDocumentExtension={ "application/pdf":"pdf", "image/jpeg":"jpeg", "image/png":"png" } as const;
