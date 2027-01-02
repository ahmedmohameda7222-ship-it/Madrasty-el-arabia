import {z} from "zod";
import {localeSchema,pageQuerySchema} from "../http";
import {privateDocumentMetadata} from "../privateDocuments";
export const communicationFeedKind=z.enum(["announcement","news"]);
export const communicationFeedQuery=pageQuerySchema.extend({locale:localeSchema.default("ar"),filter:z.enum(["all","announcement","news"]).default("all"),childId:z.uuid().optional()});
export const communicationFeedEntry=z.object({id:z.uuid(),kind:communicationFeedKind,title:z.string(),body:z.string(),publishedAt:z.iso.datetime(),canManage:z.boolean(),document:privateDocumentMetadata.nullable().optional()});
