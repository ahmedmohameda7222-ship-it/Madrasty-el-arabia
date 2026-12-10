import { staffLifecycleInput } from "@madrasty/contracts";
import { z } from "zod";
import { ApiError, api, data, readJson } from "@/server/http";
import { requireActor } from "@/server/identity/actor";
import { requireFreshFactor } from "@/server/identity/assurance";
import { requestCredential } from "@/server/identity/session";
import { changeStaffAccount } from "@/server/identity/staffLifecycle";

export const POST = api(async (request, ctx, route: { params: Promise<{ id: string }> }) => {
  const actor = await requireActor(request, ctx);
  const id = z.uuid().safeParse((await route.params).id);
  if (!id.success) throw new ApiError("not_found");
  await requireFreshFactor(requestCredential(request).token);
  return data(await changeStaffAccount(actor, id.data, request.headers.get("idempotency-key"),
    await readJson(request, staffLifecycleInput)));
});
