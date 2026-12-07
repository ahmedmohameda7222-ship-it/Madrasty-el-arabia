import "server-only";
import type { Persona } from "@madrasty/contracts";
import { withRuntime } from "@/server/db/scoped";
import { providerRequest } from "./assurance";
import { providerSignOut } from "./session";
import { withPasswordProof } from "./password-proof";
import { rotateCredential } from "./credential-rotation";

export async function changeOwnPassword(request: Request, access: string, persona: Persona, currentPassword: string, newPassword: string) {
  await withPasswordProof(request, access, persona, currentPassword, async ({ user, temporaryAccess, assured }) => {
    // Use a recent provider sign-in to satisfy secure-password-change. Preserve AAL2
    // on accounts that have verified MFA; an old AAL2 session must reauthenticate.
    const updateAccess = assured ? access : temporaryAccess;
    // Invalidate before changing credentials; cover racing sessions afterward.
    // Always attempt provider revocation after mutation, without swallowing failures.
    await rotateCredential({
      cutoff: () => withRuntime(tx => tx`select app.recover_account(${user.id})`),
      update: () => providerRequest("/user", updateAccess, {
        method: "PUT", body: JSON.stringify({ password: newPassword, current_password: currentPassword }),
      }),
      revoke: () => providerSignOut(updateAccess, true),
    });
  });
}
