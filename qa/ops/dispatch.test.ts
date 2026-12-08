import assert from "node:assert/strict";
import { test } from "node:test";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";

test("the dispatcher rejects ordinary app sessions and processes isolated jobs without an external provider", async () => {
  const school = schoolFixtures();
  try {
    const guardian = await school.bearer("guardian-ar", "guardian");
    await fixtureApi(school, "/internal/dispatch", { method: "POST", token: guardian, status: 401 });
    const secret = process.env.SCHOOL_WORKER_SECRET;
    assert.ok(secret);
    const { payload, trace } = await fixtureApi(school, "/internal/dispatch", { method: "POST", token: secret });
    assert.equal(payload.data.accepted, 0);
    assert.ok(payload.data.claimed <= 6);
    assert.notEqual(payload.data.projection.state, "unavailable");
    assert.equal(typeof payload.data.errors,"number");
    await fixtureApi(school,"/internal/dispatch",{token:guardian,status:401});
    await fixtureApi(school,"/internal/dispatch",{status:401});
    const health=(await fixtureApi(school,"/internal/dispatch",{token:secret})).payload.data;
    assert.equal(health.status,"degraded","missing test-provider configuration must not be reported healthy");
    assert.equal(health.providers.web,false);
    assert.equal(health.providers.android,false);
    assert.equal(health.providers.email,false);
    assert.ok(health.reasons.includes("web_push_unconfigured"));
    assert.ok(health.reasons.includes("android_push_unconfigured"));
    assert.ok(health.lastRunAt);
    assert.equal(typeof health.projection.pending,"number");
    assert.equal(typeof health.queue.queued,"number");
    assert.equal(typeof health.devices.eligible,"number");
    assert.doesNotMatch(JSON.stringify(health),/@madrasty\.invalid|https:\/\/|subscription|private_key|providerId/);
    console.info("Local dispatch request", trace);
  } finally {
    await school.close();
  }
});
