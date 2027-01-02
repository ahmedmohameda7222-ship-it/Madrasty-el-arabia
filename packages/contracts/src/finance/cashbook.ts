import {z} from "zod";
import {billingMonth} from "./invoices";
import {pageQuerySchema,schoolDateSchema} from "../http";
export const cashMovementKind=z.enum(["income","donation","expense","bank_deposit"]);
export const cashMovementInput=z.object({date:schoolDateSchema,kind:cashMovementKind,amountMinor:z.int().min(1).max(100000000000000),description:z.string().trim().min(3).max(500)}).strict();
export const cashMovementReversalInput=z.object({movementId:z.uuid(),reason:z.string().trim().min(3).max(500)}).strict();
export const cashbookQuery=z.object({month:billingMonth.optional()});
export const cashbookEntry=z.object({id:z.uuid(),date:schoolDateSchema,kind:z.enum(["fee","void","refund",...cashMovementKind.options]),signedMinor:z.int(),description:z.string(),actorId:z.uuid(),recordedAt:z.iso.datetime(),receiptId:z.uuid().nullable(),reversalOf:z.uuid().nullable().optional(),canReverse:z.boolean().optional()});
export const recordedBankMonth=z.object({inflowMinor:z.int().nonnegative(),outflowMinor:z.int().nonnegative(),netMinor:z.int()}).strict()
  .refine(value=>value.inflowMinor-value.outflowMinor===value.netMinor,{message:"Recorded bank movements must reconcile"});
const bankAmount=z.int().min(-100000000000000).max(100000000000000);
const bankFingerprint=z.string().regex(/^[a-f0-9]{64}$/);
const bankIdentity=z.object({bankVersionId:z.uuid(),maskedIban:z.string(),currency:z.string().regex(/^[A-Z]{3}$/),periodEnd:schoolDateSchema,recordedNetMinor:bankAmount,ledgerFingerprint:bankFingerprint,revision:z.int().nonnegative()});
export const bankReconciliationStatus=z.object({current:bankIdentity.extend({canDeclare:z.boolean()}).strict().nullable(),latest:bankIdentity.extend({id:z.uuid(),openingMinor:bankAmount,closingMinor:bankAmount,varianceMinor:z.int(),statementReference:z.string(),actorId:z.uuid(),recordedAt:z.iso.datetime()}).strict().refine(value=>value.closingMinor-value.openingMinor-value.recordedNetMinor===value.varianceMinor).nullable()}).strict();
export const bankReconciliationInput=z.object({month:billingMonth,bankVersionId:z.uuid(),expectedRevision:z.int().nonnegative(),ledgerFingerprint:bankFingerprint,periodEnd:schoolDateSchema,openingMinor:bankAmount,closingMinor:bankAmount,statementReference:z.string().trim().min(3).max(160),attested:z.literal(true)}).strict();
export const cashbookMonth=z.object({month:billingMonth,currency:z.string().regex(/^[A-Z]{3}$/),schoolDate:schoolDateSchema,openingMinor:z.int(),balanceMinor:z.int(),incomeMinor:z.int(),expenseMinor:z.int(),depositsMinor:z.int(),refundsMinor:z.int(),correctionsMinor:z.int(),closingMinor:z.int(),entries:cashbookEntry.array(),entryCount:z.int().nonnegative(),canPost:z.boolean(),recordedBank:recordedBankMonth.optional(),bankReconciliation:bankReconciliationStatus.optional()});
export type CashbookMonth=z.infer<typeof cashbookMonth>;

export const financeLedgerChannel=z.enum(["cash","bank","transfer"]);
export const financeLedgerQuery=pageQuerySchema.extend({month:billingMonth,channel:z.enum([...financeLedgerChannel.options,"cash_account","bank_account"]).optional(),q:z.string().trim().max(100).optional()});
export const financeLedgerEntry=cashbookEntry.extend({channel:financeLedgerChannel,currency:z.string().regex(/^[A-Z]{3}$/)});
export type FinanceLedgerEntry=z.infer<typeof financeLedgerEntry>;
