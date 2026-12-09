import {z} from "zod";
import {pageQuerySchema} from "../http";
import {billingMonth} from "./invoices";
export const financeFamilyKey=z.union([z.uuid(),z.literal("unassigned")]);
export const financeFamilyQuery=pageQuerySchema.extend({period:billingMonth.optional(),q:z.string().trim().max(100).optional(),cursor:financeFamilyKey.optional()});
export const financeFamilyTotals=z.object({
 currency:z.string().regex(/^[A-Z]{3}$/),issuedMinor:z.int().nonnegative(),allocatedMinor:z.int().nonnegative(),
 balanceMinor:z.int().nonnegative(),openCount:z.int().nonnegative(),
});
export const financeFamilySummary=z.object({id:financeFamilyKey,displayName:z.string().nullable(),childCount:z.int().nonnegative(),period:billingMonth,totals:financeFamilyTotals.array()});
export const financeFamilyChild=z.object({
 id:z.uuid(),studentNumber:z.string(),studentName:z.string(),state:z.enum(["active","inactive"]),
 enrolled:z.boolean(),stopped:z.boolean(),payerId:z.uuid().nullable(),
 approvedGuardians:z.object({id:z.uuid(),displayName:z.string(),activeAccount:z.boolean()}).array(),
});
export const financeFamilyDetail=financeFamilySummary.extend({children:financeFamilyChild.array(),nextChildCursor:z.uuid().nullable()});
export const financeFamilyDetailQuery=z.object({period:billingMonth.optional(),childCursor:z.uuid().optional()});
