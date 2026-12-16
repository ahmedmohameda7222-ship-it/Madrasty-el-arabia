// Mirror the manual PR audit exception in both Full workflow callers.
export function fullPrefetchRefAllowed(env){
  return ["refs/heads/feat/native-ui-v3-implementation-2026-12-12","refs/heads/qa/native-ui-v3-acceptance-closure"].includes(env.GITHUB_REF)||
    (env.GITHUB_EVENT_NAME==="workflow_dispatch"&&env.GITHUB_REPOSITORY==="ahmedmohameda7222-ship-it/Madrasty-el-arabia"&&
      env.GITHUB_REF==="refs/heads/qa/native-ui-v3-static-audit");
}

export const productionOrigin="https://127.0.0.1:4301";
const devOrigin="http://127.0.0.1:4300";
const authOrigin="http://127.0.0.1:55421";
const databases={DATABASE_URL:"madrasty_qa_runtime",DELIVERY_WORKER_DATABASE_URL:"madrasty_qa_delivery",
  INVITE_WORKER_DATABASE_URL:"madrasty_qa_invite",QA_FIXTURE_DATABASE_URL:"madrasty_qa_fixture"};
const required=["QA_RUN_ID","QA_COLLISION_RUN_ID","QA_SEED_PASSWORD","QA_SERVICE_KEY","QA_ANON_KEY",
  "SUPABASE_AUTH_ADMIN_KEY","SUPABASE_MEDIA_ADMIN_KEY","SUPABASE_PUBLISHABLE_KEY","SCHOOL_WORKER_SECRET",
  "INVITATION_ENVELOPE_KEY","PRELAUNCH_EMAIL_ALLOWLIST"];

// Only the generated local fixture configuration may be promoted to production
// mode. Never inherit remote database options, mail providers or TLS overrides.
export function productionBindings(bindings){
  const check=(condition,key)=>{if(!condition)throw Error("Invalid isolated production binding: "+key);};
  for(const [key,value] of Object.entries({QA_PROJECT:"madrasty_final_qa",QA_ORIGIN:devOrigin,
    APP_ORIGIN:devOrigin,QA_AUTH:authOrigin,SUPABASE_URL:authOrigin,SCHOOL_ENVIRONMENT:"prelaunch"})){
    check(bindings[key]===value,key);
  }
  const result={QA_PROJECT:"madrasty_final_qa",QA_ORIGIN:productionOrigin,APP_ORIGIN:productionOrigin,
    QA_AUTH:authOrigin,SUPABASE_URL:authOrigin,SCHOOL_ENVIRONMENT:"prelaunch",QA_PERFORMANCE_MODE:"production"};
  for(const [key,user] of Object.entries(databases)){
    let url;try{url=new URL(bindings[key]);}catch{throw Error("Invalid isolated production binding: "+key);}
    check(url.protocol==="postgresql:"&&url.hostname==="127.0.0.1"&&url.port==="55422"&&
      url.username===user&&url.password&&url.pathname==="/postgres"&&!url.search&&!url.hash,key);
    result[key]=bindings[key];
  }
  for(const key of required){check(typeof bindings[key]==="string"&&bindings[key].length>0,key);result[key]=bindings[key];}
  const runs=[result.QA_RUN_ID,result.QA_COLLISION_RUN_ID];
  check(runs.every(run=>/^qa-[a-f0-9]{32}$/.test(run))&&runs[0]!==runs[1],"fixture namespaces");
  check(result.PRELAUNCH_EMAIL_ALLOWLIST.split(",").every(email=>runs.some(run=>email.startsWith(run+".")&&
    /^[a-z][a-z0-9-]{0,23}@madrasty\.invalid$/.test(email.slice(run.length+1)))),"fixture recipients");
  check(result.QA_SERVICE_KEY===result.SUPABASE_AUTH_ADMIN_KEY&&result.QA_SERVICE_KEY===result.SUPABASE_MEDIA_ADMIN_KEY&&
    result.QA_ANON_KEY===result.SUPABASE_PUBLISHABLE_KEY,"local Auth key pairing");
  return result;
}
