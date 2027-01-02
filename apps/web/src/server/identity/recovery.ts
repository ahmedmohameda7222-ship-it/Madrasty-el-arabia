import "server-only";
import type { Locale } from "@madrasty/contracts";
import { ApiError } from "@/server/http";
import { withRuntime } from "@/server/db/scoped";
import { allowAuthMail } from "./authMail";
import { providerRequest } from "./provider-request";
import { authProvider, providerFailure, verifiedClaims } from "./provider";
import { providerSignOut } from "./session";
import { withPasswordProof } from "./password-proof";
import { rotateCredential } from "./credential-rotation";

function schoolUrl(path: string) {
  if (!process.env.APP_ORIGIN) throw new ApiError("unavailable");
  return new URL(path, process.env.APP_ORIGIN).toString();
}

export async function requestRecovery(email: string, locale: Locale) {
  if (!allowAuthMail(email)) return;
  const [state] = await withRuntime(tx => tx<{ blocked: boolean }[]>`select app.staff_recovery_blocked(null, ${email}) as blocked`);
  if (state.blocked) return;
  const { error } = await authProvider().resetPasswordForEmail(email, {
    redirectTo: schoolUrl(`/${locale}/account/security/recover`),
  });
  if (error && (!error.status || error.status >= 500 || error.status === 429)) providerFailure(error);
}

export async function completeRecovery(challenge: string, password: string) {
  const { data, error } = await authProvider().verifyOtp({ type: "recovery", token_hash: challenge });
  if (error) providerFailure(error);
  if (!data.session || !data.user) throw new ApiError("unauthenticated");
  const access = data.session.access_token;
  try {
    const claims = await verifiedClaims(access);
    let firstCutoff = true;
    await rotateCredential({
      // Preserve the staff-only recovery guard before changing any credential.
      // Cover sessions born during the independent provider update, even if its
      // response is lost. A failed global revoke is not a successful recovery.
      cutoff: () => withRuntime(async tx => {
        if (firstCutoff) {
          const [state] = await tx<{ blocked: boolean }[]>`select app.staff_recovery_blocked(${claims.sub}::uuid, null) as blocked`;
          if (state.blocked) throw new ApiError("unauthenticated");
        }
        await tx`select app.recover_account(${claims.sub})`;
        firstCutoff = false;
      }),
      update: () => providerRequest("/user", access, { method: "PUT", body: JSON.stringify({ password }) }),
      revoke: () => providerSignOut(access, true),
    });
  } catch (error) {
    // The provider may have issued a session before the school rejects recovery.
    // Revoke that temporary session on every failed completion.
    await providerSignOut(access, false).catch(() => undefined);
    throw error;
  }
}

export async function requestEmailChange(
  request: Request, access: string, email: string, reauthPassword: string, locale: Locale = "ar",
) {
  if (!allowAuthMail(email)) throw new ApiError("forbidden");
  await withPasswordProof(request, access, reauthPassword, async ({ user }) => {
    if (email.toLowerCase() === user.email.toLowerCase()) throw new ApiError("validation");
    const redirect = encodeURIComponent(schoolUrl(`/${locale}/account/security/email`));
    await providerRequest(`/user?redirect_to=${redirect}`, access, {
      method: "PUT", body: JSON.stringify({ email }),
    });
  });
}

export async function confirmEmailChange(challenge: string) {
  const { data, error } = await authProvider().verifyOtp({ type: "email_change", token_hash: challenge });
  if (error) providerFailure(error);
  const token = data.session?.access_token;
  if (token) await providerSignOut(token, false).catch(() => undefined);
}

export async function completeInitialActivation(challenge: string, password: string) {
  const { data, error } = await authProvider().verifyOtp({ type: "magiclink", token_hash: challenge });
  if (error) providerFailure(error);
  if (!data.session || !data.user) throw new ApiError("unauthenticated");
  const token = data.session.access_token;
  try {
    const claims = await verifiedClaims(token);
    const [state] = await withRuntime((tx) => tx<{ allowed: boolean }[]>
      `select app.initial_activation_pending(${claims.sub}) as allowed`);
    if (!state.allowed) throw new ApiError("forbidden");
    await providerRequest("/user", token, { method: "PUT", body: JSON.stringify({ password }) });
    const [result] = await withRuntime((tx) => tx<{ activated: boolean }[]>
      `select app.activate_initial_admin(${claims.sub}) as activated`);
    if (!result.activated) throw new ApiError("conflict");
  } finally {
    await providerSignOut(token, false).catch(() => undefined);
  }
}
