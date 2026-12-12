import assert from "node:assert/strict";
import {test} from "node:test";
import {nativeJourneys,selectedJourneys,verifyNativeXml,verifyNativeInstrumentation} from "./native-shards.mjs";

// Synthetic runner-protocol fixture, not a registered executable UI scene.
const legacyClass="de.madrasty.app.qa.AuthenticatedJourneyTest";
const v3Class="de.madrasty.app.qa.NativeV2JourneyTest";
const method="uiT0301Fixture";
const xml=(klass,name)=>`<testsuites tests="1" failures="0" errors="0" skipped="0"><testsuite><testcase name="${name}" classname="${klass}"/></testsuite></testsuites>`;
const raw=(klass,name)=>[1,0].map(code=>`INSTRUMENTATION_STATUS: class=${klass}\nINSTRUMENTATION_STATUS: test=${name}\nINSTRUMENTATION_STATUS: numtests=1\nINSTRUMENTATION_STATUS_CODE: ${code}\n`).join("")+"OK (1 test)\nINSTRUMENTATION_CODE: -1\n";

test("V3 exact XML verifier accepts the selected V3 class and method",()=>{
  assert.deepEqual(verifyNativeXml(xml(v3Class,method),[method],v3Class),[method]);
});
test("V3 instrumentation verifier accepts exactly one selected V3 method",()=>{
  const result=verifyNativeInstrumentation(raw(v3Class,method),method,v3Class);
  assert.deepEqual(verifyNativeXml(result,[method],v3Class),[method]);
});
test("V3 evidence refuses wrong class, method, extra results and failed or skipped results",()=>{
  const good=xml(v3Class,method);
  for(const bad of [xml(legacyClass,method),xml(v3Class,"uiT0302Fixture"),good.replace('tests="1"','tests="2"'),good.replace('</testsuite>',`<testcase name="extra" classname="${legacyClass}"/></testsuite>`),good.replace('failures="0"','failures="1"'),good.replace('skipped="0"','skipped="1"')]){
    assert.throws(()=>verifyNativeXml(bad,[method],v3Class));
  }
  const stream=raw(v3Class,method);
  for(const bad of [raw(legacyClass,method),raw(v3Class,"uiT0302Fixture"),stream.replace("STATUS_CODE: 0","STATUS_CODE: -2"),stream.replace("STATUS_CODE: 0","STATUS_CODE: -3"),stream.replace("numtests=1","numtests=2"),stream.replace("OK (1 test)","FAILURES!!!"),stream+stream]){
    assert.throws(()=>verifyNativeInstrumentation(bad,method,v3Class));
  }
});
test("legacy defaults retain exact selected method and reject V3 class",()=>{
  const name=nativeJourneys[0];
  assert.deepEqual(selectedJourneys(undefined),nativeJourneys);
  assert.deepEqual(selectedJourneys(name),[name]);
  assert.throws(()=>selectedJourneys(method));
  assert.deepEqual(verifyNativeXml(verifyNativeInstrumentation(raw(legacyClass,name),name),[name]),[name]);
  assert.throws(()=>verifyNativeXml(xml(v3Class,name),[name]));
  assert.throws(()=>verifyNativeInstrumentation(raw(v3Class,name),name));
});
test("verifiers reject arbitrary classes even with matching evidence",()=>{
  const klass="de.madrasty.app.qa.UnapprovedTest";
  assert.throws(()=>verifyNativeXml(xml(klass,method),[method],klass));
  assert.throws(()=>verifyNativeInstrumentation(raw(klass,method),method,klass));
});

// The allowlist fixture exercises selection only. It never authorizes an APK run.
const caseId="UI-T03-01";
const variant=caseId+":fixture";
const entry={case_id:caseId,className:v3Class,method,expected_count:1,screenshot_minimum:2};
const registry={cases:[{id:caseId,test_destinations:{android:"apps/android/app/src/nativeQaAndroidTest/java/de/madrasty/app/qa/NativeV2JourneyTest.kt"}}]};
const allowlist={version:1,cases:{[variant]:entry}};

test("V3 selection resolves only the registered allowlisted case variant",()=>{
  assert.deepEqual(selectedJourneys(undefined,variant,allowlist,registry),[method]);
});
test("V3 selection rejects legacy conflict, empty or unknown key and unbound variant",()=>{
  for(const [legacy,key,list] of [[nativeJourneys[0],variant,allowlist],[undefined,"",allowlist],[undefined,caseId,allowlist],[undefined,variant,{version:1,cases:{}}],[undefined,"toString",allowlist]]){
    assert.throws(()=>selectedJourneys(legacy,key,list,registry));
  }
});
test("V3 selection rejects mismatched case, class, method, count, and artifact minimum",()=>{
  for(const changed of [{case_id:"UI-T03-02"},{className:legacyClass},{method:"uiT0302Fixture"},{method:"uiT0301;bad"},{expected_count:2},{screenshot_minimum:-1},{screenshot_minimum:"2"}]){
    assert.throws(()=>selectedJourneys(undefined,variant,{version:1,cases:{[variant]:{...entry,...changed}}},registry));
  }
  assert.throws(()=>selectedJourneys(undefined,variant,allowlist,{cases:[]}));
  assert.throws(()=>selectedJourneys(undefined,variant,allowlist,{cases:[{id:caseId,test_destinations:{android:"wrong.kt"}}]}));
});

// The actual runner must use the same validated selection for launch and evidence.
const runnerModule=await import("./native-shards.mjs");
test("V3 runner configuration binds one class, selector, method and artifact count",()=>{
  assert.deepEqual(runnerModule.resolveV3NativeRun?.({QA_NATIVE_V3_CASE:variant},allowlist,registry),{
    className:v3Class,selected:[method],selector:v3Class+"#"+method,screenshotMinimum:2
  });
});
test("V3 runner configuration cannot fall through to legacy voice or media-only modes",()=>{
  assert.equal(runnerModule.resolveV3NativeRun?.({},allowlist,registry),undefined);
  for(const env of [{QA_NATIVE_JOURNEY:nativeJourneys[0]},{QA_NATIVE_VOICE_BROWSER:"chromium"},{QA_FINAL_PARENT_MEDIA_ONLY:"1"}]){
    assert.throws(()=>runnerModule.resolveV3NativeRun?.({QA_NATIVE_V3_CASE:variant,...env},allowlist,registry));
  }
});

// Execute the real entry point with a synthetic environment and an empty PATH:
// external provider/ADB/Gradle commands cannot run in this negative-control test.
import {spawnSync} from "node:child_process";
import {mkdtempSync,readdirSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
test("actual authenticated runner rejects unbound V3 selection before external setup",()=>{
  const scratch=mkdtempSync(join(tmpdir(),"madrasty-v3-negative-"));
  try{
    const child=spawnSync(process.execPath,[fileURLToPath(new URL("./run-authenticated.mjs",import.meta.url))],{
      cwd:fileURLToPath(new URL("../../",import.meta.url)),encoding:"utf8",timeout:10000,
      env:{GITHUB_ACTIONS:"true",RUNNER_ENVIRONMENT:"github-hosted",RUNNER_OS:"Linux",RUNNER_TEMP:scratch,LOCALAPPDATA:scratch,PATH:scratch,QA_NATIVE_V3_CASE:"UI-T03-01:runner-unbound-negative-test"}
    });
    assert.equal(child.error,undefined);
    assert.equal(child.signal,null);
    assert.notEqual(child.status,0);
    assert.match(child.stderr,/Unbound V3 case variant/);
    assert.deepEqual(readdirSync(scratch),[]);
  }finally{rmSync(scratch,{recursive:true,force:true});}
});

// Exercise the real parallel wrapper and the actual fail-closed runner.
// An unbound V3 key can never start a provider or emulator.
import {mkdirSync,readFileSync} from "node:fs";
import {dirname} from "node:path";
test("parallel worker forwards V3-only selection and retains the actual failure status",()=>{
  const scratch=mkdtempSync(join(tmpdir(),"madrasty-v3-parallel-"));
  try{
    const state=join(scratch,"native-parallel");
    mkdirSync(state,{mode:0o700});
    const child=spawnSync("/bin/bash",[fileURLToPath(new URL("./parallel-auth.sh",import.meta.url)),"worker"],{
      cwd:fileURLToPath(new URL("../../",import.meta.url)),encoding:"utf8",timeout:10000,
      env:{GITHUB_ACTIONS:"true",RUNNER_ENVIRONMENT:"github-hosted",RUNNER_OS:"Linux",RUNNER_TEMP:scratch,LOCALAPPDATA:scratch,PATH:dirname(process.execPath)+":/usr/bin:/bin",QA_NATIVE_WIDTH_DP:"390",QA_NATIVE_V3_CASE:"UI-T03-01:runner-unbound-negative-test"}
    });
    assert.equal(child.error,undefined);
    assert.equal(child.signal,null);
    assert.notEqual(child.status,0);
    assert.match(child.stderr,/Unbound V3 case variant/);
    assert.equal(readFileSync(join(state,"status"),"utf8").trim(),String(child.status));
    assert.deepEqual(readdirSync(state),["status"]);
  }finally{rmSync(scratch,{recursive:true,force:true});}
});
test("parallel wrapper rejects conflicting legacy and V3 inputs before launch",()=>{
  const scratch=mkdtempSync(join(tmpdir(),"madrasty-v3-conflict-"));
  try{
    const child=spawnSync("/bin/bash",[fileURLToPath(new URL("./parallel-auth.sh",import.meta.url)),"start"],{
      cwd:fileURLToPath(new URL("../../",import.meta.url)),encoding:"utf8",timeout:10000,
      env:{GITHUB_ACTIONS:"true",RUNNER_ENVIRONMENT:"github-hosted",RUNNER_OS:"Linux",RUNNER_TEMP:scratch,LOCALAPPDATA:scratch,PATH:scratch,QA_NATIVE_WIDTH_DP:"390",QA_NATIVE_JOURNEY:nativeJourneys[0],QA_NATIVE_V3_CASE:"UI-T03-01:runner-unbound-negative-test"}
    });
    assert.equal(child.error,undefined);
    assert.notEqual(child.status,0);
    assert.match(child.stderr,/Conflicting legacy and V3 native journey selection/);
    assert.deepEqual(readdirSync(scratch),[]);
  }finally{rmSync(scratch,{recursive:true,force:true});}
});

// Execute the checked-in Actions script in a disposable request directory.
import {execFileSync} from "node:child_process";
import {copyFileSync,existsSync,writeFileSync} from "node:fs";
test("B00 workflow binds exact requests to fixtures, job outputs and persona matrices",t=>{
  const workflow=readFileSync(".github/workflows/native-ui-v3-qa.yml","utf8").replaceAll("\r","");
  const script=workflow.split("Validate exact B00 scope")[1].split("<<'JS'\n")[1].split("\n          JS\n")[0];
  const cwd=mkdtempSync(join(tmpdir(),"b00-scope-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const docs="docs/execution/";
  mkdirSync(join(cwd,docs),{recursive:true});
  const manifest=docs+"native-ui-v3-fixtures.md";
  copyFileSync(manifest,join(cwd,manifest));
  const git=(...args)=>execFileSync("git",args,{encoding:"utf8"}).trim();
  const env={...process.env,GIT_DIR:git("rev-parse","--absolute-git-dir"),
    EXPECTED_SHA:git("rev-parse","HEAD"),EXPECTED_REF:"refs/heads/feat/native-ui-v3-2026-12-11"};
  const roles=["admin","teacher","guardian"];
  const repair=["identity-admin","identity-teacher","identity-guardian"];
  const existing="existing-fixture-01", identity="web-identity-fixture-01", motion="native-motion-fixture-01";
  const small="web-roster-fixture-01",large="web-large-roster-fixture-01";
  let index=0;
  function check(id,fixture,flags,expectedRoles=roles,extra={},override={}){
    const request={request_id:"B00-"+id,fixture_manifest_revision:"B00-"+fixture,batch:"B00",mode:"phase",case_ids:[],...extra};
    writeFileSync(join(cwd,docs+"native-ui-v3-ci-request.json"),JSON.stringify(request));
    const output=join(cwd,String(++index));
    const result=spawnSync(process.execPath,["--input-type=module"],{input:script,cwd,encoding:"utf8",
      env:{...env,GITHUB_OUTPUT:output,...override}});
    if(!flags){
      assert.equal(result.status,1,id);
      assert.match(result.stderr,/ERR_ASSERTION/,id);
      assert.equal(existsSync(output),false,id);
      return;
    }
    assert.equal(result.status,0,id+" "+result.stderr);
    const expected=["baseline","native","compatibility","identity","motion","font","back","back_fallback","roster"].map(k=>k+"="+flags.includes(k));
    if(flags.includes("native_v3"))expected.push("native_v3=true");
    if(flags.includes("native_v3_direct"))expected.push("native_v3_direct=true");
    assert.deepEqual(readFileSync(output,"utf8").trimEnd().split(/\r?\n/).sort(),
      [...expected,"back_apis="+JSON.stringify(flags.includes("back_fallback")?[35]:[32,35]),"web_roles="+JSON.stringify(expectedRoles)].sort(),id);
  }
  check("native-auth-probe-01","native-auth-fixture-01",["native","native_v3"]);
  check("native-auth-probe-01",existing);
  check("native-auth-probe-02","native-direct-child-fixture-01",["native","native_v3","native_v3_direct"]);
  check("native-auth-probe-02","native-auth-fixture-01");
  check("native-auth-probe-01","native-direct-child-fixture-01");
  check("native-cache-probe-01","native-auth-fixture-01");
  check("native-font-probe-01","native-font-fixture-01",["font"]);
  check("native-font-probe-02","native-font-fixture-01",["font"]);
  check("native-font-probe-02",motion);
  check("native-font-probe-01",motion);
  check("native-motion-probe-02","native-font-fixture-01");
  check("native-back-fallback-01","native-back-fallback-fixture-01",["back","back_fallback"]);
  check("native-back-fallback-01","native-back-fixture-01");
  check("native-back-probe-01","native-back-fallback-fixture-01");
  check("native-motion-probe-02","native-back-fallback-fixture-01");
  check("existing-baseline-01",existing,["baseline","native"]);
  check("native-cache-probe-01",existing,["native"]);
  check("native-admin-ime-01",existing,["native"]);
  check("web-compatibility-01",existing,["compatibility"]);
  check("web-font-probe-01","web-font-fixture-01",["compatibility"]);
  check("web-font-probe-01",existing);
  check("web-history-probe-01","web-history-fixture-01",["compatibility"]);
  check("web-history-probe-01",existing);
  check("web-history-probe-01","web-font-fixture-01");
  check("web-font-probe-01","web-history-fixture-01");
  check("web-compatibility-01","web-font-fixture-01");
  check("web-identity-baseline-01",identity,["identity"],[...repair,"identity-login"]);
  for(const suffix of ["01","02"]){
    check("web-identity-repair-"+suffix,identity,["identity"],repair);
    check("native-motion-probe-"+suffix,motion,["motion"]);
  }
  check("native-back-probe-01","native-back-fixture-01",["back"]);
  check("native-back-probe-01",motion);
  check("native-motion-probe-02","native-back-fixture-01");
  check("harness-bootstrap-01","harness-only",[]);
  check("web-roster-probe-01",small,["compatibility"]);
  check("web-large-roster-01",large,["roster"]);
  check("web-roster-probe-01",large);
  check("web-large-roster-01",small);
  check("web-roster-probe-02",small);
  check("native-motion-probe-02",existing);
  check("harness-bootstrap-01-extra","harness-only");
  for(const extra of [{batch:"B01"},{case_ids:["UI-T01-01"]},{mode:"final"},{unexpected:true}]){
    check("web-large-roster-01",large,null,roles,extra);
  }
  for(const override of [{EXPECTED_REF:"refs/heads/main"},{EXPECTED_SHA:"bad"}]){
    check("web-large-roster-01",large,null,roles,{},override);
  }
  writeFileSync(join(cwd,manifest),"B00-"+large);
  check("web-roster-probe-01",small);
});

// The emulator action starts a fresh sh -c for each nonempty script line.
// Exercise real shell control flow with disposable adb and shard stand-ins.
for(const [gate,api,method,trace,fallback=false] of [
  ["G3",35,"b00G3FrozenMotionRetargetAndExplicitReducedPath","motion"],
  ["G1",32,"b00G1SystemBackCompatibility","back"],
  ["G1",35,"b00G1SystemBackCompatibility","back"],
  ["G1",35,"b00G1NormalBackFallback","back",true],
]){
  test(`${gate} API ${api} ${fallback?"fallback":"original"} retains trace and propagates probe failures across emulator commands`,t=>{
    const workflow=readFileSync(".github/workflows/native-ui-v3-qa.yml","utf8").replaceAll("\r","");
    const step=workflow.split("Run exact "+gate+" API spike")[1].split("\n      - name:")[0]
      .replaceAll("${{ matrix.api }}",String(api));
    const program=step.match(/PROBE_SCRIPT: \|\n((?:            .*\n)+)/)?.[1]??"";
    const lines=step.split("script: |\n")[1].trim().split("\n").map(line=>line.trim()).filter(Boolean);
    const shell=process.platform==="win32"?join(process.env.ProgramFiles,"Git/bin/bash.exe"):"/bin/bash";
    for(const [shard,logcat,pull,expected] of [[0,0,0,0],[17,0,0,17],[0,9,0,9],...(gate==="G1"?[[0,0,1,1]]:[])]){
      const cwd=mkdtempSync(join(tmpdir(),"b00-emulator-"));
      t.after(()=>rmSync(cwd,{recursive:true,force:true}));
      mkdirSync(join(cwd,"qa/native"),{recursive:true});
      writeFileSync(join(cwd,"qa/native/run-visual-shard.sh"),'printf "%s\\n" "$@" > selector\nexit '+shard+'\n');
      writeFileSync(join(cwd,"setup.sh"),`
        git(){ echo synthetic; }
        adb(){
          echo "$*" >> calls
          case "$*" in
            "logcat -d"*) echo sampled; return ${logcat};;
            "pull "*) echo video > "$3"; return ${pull};;
            *) echo navbar;;
          esac
        }
      `);
      let result;
      for(const line of lines){
        result=spawnSync(shell,["-c",line],{cwd,encoding:"utf8",timeout:10000,
          env:{...process.env,BASH_ENV:"./setup.sh",PROBE_SCRIPT:program,BACK_FALLBACK:String(fallback)}});
        assert.ifError(result.error);
        if(result.status!==0)break;
      }
      assert.equal(result.status,expected,result.stderr);
      const read=file=>readFileSync(join(cwd,file),"utf8");
      assert.equal(read("selector"),"de.madrasty.app.school.NativeV2ContractTest#"+method+"\n\n0\n");
      assert.equal(read("qa-artifacts/native-visual/"+trace+"-trace.txt"),"sampled\n");
      assert.equal(read("calls").includes("enable-exclusive"),gate==="G1"&&api===35);
      if(gate==="G1")assert.ok(read("calls").includes("pull /sdcard/native-v3-g1.mp4"));
    }
  });
}

// The first live V3 registration must select the exact authenticated case, not a legacy method.
test("live V3 notice-back binding selects the registered class and exact method",()=>{
  const live=JSON.parse(readFileSync(new URL("./native-ui-v3-selection.json",import.meta.url),"utf8"));
  const frozen=JSON.parse(readFileSync(new URL("../../docs/design/native-ui-acceptance-registry-v3.json",import.meta.url),"utf8"));
  const key="UI-T04-06:guardian-notice-back-de";
  assert.deepEqual(runnerModule.resolveV3NativeRun({QA_NATIVE_V3_CASE:key},live,frozen),{
    className:"de.madrasty.app.qa.NativeV2JourneyTest",selected:["uiT0406GuardianNoticeBack"],
    selector:"de.madrasty.app.qa.NativeV2JourneyTest#uiT0406GuardianNoticeBack",screenshotMinimum:4
  });
  assert.throws(()=>runnerModule.resolveV3NativeRun({QA_NATIVE_V3_CASE:key,QA_NATIVE_JOURNEY:nativeJourneys[0]},live,frozen));
  assert.throws(()=>runnerModule.resolveV3NativeRun({QA_NATIVE_V3_CASE:"UI-T04-06:unbound"},live,frozen));
});


// Keep exact browser characterization selection coupled to the real workflow,
// including the original G4/G6 and 62-pupil requests. No broad grep fallback.
test("B00 web font request selects only the exact fallback comparison title",t=>{
  const workflow=readFileSync(".github/workflows/native-ui-v3-qa.yml","utf8");
  const section=workflow.split("name: Exact G4/G6 browser characterization (not V3 acceptance)")[1];
  assert.ok(section);
  const expression=section.match(/title=\$\(node -p '([^']+)'\)/)?.[1];
  assert.ok(expression,"actual workflow title selector");
  const cwd=mkdtempSync(join(tmpdir(),"b00-web-font-title-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  mkdirSync(join(cwd,"docs/execution"),{recursive:true});
  for(const [request_id,title] of [
    ["B00-web-compatibility-01","B00 G4 G6 browser characterization"],
    ["B00-web-roster-probe-01","B00 G5 large roster baseline characterization"],
    ["B00-web-font-probe-01","B00 G4 web font fallback comparison"],
    ["B00-web-history-probe-01","UI-T04-06 guardian web notice and direct child history de"],
  ]){
    writeFileSync(join(cwd,"docs/execution/native-ui-v3-ci-request.json"),JSON.stringify({request_id}));
    assert.equal(execFileSync(process.execPath,["-p",expression],{cwd,encoding:"utf8"}).trim(),title,request_id);
  }
});

// Independent direct-child selection must never silently run the notice method.
test("live V3 direct-child binding selects the independent exact method",()=>{
  const live=JSON.parse(readFileSync(new URL("./native-ui-v3-selection.json",import.meta.url),"utf8"));
  const frozen=JSON.parse(readFileSync(new URL("../../docs/design/native-ui-acceptance-registry-v3.json",import.meta.url),"utf8"));
  const key="UI-T04-06:guardian-direct-child-de";
  assert.deepEqual(runnerModule.resolveV3NativeRun({QA_NATIVE_V3_CASE:key},live,frozen),{
    className:"de.madrasty.app.qa.NativeV2JourneyTest",selected:["uiT0406GuardianDirectChild"],
    selector:"de.madrasty.app.qa.NativeV2JourneyTest#uiT0406GuardianDirectChild",screenshotMinimum:4
  });
  assert.throws(()=>runnerModule.resolveV3NativeRun({QA_NATIVE_V3_CASE:key,QA_NATIVE_JOURNEY:nativeJourneys[0]},live,frozen));
});

test("B00 native selector step dispatches direct-child and notice to distinct exact cases",t=>{
  const workflow=readFileSync(".github/workflows/native-ui-v3-qa.yml","utf8");
  const script=workflow.split("name: Bind exactly one validated authenticated selector")[1].split("run: |\n")[1].split("\n      - name:")[0];
  const shell=process.platform==="win32"?join(process.env.ProgramFiles,"Git/bin/bash.exe"):"/bin/bash";
  const cwd=mkdtempSync(join(tmpdir(),"b00-native-selector-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const gitDir=execFileSync("git",["rev-parse","--absolute-git-dir"],{encoding:"utf8"}).trim();
  for(const [journey,expected] of [
    ["v3GuardianNoticeBack","QA_NATIVE_V3_CASE=UI-T04-06:guardian-notice-back-de"],
    ["v3GuardianDirectChild","QA_NATIVE_V3_CASE=UI-T04-06:guardian-direct-child-de"],
    ["nativeRoleProfileGuardianGerman","QA_NATIVE_JOURNEY=nativeRoleProfileGuardianGerman"],
    ["unregistered",null]
  ]){
    const output=join(cwd,journey+".env");
    const result=spawnSync(shell,["-c",script],{cwd,encoding:"utf8",env:{...process.env,GIT_DIR:gitDir,GITHUB_ENV:output,QA_SELECTED_JOURNEY:journey}});
    assert.ifError(result.error);
    if(expected===null){assert.equal(result.status,2);assert.equal(existsSync(output),false);continue;}
    assert.equal(result.status,0,journey+" "+result.stderr);
    assert.equal(readFileSync(output,"utf8").trim(),expected);
    if(journey.startsWith("v3"))assert.equal(readFileSync(join(cwd,"qa-artifacts/native-v3-auth/selector.txt"),"utf8").trim(),expected.split("=")[1]);
  }
});


// The frozen acceptance registry binds UI-T04-06 to the shell spec, not
// the generic characterization file. Exercise the actual workflow selector.
test("B00 web history request selects the frozen shell spec only",t=>{
  const workflow=readFileSync(".github/workflows/native-ui-v3-qa.yml","utf8");
  const section=workflow.split("name: Exact G4/G6 browser characterization (not V3 acceptance)")[1];
  assert.ok(section);
  const expression=section.match(/spec=\$\(node -p '([^']+)'\)/)?.[1];
  const fixed=section.match(/^\s*spec=([a-z0-9.-]+\.ts)$/m)?.[1];
  assert.ok(expression||fixed,"actual workflow spec selector");
  const cwd=mkdtempSync(join(tmpdir(),"b00-web-history-spec-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  mkdirSync(join(cwd,"docs/execution"),{recursive:true});
  for(const [request_id,spec] of [
    ["B00-web-compatibility-01","ui-native-v2-contract.spec.ts"],
    ["B00-web-roster-probe-01","ui-native-v2-contract.spec.ts"],
    ["B00-web-font-probe-01","ui-native-v2-contract.spec.ts"],
    ["B00-web-history-probe-01","ui-native-v2-shell.spec.ts"],
  ]){
    writeFileSync(join(cwd,"docs/execution/native-ui-v3-ci-request.json"),JSON.stringify({request_id}));
    const actual=expression?execFileSync(process.execPath,["-p",expression],{cwd,encoding:"utf8"}).trim():fixed;
    assert.equal(actual,spec,request_id);
  }
});
