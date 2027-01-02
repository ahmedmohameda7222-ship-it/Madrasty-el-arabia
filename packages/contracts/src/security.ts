import { z } from "zod";
import { localeSchema, revisionSchema } from "./http";

const email = z.email().max(254).transform((value) => value.toLowerCase());
const secret = z.string().min(16).max(256).regex(/^[A-Za-z0-9_-]+$/);

export const newPasswordMinimum = 8;
export const newPasswordMaximum = 128;
const passwordRules = {
  upper: /[A-Z]/, lower: /[a-z]/, digit: /[0-9]/, symbol: /[\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/,
} as const;
export function newPasswordChecks(value: string) {
  return {
    length: value.length >= newPasswordMinimum && value.length <= newPasswordMaximum,
    upper: passwordRules.upper.test(value), lower: passwordRules.lower.test(value),
    digit: passwordRules.digit.test(value), symbol: passwordRules.symbol.test(value),
  };
}
export const newPasswordSchema = z.string().min(newPasswordMinimum).max(newPasswordMaximum)
  .regex(passwordRules.upper).regex(passwordRules.lower).regex(passwordRules.digit).regex(passwordRules.symbol);

export const recoveryRequestInput = z.object({ email, locale: localeSchema });
export const recoveryCompleteInput = z.object({
  challenge: secret,
  newPassword: newPasswordSchema,
});
export const emailChangeInput = z.object({ newEmail: email, reauthProof: z.string().min(1).max(1024), locale: localeSchema.optional() });
export const emailChangeConfirmInput = z.object({ challenge: secret });
export const deactivateStaffInput = z.object({
  scope: z.enum(["staff", "account"]),
  reason: z.string().trim().min(4).max(400),
  revision: revisionSchema,
});

export const passwordChangeInput = z.strictObject({
  currentPassword: z.string().min(1).max(1024),
  newPassword: newPasswordSchema,
}).refine(value => value.currentPassword !== value.newPassword, { path: ["newPassword"] });
