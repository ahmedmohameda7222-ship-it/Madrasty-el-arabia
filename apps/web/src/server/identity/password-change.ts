import "server-only";
import type { Persona } from "@madrasty/contracts";
import { withRuntime } from "@/server/db/scoped";
import { providerRequest } from "./assurance";
import { providerSignOut } from "./session";
import { withPasswordProof } from "./password-proof";

export async function changeOwnPassword(request: Request, access: string, persona: Persona, currentPassword: string, newPassword: string) {
  await withPasswordProof(request, access, persona, currentPassword, async ({ user, temporaryAccess, assured }) => {
    // Use a recent provider sign-in to satisfy secure-password-change. Preserve AAL2
    // on accounts that have verified MFA; an old AAL2 session must reauthenticate.
    const updateAccess = assured ? access : temporaryAccess;
    // Fail closed: invalidate application sessions before touching the provider.
    await withRuntime(tx => tx`select app.recover_account(${user.id})`);
    try {
      await providerRequest("/user", updateAccess, {
        method: "PUT", body: JSON.stringify({ password: newPassword, current_password: currentPassword }),
      });
      // Cover sessions created concurrently with the provider update.
      await withRuntime(tx => tx`select app.recover_account(${user.id})`);
    } finally {
      // The application cutoff remains effective even if the provider is unavailable.
      // Do not swallow a provider logout failure and report a verified success.
      await providerSignOut(updateAccess, true);
    }
  });
}
