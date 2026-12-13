import {execFileSync,spawn} from "node:child_process";
import {createHash} from "node:crypto";
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {homedir} from "node:os";
import {parseEnv} from "node:util";
import {get} from "node:https";
import {setTimeout as delay} from "node:timers/promises";
import assert from "node:assert/strict";
import postgres from "postgres";
import {productionBindings,productionOrigin} from "./production-bindings.mjs";
import {localCertificates,loopbackProxy} from "./production-transport.mjs";
import {assessJourneyReport} from "./acceptance-budget.mjs";
import {productionSlices,journeys,standardProductionSlices,standardAcceptanceGroups} from "./production-shards.mjs";

// Deliberately refuse developer machines, self-hosted runners and nonlocal
// bindings: this job configures certificates on a disposable fixture DB only.
assert.equal(process.env.GITHUB_ACTIONS,"true");
assert.equal(process.env.RUNNER_ENVIRONMENT,"github-hosted");
assert.equal(process.env.RUNNER_OS,"Linux");
assert.ok(process.env.RUNNER_TEMP&&process.env.LOCALAPPDATA);
assert.notEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED,"0");
const compactPrefetch=process.env.QA_V3_COMPACT_PREFETCH_DIAGNOSTIC==="1";
if(compactPrefetch){
  const event=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,"utf8"));
  if(process.env.QA_V3_COMPACT_PREFETCH_FULL==="true"){
    assert.equal(process.env.GITHUB_WORKFLOW,"CI 04 - V3 Final Acceptance");
    assert.ok(["refs/heads/feat/native-ui-v3-implementation-2026-12-12","refs/heads/qa/native-ui-v3-acceptance-closure"].includes(process.env.GITHUB_REF));
    assert.ok(["push","workflow_dispatch"].includes(process.env.GITHUB_EVENT_NAME));
    if(process.env.GITHUB_EVENT_NAME==="push"){
      assert.equal(event.after,process.env.GITHUB_SHA);
      assert.equal(event.head_commit?.message,"V3_FULL_ACCEPTANCE");
    }
  }else{
    assert.equal(process.env.GITHUB_WORKFLOW,"V3 isolated production prefetch diagnostic");
    assert.equal(process.env.GITHUB_EVENT_NAME,"push");
    assert.equal(process.env.GITHUB_REF,"refs/heads/qa/native-ui-v3-acceptance-closure");
    assert.equal(event.after,process.env.GITHUB_SHA);
    assert.equal(event.head_commit?.message,"V3_CASE_N02_AND_NATIVE_INBOX_GEOMETRY");
  }
}
const container="supabase_db_madrasty_final_qa";
const workdir=join(process.env.LOCALAPPDATA,"MadrastyBuild/qa-supabase");
const command=(file,args,options={})=>execFileSync(file,args,{encoding:"utf8",...options});
const identity=command("docker",["inspect","--format",'{{ index .Config.Labels "com.supabase.cli.project" }}|{{ index .Config.Labels "com.supabase.cli.workdir" }}',container]).trim();
assert.equal(identity,`madrasty_final_qa|${workdir}`,"refuse to modify any other database container");
const bindings=productionBindings(parseEnv(readFileSync("qa/.env.local","utf8")));
const dir=mkdtempSync(join(process.env.RUNNER_TEMP,"madrasty-production-"));
const env={...process.env,...bindings};
for(const name of ["BREVO_API_KEY","RESEND_API_KEY","FCM_SERVICE_ACCOUNT_B64","WEB_PUSH_PRIVATE_KEY","WEB_PUSH_PUBLIC_KEY","SCHOOL_EMAIL_PROVIDER","NODE_TLS_REJECT_UNAUTHORIZED"])delete env[name];
const dbCommand=sql=>command("docker",["exec",container,"psql","-X","-v","ON_ERROR_STOP=1","-U","supabase_admin","-d","postgres","-Atqc",sql]).trim();
const run=(file,args,childEnv=env)=>new Promise((resolve,reject)=>{
  const child=spawn(file,args,{stdio:"inherit",env:childEnv});child.once("error",reject);
  child.once("exit",(code,signal)=>code===0?resolve():reject(Error(`${file} exited ${code??signal}`)));
});
const health=ca=>new Promise((resolve,reject)=>{
  const req=get(productionOrigin+"/api/v1/health",{ca,timeout:5000},res=>{res.resume();resolve(res.statusCode===200);});
  req.on("error",reject);req.on("timeout",()=>req.destroy(Error("health timeout")));
});
function verifyApplicationTls(){
  const [total,encrypted]=dbCommand("select count(*)::text || ':' || count(*) filter (where s.ssl)::text from pg_stat_activity a join pg_stat_ssl s using(pid) where a.usename = 'madrasty_qa_runtime'").split(":").map(Number);
  assert.ok(total>0&&total===encrypted,"actual app runtime connections must all use TLS");
  console.log(`Verified ${encrypted}/${total} actual application database connections use TLS`);
  return {encrypted,total};
}
let next,proxy;
const trustFile="/usr/local/share/ca-certificates/madrasty-isolated-qa.crt";
let trusted=false,nssTrusted=false;
const nss=join(homedir(),".pki/nssdb");
try{
  const certificates=localCertificates(dir);
  const ca=readFileSync(certificates.ca,"utf8");
  env.DATABASE_TLS_CA_PEM=ca;env.NODE_EXTRA_CA_CERTS=certificates.ca;
  // Establish trust on the ephemeral runner, including Chromium's NSS store.
  command("sudo",["install","-m","0644",certificates.ca,trustFile]);trusted=true;
  command("sudo",["update-ca-certificates"],{stdio:"ignore"});
  mkdirSync(nss,{recursive:true});
  if(!existsSync(join(nss,"cert9.db")))command("certutil",["-N","-d","sql:"+nss,"--empty-password"]);
  command("certutil",["-A","-d","sql:"+nss,"-n","Madrasty isolated QA CA","-t","C,,","-i",certificates.ca]);nssTrusted=true;
  const dbCert="/tmp/madrasty-readiness-db.pem",dbKey="/tmp/madrasty-readiness-db.key";
  command("docker",["cp",certificates.db.cert,`${container}:${dbCert}`]);
  command("docker",["cp",certificates.db.key,`${container}:${dbKey}`]);
  command("docker",["exec","--user","root",container,"chown","postgres:postgres",dbCert,dbKey]);
  command("docker",["exec","--user","root",container,"chmod","0600",dbKey]);
  dbCommand(`alter system set ssl_cert_file = '${dbCert}'`);
  dbCommand(`alter system set ssl_key_file = '${dbKey}'`);
  dbCommand("alter system set ssl = 'on'");
  assert.equal(dbCommand("select pg_reload_conf()"),"t");
  let tlsReady=false,lastTlsCode="not_connected";
  for(let attempt=0;attempt<10&&!tlsReady;attempt++){
    const sql=postgres(bindings.DATABASE_URL,{ssl:{ca,rejectUnauthorized:true},max:1,prepare:false,connect_timeout:5});
    try{const [row]=await sql`select ssl from pg_stat_ssl where pid=pg_backend_pid()`;tlsReady=row?.ssl===true;lastTlsCode=tlsReady?"verified":"unencrypted";}
    catch(error){
      // Report only a restricted error code: driver diagnostics can contain credentials.
      const code=String(error?.code??"");
      lastTlsCode=/^[A-Z0-9_]{1,60}$/.test(code)?code:"unknown_error";
    }
    finally{await sql.end({timeout:5});}
    if(!tlsReady)await delay(1000);
  }
  if(!tlsReady)console.error(`Database TLS probe: ${lastTlsCode}; PostgreSQL ssl=${dbCommand("show ssl")}`);
  assert.ok(tlsReady,"restricted runtime login must establish verified database TLS");
  // Distinct certificates for the browser-facing HTTPS proxy and PostgreSQL.
  // The actual application runs with its normal production cookie/DB checks.
  const appEnv={...env,NODE_ENV:"production"};
  await run("pnpm",["build:web"],appEnv);
  next=spawn("pnpm",["--filter","@madrasty/web","exec","next","start","--hostname","127.0.0.1","--port","4300"],{stdio:"inherit",env:appEnv,detached:true});
  proxy=loopbackProxy({...certificates.web,origin:productionOrigin,upstreamPort:4300});
  await new Promise((resolve,reject)=>proxy.once("error",reject).listen(4301,"127.0.0.1",resolve));
  let ready=false;
  for(let attempt=0;attempt<30&&!ready;attempt++){
    if(next.exitCode!==null)throw Error("Production Next server exited");
    ready=await health(ca).catch(()=>false);if(!ready)await delay(2000);
  }
  assert.ok(ready,"production HTTPS health endpoint unavailable");
  const slice=process.env.QA_PRODUCTION_SLICE;
  if(compactPrefetch){
    assert.equal(slice,undefined,"Use only the explicit diagnostic selection");
    assert.equal(command("git",["rev-parse","HEAD"]).trim(),process.env.GITHUB_SHA);
    const selected=join(dir,"selected-n02.json"),rawPath="qa-artifacts/ui-manifests/n02-production-prefetch-wa.json";
    const {checkWebResult}=await import("../ci/web-result.mjs");
    const {n02Selection,exactN02BrowserWitness}=await import("../ci/evidence-canonical-link-final.mjs");
    await run("pnpm",["qa:web","--project=chromium","--trace=off","--retries=0","--reporter=line,./qa/ci/web-evidence-reporter.mjs",
      "--output",join(process.env.RUNNER_TEMP,"n02-production-prefetch"),"ui-n02-production-prefetch.spec.ts"],
      {...env,QA_WEB_RESULT_FILE:selected});
    const result=checkWebResult(JSON.parse(readFileSync(selected,"utf8")),1,n02Selection);
    const tls=verifyApplicationTls();
    const bytes=readFileSync(rawPath);
    exactN02BrowserWitness(process.env.GITHUB_SHA,JSON.parse(bytes.toString("utf8")));
    writeFileSync("qa-artifacts/ui-manifests/n02-production-prefetch-sealed.json",JSON.stringify({
      caseId:"UI-T04-06",candidate:process.env.GITHUB_SHA,compiledNextLoopback:true,tls,result,
      rawSha256:createHash("sha256").update(bytes).digest("hex"),
    }));
    console.log("Verified locked signed compact compiled Next prefetch, scoped pending/history and loopback TLS receipt.");
  }else if(slice&&slice!=="legacy"){
    const strict=process.env.QA_PR43_PERFORMANCE==="1";
    const baseline=process.env.QA_PERFORMANCE_BASELINE==="1";
    const profile=process.env.QA_UNIFIED_PROFILE_ACCEPTANCE==="1";
    assert.ok((strict?productionSlices():standardProductionSlices(profile,baseline)).includes(slice),"Unknown production comparison slice");
    const [kind,browser,part,role,batch]=slice.split("-");
    if(kind==="session"){
      await run("pnpm",["qa:web","--project=chromium","--trace","retain-on-failure","--output","qa-artifacts/performance/traces/session","ui-production-session.spec.ts"]);
    }else if(kind==="api"){
      await run("pnpm",["exec","tsx","--env-file-if-exists=qa/.env.local","--test","qa/performance/api-baseline.test.ts"],{...env,QA_PERFORMANCE_API_PERSONA:browser});
    }else if(kind==="standard"){
      assert.equal(strict,false);
      const args=["qa:web","--project="+browser,"--trace","retain-on-failure","--output","qa-artifacts/performance/traces/"+slice];
      if(part==="nav"){
        assert.equal(browser,"chromium");
        await run("pnpm",[...args,"ui-performance.spec.ts","--grep","record mobile navigation timings: "+batch+"$"],{...env,QA_PERFORMANCE_NETWORK:role});
      }else{
        assert.ok(!baseline,"Candidate-only standard acceptance");
        const [specs,grep]=standardAcceptanceGroups[part];
        await run("pnpm",[...args,"--timeout=120000",...specs,"--grep",grep]);
      }
    }else if(kind==="nav"){
      await run("pnpm",["qa:web","--project="+browser,"--trace","retain-on-failure","--output","qa-artifacts/performance/traces/"+slice,"ui-performance.spec.ts","--grep","record mobile navigation timings: "+role+"$"],
        {...env,QA_PERFORMANCE_NETWORK:part,QA_PERFORMANCE_SAMPLE_BATCH:batch});
    }else if(kind==="journey"){
      const [spec,grep]=journeys[part];
      const report=join(process.cwd(),"qa-artifacts/performance",browser+"-"+spec+".json");
      mkdirSync(join(process.cwd(),"qa-artifacts/performance"),{recursive:true});
      await run("pnpm",["qa:web","--project="+browser,"--trace","retain-on-failure","--repeat-each=5","--retries=0","--reporter=line,json","--output","qa-artifacts/performance/traces/"+slice,spec,"--grep",grep],{...env,PLAYWRIGHT_JSON_OUTPUT_FILE:report});
      assert.ok(assessJourneyReport(JSON.parse(readFileSync(report,"utf8")),5).pass,"Five independent successful repetitions required in each of four shards");
    }else if(kind==="invariants"){
      assert.ok(!baseline,"Candidate-only invariants");
      await run("pnpm",["qa:web","--project="+browser,"--trace","retain-on-failure","--output","qa-artifacts/performance/traces/"+slice,"ui-pr43-performance.spec.ts","ui-guardian-children.spec.ts"]);
    }else throw Error("Unsupported slice");
    verifyApplicationTls();
    mkdirSync("qa-artifacts/performance",{recursive:true});
    writeFileSync("qa-artifacts/performance/production-slice.json",JSON.stringify({
      slice,revision:baseline?"baseline":"candidate",head:command("git",["rev-parse","HEAD"]).trim(),harnessSha:process.env.QA_PERFORMANCE_HARNESS_SHA
    }));
  }else if(process.env.QA_NOTIFICATION_ACCEPTANCE==="1"){
    // Measure cold notification navigation on the real compiled application,
    // with the same trusted local HTTPS/TLS setup and without providers.
    const selected=process.env.QA_ACCEPTANCE_BROWSER;
    if(selected)assert.ok(["chromium","webkit"].includes(selected),"Unknown notification browser");
    const failures=[];
    for(const browser of selected?[selected]:["chromium","webkit"]){
      try{
        await run("pnpm",["qa:web","--project="+browser,"--timeout=120000","--trace","retain-on-failure",
          "--output",join(process.env.RUNNER_TEMP,"notification-production",browser),"ui-notification-reliability.spec.ts"]);
      }catch(error){failures.push(new Error(browser+" production notification acceptance failed",{cause:error}));}
      verifyApplicationTls();
    }
    if(failures.length)throw new AggregateError(failures,"Notification production acceptance failed");
  }else if(process.env.QA_UNIFIED_ROLES_ACCEPTANCE==="1"){
    // Run the same full browser acceptance suite on the compiled app. This
    // avoids Next dev HMR restarting navigations in WebKit. The isolated HTTPS
    // proxy, secure session cookies and DB TLS are unchanged.
    const browser=process.env.QA_ACCEPTANCE_BROWSER;
    assert.ok(browser==="chromium"||browser==="webkit","Expected an explicit supported acceptance browser");
    const groups=[
      ["admin-workflows",["ui-admin-family-finance.spec.ts","ui-admin-shared-contact.spec.ts","ui-delegated-admin.spec.ts"]],
      ["unified-roles",["ui-unified-roles.spec.ts","ui-contact-refresh.spec.ts","ui-guardian-children.spec.ts","ui-communication-chat.spec.ts","ui-account-profile.spec.ts","ui-parent-teacher-polish.spec.ts"]]
    ];
    const selected=process.env.QA_ACCEPTANCE_SPEC;
    assert.ok(!selected||groups.some(([,specs])=>specs.includes(selected)),"Unknown compiled acceptance spec");
    const failures=[];
    for(const [name,allSpecs] of groups){
      const specs=selected?allSpecs.filter(spec=>spec===selected):allSpecs;
      if(!specs.length)continue;
      try{
        await run("pnpm",["qa:web","--project="+browser,"--timeout=120000","--trace","retain-on-failure",
          "--output",join(process.env.RUNNER_TEMP,"MadrastyBuild/qa-supabase/playwright",name),...specs],
          {...env,QA_SCREENSHOTS_ONLY:"1"});
      }catch(error){failures.push(new Error(browser+" "+name+" failed",{cause:error}));}
      verifyApplicationTls();
    }
    if(failures.length)throw new AggregateError(failures,"Unified roles production-build acceptance failed");
  }else if(process.env.QA_NATIVE_REFERENCE_BATCH==="wi-choice-press"){
    assert.equal(process.env.QA_ACCEPTANCE_BROWSER,"webkit");
    const report=join(process.env.RUNNER_TEMP,"native-reference-production");
    const selected=join(report,"wi-choice-press-selection.json");
    mkdirSync(report,{recursive:true});
    const {checkWebResult}=await import("../ci/web-result.mjs");
    const verifySelected=()=>checkWebResult(JSON.parse(readFileSync(selected,"utf8")),1,
      "91ec2553256288fc859668525fca26edb4fd64d3438d772726140cc150cf7095");
    try{
      await run("pnpm",["qa:web","--project=webkit","--trace=off","--retries=0","--reporter=./qa/ci/web-evidence-reporter.mjs",
        "ui-native-v3-wi-choice-press.spec.ts"],{...env,QA_V3_WI_CHOICE_PRESS:"1",QA_WI_CHOICE_REPORT_DIR:report,QA_WEB_RESULT_FILE:selected});
    }catch(error){
      // A red should emit only the bounded source-site diagnostic, never
      // fixture data or Playwright locator/browser trace contents.
      if(existsSync(selected))verifySelected();
      throw error;
    }
    verifySelected();
    const result=JSON.parse(readFileSync(join(report,"wi-choice-press-diagnostic.json"),"utf8"));
    const approvedRevision=process.env.QA_WI_CHOICE_APP_SHA??process.env.GITHUB_SHA;
    assert.ok([process.env.GITHUB_SHA,"1821d9f47fffa7729badf8465ed875225d442163"].includes(approvedRevision));
    assert.equal(result.sha,approvedRevision);
    const {verifyWiChoicePressRun}=await import("./verify-wi-choice-press-pairs.mjs");
    verifyWiChoicePressRun(result);
    verifyApplicationTls();
    console.log("Verified 20 bounded WI authorized child-choice warm diagnostics; exact paired evidence remains required.");
  }else if(process.env.QA_NATIVE_REFERENCE_BATCH==="g5-dense-roster"){
    assert.equal(process.env.QA_ACCEPTANCE_BROWSER,"chromium");
    const report=join(process.env.RUNNER_TEMP,"native-reference-production");
    await run("pnpm",["qa:web","--project=chromium","--trace=off","--retries=0",
      "ui-native-v3-dense-roster.spec.ts"],{...env,QA_V3_DENSE_ROSTER:"1",QA_G5_REPORT_DIR:report});
    const result=JSON.parse(readFileSync(join(report,"dense-roster-diagnostic.json"),"utf8"));
    assert.equal(result.phase,"diagnostic-not-paired");
    const approvedG5Revision=process.env.QA_G5_APP_SHA??process.env.GITHUB_SHA;
    assert.ok([process.env.GITHUB_SHA,"1821d9f47fffa7729badf8465ed875225d442163"].includes(approvedG5Revision));
    assert.equal(result.sha,approvedG5Revision);
    assert.equal(result.loaded,140);
    const g5Profile=process.env.QA_G5_ROSTER_PROFILE??"compact-wheel";
    assert.ok(["compact-wheel","desktop-web","android-web"].includes(g5Profile));
    assert.deepEqual([result.environment.profile,result.environment.width,result.environment.height],
      g5Profile==="desktop-web"?["dense-roster-wd",1280,900]:g5Profile==="android-web"?["dense-roster-wa",390,844]:["dense-roster",390,844]);
    assert.equal(result.warmups,3);
    assert.equal(result.samples.length,20);
    assert.ok(result.samples.every(sample=>sample.frameGapsMs.length===12&&Number.isFinite(sample.feedbackMs)));
    verifyApplicationTls();
    console.log("Verified 140 real synthetic grade rows and 20 raw diagnostics; paired CR-10 is not yet qualified.");
  }else if(process.env.QA_NATIVE_REFERENCE_ACCEPTANCE==="1"){
    // Dedicated branch acceptance, over the exact same production HTTPS/TLS harness.
    // No development prewarming and no relaxation of the cold navigation bounds.
    const failures=[];
    const selectedBrowser=process.env.QA_ACCEPTANCE_BROWSER;
    const batch=process.env.QA_NATIVE_REFERENCE_BATCH;
    const checkIdentity=process.env.QA_V3_COMPILED_REFERENCE_EVIDENCE==="1";
    const referenceExpected=[4,1,2,1,3];
    const referenceLock=checkIdentity?JSON.parse(readFileSync(new URL("../ci/compiled-reference-navigation-lock.json",import.meta.url),"utf8")):undefined;
    const {checkWebResult}=checkIdentity?await import("../ci/web-result.mjs"):{};
    const verified=[];
    assert.ok(!selectedBrowser||["chromium","webkit"].includes(selectedBrowser),"Unknown browser");
    const profileAdapter=batch?.match(/^profile-own-(ios|android|web)$/)?.[1];
    const financeQuick=batch?.match(/^finance-quick-shell-(android|ios|web)$/)?.[1];
    const financeAdapter=financeQuick??batch?.match(/^finance-task-shell-(android|web)$/)?.[1];
    assert.ok(batch===undefined||/^[0-4]$/.test(batch)||batch==="session-current"||batch==="profile-own"||batch==="nav-parent-finance"||batch==="nav-parent-capture"||batch==="nav-parent-back-geometry"||batch==="profile-busy"||batch==="grade-busy"||batch==="grade-individual-busy"||batch==="attendance-browser-history"||batch==="grade-dirty-history"||profileAdapter||financeAdapter,"Unknown native reference phase");
    if(financeAdapter){
      assert.equal(selectedBrowser,financeAdapter==="ios"?"webkit":"chromium");
      assert.ok(checkIdentity,"Exact compiled Finance shell identity required");
      const result=join(dir,"compiled-"+batch+".json");
      await run("pnpm",["qa:web","--project="+selectedBrowser,"--trace=off","--retries=0",
        "--reporter=line,./qa/ci/web-evidence-reporter.mjs","ui-finance-populated.spec.ts",
        "--grep","UI-T04-04 staged payment amount requires explicit discard before returning to invoice$"],
        {...env,QA_WEB_RESULT_FILE:result,QA_V3_PAYMENT_PROFILE:financeAdapter,QA_V3_FINANCE_TASK_SHELL:"1",
          ...(financeQuick?{QA_V3_FINANCE_QUICK_SHELL:"1"}:{})});
      const proof=JSON.parse(readFileSync(result,"utf8"));
      const lock=JSON.parse(readFileSync(new URL("../ci/web-selection-lock.json",import.meta.url),"utf8"))["payment-task-shell-"+financeAdapter];
      assert.equal(lock.length,1);
      checkWebResult(proof,1,lock[0]);
      const evidence=join(process.env.RUNNER_TEMP,"native-reference-production");
      mkdirSync(evidence,{recursive:true});
      const screenshots=["dirty","caller"].map(state=>{
        const name=(financeQuick?"finance-quick-":"finance-task-")+financeAdapter+"-"+state+".png";
        const png=readFileSync(join("qa-artifacts/ui-after",name));
        assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")));
        writeFileSync(join(evidence,name),png);
        return {path:name,sha256:createHash("sha256").update(png).digest("hex")};
      });
      verified.push({browser:selectedBrowser,batch,selected:proof.selected,digest:proof.selectionDigest,screenshots});
      verifyApplicationTls();
    }else if(batch==="profile-own"||profileAdapter){
      assert.ok(selectedBrowser&&checkIdentity,"Exact compiled profile identity required");
      if(profileAdapter)assert.equal(selectedBrowser,profileAdapter==="ios"?"webkit":"chromium");
      const result=join(dir,"compiled-own-profile-"+selectedBrowser+".json");
      await run("pnpm",["qa:web","--project="+selectedBrowser,"--trace=off","--retries=0",
        "--reporter=line,./qa/ci/web-evidence-reporter.mjs","ui-account-profile.spec.ts",
         "--grep","header opens read-only own profile and saves/cancels changes$"],{...env,QA_WEB_RESULT_FILE:result,
          ...(profileAdapter?{QA_V3_OWN_PROFILE_ADAPTER:profileAdapter}:{})});
      const proof=JSON.parse(readFileSync(result,"utf8"));
      const lock=JSON.parse(readFileSync(new URL("../ci/compiled-own-profile-lock.json",import.meta.url),"utf8"));
      assert.match(lock[selectedBrowser],/^[a-f0-9]{64}$/);
      checkWebResult(proof,3,lock[selectedBrowser]);
      verified.push({browser:selectedBrowser,batch,selected:proof.selected,digest:proof.selectionDigest});
      verifyApplicationTls();
    }else if(batch==="nav-parent-finance"||batch==="nav-parent-capture"||batch==="nav-parent-back-geometry"){
      assert.ok(selectedBrowser&&checkIdentity,"Exact compiled parent continuity identity required");
      const finance=batch==="nav-parent-finance";
      const backOnly=batch==="nav-parent-back-geometry";
      const result=join(dir,"compiled-"+batch+"-"+selectedBrowser+".json");
      const screenshotDir=join(process.env.RUNNER_TEMP,"native-reference-production","captures");
      await run("pnpm",["qa:web","--project="+selectedBrowser,"--trace=off","--retries=0",
        ...(!finance?["--output",screenshotDir]:[]),
        "--reporter=line,./qa/ci/web-evidence-reporter.mjs",finance?"ui-final-parent-finance.spec.ts":"ui-native-reference-capture.spec.ts",
        "--grep",finance?"guardian Kinder opens the single two-tab finance workspace$":"capture authenticated parent root and academic states$"],
        {...env,QA_WEB_RESULT_FILE:result,...(backOnly?{QA_V3_REFERENCE_FINANCE_BACK_ONLY:"1"}:{})});
      const proof=JSON.parse(readFileSync(result,"utf8"));
      const lock=referenceLock[finance?"parent-finance":"parent-capture"][selectedBrowser];
      assert.match(lock,/^[a-f0-9]{64}$/);
      checkWebResult(proof,1,lock);
      const screenshots=finance?[]:(await import("../ci/compiled-reference-image-evidence.mjs"))
        .collectReferenceImages(screenshotDir,backOnly?"parent-back":"parent").map(shot=>({...shot,path:"captures/"+shot.path}));
      verified.push({browser:selectedBrowser,batch,selected:proof.selected,digest:proof.selectionDigest,...(!finance?{screenshots}:{})});
      verifyApplicationTls();
    }else if(batch==="profile-busy"||batch==="grade-busy"||batch==="grade-individual-busy"||batch==="attendance-browser-history"||batch==="grade-dirty-history"){
      assert.equal(selectedBrowser,"webkit");
      assert.ok(checkIdentity,"Exact compiled busy editor identity required");
      const profile=batch==="profile-busy",attendance=batch==="attendance-browser-history";
      const result=join(dir,"compiled-webkit-"+batch+".json");
      const adapterEnv=profile?{QA_V3_OWN_PROFILE_ADAPTER:"ios",QA_V3_PROFILE_BUSY_COMPILED:"1"}:
        attendance?{QA_V3_EDITOR_WEB_PROFILE:"ios",QA_V3_ATTENDANCE_REAL_HISTORY:"1",QA_V3_ATTENDANCE_HISTORY_COMPILED:"1"}:
        {QA_V3_EDITOR_WEB_PROFILE:"ios",QA_V3_GRADE_BUSY_COMPILED:"1",...(batch==="grade-busy"?{QA_V3_GRADE_PENDING_BACK:"1"}:batch==="grade-dirty-history"?{QA_V3_GRADE_DIRTY_HISTORY:"1"}:{QA_V3_GRADE_PENDING_INDIVIDUAL:"1"})};
      const spec=profile?"ui-profile-dirty-exit.spec.ts":attendance?"ui-teacher-attendance-polish.spec.ts":"ui-teacher-academic-polish.spec.ts";
      const title=profile?"UI-T04-05 pending Profile save blocks shell Back until the real write resolves$":
        attendance?"Teacher iPhone roster saves above the tab bar and keeps navigation tappable$":"Teacher can open a homework roster and save zero without grading the second pupil$";
      await run("pnpm",["qa:web","--project=webkit","--trace=off","--retries=0",
        "--reporter=line,./qa/ci/web-evidence-reporter.mjs",spec,"--grep",title],
        {...env,...adapterEnv,QA_WEB_RESULT_FILE:result});
      const proof=JSON.parse(readFileSync(result,"utf8"));
      const lock=JSON.parse(readFileSync(new URL("../ci/web-selection-lock.json",import.meta.url),"utf8"))[batch+"-ios"];
      assert.equal(lock.length,1);
      checkWebResult(proof,1,lock[0]);
      const name=profile?"profile-save-held-ios.png":attendance?"attendance-browser-history-ios.png":
        batch==="grade-busy"?"grade-save-held-ios.png":batch==="grade-dirty-history"?"grade-dirty-history-ios.png":"grade-individual-save-held-ios.png";
      const png=readFileSync(join("qa-artifacts/ui-after",name));
      assert.ok(png.length>=33&&png.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")));
      const evidence=join(process.env.RUNNER_TEMP,"native-reference-production");
      mkdirSync(evidence,{recursive:true});
      writeFileSync(join(evidence,name),png);
      verified.push({browser:selectedBrowser,batch,selected:proof.selected,digest:proof.selectionDigest,screenshots:[{path:name,sha256:createHash("sha256").update(png).digest("hex")}]});
      verifyApplicationTls();
    }else if(batch==="session-current"){
      assert.equal(selectedBrowser,"webkit");
      assert.ok(checkIdentity,"Exact compiled identity required");
      const result=join(dir,"compiled-webkit-current-session.json");
      await run("pnpm",["qa:web","--project=webkit","--trace=off","--retries=0",
        "--reporter=line,./qa/ci/web-evidence-reporter.mjs","ui-contact-refresh.spec.ts",
        "--grep","settings signs out only the current session$"],{...env,QA_WEB_RESULT_FILE:result});
      const proof=JSON.parse(readFileSync(result,"utf8"));
      const lock=JSON.parse(readFileSync(new URL("../ci/web-selection-lock.json",import.meta.url),"utf8"));
      assert.equal(lock["contact-session-webkit-current"].length,1);
      checkWebResult(proof,1,lock["contact-session-webkit-current"][0]);
      verified.push({browser:"webkit",batch,selected:proof.selected,digest:proof.selectionDigest});
      verifyApplicationTls();
    }else for(const browser of selectedBrowser?[selectedBrowser]:["chromium","webkit"]){
      for(const [index,[specs,grep]] of [
        [["ui-more-back.spec.ts","ui-final-parent-finance.spec.ts"],"guardian finance starts|guardian Kinder opens|German More navigation"],
        [["ui-native-reference-overlay.spec.ts"],"guardian overlays"],
        [["ui-native-reference-capture.spec.ts"],"capture authenticated Kinder reference evidence|capture authenticated parent root and academic states"],
        [["ui-account-profile.spec.ts"],"guardian settings contain only app preferences"],
        [["ui-guardian-native-home.spec.ts","ui-guardian-children.spec.ts"],"Parent home keeps the whole identity|Multi-child parent Home|guardian report link remains usable"]
      ].entries()){
        if(batch!==undefined&&index!==Number(batch))continue;
        try{
          const output=join(process.env.RUNNER_TEMP,"native-reference-production",browser,specs[0]);
          const args=["qa:web","--project="+browser,"--output",output,...specs,"--grep",grep];
          if(checkIdentity){
            const result=join(dir,`compiled-reference-${browser}-${index}.json`);
            args.push("--trace=off","--retries=0","--reporter=line,./qa/ci/web-evidence-reporter.mjs");
            await run("pnpm",args,{...env,QA_WEB_RESULT_FILE:result});
            const proof=JSON.parse(readFileSync(result,"utf8"));
            assert.match(referenceLock[browser]?.[index],/^[a-f0-9]{64}$/);
            checkWebResult(proof,referenceExpected[index],referenceLock[browser][index]);
            const screenshots=index===2?(await import("../ci/compiled-reference-image-evidence.mjs"))
              .collectReferenceImages(output,"phase-two").map(shot=>({...shot,path:browser+"/"+specs[0]+"/"+shot.path})):[];
            verified.push({browser,batch:index,selected:proof.selected,digest:proof.selectionDigest,...(index===2?{screenshots}:{})});
          }else await run("pnpm",args);
        }
        catch(error){failures.push(new Error(browser+" "+specs.join(",")+" failed",{cause:error}));}
      }
      verifyApplicationTls();
    }
    if(failures.length)throw new AggregateError(failures,"Native reference production acceptance failed");
    if(checkIdentity){
      const path=join(process.env.RUNNER_TEMP,"native-reference-production");
      mkdirSync(path,{recursive:true});
      writeFileSync(join(path,"verified.json"),JSON.stringify({candidate:process.env.GITHUB_SHA,productionTls:true,verified}));
    }
  }else if(process.env.QA_PR43_PERFORMANCE==="1"){
    // PR43 baseline and candidate use identical diagnostics on the real compiled app.
    // Keep failures visible and continue collecting independent scenarios.
    const failures=[];
    const capture=async (label,args,childEnv=env)=>{
      try{await run("pnpm",args,childEnv);}
      catch(error){failures.push(new Error(label+" failed",{cause:error}));}
    };
    await capture("production session",["qa:web","--project=chromium","--trace","retain-on-failure","--output","qa-artifacts/performance/traces/session","ui-production-session.spec.ts"]);
    await capture("protected API",["exec","tsx","--env-file-if-exists=qa/.env.local","--test","qa/performance/api-baseline.test.ts"]);
    verifyApplicationTls();
    for(const browser of ["chromium","webkit"]){
      // CDP network shaping is Chromium-only. Do not label WebKit as throttled.
      for(const network of browser==="chromium"?["normal","throttled"]:["normal"]){
        await capture(browser+" "+network,["qa:web","--project="+browser,"--trace","retain-on-failure","--output","qa-artifacts/performance/traces/"+browser+"-"+network,"ui-performance.spec.ts"],{...env,QA_PERFORMANCE_NETWORK:network});
        verifyApplicationTls();
      }
      for(const [spec,grep] of [
        ["ui-more-back.spec.ts","guardian finance starts in Kinder"],
        ["ui-navigation-pending.spec.ts","opening Students does not dispatch a redundant router history update"],
        ["ui-guardian-native-home.spec.ts","Parent home keeps the whole identity and the child hub presents all scoped actions once"]
      ]){
        // Each repetition gets a new browser context and the scenario's own
        // seeded fixture. No retries or skip credit; keep the exact assertions.
        const report=join(process.cwd(),"qa-artifacts/performance",browser+"-"+spec+".json");
        mkdirSync(join(process.cwd(),"qa-artifacts/performance"),{recursive:true});
        rmSync(report,{force:true});
        await capture(browser+" "+spec,["qa:web","--project="+browser,"--trace","retain-on-failure",
          "--repeat-each=20","--retries=0","--reporter=line,json","--output","qa-artifacts/performance/traces/"+browser+"-"+spec,spec,"--grep",grep],
          {...env,PLAYWRIGHT_JSON_OUTPUT_FILE:report});
        try{
          const acceptance=assessJourneyReport(JSON.parse(readFileSync(report,"utf8")));
          console.log("CRITICAL JOURNEY ACCEPTANCE "+JSON.stringify({browser,spec,...acceptance}));
          assert.ok(acceptance.pass,"twenty independent successful repetitions required");
        }catch(error){failures.push(new Error(browser+" "+spec+" repetition evidence failed",{cause:error}));}
      }
      if(process.env.QA_PERFORMANCE_BASELINE!=="1"){
        await capture(browser+" targeted request invariants",["qa:web","--project="+browser,"--trace","retain-on-failure","--output","qa-artifacts/performance/traces/"+browser+"-pr43","ui-pr43-performance.spec.ts","ui-guardian-children.spec.ts"]);
      }
      verifyApplicationTls();
    }
    if(failures.length)throw new AggregateError(failures,"PR43 production diagnostics failed");
  }else{
  await run("pnpm",["qa:web","--project=chromium","ui-production-session.spec.ts"]);
  await run("pnpm",["exec","tsx","--env-file-if-exists=qa/.env.local","--test","qa/performance/api-baseline.test.ts"]);
  verifyApplicationTls();
  for(const network of ["normal","throttled"]){
    await run("pnpm",["qa:web","--project=chromium","ui-performance.spec.ts"],{...env,QA_PERFORMANCE_NETWORK:network});
    verifyApplicationTls();
  }
  // Preserve identical benchmark measurements; candidate-only functional
  // diagnostic compares the exact failing WebKit direct Security interaction.
  if(process.env.QA_PERFORMANCE_BASELINE!=="1"){
    for(const browser of ["webkit","chromium"]){
      await run("pnpm",["qa:web","--project="+browser,"ui-navigation-pending.spec.ts","--grep","school navigation shows feedback while the next page is still loading"]);
      await run("pnpm",["qa:web","--project="+browser,"ui-more-back.spec.ts","--grep","direct visit: /ar/account/security|German More navigation works on mobile"]);
      await run("pnpm",["qa:web","--project="+browser,"ui-family-management.spec.ts","--grep","family mobile de 320 light"]);
      await run("pnpm",["qa:web","--project="+browser,"--timeout=120000","ui-guardian-native-home.spec.ts","ui-guardian-children.spec.ts","--grep","Parent home keeps the whole identity|Multi-child parent Home|guardian report link remains usable"]);
    }
    verifyApplicationTls();
    // Real production-mode account acceptance is additional, never a
    // replacement for the development suite or the baseline benchmarks.
    if(process.env.QA_UNIFIED_PROFILE_ACCEPTANCE==="1"){
      const failures=[];
      for(const browser of ["chromium","webkit"]){
        try{
          await run("pnpm",["qa:web","--project="+browser,"ui-account-profile.spec.ts","--grep","header opens read-only own profile|server rendered profile never offers|guardian edits the selected second child"]);
        }catch(error){failures.push(new Error(browser+" production profile acceptance failed",{cause:error}));}
        try{
          await run("pnpm",["qa:web","--project="+browser,"ui-admin-oversight.spec.ts","ui-work-queues-ready.spec.ts","--grep","Admin can open the monitoring dashboard directly|configured administrator sees scoped queue counts"]);
        }catch(error){failures.push(new Error(browser+" production admin navigation failed",{cause:error}));}
      }
      verifyApplicationTls();
      if(failures.length)throw new AggregateError(failures,"Production profile acceptance failed");
    }
  }
  }
}finally{
  if(next?.pid){try{process.kill(-next.pid,"SIGTERM");}catch{ /* Already stopped. */ }}
  if(proxy){proxy.closeAllConnections();await new Promise(resolve=>proxy.close(resolve));}
  if(nssTrusted)command("certutil",["-D","-d","sql:"+nss,"-n","Madrasty isolated QA CA"]);
  if(trusted){command("sudo",["rm","-f",trustFile]);command("sudo",["update-ca-certificates","--fresh"],{stdio:"ignore"});}
  rmSync(dir,{recursive:true,force:true});
}
