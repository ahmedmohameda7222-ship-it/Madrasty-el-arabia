import assert from "node:assert/strict";
import {createHash, randomBytes} from "node:crypto";
import postgres from "postgres";
import { fixtureEmail, localDatabasePort, requireFixtureTarget, performanceProduction } from "../support/target";

export const principals = [
  "admin", "admin-two", "office", "finance", "supervisor", "teacher", "teacher-other",
  "substitute", "dual-role", "guardian-ar", "guardian-de", "guardian-other",
] as const;
export type Principal = typeof principals[number] | "guardian-race" | "guardian-finance-payer" | "guardian-finance-peer";
export type Persona = "admin" | "teacher" | "guardian";
type Token = { access_token: string };
type Reference = { principal: string; ref: string };

function binding(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing local QA binding ${name}.`);
  return value;
}

export function schoolFixtures() {
  const target = requireFixtureTarget(process.env);
  const ca=process.env.DATABASE_TLS_CA_PEM;
  if(performanceProduction&&!ca)throw Error("Production QA requires a verified database CA");
  const sql = postgres(target.dbUrl, { max: 1, prepare: false, connect_timeout: 5,
    ssl:performanceProduction?{ca,rejectUnauthorized:true}:undefined });
  const run = binding("QA_RUN_ID");
  const collisionRun = binding("QA_COLLISION_RUN_ID");
  const anon = binding("QA_ANON_KEY");
  const service = binding("QA_SERVICE_KEY");
  const password = binding("QA_SEED_PASSWORD");

  async function auth<T>(path: string, method: "POST" | "GET" | "DELETE", body?: unknown, token = anon, admin = false) {
    assert.match(path, /^\/(?:admin\/users|user|token)(?:[/?]|$)/);
    const response = await fetch(`${target.auth}/auth/v1${path}`, {
      method, headers: {
        apikey: admin ? service : anon, authorization: `Bearer ${token}`, "content-type": "application/json",
      }, body: body === undefined ? undefined : JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(12_000),
    }).catch((cause:unknown)=>{
      throw new Error(`Local Auth transport failed: ${method} ${path.split("?")[0]}`,{cause});
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({})) as { error_code?: string; code?: string };
      throw new Error(`Local Auth ${method} ${path.split("/").slice(0, 3).join("/")} returned ${response.status} (${result.error_code ?? result.code ?? "unknown"})`);
    }
    return (response.status === 204 ? null : await response.json()) as T;
  }

  async function references(id = run) {
    fixtureEmail(id, "admin");
    const rows = await sql<Reference[]>`select * from qa.read_run(${id})`;
    return Object.fromEntries(rows.map(({ principal, ref }) => [principal, ref]));
  }

  async function seed(id = run) {
    if (Object.keys(await references(id)).length) return references(id);
    const subjects = [];
    for (const principal of principals) {
      const user = await auth<{ id: string }>("/admin/users", "POST", {
        email: fixtureEmail(id, principal), password, email_confirm: true,
      }, service, true);
      subjects.push({ principal, subject: user.id });
    }
    await sql.begin(async (tx) => {
      for (const { principal, subject } of subjects) {
        await tx`select qa.seed_actor(${id}, ${principal}, ${subject}::uuid)`;
      }
      await tx`select * from qa.seed_family(${id})`;
    });
    return references(id);
  }

  async function purgeUnused(id: string) {
    if (id !== collisionRun) throw new Error("Only the unused collision run can be removed through this helper.");
    fixtureEmail(id, "admin");
    const removed = await sql<{ provider_subject: string }[]>`select * from qa.purge_unused_run(${id})`;
    for (const { provider_subject } of removed) {
      await auth(`/admin/users/${provider_subject}`, "DELETE", undefined, service, true);
    }
    return removed.length;
  }

  async function bearer(principal: Principal, persona: Persona, id = run) {
    if (id !== run && id !== collisionRun) throw new Error("Session must belong to this isolated fixture.");
    const tokens = await auth<Token>("/token?grant_type=password", "POST", { email: fixtureEmail(id, principal), password });
    const bound = await fetch(`${target.origin}/api/v1/auth/session`, {
      headers: { authorization: `Bearer ${tokens.access_token}` }, redirect: "error", signal: AbortSignal.timeout(45_000),
    }).catch((cause:unknown)=>{
      throw new Error(`Fixture session transport failed: GET /api/v1/auth/session (${principal})`,{cause});
    });
    if (!bound.ok) throw new Error(`Local app rejected fixture session ${principal} (${bound.status})`);
    return tokens.access_token;
  }

  // Finance acceptance creates durable invoices and child links. Keep those
  // relationships separate from the canonical guardian child-selection fixtures.
  async function seedFinanceGuardians(){
    // Both the HTTP dev stack and trusted HTTPS production-build harness use
    // requireFixtureTarget's same loopback Auth/fixture database and namespace.
    // The latter also requires a verified database CA (above).
    for(const principal of ["guardian-finance-payer","guardian-finance-peer"] as const){
      if((await references())[principal])continue;
      const user=await auth<{id:string}>("/admin/users","POST",{email:fixtureEmail(run,principal),password,email_confirm:true},service,true);
      try{await sql`select qa.seed_actor(${run},${principal},${user.id}::uuid)`;}
      catch(error){await auth(`/admin/users/${user.id}`,"DELETE",undefined,service,true);throw error;}
    }
  }

  // Dedicated notification race account, created only by the relevant isolated test.
  async function seedNotificationGuardian(){
    if(performanceProduction)throw new Error("Notification race account is local-only");
    const principal="guardian-race" as const;
    assert.ok(!(await references())[principal],"Expected a new notification race principal");
    const user=await auth<{id:string}>("/admin/users","POST",{email:fixtureEmail(run,principal),password,email_confirm:true},service,true);
    await sql`select qa.seed_actor(${run},${principal},${user.id}::uuid)`;
    return {accountId:(await references())[principal],token:await bearer(principal,"guardian")};
  }

  // A genuinely unlinked guardian, in the disposable collision namespace only.
  // Avoid a browser-intercepted list response that may be bypassed by a worker.
  async function unlinkedGuardian() {
    assert.deepEqual(await references(collisionRun), {}, "Expected unused collision namespace");
    const principal = "guardian-de";
    const user = await auth<{ id: string }>("/admin/users", "POST", {
      email: fixtureEmail(collisionRun, principal), password, email_confirm: true,
    }, service, true);
    let seeded = false;
    try {
      await sql`select qa.seed_actor(${collisionRun}, ${principal}, ${user.id}::uuid)`;
      seeded = true;
      const token = await bearer(principal, "guardian", collisionRun);
      return { token, cleanup: () => purgeUnused(collisionRun) };
    } catch (error) {
      if (seeded) await purgeUnused(collisionRun);
      else await auth(`/admin/users/${user.id}`, "DELETE", undefined, service, true);
      throw error;
    }
  }

  async function expireSession(accessToken: string) {
    const claims = JSON.parse(Buffer.from(accessToken.split(".")[1], "base64url").toString("utf8")) as { session_id: string };
    const [expired] = await sql<{ expired: boolean }[]>`select qa.expire_session(${run}, ${claims.session_id}::uuid) as expired`;
    assert.equal(expired.expired, true);
  }

  async function markW04InvitationBounced(id:string,guardian:string,generation:number){
    assert.match(id,/^[a-f0-9-]{36}$/);assert.match(guardian,/^[a-f0-9-]{36}$/);assert.equal(generation,1);
    const [row]=await sql<{changed:boolean }[]>`select qa.mark_w04_invitation_bounced(${run},${id}::uuid,${guardian}::uuid,${generation}) as changed`;
    assert.equal(typeof row.changed,"boolean");return row.changed;
  }

  async function seedHistoricalStopPair(){
    const [row]=await sql<{ids:string[] }[]>`select qa.seed_historical_stop_pair(${run}) as ids`;
    assert.equal(row.ids.length,2);row.ids.forEach(id=>assert.match(id,/^[a-f0-9-]{36}$/));return row.ids;
  }

  async function seedHistoricalBillingStart(){
    const [row]=await sql<{start:string}[]>`select qa.seed_historical_billing_start(${run}) as start`;
    assert.match(row.start,/^\d{4}-\d{2}$/);
    return row.start;
  }
  async function notificationPushEvidence(principal:Principal, noticeKey:string){
    const [row]=await sql<{evidence:{state:string;failure:string|null;claims:number;attempts:number}[]}[]>
      `select qa.notification_push_evidence(${run},${principal},${noticeKey}) as evidence`;
    return row.evidence;
  }
  async function probeFutureInvoiceReminders(invoiceId:string){
    const [row]=await sql<{state:string}[]>`select qa.probe_future_invoice_reminders(${run},${invoiceId}::uuid) as state`;
    return row.state;
  }
  async function notificationSourceEvidence(principal:Principal, resourceId:string){
    const [row]=await sql<{evidence:{
      events:{id:string;type:string;state:string|null;issue:string|null}[];
      notices:{id:string;template:string;superseded:boolean;eventId:string;persona:string}[];
    }}[]>`select qa.notification_source_evidence(${run},${principal},${resourceId}::uuid) as evidence`;
    return row.evidence;
  }
  async function probeNotificationPush(principal:Principal,noticeKey:string,token:string,probe:"devices"|"exhausted_lease"|"uncertain_lease"|"invalid_device"|"retry_device"|"stale_device"|"revoked_scope"){
    const {session_id}=JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8")) as {session_id:string};
    const [row]=await sql<{evidence:Record<string,unknown>}[]>`select qa.probe_notification_push(${run},${principal},${noticeKey},${session_id}::uuid,${probe}) as evidence`;
    return row.evidence;
  }
  async function probeSchoolReminder(resourceId:string,probe:"snapshot"|"early"|"due"|"expired"|"disabled"){
    const [row]=await sql<{evidence:any}[]>`select qa.probe_school_reminder(${run},${resourceId}::uuid,${probe}) as evidence`;
    return row.evidence;
  }
  async function probePushFanout(principal:Principal,noticeKey:string,token:string){
    const {session_id}=JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8")) as {session_id:string};
    const [row]=await sql<{evidence:Record<string,unknown>}[]>`select qa.probe_push_fanout(${run},${principal},${noticeKey},${session_id}::uuid) as evidence`;
    return row.evidence;
  }
  // Two real restricted worker connections, overlapping transactions and
  // rollback-only claims. No transport is called and no claim persists.
  async function projectW06HomeworkNotice(resourceId:string){
    const [fixture]=await sql<{projected:boolean}[]>`select qa.project_w06_homework_notice(${run},${resourceId}::uuid) as projected`;
    assert.equal(fixture.projected,true);
  }
  async function projectW06ExamNotice(resourceId:string){
    const [fixture]=await sql<{projected:boolean}[]>`select qa.project_w06_exam_notice(${run},${resourceId}::uuid) as projected`;
    assert.equal(fixture.projected,true);
  }
  async function probeConcurrentClaims(resourceId:string){
    if(performanceProduction)throw new Error("Concurrent claim probe requires the local QA worker binding");
    const workerUrl=new URL(binding("DELIVERY_WORKER_DATABASE_URL"));
    assert.equal(workerUrl.protocol,"postgresql:");assert.equal(workerUrl.hostname,"127.0.0.1");
    assert.equal(workerUrl.port,localDatabasePort);assert.equal(workerUrl.username,"madrasty_qa_delivery");
    assert.equal(workerUrl.pathname,"/postgres");assert.ok(workerUrl.password);
    assert.equal(workerUrl.search,"");assert.equal(workerUrl.hash,"");
    const [fixture]=await sql<{source_id:string;jobs:{id:string;channel:string}[]}[]>`select * from qa.concurrent_claim_fixture(${run},${resourceId}::uuid)`;
    assert.ok(fixture.jobs.length>=4,"real exam must create due email and push work for multiple guardians");
    assert.deepEqual([...new Set(fixture.jobs.map(j=>j.channel))].sort(),["email","push"]);
    const worker=postgres(workerUrl.href,{max:2,prepare:false,connect_timeout:5});
    const rollback=new Error("Rollback isolated concurrent claim");
    const claimed=async<T>(maximum:number,observe:(rows:{id:string;lease:string;channel:string}[],pid:number)=>Promise<T>)=>{
      let output:T|undefined;
      try{
        await worker.begin(async tx=>{
          const [identity]=await tx<{restricted:boolean;pid:number}[]>`select not(rolsuper or rolbypassrls) as restricted,pg_backend_pid() as pid
            from pg_roles where rolname=session_user`;
          assert.equal(identity.restricted,true);
          await tx`select set_config('role','app_delivery_worker',true),set_config('statement_timeout','8000ms',true)`;
          const rows=await tx<{id:string;lease:string;channel:string}[]>`select id,lease_id as lease,channel from app.claim_delivery_jobs(${maximum})`;
          output=await observe(rows,identity.pid);
          throw rollback;
        });
      }catch(error){if(error!==rollback)throw error;}
      return output as T;
    };
    const ids=(rows:{id:string}[])=>rows.map(row=>row.id).sort();
    const expected=fixture.jobs.map(row=>row.id);
    try{
      return await sql.begin(async isolation=>{
        await isolation`select qa.lock_other_claim_fixture_jobs(${run},${fixture.source_id}::uuid)`;
        const overlapping=await claimed(2,async(first,firstPid)=>{
          assert.deepEqual(ids(first),expected.slice(0,2).sort(),"oldest due jobs claimed first");
          assert.ok(first.every(row=>row.lease));
          // First transaction still holds its leases/row locks while second
          // claims from the same real queue on a different PostgreSQL backend.
          return claimed(2,async(second,secondPid)=>{
            assert.notEqual(firstPid,secondPid);
            assert.deepEqual(ids(second),expected.slice(2,4).sort(),"locked oldest jobs must not starve other due work");
            assert.ok(second.every(row=>row.lease));
            assert.equal(new Set([...first,...second].map(row=>row.id)).size,4);
            assert.equal(new Set([...first,...second].map(row=>row.lease)).size,4);
            return {first: first.length,second:second.length,distinct:4,overlappingBackends:true};
          });
        });
        const restored=await claimed(4,async(rows)=>{
          assert.deepEqual(ids(rows),expected.slice(0,4).sort(),"rollback must preserve original queue");
          return rows.length;
        });
        return {...overlapping,restored,channels:["email","push"]};
      });
    }finally{await worker.end({timeout:5});}
  }
  async function probeDeviceLifecycle(first:string,second:string){
    const session=(token:string)=>(JSON.parse(Buffer.from(token.split(".")[1],"base64url").toString("utf8")) as {session_id:string}).session_id;
    const [row]=await sql<{evidence:Record<string,unknown>}[]>`select qa.probe_device_lifecycle(${run},${session(first)}::uuid,${session(second)}::uuid) as evidence`;
    return row.evidence;
  }
  async function historicalBroadcastFixture(publication:string,recipient:string){
    const [row]=await sql<{id:string}[]>`select qa.historical_broadcast_fixture(${run},${publication}::uuid,${recipient}::uuid) as id`;
    return row.id;
  }
  // No dispatch event or email; claim through the actual public UI using a disposable
  // confirmed local Auth identity without any pre-existing school membership.
  async function seedInvitationClaim(browser:"chromium"|"webkit"|"firefox"|"native",expired:boolean){
    const principal=`inv-${browser}-${expired?"expired":"valid"}`;
    const email=fixtureEmail(run,principal);
    const user=await auth<{id:string}>("/admin/users","POST",{email,password,email_confirm:true},service,true);
    const token=randomBytes(32).toString("base64url");
    const digest=createHash("sha256").update(token).digest("hex");
    let id:string;
    try{
      const [row]=await sql<{id:string}[]>`select qa.seed_invitation_claim(${run},${principal},${user.id}::uuid,${digest},${expired}) as id`;
      id=row.id;
    }catch(error){await auth(`/admin/users/${user.id}`,"DELETE",undefined,service,true);throw error;}
    return {email,token,id,read:()=>readInvitationClaim(principal,id)};
  }
  async function readInvitationClaim(principal:string,id:string){
    assert.match(principal,/^inv-(chromium|webkit|firefox|native)-(valid|expired)$/);
    assert.match(id,/^[a-f0-9-]{36}$/);
    const [row]=await sql<{state:{id:string;validity:string;revision:number;expired:boolean;accountId:string|null;consumed:boolean;teacherGranted:boolean}}[]>`select qa.read_invitation_claim(${run},${principal},${id}::uuid) as state`;
    assert.ok(row.state);return row.state;
  }
  async function projectHistoricalBroadcastFixture(publication:string,recipient:string){
    const [row]=await sql<{id:string}[]>`select qa.project_historical_broadcast_fixture(${run},${publication}::uuid,${recipient}::uuid) as id`;
    return row.id;
  }
  async function enableLessonAttendance(day:string){
    const [row]=await sql<{enabled:boolean}[]>`select qa.enable_lesson_attendance(${run},${day}::date) as enabled`;
    assert.equal(row?.enabled,true,"Fixture attendance cutover must be enabled once at the exact day");
  }
  return { enableLessonAttendance,origin: target.origin, run, collisionRun, references, seed, seedInvitationClaim, readInvitationClaim, historicalBroadcastFixture, projectHistoricalBroadcastFixture, seedFinanceGuardians, seedNotificationGuardian, purgeUnused, bearer, expireSession, seedHistoricalBillingStart, seedHistoricalStopPair, markW04InvitationBounced, unlinkedGuardian, password, notificationPushEvidence, probeFutureInvoiceReminders, notificationSourceEvidence, probeNotificationPush, probeSchoolReminder, probePushFanout, projectW06HomeworkNotice, projectW06ExamNotice, probeConcurrentClaims, probeDeviceLifecycle,
    close: () => sql.end() };
}

export type FixtureSchool = ReturnType<typeof schoolFixtures>;
