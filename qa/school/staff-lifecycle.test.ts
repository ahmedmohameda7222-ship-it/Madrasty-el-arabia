import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";

test("admin-only accounts can regain a revoked role and only Hauptadmin can suspend, restore and delete them", async () => {
  const school = schoolFixtures();
  try {
    const ids = await school.seed();
    const root = await school.bearer("admin", "admin");
    const office = await school.bearer("office", "admin");
    const options = { token: root, persona: "admin" as const };
    const suffix = randomUUID().slice(0, 8);
    const email = `qa-${school.run}-lifecycle-${suffix}@madrasty.invalid`;
    const { payload } = await fixtureApi(school, "/staff/provision", {
      ...options, method: "POST", status: 201, body: {
        role: "admin", displayName: "Lifecycle " + suffix, email, password: school.password,
        workPhone: null, correspondenceLocale: "de", capabilities: [],
      },
    });
    const account = payload.data.accountId;
    async function read() {
      const result = await fixtureApi(school, "/school/staff?query=" + suffix, options);
      return result.payload.data.find((row: { accountId: string }) => row.accountId === account).membership;
    }
    const change = (enabled: boolean, revision: number) => fixtureApi(school, `/staff/${account}/admin-membership`, {
      ...options, method: "PATCH", key: randomUUID(), body: { enabled, revision },
    });
    const lifecycle = (id: string, action: string, revision: number, status = 200, token = root) => fixtureApi(school, `/staff/${id}/account-lifecycle`, {
      ...options, token, method: "POST", key: randomUUID(), body: { action, revision }, status,
    });
    const signIn=()=>fetch(school.origin+"/api/v1/auth/sign-in",{method:"POST",headers:{origin:school.origin,"content-type":"application/json"},body:JSON.stringify({email,password:school.password})});
    const initial = await read();
    assert.equal((await signIn()).status,200);
    assert.deepEqual(initial.personas, ["admin"]);
    const removed = (await change(false, initial.revision)).payload.data;
    const former = await read();
    assert.equal(former.wasAdmin, true);
    assert.deepEqual(former.personas, []);
    const restored = (await change(true, removed.revision)).payload.data;
    await lifecycle(account, "deactivate", restored.revision, 403, office);
    await lifecycle(ids.admin, "delete", 1, 403);
    const suspended = (await lifecycle(account, "deactivate", restored.revision)).payload.data;
    assert.equal(suspended.status, "disabled");
    assert.deepEqual(suspended.personas, []);
    assert.ok([401,403].includes((await signIn()).status));
    assert.equal((await read()).canReactivate, true);
    const active = (await lifecycle(account, "reactivate", suspended.revision)).payload.data;
    assert.equal(active.status, "active");
    assert.deepEqual(active.personas, ["admin"]);
    assert.equal((await signIn()).status,200);
    const deletion = (await lifecycle(account, "delete", active.revision)).payload.data;
    assert.equal(deletion.status, "deleted");
    assert.ok([401,403].includes((await signIn()).status));
    assert.deepEqual((await read()).personas,[]);
    await lifecycle(ids.admin,"deactivate",1,403);
    await lifecycle(account, "reactivate", deletion.revision, 409);
  } finally {
    await school.close();
  }
});
