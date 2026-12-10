import assert from "node:assert/strict";
import {execFileSync,spawn} from "node:child_process";
import {copyFileSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {homedir} from "node:os";
import {parseEnv} from "node:util";
import {get} from "node:https";
import {setTimeout as delay} from "node:timers/promises";
import {productionBindings,productionOrigin as webOrigin} from "../performance/production-bindings.mjs";
import {localCertificates,loopbackProxy} from "../performance/production-transport.mjs";

const authOrigin="https://127.0.0.1:55425";
assert.equal(process.env.GITHUB_ACTIONS,"true");
assert.equal(process.env.RUNNER_ENVIRONMENT,"github-hosted");
assert.equal(process.env.RUNNER_OS,"Linux");
assert.ok(process.env.RUNNER_TEMP);
assert.equal(process.env.LOCALAPPDATA,process.env.RUNNER_TEMP);
assert.notEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED,"0");
const workdir=join(process.env.RUNNER_TEMP,"MadrastyBuild/qa-supabase");
const command=(file,args)=>{
  try{return execFileSync(file,args,{encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim();}
  catch{throw Error("Local native fixture command failed: "+file+" "+args[0]);}
};
const container="supabase_db_madrasty_final_qa";
assert.equal(command("docker",["inspect","--format",'{{ index .Config.Labels "com.supabase.cli.project" }}|{{ index .Config.Labels "com.supabase.cli.workdir" }}',container]),"madrasty_final_qa|"+workdir);
const local=parseEnv(readFileSync("qa/.env.local","utf8"));
const checked=productionBindings(local);
let status;
try{status=JSON.parse(command("supabase",["status","--workdir",workdir,"-o","json"]));}
catch{throw Error("Could not read the isolated CLI status");}
assert.ok(status.API_URL==="http://127.0.0.1:55421","Unexpected local Auth address");
assert.ok(typeof status.PUBLISHABLE_KEY==="string"&&status.PUBLISHABLE_KEY.startsWith("sb_publishable_"),"Local CLI must provide an actual publishable key");
const root=mkdtempSync(join(process.env.RUNNER_TEMP,"madrasty-native-auth-"));
const seedEnv={...process.env,...local};
const appEnv={...process.env,...checked,APP_ORIGIN:process.env.QA_NATIVE_VOICE_BROWSER?"http://127.0.0.1:4300":webOrigin,SUPABASE_URL:authOrigin,SUPABASE_PUBLISHABLE_KEY:status.PUBLISHABLE_KEY};
for(const env of [seedEnv,appEnv]){
  for(const name of ["QA_PERFORMANCE_MODE","NODE_ENV","DATABASE_TLS_CA_PEM","BREVO_API_KEY","RESEND_API_KEY","FCM_SERVICE_ACCOUNT_B64","WEB_PUSH_PRIVATE_KEY","WEB_PUSH_PUBLIC_KEY","SCHOOL_EMAIL_PROVIDER","NODE_TLS_REJECT_UNAUTHORIZED"])delete env[name];
}
const run=(file,args,env=process.env)=>new Promise((resolve,reject)=>{
  const child=spawn(file,args,{stdio:"inherit",env});
  child.once("error",()=>reject(Error("Could not run "+file)));
  child.once("exit",(code,signal)=>code===0?resolve():reject(Error(file+" exited "+(code??signal))));
});
const listen=(proxy,port)=>new Promise((resolve,reject)=>proxy.once("error",reject).listen(port,"127.0.0.1",resolve));
const read=(url,ca)=>new Promise((resolve,reject)=>{
  const request=get(url,{ca,timeout:5000},response=>{
    let body="";
    response.setEncoding("utf8");
    response.on("data",chunk=>{body+=chunk;if(body.length>128_000)response.destroy(Error("Oversized response"));});
    response.on("end",()=>resolve({status:response.statusCode,body}));
    response.on("error",reject);
  });
  request.on("error",reject);
  request.on("timeout",()=>request.destroy(Error("Local request timeout")));
});
let next,webProxy,authProxy;
const forwarded=[];
try{
  const certificates=localCertificates(root);
  const ca=readFileSync(certificates.ca,"utf8");
  appEnv.NODE_EXTRA_CA_CERTS=certificates.ca;
  mkdirSync(join(root,"res/raw"),{recursive:true});
  mkdirSync(join(root,"res/xml"),{recursive:true});
  mkdirSync(join(root,"assets"),{recursive:true});
  copyFileSync(certificates.ca,join(root,"res/raw/qa_loopback_ca.pem"));
  writeFileSync(join(root,"AndroidManifest.xml"),'<manifest xmlns:android="http://schemas.android.com/apk/res/android"><application android:networkSecurityConfig="@xml/qa_network_security" /></manifest>');
  writeFileSync(join(root,"res/xml/qa_network_security.xml"),'<network-security-config><domain-config cleartextTrafficPermitted="false"><domain includeSubdomains="false">127.0.0.1</domain><trust-anchors><certificates src="@raw/qa_loopback_ca" /></trust-anchors></domain-config></network-security-config>');
  // Actual CLI Auth and actual Next API; TLS terminates only on runner loopback.
  // The backend verifies the provider's real issuer and signature normally.
  authProxy=loopbackProxy({...certificates.web,origin:authOrigin,upstreamPort:55421});
  await listen(authProxy,55425);
  next=spawn("pnpm",["--filter","@madrasty/web","exec","next","dev","--webpack","--hostname","127.0.0.1","--port","4300"],{stdio:"inherit",env:appEnv,detached:true});
  next.once("error",()=>{console.error("Native fixture web process failed to start");});
  webProxy=loopbackProxy({...certificates.web,origin:webOrigin,upstreamPort:4300});
  await listen(webProxy,4301);
  let ready=false;
  for(let attempt=0;attempt<30&&!ready;attempt++){
    if(next.exitCode!==null)throw Error("Native fixture web process exited");
    ready=await read(webOrigin+"/api/v1/health",ca).then(r=>r.status===200).catch(()=>false);
    if(!ready)await delay(2000);
  }
  assert.ok(ready,"Native HTTPS application unavailable");
  const config=await read(webOrigin+"/api/v1/auth/config",ca);
  assert.equal(config.status,200);
  const payload=JSON.parse(config.body).data;
  assert.ok(payload.origin===authOrigin&&payload.publishableKey===status.PUBLISHABLE_KEY,"Actual auth/config does not advertise the isolated TLS provider");
  if(process.env.QA_NATIVE_VOICE_BROWSER){
    const browser=process.env.QA_NATIVE_VOICE_BROWSER;
    assert.ok(["chromium","webkit"].includes(browser),"Supported browser only");
    const trustFile="/usr/local/share/ca-certificates/madrasty-voice-qa.crt",nss=join(homedir(),".pki/nssdb");
    let trusted=false,nssTrusted=false;
    try{
      command("sudo",["install","-m","0644",certificates.ca,trustFile]);trusted=true;
      command("sudo",["update-ca-certificates"]);
      mkdirSync(nss,{recursive:true});
      if(!existsSync(join(nss,"cert9.db")))command("certutil",["-N","-d","sql:"+nss,"--empty-password"]);
      command("certutil",["-A","-d","sql:"+nss,"-n","Madrasty voice QA CA","-t","C,,","-i",certificates.ca]);nssTrusted=true;
      await run("pnpm",["qa:web","--project="+browser,"--output",join(process.env.RUNNER_TEMP,"native-reference-voice-https"),"ui-native-reference-voice.spec.ts"],{...seedEnv,NODE_EXTRA_CA_CERTS:certificates.ca});
    }finally{
      if(nssTrusted)command("certutil",["-D","-d","sql:"+nss,"-n","Madrasty voice QA CA"]);
      if(trusted){command("sudo",["rm","-f",trustFile]);command("sudo",["update-ca-certificates","--fresh"]);}
    }
  }else{
  await run("pnpm",["exec","tsx","qa/native/seed.ts",join(root,"assets/native-fixture.json")],seedEnv);
  if(process.env.QA_FINAL_PARENT_MEDIA_ONLY==="1"){
    // Use the identical trusted fixture, without unrelated emulator journeys.
    await run("pnpm",["exec","tsx","--test","qa/native/private-media.test.ts"],{...seedEnv,NODE_EXTRA_CA_CERTS:certificates.ca});
  }else{
  for(const port of [4301,55425]){
    command("adb",["reverse","tcp:"+port,"tcp:"+port]);forwarded.push(port);
  }
  const width=Number(process.env.QA_NATIVE_WIDTH_DP??390);
  assert.ok([320,390].includes(width),"Expected supported native QA viewport");
  assert.match(command("adb",["shell","wm","size"]),new RegExp("Override size: "+width*2+"x1688(?:\\s|$)"),"Native QA viewport width not applied");
  assert.match(command("adb",["shell","wm","density"]),/Override density: 320(?:\s|$)/,"Native QA density not applied");
  console.log("Verified native HTTPS configuration and "+width+"dp viewport; running real Android Auth and Compose tests");
  let instrumentationFailure;
  // Run the real delivery worker for publications created by instrumentation.
  // This is the verified disposable database and the host-only worker credential;
  // no worker secret is embedded in the Android application or its fixture.
  let stopBroadcastPump=false,broadcastPumpError;
  const broadcastPump=(async()=>{
    try {
      while(!stopBroadcastPump){
        const pending=command("docker",["exec",container,"psql","-X","-U","postgres","-d","postgres","-tA","-c","select exists(select 1 from app.broadcast_recipient where dispatch_state='pending')"]);
        assert.match(pending,/^[tf]$/);
        if(pending==="t"){
          const response=await fetch("http://127.0.0.1:4300/api/v1/internal/dispatch",{method:"POST",headers:{authorization:"Bearer "+checked.SCHOOL_WORKER_SECRET},signal:AbortSignal.timeout(60000)});
          assert.equal(response.status,200,"Native isolated broadcast delivery must succeed");
          await response.arrayBuffer();
        }
        await delay(2000);
      }
    }catch(error){broadcastPumpError=error;}
  })();
  try {
  await run("bash",["apps/android/gradlew","-p","apps/android",":app:connectedDebugAndroidTest",
    "-Pmadrasty.apiOrigin="+webOrigin,"-Pmadrasty.applicationId=de.madrasty.app.nativeqa",
    "-Pmadrasty.nativeQaDir="+root,
    "-Pandroid.testInstrumentationRunnerArguments.class=de.madrasty.app.qa.AuthenticatedJourneyTest",
    "--no-daemon","--stacktrace"]);
  // A successful Gradle exit alone does not establish that the selected tests ran.
  const reports="apps/android/app/build/outputs/androidTest-results/connected/debug";
  const xmlFiles=readdirSync(reports).filter(name=>name.startsWith("TEST-")&&name.endsWith(".xml"));
  assert.equal(xmlFiles.length,1,"Expected one connected emulator result");
  const xml=readFileSync(join(reports,xmlFiles[0]),"utf8");
  const suite=xml.match(/<testsuites\b[^>]*>/)?.[0]??"";
  const attr=(name)=>suite.match(new RegExp(name+'="(\\d+)"'))?.[1];
  assert.equal(attr("tests"),"14","All fourteen native journeys must execute");
  for(const name of ["failures","errors","skipped"])assert.equal(attr(name),"0",name);
  const names=[...xml.matchAll(/<testcase\b[^>]*name="([^"]+)" classname="de\.madrasty\.app\.qa\.AuthenticatedJourneyTest"/g)].map(match=>match[1]).sort();
  assert.deepEqual(names,["nativeRoleProfileVisualMatrix","encryptedRestoreAndConcealedChildScope","germanLoginChildReportBackAndLogoutUseRealApis","rootAndDelegatedAdminRequireRealMfaAndDifferentManagementAuthority","teacherAndDualPersonaUseActualScopedSessions","nativeAttendanceExcuseAndApprovalPersistAcrossRoles","nativeFinancePaymentPersistsAndPayerReadsReceipt","nativeCalendarDraftExitAndPublicationPersistAcrossRoles","supervisorAttendanceShowsOnlyApprovedRecordsAndNoPrivateActions","nativeContactVoiceDeliveryAndRecipientPlayback","nativeNoticeInboxRefreshReadAndAuthorizedChildNavigation","nativeAdminCustomFamilyInvoiceAndSchedule","nativeAdminContactBroadcastBothCohorts","nativePromotedTeacherSwitchesAdminAndReturnsToTeaching"].sort());
  console.log("Verified 14/14 real authenticated Android journeys");
  } catch(error) {
    instrumentationFailure=error;
    console.error("Native instrumentation or exact result gate failed; independent media acceptance will still execute.");
    try{console.error(command("adb",["logcat","-d","-s","MadrastyNativeQA:E","*:S"]));}catch{/* Emulator may already be gone. */}
  }
  stopBroadcastPump=true;
  await broadcastPump;
  if(broadcastPumpError)instrumentationFailure=new AggregateError([instrumentationFailure,broadcastPumpError].filter(Boolean),"Native broadcast worker or instrumentation failed");
  // Preserve partial PNG evidence on failure; never count a failed run as passed.
  try {
    mkdirSync("qa-artifacts/native-account",{recursive:true});
    command("adb",["pull","/sdcard/Download/madrasty-account-qa/.","qa-artifacts/native-account"]);
    assert.ok(readdirSync("qa-artifacts/native-account").filter(name=>name.endsWith(".png")).length>=85,"Expected real account screenshots across three roles, two languages and two themes");
  } catch(error) {
    if(!instrumentationFailure) instrumentationFailure=error;
    else console.error("Partial native account screenshots could not be collected: "+error.message);
  }
  // Both independent acceptance gates must execute and both must pass.
  let mediaFailure;
  try {
    await run("pnpm",["exec","tsx","--test","qa/native/private-media.test.ts"],{...seedEnv,NODE_EXTRA_CA_CERTS:certificates.ca});
  } catch(error) {mediaFailure=error;}
  const failures=[instrumentationFailure,mediaFailure].filter(Boolean);
  if(failures.length)throw new AggregateError(failures,"Native authenticated or private media acceptance failed");
  }
  }
}finally{
  for(const port of forwarded){try{command("adb",["reverse","--remove","tcp:"+port]);}catch{/* Disconnected emulator. */}}
  if(next?.pid){try{process.kill(-next.pid,"SIGTERM");}catch{/* Already stopped. */}}
  for(const proxy of [webProxy,authProxy])if(proxy?.listening){
    proxy.closeAllConnections();await new Promise(resolve=>proxy.close(resolve));
  }
  rmSync(root,{recursive:true,force:true});
}
