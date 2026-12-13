import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {createHash} from "node:crypto";
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {performance} from "node:perf_hooks";
import {setTimeout as delay} from "node:timers/promises";
import {deflateSync,crc32} from "node:zlib";
import {boundedJson} from "./payment-retry-authority.mjs";

const pkg="de.madrasty.app.nativeqa";
const component=pkg+"/de.madrasty.app.MainActivity";
const modePattern=/^Night mode: (yes|no|auto|custom)$/;
const roots=["Start","Kinder","Kontakt","Kalender"];
const adb=(args,{binary=false,timeout=5000,limit=96_000,optional=false}={})=>new Promise((resolve,reject)=>{
  execFile("adb",args,{encoding:binary?"buffer":"utf8",timeout,maxBuffer:limit},(error,out)=>{
    if(error){if(optional&&error.code===1&&!out)return resolve("");return reject(Error("Cold theme adb "+args.slice(0,2).join(" ")+" failed"));}
    resolve(binary?out:out.trim());
  });
});
const shell=(command,opts)=>adb(["shell",command],opts);
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");

// Android 15 AOSP screencap.cpp writes w,h,format,dataspace followed by packed rows.
// Reject unverified size, rotation, colorspace or pixel format rather than guessing.
export function readFrame(data,width){
  assert.ok(Buffer.isBuffer(data)&&data.length>=16);
  const w=data.readUInt32LE(0),h=data.readUInt32LE(4),format=data.readUInt32LE(8),space=data.readUInt32LE(12);
  assert.deepEqual([w,h,space],[width*2,1688,1]);
  assert.ok(format===1||format===2);
  assert.equal(data.length,16+w*h*4);
  return {w,h,data};
}
function rgb(f,x,y){const p=16+4*(y*f.w+x);return (f.data[p]<<16)|(f.data[p+1]<<8)|f.data[p+2];}
const light=new Set([0xf7f8fa,0xffffff,0xe8eeeb,0xedf2ef]);
const dark=new Set([0x121212,0x1c1c1c,0x26312c,0x282828]);

export function palette(frame){
  let l=0,d=0;
  for(let y=144;y<1270;y+=6)for(let x=28;x<frame.w-28;x+=6){
    const c=rgb(frame,x,y);if(light.has(c))l++;if(dark.has(c))d++;
  }
  return {light:l,dark:d,appearance:d>500&&d>l*4?"dark":l>500&&l>d*4?"light":"unclassified"};
}
// Compare exact same authenticated shell geometry with the confirmed cold-ready
// control. Grayscale edge magnitude ignores whether foreground is light or dark.
// Unknown frames remain unknown, not labeled splash or skipped as compliant.
function navEdges(frame){
  const marks=new Set();
  const gray=(x,y)=>{const c=rgb(frame,x,y);return ((c>>16)*3+((c>>8)&255)*6+(c&255))/10;};
  for(let y=1400;y<1610;y+=4)for(let x=40;x<frame.w-40;x+=4){
    const here=gray(x,y);
    if(Math.max(Math.abs(here-gray(x+2,y)),Math.abs(here-gray(x,y+2)))>=36)marks.add(y*frame.w+x);
  }
  return marks;
}
function navAgreement(target,sample){
  if(target.size<24||sample.size<24)return 0;
  let common=0;
  for(const key of target)if(sample.has(key))common++;
  return common/(target.size+sample.size-common);
}
function chunk(type,body){
  const tag=Buffer.from(type),head=Buffer.alloc(4),sum=Buffer.alloc(4);
  head.writeUInt32BE(body.length);sum.writeUInt32BE(crc32(Buffer.concat([tag,body])));
  return Buffer.concat([head,tag,body,sum]);
}
function png(frame){
  const {w,h,data}=frame,header=Buffer.alloc(13),raw=Buffer.alloc((w*3+1)*h);
  header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=2;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const p=16+(y*w+x)*4,i=y*(w*3+1)+1+x*3;
    raw[i]=data[p];raw[i+1]=data[p+1];raw[i+2]=data[p+2];
  }
  return Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"),chunk("IHDR",header),chunk("IDAT",deflateSync(raw)),chunk("IEND",Buffer.alloc(0))]);
}
function guardedTree(xml){
  const nodes=[...xml.matchAll(/<node\b[^>]*\bpackage="de\.madrasty\.app\.nativeqa"[^>]*>/g)].map(x=>x[0]);
  return roots.every(name=>nodes.some(node=>node.includes('text="'+name+'"')||node.includes('content-desc="'+name+'"')));
}

export async function independentThemeRead({ca,run,password,publishableKey}){
  assert.match(run,/^qa-[a-f0-9]{32}$/);
  assert.ok(typeof password==="string"&&password&&publishableKey?.startsWith("sb_publishable_"));
  const email=run+".guardian-de@madrasty.invalid";
  const token=await boundedJson("https://127.0.0.1:55425/auth/v1/token?grant_type=password",{
    ca,method:"POST",headers:{apikey:publishableKey},body:{email,password},limit:12000,
  });
  assert.ok(typeof token?.access_token==="string"&&token.access_token.length>0);
  const headers={authorization:"Bearer "+token.access_token,"x-school-persona":"guardian"};
  const read=async path=>(await boundedJson("https://127.0.0.1:4301/api/v1"+path,{ca,headers,limit:12000})).data;
  // The host's independent provider token needs its own real school session
  // initialization. Never reuse the installed app's bearer or bypass checks.
  const hostIdentity=await read("/auth/session");
  assert.ok(hostIdentity?.personas?.includes("guardian")&&hostIdentity.assurance==="aal1",
    "Expected signed independent synthetic Guardian authority");
  return async()=>{
    const [p,prefs]=await Promise.all([read("/account/profile"),read("/account/preferences?locale=de")]);
    assert.equal(p.loginEmail,email);
    assert.ok(Array.isArray(p.children)&&p.children.length>0);
    assert.equal(prefs.theme,"dark");assert.equal(prefs.uiLocale,"de");
    assert.ok(Number.isSafeInteger(prefs.revision)&&prefs.revision>0);
    return {revision:prefs.revision,profileDigest:hash(JSON.stringify(p)),scopeDigest:hash(JSON.stringify(p.children))};
  };
}

export async function coldThemeSample({width,fixture,candidate,revision,read,begin,onEnd,output}){
  assert.ok([320,390].includes(width));assert.match(candidate,/^[a-f0-9]{40}$/);assert.match(fixture,/^qa-[a-f0-9]{32}$/);
  assert.equal(await shell("getprop ro.kernel.qemu"),"1");assert.equal(await shell("getprop ro.build.version.sdk"),"35");
  const mode=(await shell("cmd uimode night")).match(modePattern)?.[1];
  assert.ok(mode);
  const old=await shell("pidof "+pkg,{optional:true});
  const authority=await read();assert.equal(authority.revision,revision);
  const origin=performance.now(),now=()=>Math.round(performance.now()-origin);
  const scratch=mkdtempSync(join(tmpdir(),"madrasty-theme-paint-"));
  const rows=[];let ready=false,done=false,launchMs=0,newPid="",watch=false,collector,authorized,screenError;
  const remote="/data/local/tmp/madrasty-theme-cold.xml";
  let frameIndex=0;
  const shot=async()=>{
    const beforeMs=now();
    const frame=readFrame(await adb(["exec-out","screencap"],{binary:true,limit:6_000_000,timeout:2500}),width);
    const afterMs=now(),rawPath=join(scratch,`frame-${beforeMs}-${afterMs}-${frameIndex++}.bin`);
    writeFileSync(rawPath,frame.data,{mode:0o600});
    return {beforeMs,afterMs,rawPath,palette:palette(frame),edges:navEdges(frame)};
  };
  try{
    await shell("cmd uimode night no");assert.equal(await shell("cmd uimode night"),"Night mode: no");
    await shell("am force-stop "+pkg);assert.equal(await shell("pidof "+pkg,{optional:true}),"");
    const start=await shot();rows.push(start);
    begin();watch=true;
    collector=(async()=>{
      try{
        while(!done&&rows.length<60&&now()-launchMs<18_000){
          const row=await shot();rows.push(row);
          await delay(32);
        }
      }catch(error){screenError=error;}
    })();
    launchMs=now();
    const started=await shell("am start -W -n "+component,{timeout:12_000});
    assert.match(started,/\bStatus: ok\b/);assert.match(started,/\bLaunchState: COLD\b/);
    newPid=await shell("pidof "+pkg);assert.match(newPid,/^\d+$/);if(old)assert.notEqual(newPid,old);
    for(let i=0;i<3;i++){
      await shell("uiautomator dump "+remote,{timeout:4500}).catch(()=>{});
      const xml=await shell("cat "+remote,{limit:220_000}).catch(()=>"");
      const activity=await shell("dumpsys activity activities",{limit:450_000});
      if(guardedTree(xml)&&activity.split(/\r?\n/).some(l=>/mResumedActivity|topResumedActivity/.test(l)&&l.includes(component))){
        ready=true;authorized=await shot();break;
      }
    }
    assert.ok(ready&&authorized,"No exact real authenticated German workspace reached");
    assert.equal(await shell("pidof "+pkg),newPid);
    await delay(350);
    const settled=await shot();
    done=true;await collector;
    assert.ok(navAgreement(settled.edges,authorized.edges)>=.65,"No stable positive authenticated nav control");
    assert.ok(navAgreement(settled.edges,start.edges)<.30,"Foreground classifier matched prelaunch negative control");
    const timeline=[...rows.slice(),authorized,settled].sort((a,b)=>a.beforeMs-b.beforeMs);
    const exactAlive=timeline.map(({rawPath,edges,...row})=>({...row,workspaceSimilarity:Number(navAgreement(settled.edges,edges).toFixed(3))}));
    const firstIndex=exactAlive.findIndex(row=>row.afterMs>=launchMs&&row.workspaceSimilarity>=.65);
    const firstObserved=exactAlive[firstIndex];
    assert.ok(firstObserved,"No authored workspace found in bounded samples");
    const snapshot=onEnd();watch=false;
    assert.equal(snapshot.writes,0);assert.ok(snapshot.successfulPreferenceReads>=1);
    assert.deepEqual([snapshot.issuedAuthTickets,snapshot.deliveredAuthTickets],[1,1],
      "Expected exactly one completed security ticket issuance in genuine signed process restore");
    assert.deepEqual(await read(),authority);
    assert.ok(!screenError,"Foreground sample acquisition unexpectedly stopped");
    const maxCaptureGapMs=exactAlive.reduce((max,row,i)=>i?Math.max(max,row.beforeMs-exactAlive[i-1].beforeMs):max,0);
    mkdirSync(output,{recursive:true});
    const names={first:"guardian-de-theme-cold-first-observed.png",authorized:"guardian-de-theme-cold-authorized.png",
      settled:"guardian-de-theme-cold-stable.png"};
    const captures=Object.entries({first:timeline[firstIndex],authorized,settled}).map(([key,row])=>{
      const path=join(output,names[key]),bytes=png(readFrame(readFileSync(row.rawPath),width));writeFileSync(path,bytes);
      return {path,sha256:hash(bytes)};
    });
    writeFileSync(join(output,"native-theme-cold-sampled.json"),JSON.stringify({
      candidate,fixture,widthDp:width,revision,launchMs,maxCaptureGapMs,caseId:"UI-T01-12",
      previousProcessGone:true,newColdProcess:true,foregroundScopePositive:true,
      persistedDarkWithActualSystemLight:true,successfulSignedPreferenceReads:snapshot.successfulPreferenceReads,
      domainWrites:snapshot.writes,securityTicketIssuances:snapshot.deliveredAuthTickets,samples:exactAlive,firstObservedWorkspace:firstObserved,captures,
      claim:"bounded Android virtual display screenshots, not exhaustive first frame or physical presentation",
      arbitraryFrameCoverage:false,caseClosed:false,
    }));
    assert.equal(settled.palette.appearance,"dark","Sampled authorized settled app paint did not use persisted dark");
    assert.equal(firstObserved.palette.appearance,"dark","Sampled first matching authorized app paint used opposite/unclassified palette");
    assert.ok(exactAlive.filter(row=>row.beforeMs>=firstObserved.beforeMs&&row.workspaceSimilarity>=.65)
      .every(row=>row.palette.appearance==="dark"),"Sampled same authorized workspace painted opposite/unclassified palette");
  }finally{
    done=true;await collector?.catch(()=>{});
    if(watch)onEnd();
    await shell("rm -f "+remote).catch(()=>{});
    rmSync(scratch,{recursive:true,force:true});
    await shell("cmd uimode night "+mode);
    assert.equal(await shell("cmd uimode night"),"Night mode: "+mode);
  }
}
