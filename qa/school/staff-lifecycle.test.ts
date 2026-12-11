import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";
import { fixtureEmail } from "../support/target";
import { setTimeout as delay } from "node:timers/promises";

test("admin-only accounts can regain a revoked role and only Hauptadmin can suspend, restore and delete them", async () => {
  const school = schoolFixtures();
  try {
    const ids = await school.seed();
    const root = await school.bearer("admin", "admin");
    const office = await school.bearer("office", "admin");
    const options = { token: root, persona: "admin" as const };
    const suffix = randomUUID().slice(0, 8);
    const email = fixtureEmail(school.run, "staff-lifecycle");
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
    // Mail capture is exclusively the disposable localhost fixture. A challenge
    // issued before deletion must not be usable afterward; new requests are
    // indistinguishable from unknown addresses and send no message.
    const authPost=(path:string,body:unknown)=>fetch(school.origin+"/api/v1/auth/"+path,{
      method:"POST",headers:{origin:school.origin,"content-type":"application/json"},
      body:JSON.stringify(body),redirect:"error",signal:AbortSignal.timeout(25000),
    });
    const recoveryRequest=()=>authPost("recovery/request",{email,locale:"de"});
    const mailpit="http://127.0.0.1:55424";
    type Receipt={ID:string;Subject:string;To:{Address:string}[]};
    async function receipts(){
      const response=await fetch(mailpit+"/api/v1/messages?limit=1000",{redirect:"error",signal:AbortSignal.timeout(4000)});
      assert.equal(response.status,200);
      return ((await response.json() as {messages:Receipt[]}).messages??[]).filter(m=>m.To.some(r=>r.Address===email)&&m.Subject.includes("Passwort zurücksetzen"));
    }
    const beforeMail=await receipts();
    assert.equal((await recoveryRequest()).status,202);
    let receipt:Receipt|undefined;
    for(let i=0;i<20&&!receipt;i++){
      receipt=(await receipts()).find(m=>!beforeMail.some(old=>old.ID===m.ID));
      if(!receipt)await delay(300);
    }
    assert.ok(receipt,"Expected actual recovery mail before deletion");
    const message=await fetch(mailpit+"/api/v1/message/"+encodeURIComponent(receipt.ID),{redirect:"error",signal:AbortSignal.timeout(4000)});
    assert.equal(message.status,200);
    const {HTML}=await message.json() as {HTML:string};
    const href=HTML.match(/href="([^"]+)"/)?.[1];
    assert.ok(href,"Recovery email must contain a destination");
    const link=new URL(href);
    assert.equal(link.origin,school.origin);
    assert.equal(link.pathname,"/de/account/security/recover");
    const challenge=link.searchParams.get("token_hash");
    assert.ok(challenge,"Recovery email must contain a one-time challenge");
    const deletion = (await lifecycle(account, "delete", active.revision)).payload.data;
    assert.equal(deletion.status, "deleted");
    assert.ok([401,403].includes((await signIn()).status));
    assert.deepEqual((await read()).personas,[]);
    const denied=await authPost("recovery/complete",{challenge,newPassword:randomUUID()+randomUUID()});
    assert.equal(denied.status,401);
    const mailIds=(await receipts()).map(m=>m.ID).sort();
    assert.equal((await recoveryRequest()).status,202);
    await delay(1200);
    assert.deepEqual((await receipts()).map(m=>m.ID).sort(),mailIds,"Deleted staff must not receive new recovery mail");
    await lifecycle(ids.admin,"deactivate",1,403);
    await lifecycle(account, "reactivate", deletion.revision, 409);
  } finally {
    await school.close();
  }
});
