import "server-only";
import { cache } from "react";
import { accessSummarySchema, accessTargetsSchema, type AccessEdit, type Capability, type SchoolSession } from "@madrasty/contracts";
import { withActor, type ActorContext, type Transaction } from "@/server/db/scoped";
import { appendAudit, appendEvent } from "@/server/db/outbox";
import { ApiError } from "@/server/http";
import { requireCapability } from "./policies";

export function listAccessTargets(ctx: ActorContext, limit: number, cursor: string | null) {
  return withActor(ctx, async (tx) => {
    await requireCapability(tx, ctx, "access.manage");
    const raw = await tx<{ accountId: string; email: string | null }[]>`
      select account_id as "accountId", email from app.access_targets(${limit + 1}, ${cursor})
    `;
    const rows = accessTargetsSchema.parse(raw);
    return { rows: rows.slice(0, limit), nextCursor: rows.length > limit ? rows[limit - 1].accountId : undefined };
  });
}

async function summary(tx: Transaction, id: string) {
  const [state] = await tx<{ detail: unknown }[]>`select app.access_summary(${id}) as detail`;
  if (state.detail == null) throw new ApiError("not_found");
  return accessSummarySchema.parse(state.detail);
}

export function readAccess(ctx: ActorContext, id: string) {
  return withActor(ctx, async (tx) => {
    await requireCapability(tx, ctx, "access.manage");
    return summary(tx, id);
  });
}

export function replaceAccess(ctx: ActorContext, id: string, edit: AccessEdit) {
  return withActor(ctx, async (tx) => {
    await requireCapability(tx, ctx, "access.manage");
    // Only the original Hauptadmin may administer any staff grants.
    const [root] = await tx<{ allowed: boolean }[]>`select app.is_hauptadmin() as allowed`;
    if (!root?.allowed) throw new ApiError("forbidden");
    if (id === ctx.accountId) throw new ApiError("forbidden");
    const [result] = await tx<{ revision: number | null }[]>`
      select app.replace_access(${id}, ${edit.revision}, ${tx.json(edit)}) as revision
    `;
    if (result.revision == null) throw new ApiError("not_found");
    if (result.revision === -1) throw new ApiError("stale_revision");
    if (result.revision === -2) throw new ApiError("conflict");
    if (result.revision === -3) throw new ApiError("validation");
    await appendAudit(tx, { action: "access.grants_updated", aggregateId: id,
      metadata: { revision: result.revision, personas: edit.personas, capabilities: edit.capabilities.map(({ key }) => key) } });
    await appendEvent(tx, { type: "access.grants_updated", actorId: ctx.accountId,
      aggregateId: id, payload: { revision: result.revision } });
    return summary(tx, id);
  });
}

export function mayUse(session: SchoolSession, key: Capability) {
  if (session.activePersona !== "admin" || session.assurance !== "aal2") return Promise.resolve(false);
  return withActor({
    requestId: crypto.randomUUID(), accountId: session.accountId, sessionId: session.sessionId,
    persona: session.activePersona, assurance: session.assurance,
  }, async (tx) => {
    const [answer] = await tx<{ allowed: boolean }[]>`select app.has_capability(${key}) as allowed`;
    return answer.allowed;
  });
}

/** Check independent UI capabilities in one actor transaction, preserving input order.
 * Domain operations must still enforce their own authorization. */
export async function mayUseMany(session: SchoolSession, keys: readonly Capability[]): Promise<boolean[]> {
  if (session.activePersona !== "admin" || session.assurance !== "aal2" || keys.length === 0) {
    return keys.map(() => false);
  }
  return withActor({
    requestId: crypto.randomUUID(), accountId: session.accountId, sessionId: session.sessionId,
    persona: session.activePersona, assurance: session.assurance,
  }, async tx => {
    const rows = await tx<{ allowed: boolean }[]>`
      select app.has_capability(item.key) as allowed
      from unnest(${tx.array([...keys])}::text[]) with ordinality as item(key, position)
      order by item.position
    `;
    return rows.map(row => row.allowed === true);
  });
}

/** Fixed UI menu projection shared by the shell and page in one server render.
 * React cache is request-scoped; the API/domain authorization remains uncached.
 * Both callers use the same request-local webSchoolSession result. */
export const schoolMenuKeys = ["access.manage","school.manage","students.manage","staff.invite","academics.supervise","attendance.supervise","bank.configure","finance.issue","finance.read","finance.post"] as const satisfies readonly Capability[];
export const schoolMenuAccess = cache(async (session: SchoolSession) => {
  if (session.activePersona !== "admin" || session.assurance !== "aal2") {
    return { capabilities: [] as Capability[], moderation: false, stopManager: false, mayManageStaffAccess: false };
  }
  const [access] = await withActor({
    requestId: crypto.randomUUID(), accountId: session.accountId, sessionId: session.sessionId,
    persona: session.activePersona, assurance: session.assurance,
  }, tx => tx<{ capabilities: Capability[]; moderation: boolean; stopManager: boolean; mayManageStaffAccess: boolean }[]>`
    select
      array(select key from unnest(${tx.array([...schoolMenuKeys])}::text[]) as item(key) where app.has_capability(key)) as capabilities,
      app.can_manage_chat_reports() as moderation,
      app.enrollment_stop_staff() as "stopManager",
      app.is_hauptadmin() as "mayManageStaffAccess"
  `);
  return access;
});

export const mayManageAccess = (session: import("@madrasty/contracts").SchoolSession) => mayUse(session, "access.manage");

/** Only the verified original Hauptadmin can provision or manage Administrators. */
export async function mayProvisionAdmin(session: SchoolSession) {
  if(session.activePersona !== "admin" || session.assurance !== "aal2") return false;
  return withActor({
    requestId:crypto.randomUUID(),accountId:session.accountId,sessionId:session.sessionId,
    persona:session.activePersona,assurance:session.assurance,
  }, async tx=>{
    const [answer]=await tx<{allowed:boolean}[]>`select app.is_hauptadmin() as allowed`;
    return answer.allowed;
  });
}
