import "server-only";
import { ApiError } from "@/server/http";
import { withRuntime } from "@/server/db/scoped";
import { providerRequest } from "./provider-request";
import { providerSignOut } from "./session";
import { withPasswordProof } from "./password-proof";
import { rotateCredential } from "./credential-rotation";

export async function changeOwnPassword(request: Request, access: string, currentPassword: string, newPassword: string) {
  await withPasswordProof(request, access, currentPassword, async ({ user, temporaryAccess }) => {
    // Invalidate before changing credentials; cover racing sessions afterward.
    // Always attempt provider revocation after mutation, without swallowing failures.
    await rotateCredential({
      cutoff: () => withRuntime(tx => tx`select app.recover_account(${user.id})`),
      update: async () => {
        try {
          await providerRequest("/user", temporaryAccess, {
            method: "PUT", body: JSON.stringify({ password: newPassword, current_password: currentPassword }),
          });
        } catch (error) {
          if (error instanceof ApiError && error.code === "validation") {
            throw new ApiError("validation", { newPassword: "password.rejected" });
          }
          throw error;
        }
      },
      revoke: () => providerSignOut(temporaryAccess, true),
    });
  });
}
