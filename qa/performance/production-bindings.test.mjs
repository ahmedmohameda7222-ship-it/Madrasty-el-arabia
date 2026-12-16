import test from "node:test";
import assert from "node:assert/strict";
import { productionBindings } from "./production-bindings.mjs";

const run="qa-"+"a".repeat(32), collision="qa-"+"b".repeat(32);
const db=user=>`postgresql://${user}:fixture-secret@127.0.0.1:55422/postgres`;
const bindings={QA_PROJECT:"madrasty_final_qa",QA_ORIGIN:"http://127.0.0.1:4300",QA_AUTH:"http://127.0.0.1:55421",
  APP_ORIGIN:"http://127.0.0.1:4300",SUPABASE_URL:"http://127.0.0.1:55421",SCHOOL_ENVIRONMENT:"prelaunch",
  DATABASE_URL:db("madrasty_qa_runtime"),DELIVERY_WORKER_DATABASE_URL:db("madrasty_qa_delivery"),
  INVITE_WORKER_DATABASE_URL:db("madrasty_qa_invite"),QA_FIXTURE_DATABASE_URL:db("madrasty_qa_fixture"),
  QA_RUN_ID:run,QA_COLLISION_RUN_ID:collision,QA_SEED_PASSWORD:"fixture-password",QA_SERVICE_KEY:"service",QA_ANON_KEY:"anon",
  SUPABASE_AUTH_ADMIN_KEY:"service",SUPABASE_MEDIA_ADMIN_KEY:"service",SUPABASE_PUBLISHABLE_KEY:"anon",
  SCHOOL_WORKER_SECRET:"worker",INVITATION_ENVELOPE_KEY:"envelope",PRELAUNCH_EMAIL_ALLOWLIST:`${run}.admin@madrasty.invalid,${collision}.teacher@madrasty.invalid`};

test("isolated production bindings select only the fixed HTTPS origin and preserve restricted database logins",()=>{
  const actual=productionBindings(bindings);
  assert.equal(actual.APP_ORIGIN,"https://127.0.0.1:4301");
  assert.equal(actual.QA_ORIGIN,actual.APP_ORIGIN);
  assert.equal(actual.QA_PERFORMANCE_MODE,"production");
  assert.equal(actual.DATABASE_URL,bindings.DATABASE_URL);
  assert.equal(actual.SUPABASE_URL,bindings.QA_AUTH);
  assert.equal(actual.SCHOOL_ENVIRONMENT,"prelaunch");
});
test("production benchmark rejects non-fixture origins, privileged logins, database options and external recipients",()=>{
  for(const [key,value] of Object.entries({QA_PROJECT:"other",APP_ORIGIN:"https://example.com",SUPABASE_URL:"https://example.com",
    DATABASE_URL:db("postgres"),DELIVERY_WORKER_DATABASE_URL:db("madrasty_qa_delivery")+"?sslmode=disable",
    QA_FIXTURE_DATABASE_URL:"postgresql://madrasty_qa_fixture:pw@db.example.com:55422/postgres",
    SCHOOL_ENVIRONMENT:"live",PRELAUNCH_EMAIL_ALLOWLIST:"person@example.com",QA_COLLISION_RUN_ID:run})){
    assert.throws(()=>productionBindings({...bindings,[key]:value}),undefined,key);
  }
});
test("production bindings do not propagate unapproved delivery or TLS overrides",()=>{
  const actual=productionBindings({...bindings,BREVO_API_KEY:"external",NODE_TLS_REJECT_UNAUTHORIZED:"0",DATABASE_TLS_CA_PEM:"untrusted"});
  for(const key of ["BREVO_API_KEY","NODE_TLS_REJECT_UNAUTHORIZED","DATABASE_TLS_CA_PEM"])assert.equal(actual[key],undefined);
});

test("the audit branch is eligible only for a manual Full in the exact repository",async()=>{
  const {fullPrefetchRefAllowed}=await import("./production-bindings.mjs");
  const audit={GITHUB_REF:"refs/heads/qa/native-ui-v3-static-audit",GITHUB_REPOSITORY:"ahmedmohameda7222-ship-it/Madrasty-el-arabia",GITHUB_EVENT_NAME:"workflow_dispatch"};
  assert.equal(fullPrefetchRefAllowed(audit),true);
  assert.equal(fullPrefetchRefAllowed({...audit,GITHUB_REPOSITORY:"fork/Madrasty-el-arabia"}),false);
  assert.equal(fullPrefetchRefAllowed({...audit,GITHUB_EVENT_NAME:"push"}),false);
  assert.equal(fullPrefetchRefAllowed({...audit,GITHUB_REF:"refs/heads/main"}),false);
  assert.equal(fullPrefetchRefAllowed({...audit,GITHUB_REF:"refs/heads/qa/native-ui-v3-acceptance-closure",GITHUB_EVENT_NAME:"push"}),true);
});
