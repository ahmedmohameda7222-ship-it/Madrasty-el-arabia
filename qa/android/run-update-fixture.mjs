import {createServer} from "node:https";
import {createHash} from "node:crypto";
import {readFileSync,mkdirSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {spawnSync} from "node:child_process";
import assert from "node:assert/strict";
const root=join(process.env.RUNNER_TEMP,"madrasty-android-update-fixture");
assert.equal(process.env.GITHUB_ACTIONS,"true");
assert.equal(process.env.RUNNER_ENVIRONMENT,"github-hosted");
const packageId="de.madrasty.app.updateqa",runner=packageId+".test/androidx.test.runner.AndroidJUnitRunner";
const apk=readFileSync(join(root,"new.apk"));
const release={minimumVersionCode:100,suggestedVersionCode:101,suggestedVersionName:"9.0.1",downloadUrl:"https://127.0.0.1:4301/download/android",sha256:createHash("sha256").update(apk).digest("hex")};
const signed=Buffer.from(readFileSync(join(root,"envelope.base64"),"utf8").trim(),"base64");
const lines=signed.toString("ascii").split("\n"), invalidSignature=Buffer.from(lines[1],"base64");
invalidSignature[0]^=1;
const tampered=Buffer.from(lines[0]+"\n"+invalidSignature.toString("base64")+"\n","ascii");
let manifestReads=0,apkReads=0,serveCorrupt=true;
const server=createServer({key:readFileSync(join(root,"server.key")),cert:readFileSync(join(root,"server.pem"))},(req,res)=>{
  assert.ok(!req.headers.authorization);
  res.setHeader("Cache-Control","no-store");
  if(req.url==="/api/v1/client-versions"){res.setHeader("Content-Type","application/json");res.end(JSON.stringify({data:release}));}
  else if(req.url==="/download/android-manifest"){manifestReads++;res.end(serveCorrupt?tampered:signed);}
  else if(req.url==="/download/android"){res.writeHead(302,{Location:"https://127.0.0.1:4301/immutable/new.apk"});res.end();}
  else if(req.url==="/immutable/new.apk"){apkReads++;res.setHeader("Content-Length",apk.length);res.end(apk);}
  else {res.writeHead(503,{"Content-Type":"application/json"});res.end("{}");}
});
await new Promise((ok,fail)=>{server.once("error",fail);server.listen(4301,"127.0.0.1",ok);});
const out=resolve("qa-artifacts/android-update");mkdirSync(out,{recursive:true});
function adb(...args){
  const result=spawnSync("adb",args,{encoding:"utf8",timeout:45000,maxBuffer:8*1024*1024});
  if(result.error||result.status!==0)throw Error("adb "+args[0]+" failed: "+String(result.error??result.stderr));
  return result.stdout.trim();
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label,ms=60000){
  const deadline=Date.now()+ms;let err;
  do{try{const v=await fn();if(v)return v;}catch(e){err=e;}await wait(750);}while(Date.now()<deadline);
  throw Error(label,{cause:err});
}
function screen(){
  adb("shell","uiautomator","dump","/sdcard/madrasty-update.xml");
  return adb("shell","cat","/sdcard/madrasty-update.xml");
}
function nodeMatching(xml,pattern,pkg){
  for(const node of xml.matchAll(/<node\b[^>]+>/g)){
    const s=node[0];
    const label=(/text="([^"]*)"/.exec(s)?.[1]??"")+" "+(/content-desc="([^"]*)"/.exec(s)?.[1]??"");
    const owner=/package="([^"]*)"/.exec(s)?.[1]??"";
    if(!pattern.test(label.trim())||(pkg&&!pkg.test(owner)))continue;
    const b=/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(s);
    if(b&&Number(b[3])>Number(b[1])&&Number(b[4])>Number(b[2]))return [Math.floor((Number(b[1])+Number(b[3]))/2),Math.floor((Number(b[2])+Number(b[4]))/2)];
  }return null;
}
async function tap(pattern,pkg){
  const point=await until(()=>nodeMatching(screen(),pattern,pkg),"Missing actionable UI: "+pattern);
  adb("shell","input","tap",String(point[0]),String(point[1]));
}
function screenshot(name){
  const r=spawnSync("adb",["exec-out","screencap","-p"],{maxBuffer:10*1024*1024});
  assert.equal(r.status,0);writeFileSync(join(out,name+".png"),r.stdout);
}
function instrument(method){
  const text=adb("shell","am","instrument","-w","-e","class","de.madrasty.app.update.UpdatePersistenceTest#"+method,runner);
  assert.match(text,/OK \(1 test\)/);assert.doesNotMatch(text,/FAILURES|INSTRUMENTATION_FAILED/);
  console.log(method+": Android Keystore and fixture data assertion passed");
}
try{
  assert.equal(adb("shell","getprop","ro.build.version.sdk"),"35");
  assert.doesNotMatch(adb("shell","pm","list","packages"),new RegExp(packageId.replaceAll(".","\\.")));
  adb("reverse","tcp:4301","tcp:4301");
  adb("install",join(root,"old.apk"));adb("install",join(root,"tests.apk"));
  instrument("seedBefore");
  adb("shell","appops","set",packageId,"REQUEST_INSTALL_PACKAGES","deny");
  adb("shell","am","start","-n",packageId+"/de.madrasty.app.MainActivity");
  await tap(/^تنزيل التحديث من المدرسة$|^Update über die Schule laden$/);
  await tap(/^تنزيل التحديث$|^Update herunterladen$/);
  await until(()=>nodeMatching(screen(),/تعذر التحقق من التحديث|Update konnte nicht geprüft/),"Tampered signature was not rejected by the installed app");
  assert.equal(manifestReads,1);assert.equal(apkReads,0);
  assert.match(adb("shell","dumpsys","package",packageId),/versionCode=100\b/);
  screenshot("invalid-signature-rejected");
  serveCorrupt=false;
  await tap(/^تنزيل التحديث$|^Update herunterladen$/);
  await until(()=>nodeMatching(screen(),/تم التحقق من التحديث|Update geprüft/),"Verified signed update dialog did not appear",120000);
  screenshot("verified");
  assert.equal(manifestReads,2);assert.equal(apkReads,1);
  // Only the disposable fixture's app-op is changed, after seeing the actual
  // permission-required UI. The real system install confirmation remains required.
  await tap(/^تثبيت التحديث$|^Update installieren$/);
  await until(()=>nodeMatching(screen(),/^فتح الإعدادات$|^Einstellungen öffnen$/),"Unknown-source permission was not requested");
  screenshot("permission-required");
  await tap(/^فتح الإعدادات$|^Einstellungen öffnen$/);
  await until(()=>/(?:mResumedActivity|topResumedActivity)[^\n]*com\.android\.settings/.test(adb("shell","dumpsys","activity","activities")),"Android settings did not open");
  adb("shell","appops","set",packageId,"REQUEST_INSTALL_PACKAGES","allow");
  adb("shell","input","keyevent","KEYCODE_BACK");
  await tap(/^تثبيت التحديث$|^Update installieren$/);
  const confirm=await until(()=>nodeMatching(screen(),/^(Install|Update)$/i,/packageinstaller|permissioncontroller/),"System install confirmation absent");
  screenshot("system-confirmation");
  assert.match(adb("shell","dumpsys","package",packageId),/versionCode=100\b/);
  adb("shell","input","tap",String(confirm[0]),String(confirm[1]));
  await until(()=>/versionCode=101\b/.test(adb("shell","dumpsys","package",packageId)),"Signed new version not installed",90000);
  instrument("verifyAfter");
  adb("shell","am","start","-n",packageId+"/de.madrasty.app.MainActivity");
  await wait(3000);screenshot("updated-app");
  writeFileSync(join(out,"result.json"),JSON.stringify({result:"PASS",oldVersion:100,newVersion:101,manifestReads,apkReads,sameSigner:true,encryptedSessionCanary:true,offlineFileCanary:true,systemConfirmation:true,tamperedSignatureRejected:true},null,2));
}finally{
  try{writeFileSync(join(out,"final-ui.xml"),screen());}catch{}
  server.close();
}
