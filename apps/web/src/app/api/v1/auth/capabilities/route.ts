import { capabilityKeys } from "@madrasty/contracts";
import { api, data } from "@/server/http";
import { withActor } from "@/server/db/scoped";
import { requireActor } from "@/server/identity/actor";

export const GET = api(async (request, ctx) => {
  const actor = await requireActor(request, ctx);
  // Additive UI metadata: the data array and every domain authorization
  // check remain unchanged for existing web and native clients.
  if (actor.persona !== "admin" || actor.assurance !== "aal2") return data([], 200, { mayManageStaffAccess: false });
  const [allowed] = await withActor(actor, (tx) => tx<{ capabilities: string[]; mayManageStaffAccess: boolean }[]>`
    select
      array(select key from unnest(${tx.array([...capabilityKeys])}::text[]) as item(key)
        where app.has_capability(key) order by key) as capabilities,
      app.is_hauptadmin() as "mayManageStaffAccess"
  `);
  return data(allowed.capabilities, 200, { mayManageStaffAccess: allowed.mayManageStaffAccess });
});
