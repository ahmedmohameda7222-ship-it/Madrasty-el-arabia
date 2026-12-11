import "server-only";
import type { z } from "zod";
import { staffMembershipSchema, type staffLifecycleInput, type deactivateStaffInput } from "@madrasty/contracts";
import { ApiError } from "@/server/http";
import { withActor, type ActorContext } from "@/server/db/scoped";
import { commitCommand, hashCommand } from "@/server/db/commands";
import { appendAudit, appendEvent } from "@/server/db/outbox";

export function deactivateStaff(ctx: ActorContext, id: string, input: z.infer<typeof deactivateStaffInput>) {
  if (ctx.persona !== "admin") throw new ApiError("forbidden");
  return withActor(ctx, async (tx) => {
    const [entry] = await tx<{ revision: number | null }[]>`
      select app.deactivate_staff(${ctx.accountId}, ${id}, ${input.scope === "account"}, ${input.revision}) as revision
    `;
    if (entry.revision === null) throw new ApiError("not_found");
    if (entry.revision === -1) throw new ApiError("stale_revision");
    if (entry.revision === -2) throw new ApiError("conflict");
    await tx`insert into app.staff_deactivation_record(actor_id,target_account_id,request_id,requested_scope,reason)
      values (app.actor_account(),${id},app.actor_request(),${input.scope},${input.reason})`;
    await appendAudit(tx, { action: "staff.deactivated", aggregateId: id, metadata: { scope: input.scope } });
    await appendEvent(tx, { type: "staff.deactivated", actorId: ctx.accountId,
      aggregateId: id, payload: { scope: input.scope, revision: entry.revision } });
    return { revision: entry.revision };
  });
}

export async function changeStaffAccount(ctx: ActorContext, id: string, key: string | null, input: z.infer<typeof staffLifecycleInput>) {
  const result = await commitCommand(ctx, "staff.account_lifecycle", key, hashCommand({ id, ...input }), {
    authorize: async tx => {
      const [row] = await tx<{ allowed: boolean }[]>`select app.staff_lifecycle_allowed(${id}::uuid) as allowed`;
      if (!row?.allowed) throw new ApiError("forbidden");
    },
    mutate: async tx => {
      const [entry] = await tx<{ revision: number | null }[]>`
        select app.change_staff_account_lifecycle(${id}::uuid, ${input.action}, ${input.revision}) as revision`;
      if (entry.revision === null) throw new ApiError("not_found");
      if (entry.revision === -1) throw new ApiError("stale_revision");
      if (entry.revision < 0) throw new ApiError("conflict");
      await appendAudit(tx, { action: "staff.account_lifecycle", aggregateId: id,
        metadata: { operation: input.action, revision: entry.revision, ...(input.reason ? { reason: input.reason } : {}) } });
      const [row] = await tx<{ membership: unknown }[]>`select app.staff_workspace_membership(${id}::uuid) as membership`;
      return staffMembershipSchema.parse(row.membership);
    },
  });
  return staffMembershipSchema.parse(result.data);
}
