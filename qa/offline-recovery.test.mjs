import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import * as recovery from "../apps/web/public/offline/recovery.mjs";

const source=readFileSync(new URL("../apps/web/public/offline/connection.mjs",import.meta.url),"utf8").replace(/^import .*?;\n/m,"");
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function memoryStorage(){
  const values=new Map();
  return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value),removeItem:key=>values.delete(key)};
}
function connection({online=false,storage=memoryStorage(),probe=async()=>true,wait=async()=>{},userAgent="Mozilla/5.0",maxTouchPoints=0}={}){
  const handlers=new Map(),nodes=new Map(),attempts=[];
  const events={addEventListener:(name,fn)=>handlers.set(name,fn)};
  const navigator={onLine:online,userAgent,maxTouchPoints};
  const location={pathname:"/de/school/home",reload:()=>attempts.push("reload"),replace:path=>attempts.push(path)};
  const document={cookie:"madrasty-ui-locale=de",documentElement:{dataset:{}},getElementById(id){
    if(!nodes.has(id))nodes.set(id,{addEventListener:(name,fn)=>handlers.set(id+":"+name,fn)});
    return nodes.get(id);
  }};
  const installOfflineRecovery=reconnect=>recovery.installOfflineRecovery(reconnect,{events,isOnline:()=>navigator.onLine,storage:()=>storage,probe,wait});
  vm.runInNewContext(source,{...recovery,installOfflineRecovery,document,location,window:events,navigator});
  return {attempts,document,fire(name){if(name==="online")navigator.onLine=true;if(name==="offline")navigator.onLine=false;handlers.get(name)?.();}};
}

test("offline connection selects presentation platform without changing the recovery route",async()=>{
  for(const [userAgent,maxTouchPoints,platform] of [["Android",0,"android"],["iPhone",5,"ios"],["Macintosh",5,"ios"],["Macintosh",0,"web"]]){
    const view=connection({userAgent,maxTouchPoints});
    assert.equal(view.document.documentElement.dataset.platform,platform);
    await settle();view.fire("connection-retry:click");
    assert.deepEqual(view.attempts,["reload"]);
  }
});
test("online recovery waits through a transient failed health read before retrying the protected document",async()=>{
  let probes=0,release;
  const view=connection({probe:async()=>++probes>=2,wait:()=>new Promise(resolve=>{release=resolve;})});
  view.fire("online");await settle();
  assert.equal(probes,1);assert.deepEqual(view.attempts,[]);
  release();await settle();
  assert.equal(probes,2);assert.deepEqual(view.attempts,["reload"]);
});
test("a fallback document loaded after the online event recovers without requiring a second event",async()=>{
  const view=connection({online:true});await settle();
  assert.deepEqual(view.attempts,["reload"]);
});
test("successive online fallback documents cannot enter an unlimited automatic reload loop",async()=>{
  const storage=memoryStorage(),attempts=[];
  for(let i=0;i<5;i++){
    const view=connection({online:true,storage});await settle();attempts.push(...view.attempts);
  }
  assert.deepEqual(attempts,["reload","reload","reload"]);
});
test("manual retry is still available while offline without a successful health probe",async()=>{
  let probes=0;
  const view=connection({probe:async()=>{probes++;return false;}});
  await settle();view.fire("connection-retry:click");
  assert.equal(probes,0);assert.deepEqual(view.attempts,["reload"]);
});
test("losing connectivity during a pending recovery does not trigger a late reload",async()=>{
  let finish;
  const view=connection({probe:()=>new Promise(resolve=>{finish=resolve;})});
  view.fire("online");await settle();view.fire("offline");assert.equal(typeof finish,"function");finish(true);await settle();
  assert.deepEqual(view.attempts,[]);
});
test("unhealthy service stops after five probes and leaves manual retry available",async()=>{
  let probes=0;
  const view=connection({online:true,probe:async()=>{probes++;return false;}});
  await settle();assert.equal(probes,5);assert.deepEqual(view.attempts,[]);
  view.fire("connection-retry:click");assert.deepEqual(view.attempts,["reload"]);
});
test("storage unavailable does not create an automatic load loop or disable online and manual retry",async()=>{
  const storage={getItem(){throw Error("blocked");},removeItem(){throw Error("blocked");}};
  const view=connection({online:true,storage});await settle();assert.deepEqual(view.attempts,[]);
  view.fire("online");await settle();assert.deepEqual(view.attempts,["reload"]);
  view.fire("connection-retry:click");assert.deepEqual(view.attempts,["reload","reload"]);
});
test("manual retry invalidates a pending automatic probe",async()=>{
  let finish;
  const view=connection({online:true,probe:()=>new Promise(resolve=>{finish=resolve;})});
  await settle();view.fire("connection-retry:click");finish(true);await settle();
  assert.deepEqual(view.attempts,["reload"]);
});
