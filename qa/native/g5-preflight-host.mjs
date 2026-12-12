import assert from "node:assert/strict";
import {execFile,execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {cpSync,existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {verifyNativeInstrumentation} from "./native-shards.mjs";
import {collectPresentedCapability} from "./g5-presented-capability-host.mjs";

export const fixedG5Baseline="1821d9f47fffa7729badf8465ed875225d442163";
export const g5Method="nativeDenseGradebookTrace";
const pkg="de.madrasty.app.nativeqa";
const klass="de.madrasty.app.qa.NativeDenseGradebookTraceTest";
const testFile="apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeDenseGradebookTraceTest.kt";
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
function command(bin,args,options={}){
  return execFileSync(bin,args,{encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:35_000,maxBuffer:2_000_000,...options}).trim();
}
function git(dir,...args){ return command("git",["-C",dir,...args]); }
function assertCleanProducts(candidate,baseline,overlay){
  assert.equal(git(".", "rev-parse","HEAD"),candidate);
  assert.equal(git(baseline, "rev-parse","HEAD"),fixedG5Baseline);
  for(const dir of [".",baseline]){
    // Include staged state. Unexpected overlay/untracked production input
    // invalidates provenance rather than copying candidate dependencies.
    assert.equal(git(dir,"status","--porcelain","--untracked-files=all","--","apps/android"),
      dir===baseline?"?? "+testFile:"");
    assert.equal(hash(readFileSync(join(dir,testFile))),overlay);
  }
  assert.equal(hash(execFileSync("git",["show","HEAD:"+testFile],{maxBuffer:256*1024})),overlay,
    "The candidate overlay must be committed exactly as measured");
}
export function startG5Apks({qaArgs,run}){
  const candidate=process.env.QA_G5_NATIVE_CANDIDATE;
  assert.match(candidate??"",/^[a-f0-9]{40}$/);
  assert.equal(candidate,process.env.GITHUB_SHA);
  assert.notEqual(candidate,fixedG5Baseline);
  const baseline=resolve("g5-native-baseline");
  assert.equal(git(baseline,"rev-parse","HEAD"),fixedG5Baseline);
  assert.equal(git(baseline,"status","--porcelain","--untracked-files=all","--","apps/android"),"");
  const overlay=hash(readFileSync(testFile));
  assert.ok(!existsSync(join(baseline,testFile)));
  cpSync(testFile,join(baseline,testFile),{errorOnExist:true,force:false});
  assertCleanProducts(candidate,baseline,overlay);
  const build=dir=>run("bash",[join(dir,"apps/android/gradlew"),"-p",join(dir,"apps/android"),
    ":app:assembleDebug",":app:assembleDebugAndroidTest",...qaArgs]);
  // One pinned private CA and exact same debug/nativeQA flags; sequential
  // Gradle on the same host avoids shared-daemon concurrency.
  const assembled=(async()=>{if(process.env.QA_G5_NATIVE_MODE!=="presented-capability")await build(baseline);await build(".");assertCleanProducts(candidate,baseline,overlay);})();
  return {candidate,baseline,overlay,assembled};
}

export function createG5PreflightGuard(){
  let target,active,unexpected=0;
  let paths=[];
  return {
    bind(work){
      assert.match(work,/^[a-f0-9-]{36}$/);
      assert.equal(target,undefined);
      target="/api/v1/academics/homework/"+work+"/grades";
    },
    begin(trial){assert.equal(active,undefined);assert.ok(target);active=trial;paths=[];unexpected=0;},
    beforeForward({method,url}){
      if(!active||["GET","HEAD","OPTIONS"].includes(method))return;
      if(/^[/]api[/]v1[/](?:academics|school|attendance)(?:[/\x3f]|$)/.test(url)){
        unexpected++;
        throw Error("G5 diagnostic may not mutate school records");
      }
    },
    observeStatus({method,url,status}){
      if(!active)return;
      const parsed=new URL(url,"https://127.0.0.1:4301");
      if(!parsed.pathname.startsWith("/api/v1/academics/homework/")||!parsed.pathname.endsWith("/grades"))return;
      if(method!=="GET"||status!==200||parsed.pathname!==target||
        parsed.searchParams.get("limit")!=="35"||parsed.searchParams.size!==(parsed.searchParams.has("cursor")?2:1)){
        unexpected++;return;
      }
      paths.push(parsed.searchParams.get("cursor"));
    },
    finish(trial){
      assert.equal(active,trial);active=undefined;
      assert.equal(unexpected,0);
      assert.equal(paths.length,4,"expected four actual provider gradebook pages and no refetch during action");
      assert.equal(paths[0],null);
      assert.ok(paths.slice(1).every(Boolean)&&new Set(paths).size===4);
      return {rosterReads:4,extraRosterReads:0,domainWrites:0};
    },
  };
}

function apk(dir,type){
  const base=join(dir,"apps/android/app/build/outputs/apk",type);
  const files=readdirSync(base).filter(name=>name.endsWith(".apk"));
  assert.equal(files.length,1,"Expected exact one debug APK in each output");
  return join(base,files[0]);
}
export async function runG5InstalledPreflight({build,width,fixturePath,guard}){
  assert.ok([320,390].includes(width));
  const mode=process.env.QA_G5_NATIVE_MODE??"preflight";
  assert.ok(["preflight","raw-four-trial","presented-capability"].includes(mode));
  const rawMode=mode==="raw-four-trial",presented=mode==="presented-capability";
  assert.ok(!presented||width===390);
  const pairOrder=presented?["c1","c2"]:rawMode?["b1","c1","c2","b2"]:["b1","c1"];
  assertCleanProducts(build.candidate,build.baseline,build.overlay);
  const fixture=readFileSync(fixturePath);
  assert.ok(fixture.byteLength>2&&fixture.byteLength<128_000);
  guard.bind(JSON.parse(fixture).denseGradebook.work);
  const out=join(process.env.RUNNER_TEMP,"native-g5-preflight-evidence");
  mkdirSync(out,{mode:0o700});
  const trials=[],capabilities=[];
  function hostProfile(){
    const serial=command("adb",["get-serialno"]);
    assert.match(serial,/^emulator-[0-9]+$/);
    const setting=key=>command("adb",["shell","settings","get","global",key]);
    const boot=setting("boot_count");
    assert.match(boot,/^\d+$/);
    const battery=command("adb",["shell","dumpsys","battery"]);
    const bits=["AC powered","USB powered","Wireless powered"].map(key=>{
      const row=battery.split(/\r?\n/).map(x=>x.trim()).find(x=>x.startsWith(key+": "));
      assert.ok(row&&/ (?:true|false)$/.test(row));
      return row.endsWith(" true");
    });
    const settings=["window_animation_scale","transition_animation_scale","animator_duration_scale","low_power","airplane_mode_on"]
      .map(setting);
    assert.ok(settings.every(value=>/^(?:null|[0-9]+(?:[.][0-9]+)?)$/.test(value)));
    return {bootDigest:hash(serial+":"+boot),power:bits,settings,route:"same-verified-loopback-tls"};
  }
  for(const trial of pairOrder){
    const [dir,sha]=trial.startsWith("b")?[build.baseline,fixedG5Baseline]:[".",build.candidate];
    const envBefore=rawMode?hostProfile():null;
    const files=[apk(dir,"debug"),apk(dir,"androidTest/debug")];
    const apkDigests=files.map(file=>hash(readFileSync(file)));
    for(const name of [pkg+".test",pkg]){
      if(command("adb",["shell","pm","list","packages",name]).split(/\r?\n/).includes("package:"+name))
        command("adb",["uninstall",name]);
    }
    for(const file of files)command("adb",["install","-t",file],{timeout:90_000});
    command("adb",["shell","-T","run-as "+pkg+" sh -c 'umask 077; mkdir -p files; cat > files/native-qa-fixture.json'"],
      {input:fixture,stdio:["pipe","pipe","pipe"]});
    const deviceHash=command("adb",["shell","run-as",pkg,"sha256sum","files/native-qa-fixture.json"]).split(/\s+/)[0];
    assert.equal(deviceHash,hash(fixture));
    guard.begin(trial);
    let raw;
    try{
      // Instrumentation must not block this node process's actual auth and
      // web proxy event loops while it signs in and reads the provider.
      const instrument=()=>new Promise((resolve,reject)=>{
        execFile("adb",["shell","am","instrument","-w","-r","-e","fixtureMode","private-file",
          "-e","observedSourceSha",sha,"-e","observedTrial",trial,"-e","observedWidthDp",String(width),
          "-e","observedProbeOnly",String(!rawMode),
          ...(presented?["-e","observedPresentedProbe","true"]:[]),"-e","class",klass+"#"+g5Method,
          pkg+".test/androidx.test.runner.AndroidJUnitRunner"],{timeout:rawMode?420_000:180_000,maxBuffer:2_000_000},
          (error,stdout)=>error?reject(Error("Diagnostic Android instrumentation transport failed")):resolve(stdout));
      });
      if(presented){
        const result=await collectPresentedCapability({trial,source:sha,instrument});
        raw=result.stdout;capabilities.push(result.publicReceipt);
      }else raw=await instrument();
    }finally{
      command("adb",["shell","run-as",pkg,"rm","-f","files/native-qa-fixture.json"]);
    }
    let xml;
    try{xml=verifyNativeInstrumentation(raw,g5Method);}
    catch{
      const sites=[...new Set(raw.match(/NativeDenseGradebookTraceTest[.]kt:[0-9]+/g)??[])].slice(0,8);
      const stages=[...new Set(raw.match(/\bG5_PAGINATION_CONTROL_(?:70|105|140)\b/g)??[])];
      const ime=[...new Set(raw.match(/\bG5_IME_DIAGNOSTIC attached=[01] focused=[01] inset=[01] visible=(?:-1|0|1) bottom=\d{1,5} roots=\d{1,2}(?: phase=(?:before-hide|after-hide|unconstrained) hideIssued=[01])?\b/g)??[])];
      console.error("Native G5 diagnostic failure: "+trial+"; test lines="+sites.join(",")+
        (stages.length?"; stage="+stages.join(","):"")+(ime.length===1?"; "+ime[0]:""));
      throw Error("Exact Native G5 diagnostic instrumentation failed");
    }
    const traffic=guard.finish(trial);
    const trace=command("adb",["exec-out","run-as",pkg,"cat","files/native-g5-trace.json"],{maxBuffer:256*1024})+"\n";
    assert.ok(trace.length>0&&trace.length<=256*1024);
    writeFileSync(join(out,trial+".junit.xml"),xml);
    if(!presented)writeFileSync(join(out,trial+".json"),trace);
    else{
      const meta=JSON.parse(trace);
      assert.deepEqual([meta.source,meta.trial,meta.mode,meta.widthDp,meta.sdk,meta.samples.length],
        [sha,trial,"paced-input-calibration",390,35,1]);
      assert.ok(Math.abs(meta.refreshHz-60)<=1);
      const sample=meta.samples[0];
      assert.deepEqual([sample.warmup,sample.loaded,sample.editFocusRetained],[true,140,true]);
      assert.ok(sample.beforeY>sample.afterY&&sample.frames.length>0);
      Object.assign(capabilities.at(-1),{refreshHz:meta.refreshHz,anchorDeltaPx:sample.beforeY-sample.afterY});
    }
    if(rawMode)assert.deepEqual(hostProfile(),envBefore,"Measured emulator environment changed during one trial");
    trials.push({trial,productSha:sha,appApkSha256:apkDigests[0],testApkSha256:apkDigests[1],
      junitSha256:hash(xml),traceSha256:hash(trace),traffic,...(rawMode?{host:envBefore}:{})});
  }
  if(presented){
    const [control,mirror]=capabilities;
    assert.deepEqual(control.host,mirror.host);
    assert.equal(control.trial,"c1");assert.equal(mirror.trial,"c2");
    assert.equal(control.virtual,null);assert.ok(mirror.virtual);
    assert.equal(control.refreshHz,mirror.refreshHz);
    assert.equal(trials[0].appApkSha256,trials[1].appApkSha256);
    assert.equal(trials[0].testApkSha256,trials[1].testApkSha256);
    assertCleanProducts(build.candidate,build.baseline,build.overlay);
    writeFileSync(join(out,"presented-capability-receipt.json"),JSON.stringify({
      kind:"same-candidate-a390-one-action-profiler-capability",revision:build.candidate,widthDp:390,
      runId:process.env.GITHUB_RUN_ID,runAttempt:process.env.GITHUB_RUN_ATTEMPT,overlaySha256:build.overlay,
      qualified:false,presentMeasurement:false,controlledMirrorComparisonOnly:true,
      virtualDisplayPtsAreCompositorPresent:false,revisionsCompared:false,physicalDevice:false,
      capability:capabilities,trials,
    },null,2)+"\n");
    console.log("Verified bounded installed A390 compositor notice capability with and without screenrecord; no presentation latency or gate result.");
    return;
  }
  if(rawMode){
    const environment=trials[0].host;
    assert.ok(environment);
    for(const trial of trials)assert.deepEqual(trial.host,environment,"Native raw trials differ in measured boot/power/settings");
    const observations=JSON.parse(command(process.execPath,["qa/native/check-g5-raw-pairs.mjs",build.candidate,String(width),out]));
    assert.equal(observations.qualified,false);
    for(const trial of trials)assert.equal(trial.traceSha256,observations.traceDigests[trial.trial]);
    for(const prefix of ["b","c"]){
      const [one,two]=trials.filter(trial=>trial.trial.startsWith(prefix));
      assert.equal(one.appApkSha256,two.appApkSha256);assert.equal(one.testApkSha256,two.testApkSha256);
    }
    assertCleanProducts(build.candidate,build.baseline,build.overlay);
    writeFileSync(join(out,"raw-pairs-receipt.json"),JSON.stringify({...observations,revision:build.candidate,baseline:fixedG5Baseline,
      backendSource:build.candidate,overlaySha256:build.overlay,runId:process.env.GITHUB_RUN_ID,
      runAttempt:process.env.GITHUB_RUN_ATTEMPT,job:process.env.GITHUB_JOB,trialOrder:pairOrder,trials},null,2)+"\n");
    console.log("Verified two same-emulator pairs of exact installed Gradebook raw traces; qualified=false.");
    return;
  }
  const receipt=JSON.parse(command(process.execPath,["qa/native/check-g5-preflight.mjs",build.candidate,String(width),
    join(out,"b1.json"),join(out,"c1.json")]));
  assert.equal(receipt.qualified,false);
  assert.equal(receipt.baselineDigest,trials[0].traceSha256);
  assert.equal(receipt.candidateDigest,trials[1].traceSha256);
  assertCleanProducts(build.candidate,build.baseline,build.overlay);
  writeFileSync(join(out,"diagnostic-receipt.json"),JSON.stringify({...receipt,revision:build.candidate,baseline:fixedG5Baseline,
    backendSource:build.candidate,overlaySha256:build.overlay,runId:process.env.GITHUB_RUN_ID,
    runAttempt:process.env.GITHUB_RUN_ATTEMPT,job:process.env.GITHUB_JOB,trials},null,2)+"\n");
  console.log("Verified two exact installed Gradebook one-action diagnostic trials; qualified=false.");
}
