import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash,randomBytes} from "node:crypto";
import {accessSync,constants,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {isAbsolute,join,resolve} from "node:path";
import {pathToFileURL} from "node:url";

export function classifyStockError(output){
  // Android Perfetto source, perfetto_cmd.cc: bounded enums only. This
  // function never exposes stderr/stdout, filenames, or shell data.
  const text=String(output??"").slice(0,32*1024);
  if(/\bTraceConfig is empty\b/i.test(text))return "config-empty";
  if(/\b(?:trace config is invalid|error parsing (?:trace )?config)\b/i.test(text))return "config-invalid";
  if(/\bFailed to open [^\r\n]+\bIf you get permission denied\b/i.test(text))return "trace-output-open";
  if(/\bcannot open [^\r\n]+(?:permission denied|no such file)\b/i.test(text))return "shell-input-open";
  if(/\bCould not connect to the traced socket\b/i.test(text))return "daemon-socket";
  if(/\b(?:Timed out while waiting for trace|Timed out while waiting for OnTraceData)\b/i.test(text))return "daemon-response-timeout";
  if(/\bFailed to write packets\b/i.test(text))return "trace-output-write";
  if(/\bService error:/i.test(text))return "daemon-reported-error";
  return text.trim()?"other-redacted":"no-console-diagnostic";
}
const hash=data=>createHash("sha256").update(data).digest("hex");
function runAdb(args,timeout,maxBuffer=32*1024,input){
  const c=spawnSync("adb",args,{encoding:"utf8",stdio:[input===undefined?"ignore":"pipe","pipe","pipe"],input,timeout,maxBuffer});
  const kind=c.error?.code==="ETIMEDOUT"?"host-timeout":c.error?.code==="ENOBUFS"?"output-bound":
    c.error?"transport":c.signal?"host-signal":c.status===0?"exit-ok":
    Number.isSafeInteger(c.status)?"nonzero-exit-"+c.status:"transport";
  return {kind,stdout:c.stdout??"",stderr:c.stderr??""};
}

const minimalText=Buffer.from('buffers { size_kb: 16384 fill_policy: RING_BUFFER }\nduration_ms: 7000\ndata_sources { config { name: "android.surfaceflinger.frametimeline" } }\n');
export function minimalBinary(){
  // Official TraceConfig proto field numbers: buffers=1, data_sources=2,
  // duration_ms=3; BufferConfig size_kb=1, fill_policy=4 (RING_BUFFER=1);
  // DataSource.config=1; DataSourceConfig.name=1.
  const varint=n=>{
    const out=[];
    do{out.push((n&127)|(n>127?128:0));n>>>=7;}while(n);
    return Buffer.from(out);
  };
  const numeric=(tag,value)=>Buffer.concat([varint(tag*8),varint(value)]);
  const wrapped=(tag,value)=>Buffer.concat([varint(tag*8+2),varint(value.length),value]);
  const name=Buffer.from("android.surfaceflinger.frametimeline");
  return Buffer.concat([wrapped(1,Buffer.concat([numeric(1,16384),numeric(4,1)])),
    wrapped(2,wrapped(1,wrapped(1,name))),numeric(3,7000)]);
}

function smoke(){
  const temp=process.env.RUNNER_TEMP??"";
  if(!(process.env.GITHUB_ACTIONS==="true"&&process.env.RUNNER_ENVIRONMENT==="github-hosted"&&
      process.env.RUNNER_OS==="Linux"&&isAbsolute(temp)&&/^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA??"")))
    throw Error("Stock smoke is scoped to the authorized hosted GitHub Android run");
  const receipt={schema:1,kind:"stock-perfetto-smoke-not-qualification",candidate:process.env.GITHUB_SHA,
    api:35,widthDp:390,qualified:false,appInstalled:false,signedJourney:false,presentationMeasured:false,stage:"host-platform",probes:[]};
  const scratch=mkdtempSync(join(temp,"g5-stock-smoke-"));
  const prefix="mad-g5-stock-"+randomBytes(8).toString("hex");
  const remoteConfig="/data/local/tmp/"+prefix+".pbtxt";
  const remoteTrace="/data/misc/perfetto-traces/"+prefix+".perfetto-trace";
  const value=(...args)=>{
    const event=runAdb(args,7000);
    if(event.kind!=="exit-ok")throw Error("Stock emulator assertion command failed");
    return event.stdout.trim();
  };
  try{
    accessSync("/dev/kvm",constants.R_OK|constants.W_OK);
    for(const [key,expected] of [["ro.kernel.qemu","1"],["ro.build.version.sdk","35"],["ro.product.cpu.abi","x86_64"],["ro.build.type","userdebug"]])
      if(value("shell","getprop",key)!==expected)throw Error("Stock emulator assertion mismatch");
    const fingerprint=value("shell","getprop","ro.build.fingerprint");
    if(!/^google\/sdk_gphone64_x86_64\/[^:]+:15\/[^\s]+:userdebug\/dev-keys$/.test(fingerprint)||
        !/Override size: 780x1688\b/.test(value("shell","wm","size"))||
        !/Override density: 320\b/.test(value("shell","wm","density"))||
        Number(value("shell","settings","get","system","font_scale"))!==1)
      throw Error("Stock emulator geometry or image mismatch");
    receipt.androidImageDigest=hash(fingerprint);
    receipt.stage="producer-advertisement";
    const producers=runAdb(["shell","perfetto","--query"],12_000,512*1024);
    receipt.sourceAdvertised=producers.kind==="exit-ok"&&/\bandroid\.surfaceflinger\.frametimeline\b/.test(producers.stdout);
    receipt.sourceQueryKind=producers.kind;
    if(!receipt.sourceAdvertised)return 1;
    const run=(type,bytes,{binary=false,stdin=false}={})=>{
      const local=join(scratch,type+".pbtxt");
      const outcome={type,configDigest:hash(bytes),stage:"private-config-staging"};
      receipt.probes.push(outcome);
      writeFileSync(local,bytes,{mode:0o600});
      const pushed=runAdb(["push",local,remoteConfig],12_000);
      if(pushed.kind!=="exit-ok"){outcome.command=pushed.kind;return outcome;}
      outcome.stage="verify-device-readable";
      const device=value("shell","sha256sum",remoteConfig).split(/\s+/)[0];
      const size=value("shell","wc -c < "+remoteConfig);
      outcome.deviceBytesMatch=device===hash(bytes)&&/^\d+$/.test(size)&&Number(size)===bytes.length;
      if(!outcome.deviceBytesMatch)return outcome;
      outcome.stage="stock-run";
      const command="perfetto"+(binary?"":" --txt")+" -c - -o "+remoteTrace;
      const traced=stdin?runAdb(["shell","-T",command],14_000,32*1024,bytes):
        runAdb(["shell",command+" < "+remoteConfig],14_000);
      outcome.command=traced.kind;
      if(traced.kind!=="exit-ok"){
        outcome.diagnosis=classifyStockError(traced.stderr+"\n"+traced.stdout);
        return outcome;
      }
      outcome.stage="nonempty-trace-container";
      const traceSize=value("shell","wc -c < "+remoteTrace);
      outcome.nonemptyTrace=/^\d{1,8}$/.test(traceSize)&&Number(traceSize)>256&&Number(traceSize)<20*1024*1024;
      return outcome;
    };
    receipt.stage="stock-text-transport-control";
    const text=run("frametimeline-text-remote-redirect",minimalText);
    if(text.nonemptyTrace){receipt.stage="stock-text-command-available";return 0;}
    const reset=()=>runAdb(["shell","rm","-f",remoteConfig,remoteTrace],5000).kind==="exit-ok";
    // A readable byte-identical file reported empty by Perfetto justifies
    // trying documented host stdin (no PTY), with identical bytes and flags.
    if(!text.deviceBytesMatch)return 1;
    let known=text;
    if(text.diagnosis==="config-empty"&&reset()){
      receipt.stage="stock-text-host-stdin-control";
      known=run("frametimeline-text-host-stdin",minimalText,{stdin:true});
      if(known.nonemptyTrace){receipt.stage="stock-host-stdin-available";return 0;}
    }
    // Binary is relevant only when the text parser rejected nonempty
    // expected input. Keep the failed transport's command and all fields.
    if(!known.deviceBytesMatch||known.diagnosis!=="config-invalid"||!reset())return 1;
    receipt.stage="stock-binary-equivalent-control";
    const wire=run("frametimeline-binary-equivalent",minimalBinary(),{binary:true,stdin:known!==text});
    if(wire.nonemptyTrace){receipt.stage="stock-binary-only-available";return 0;}
    return 1;
  }catch{
    // Do not leak assert inputs or exception details onto the runner.
    return 1;
  }finally{
    const cleanup=runAdb(["shell","rm","-f",remoteConfig,remoteTrace],5000);
    receipt.cleanup=cleanup.kind;
    rmSync(scratch,{force:true,recursive:true});
    writeFileSync(join(temp,"g5-stock-perfetto-smoke.json"),JSON.stringify(receipt)+"\n",{mode:0o600});
    console.log(JSON.stringify(receipt));
  }
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  try{process.exitCode=smoke();}catch{console.error("Stock Perfetto smoke could not initialize");process.exitCode=1;}
}
