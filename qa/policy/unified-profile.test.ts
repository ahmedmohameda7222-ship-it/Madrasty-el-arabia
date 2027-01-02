import assert from "node:assert/strict";
import { test } from "node:test";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";

test("teacher and admin can save private self-profile data without changing another account", async () => {
  const school = schoolFixtures();
  try {
    await school.seed();
    const path = "/account/profile";
    const other = await school.bearer("teacher-other", "teacher");
    const beforeOther = (await fixtureApi(school, path, { token: other })).payload.data;
    for (const [principal, persona] of [["teacher", "teacher"], ["admin", "admin"]] as const) {
      const token = await school.bearer(principal, persona);
      const before = (await fixtureApi(school, path, { token })).payload.data;
      assert.ok(before.staff, persona + " must have an editable self record");
      assert.ok(before.loginEmail, "login email must come from the authenticated identity");
      const body = { kind: "staff", revision: before.staff.revision, displayName: before.displayName ?? "Synthetic admin",
        birthDate: "1985-04-15", phone: "+491700000001", address: "Synthetic address" };
      const patch = (input: unknown, key: string, status = 200) =>
        fixtureApi(school, path, { token, persona, method: "PATCH", key: school.run + "." + persona + "." + key, body: input, status });
      await patch(body, "self");
      const after = (await fixtureApi(school, path, { token })).payload.data;
      assert.equal(after.displayName, body.displayName);
      assert.equal(after.staff.phone, body.phone);
      assert.equal(after.staff.address, body.address);
      assert.equal(after.staff.birthDate, body.birthDate);
      assert.equal(after.staff.revision, before.staff.revision + 1);
      assert.deepEqual(after.children, []);
      await patch(body, "stale", 409);
      await patch({ ...body, revision: after.staff.revision, role: "admin" }, "forged-role", 422);
      await patch({...body,revision:after.staff.revision,birthDate:"2999-01-01"},"future-date",422);
      await patch({...body,revision:after.staff.revision,phone:"x".repeat(49)},"overlong-phone",422);
      await patch({...body,revision:after.staff.revision,address:"x".repeat(501)},"overlong-address",422);
      const directory=(await fixtureApi(school,"/directory?view=all&limit=100",{token:other,persona:"teacher"})).payload.data;
      assert.ok(Array.isArray(directory));
      assert.ok(!JSON.stringify(directory).includes(body.phone),"private phone must not leak into public contact data");
      assert.ok(!JSON.stringify(directory).includes(body.address),"private address must not leak into public contact data");
      const cleared={...body,revision:after.staff.revision,birthDate:null,phone:null,address:null};
      await patch(cleared,"clear-private");
      const final=(await fixtureApi(school,path,{token})).payload.data;
      assert.deepEqual([final.staff.birthDate,final.staff.phone,final.staff.address],[null,null,null]);
    }
    const afterOther = (await fixtureApi(school, path, { token: other })).payload.data;
    assert.deepEqual(afterOther, beforeOther);
  } finally { await school.close(); }
});

test("guardian cannot edit own display name/DOB or child identity, but may edit own contact", async () => {
  const school = schoolFixtures();
  try {
    await school.seed();
    const token = await school.bearer("guardian-de", "guardian");
    const path = "/account/profile";
    const before = (await fixtureApi(school, path, { token })).payload.data;
    const body = {kind:"guardian",revision:before.guardian.revision,displayName:before.displayName + " QA",
      birthDate:before.guardian.birthDate,phone:before.guardian.phone,emergencyAddress:before.guardian.emergencyAddress};
    await fixtureApi(school, path, {token,persona:"guardian",method:"PATCH",key:school.run+".guardian-name",body,status:403});
    await fixtureApi(school,path,{token,persona:"guardian",method:"PATCH",key:school.run+".guardian-birth",body:{...body,displayName:before.displayName,birthDate:before.guardian.birthDate==="1988-02-04"?"1989-02-04":"1988-02-04"},status:403});
    await fixtureApi(school,path,{token,persona:"guardian",method:"PATCH",key:school.run+".guardian-contact",body:{...body,displayName:before.displayName,phone:"+4912345678"}});
    const after = (await fixtureApi(school, path, {token})).payload.data;
    assert.equal(after.displayName,before.displayName);
    assert.equal(after.guardian.birthDate,before.guardian.birthDate);
    assert.equal(after.guardian.phone,"+4912345678");
    assert.deepEqual(after.children,before.children);
    assert.equal(after.loginEmail,before.loginEmail);
    await fixtureApi(school, path, {token,persona:"guardian",method:"PATCH",key:school.run+".guardian-contact-restore",body:{...body,revision:after.guardian.revision,displayName:before.displayName}});
  } finally { await school.close(); }
});
