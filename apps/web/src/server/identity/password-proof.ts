import "server-only";
import { z } from "zod";
import type { Persona } from "@madrasty/contracts";
import { ApiError } from "@/server/http";
import { allowAuthMail } from "./authMail";
import { providerRequest, requireFreshFactor } from "./assurance";
import { authProvider, providerFailure, verifiedClaims } from "./provider";
import { providerSignOut, rateLimitSignIn } from "./session";

// Never return provider tokens to clients or persist password proofs.
export async function withPasswordProof<T>(
  request: Request, access: string, persona: Persona, password: string,
  work: (proof: { user: { id: string; email: string }; temporaryAccess: string; assured: boolean }) => Promise<T>,
): Promise<T> {
  const claims = await verifiedClaims(access);
  if (persona === "admin") await requireFreshFactor(access);
  const user = z.object({ id: z.uuid(), email: z.email() }).parse(await providerRequest("/user", access));
  if (claims.sub !== user.id || !allowAuthMail(user.email)) throw new ApiError("forbidden");
  await rateLimitSignIn(request, user.email.toLowerCase());
  const auth = await authProvider().signInWithPassword({ email: user.email, password });
  if (auth.error) providerFailure(auth.error);
  const temporary = auth.data.session?.access_token;
  if (!temporary) throw new ApiError("unauthenticated");
  try {
    if (auth.data.user?.id !== user.id) throw new ApiError("unauthenticated");
    return await work({ user, temporaryAccess: temporary, assured: claims.aal === "aal2" });
  } finally {
    await providerSignOut(temporary, false).catch(() => undefined);
  }
}
