import assert from "node:assert/strict";
import {execFile,execFileSync,spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {accessSync,constants,mkdtempSync,readFileSync,rmSync} from "node:fs";
import {join} from "node:path";
import {setTimeout as delay} from "node:timers/promises";
export const traceProcessorSha="ad41bda12a862bc6ad560d3bc99d9381c34a28bd5fec8e9a94f6fb1d1380ad60";
const pkg="de.madrasty.app.nativeqa";
const digest=b=>createHash("sha256").update(b).digest("hex");
const int=(n,min=0)=>Number.isSafeInteger(n)&&n>=min;
const choice=["app_touch_markers","app_vsync_markers","app_actual_surface_timeline","display_actual_compositor_timeline","critical_trace_loss_notices"];
const sync=(file,args,{input,maxBuffer=2_000_000,timeout=12_000}={})=>
  execFileSync(file,args,{input,encoding:"utf8",stdio:["pipe","pipe","pipe"],timeout,maxBuffer}).trim();
const adb=(...args)=>sync("adb",args);
function asyncCommand(file,args,maxBuffer=2_000_000,timeout=18_000,input){
  return new Promise(resolve=>{
    let stdinWritten=input===undefined;
    const child=execFile(file,args,{maxBuffer,timeout},(error,stdout)=>{
      if(error)return resolve({ok:false,kind:error.code==="ERR_CHILD_PROCESS_STDIO_MAXBUFFER"?"output-bound":
        error.killed?"timeout-or-host-kill":error.signal?"signal":
        Number.isSafeInteger(error.code)?"nonzero-exit-"+error.code:"transport"});
      resolve(stdinWritten?{ok:true,stdout}:{ok:false,kind:"stdin-write-failed"});
    });
    if(input!==undefined){
      child.stdin.once("error",()=>{stdinWritten=false;});
      child.stdin.end(input,()=>{stdinWritten=!child.stdin.errored;});
    }
  });
}
export function winscopeVideoClock(bytes){
  const magic=Buffer.from("#VV1NSC0PET1ME2#","ascii");
  assert.ok(Buffer.isBuffer(bytes)&&bytes.length>=64&&bytes.length<=10*1024*1024);
  const x=bytes.indexOf(magic);
  assert.ok(x>=0&&bytes.indexOf(magic,x+magic.length)===-1,"Expected unique Android screenrecord Winscope v2 marker");
  const pos=x+magic.length;
  assert.ok(pos+16<=bytes.length);
  assert.equal(bytes.readUInt32LE(pos),2);
  const count=bytes.readUInt32LE(pos+12);
  assert.ok(count>=2&&count<=1000&&pos+16+count*8<=bytes.length,"Invalid Winscope v2 frame count (uint32)");
  const elapsed=[];
  for(let i=0;i<count;i++){
    const ns=Number(bytes.readBigUInt64LE(pos+16+i*8));
    assert.ok(int(ns,1)&&(!i||ns>elapsed.at(-1)),"Impossible/non-monotone video frame clock");
    elapsed.push(ns);
  }
  return elapsed;
}
export function safeTraceNotices(stdout){
  // trace_processor CSV. Exclude all profiler body/text, file paths and process
  // identities; only accept four recognized counters and never raw shell output.
  const lines=stdout.trim().split(/\r?\n/).map(x=>x.replaceAll('"',''));
  assert.equal(lines.shift(),"kind,n");
  assert.equal(lines.length,choice.length);
  const notices={};
  for(let i=0;i<lines.length;i++){
    const [name,n,...extra]=lines[i].split(",");
    assert.equal(name,choice[i]);
    assert.ok(!extra.length&&/^\d{1,6}$/.test(n));
    notices[name]=Number(n);
  }
  return notices;
}
function instrumentationSites(stdout){
  return [...new Set((stdout??"").match(/NativeDenseGradebookTraceTest[.]kt:[0-9]{1,4}\b/g)??[])].slice(0,8);
}
function exactHost(){
  accessSync("/dev/kvm",constants.R_OK|constants.W_OK);
  assert.equal(adb("shell","getprop","ro.kernel.qemu"),"1");
  assert.equal(adb("shell","getprop","ro.build.version.sdk"),"35");
  assert.equal(adb("shell","getprop","ro.product.cpu.abi"),"x86_64");
  assert.equal(adb("shell","getprop","ro.build.type"),"userdebug");
  const fingerprint=adb("shell","getprop","ro.build.fingerprint");
  assert.match(fingerprint,/^google\/sdk_gphone64_x86_64\/[^:]+:15\/[^\s]+:userdebug\/dev-keys$/);
  assert.match(adb("shell","wm","size"),/Override size: 780x1688\b/);
  assert.match(adb("shell","wm","density"),/Override density: 320\b/);
  assert.equal(Number(adb("shell","settings","get","system","font_scale")),1);
  for(const name of ["window_animation_scale","transition_animation_scale","animator_duration_scale"]){
    assert.match(adb("shell","settings","get","global",name),/^0(?:\.0+)?$/);
  }
  const renderer=adb("shell","dumpsys","SurfaceFlinger").split(/\r?\n/).map(l=>l.trim()).filter(l=>l.startsWith("GLES:"));
  assert.equal(renderer.length,1,"Could not classify active emulator graphics pipeline");
  assert.match(renderer[0],/^GLES: .{8,512}$/);
  // SwiftShader is legitimate emulator coverage, not physical hardware.
  // Reject no-renderer placeholders and any change between the two controls.
  assert.doesNotMatch(renderer[0],/unknown|not found|unable|not initialized/i);
  const type=/swiftshader|llvmpipe|software/i.test(renderer[0])?"emulated-software":"emulator-backend";
  const serial=adb("get-serialno"),boot=adb("shell","settings","get","global","boot_count");
  assert.match(serial,/^emulator-\d+$/);assert.match(boot,/^\d+$/);
  return {api:35,arch:"x86_64",hostKvmAccessible:true,rendererClass:type,graphicsDigest:digest(renderer[0]),
    androidImageDigest:digest(fingerprint),bootDigest:digest(serial+":"+boot)};
}
export function verifyPacedInput(x,{trial,source}){
  assert.deepEqual(Object.keys(x).sort(),["mode","samples","source","trial","widthDp"]);
  assert.deepEqual([x.mode,x.widthDp,x.trial,x.source],["one-paced-acquisition-unqualified",390,trial,source]);
  assert.equal(x.samples.length,1);
  const s=x.samples[0];
  assert.deepEqual(Object.keys(s).sort(),["actual","elapsedNs","index","monotonicAfterNs","monotonicBeforeNs","sent","touchSlopPx"]);
  assert.equal(s.index,0);assert.ok(int(s.touchSlopPx,1)&&s.touchSlopPx<=100);
  const {sent,actual,monotonicBeforeNs:a,monotonicAfterNs:b,elapsedNs:e}=s;
  assert.ok([a,b,e].every(n=>int(n,1))&&b>=a&&b-a<=2e6);
  assert.deepEqual(sent.map(row=>row[0]),[0,...Array(24).fill(2),1]);
  assert.deepEqual(actual.map(row=>row[0]),[1,2,3]);
  for(const set of [sent,actual])assert.ok(set.every((row,i)=>Array.isArray(row)&&row.length===3&&
    int(row[1],1)&&(!i||row[1]>=set[i-1][1])&&Number.isFinite(row[2])));
  const wallMs=actual[2][1]-actual[0][1],slopMs=actual[1][1]-actual[0][1];
  assert.ok(wallMs>=400&&wallMs<=600&&slopMs>0&&slopMs<wallMs);
  assert.ok(actual[0][2]-actual[1][2]>=s.touchSlopPx);
  assert.ok(actual[1][1]>=sent[0][1]&&actual[1][1]<=sent.at(-1)[1]);
  return {wallMs,slopMs,clockBracketNs:b-a,
    elapsedEarliestNs:actual[1][1]*1e6+e-b,elapsedLatestNs:(actual[1][1]+1)*1e6+e-a};
}

export async function collectPresentedCapability({trial,source,instrument}){
  assert.ok(trial==="c1"||trial==="c2");assert.match(source,/^[a-f0-9]{40}$/);
  let host;
  try{host=exactHost();}catch{throw Error("A390 presenter capability: verified emulator graphics invariant not met");}
  const captureMirror=trial==="c2";
  const processor=process.env.QA_G5_TRACE_PROCESSOR??"";
  assert.ok(processor.startsWith(process.env.RUNNER_TEMP+"/")&&readFileSync(processor).length<14*1024*1024);
  assert.equal(digest(readFileSync(processor)),traceProcessorSha);
  accessSync(processor,constants.X_OK);
  let sources;
  try{
    sources=sync("adb",["shell","perfetto","--query"],{maxBuffer:512*1024,timeout:12_000});
  }catch{throw Error("A390 presenter capability: stock Perfetto source query did not exit successfully");}
  if(!/\bandroid\.surfaceflinger\.frametimeline\b/.test(sources))
    throw Error("A390 presenter capability: stock Perfetto did not advertise SurfaceFlinger FrameTimeline");
  // AOSP screenrecord's successful --help calls usage() on stderr.
  // Read only the two option markers, never log or retain the help text.
  const record=spawnSync("adb",["shell","screenrecord","--help"],{
    encoding:"utf8",stdio:["ignore","pipe","pipe"],timeout:12_000,maxBuffer:32*1024,
  });
  if(record.error||record.signal||record.status!==0)
    throw Error("A390 presenter capability: stock screenrecord help did not exit successfully");
  const help=(record.stdout??"")+"\n"+(record.stderr??"");
  if(!/--time-limit\b/.test(help)||!/--bit-rate\b/.test(help))
    throw Error("A390 presenter capability: stock screenrecord help did not advertise both recording options");
  const prefix="/data/local/tmp/mad-g5-cap-"+trial;
  const remoteVideo=prefix+".mp4";
  const remoteTrace="/data/misc/perfetto-traces/mad-g5-cap-"+trial+".perfetto-trace";
  const scratch=mkdtempSync(join(process.env.RUNNER_TEMP,"g5-private-presented-"));
  const localTrace=join(scratch,"capture.perfetto"),localVideo=join(scratch,"capture.mp4");
  let running, traceCapture,videoCapture, stage="profiler-config-staging", safeFailure="";
  try{
    const config=readFileSync("qa/native/gradebook-perfetto.pbtxt");
    assert.ok(config.length>20&&config.length<4096);
    stage="signed-roster-ready";
    running=instrument().then(stdout=>({ok:true,stdout}),()=>({ok:false}));
    let completed;
    running.then(result=>{completed=result});
    const deadline=Date.now()+110_000;
    while(true){
      const witness=await asyncCommand("adb",["shell","run-as",pkg,"test","-f","files/native-g5-presented-ready"],1024,5000);
      if(witness.ok)break;
      if(completed){
        // No raw instrumentation output: only safe stack locations and
        // fixed diagnostic vocabulary, never test values or fixtures.
        const sites=instrumentationSites(completed.stdout);
        safeFailure=completed.ok?"instrumentation-ended-before-ready":"instrumentation-transport-failed";
        if(sites.length)safeFailure+="; test lines="+sites.join(",");
        throw Error("Presenter instrumentation stopped before the ready witness");
      }
      if(Date.now()>=deadline){
        safeFailure="host-ready-deadline";
        throw Error("Presenter ready witness missing at the host deadline");
      }
      await delay(200);
    }
    stage="bounded-private-recording";
    // Stock API35 smoke verified byte-identical host stdin with -T (no
    // PTY). The same bytes via remote redirection reached Perfetto empty.
    traceCapture=asyncCommand("adb",["shell","-T","perfetto","--txt","-c","-","-o",remoteTrace],32*1024,14_000,config);
    if(captureMirror)videoCapture=asyncCommand("adb",["shell","screenrecord","--time-limit","8","--bit-rate","2000000",remoteVideo],32*1024,15_000);
    // Private profiler begins while the app waits at the same exact boundary
    // in both runs. If resulting coverage is incomplete, fail after extraction.
    await delay(1100);
    stage="release-signed-workload";
    adb("shell","run-as",pkg,"touch","files/native-g5-presented-release");
    stage="bounded-private-recording";
    const [instrumentResult,traced,filmed]=await Promise.all([running,traceCapture,videoCapture??Promise.resolve({ok:true})]);
    // Do not export shell output. Report independent component outcomes so
    // a child failure cannot be mistaken for an unsupported FrameTimeline.
    if(!instrumentResult.ok||!traced.ok||!filmed.ok){
      const sites=instrumentationSites(instrumentResult.stdout);
      safeFailure="instrumentation="+(instrumentResult.ok?"transport-ok":"transport-failed")+
        "; perfetto="+(traced.ok?"exit-ok":traced.kind)+
        "; screenrecord="+(!captureMirror?"not-scheduled":filmed.ok?"exit-ok":filmed.kind)+
        (sites.length?"; test lines="+sites.join(","):"");
      throw Error("Native presenter profile commands did not finish inside bounded capture");
    }
    stage="validated-real-wall-input";
    const numeric=JSON.parse(adb("exec-out","run-as",pkg,"cat","files/native-g5-paced-input.json"));
    const touch=verifyPacedInput(numeric,{trial,source});
    stage="validated-trace-notices";
    adb("pull",remoteTrace,localTrace);
    const trace=readFileSync(localTrace);
    assert.ok(trace.length>256&&trace.length<20*1024*1024);
    const notices=safeTraceNotices(sync(processor,["-q","qa/native/gradebook-presentation-capability.sql",localTrace],{maxBuffer:8192}));
    assert.equal(notices.app_touch_markers,1);
    assert.equal(notices.critical_trace_loss_notices,0);
    assert.ok(notices.app_vsync_markers>=2&&notices.app_actual_surface_timeline>=2&&notices.display_actual_compositor_timeline>=2,
      "The actual API35 image omitted app or compositor FrameTimeline evidence");
    stage="validated-mirror-clock";
    let virtual=null;
    if(captureMirror){
      adb("pull",remoteVideo,localVideo);
      const video=readFileSync(localVideo),times=winscopeVideoClock(video);
      const decoded=JSON.parse(sync("ffprobe",["-v","error","-select_streams","v:0","-count_frames",
        "-show_entries","stream=width,height,nb_read_frames","-of","json",localVideo],{maxBuffer:4096}));
      assert.deepEqual(decoded.streams,[{width:780,height:1688,nb_read_frames:String(times.length)}]);
      assert.ok(times[0]<touch.elapsedEarliestNs&&times.at(-1)>touch.elapsedLatestNs);
      const closest=times.findIndex(time=>time>touch.elapsedLatestNs);
      assert.ok(closest>0&&times[closest]-times[closest-1]<=100e6,
        "Mirrored capture timing too sparse near actual input");
      virtual={frames:times.length,sha256:digest(video),timing:"winscope-v2-mirrored-display-elapsed-not-compositor-present"};
    }
    stage="verified-unchanged-platform";
    assert.deepEqual(exactHost(),host);
    // Deliberately omit raw trace/video/clock/paths from the public job output.
    return {stdout:instrumentResult.stdout,publicReceipt:{trial,host,notices,touch:{wallMs:touch.wallMs,
      slopMs:touch.slopMs,clockBracketNs:touch.clockBracketNs},traceSha256:digest(trace),virtual}};
  }catch{
    throw Error("A390 presenter capability unavailable at "+stage+" ("+trial+")"+(safeFailure?": "+safeFailure:""));
  }finally{
    await Promise.allSettled([running,traceCapture,videoCapture].filter(Boolean));
    await asyncCommand("adb",["shell","rm","-f",remoteTrace,remoteVideo],1024,5000);
    await asyncCommand("adb",["shell","run-as",pkg,"rm","-f","files/native-g5-presented-ready","files/native-g5-presented-release","files/native-g5-paced-input.json"],1024,5000);
    rmSync(scratch,{force:true,recursive:true});
  }
}
