import assert from "node:assert/strict";

/** Test-only transport outage, not an injected app/session state. The existing
 * TLS proxy maps a thrown beforeForward to actual HTTP504 without forwarding.
 * Gate is active only during the selected private synthetic instrumentation. */
export function createOfflineExcuseGate({isOffline,scope}){
 let armed=false,blocked=0,configBlocked=0,offlineWrites=0,post=0,mark=0,approve=0,forbidden=0;
 const readonly=method=>["GET","HEAD","OPTIONS"].includes(method);
 const block=()=>{blocked++;throw Error("Isolated native attendance transport unavailable")};
 return {
  arm(){assert.equal(armed,false);armed=true},
  async beforeAuth(){if(armed&&await isOffline())block()},
  async beforeApp({method,url}){
   if(!armed)return;
   const path=url.split("?",1)[0];
   if(await isOffline()){
    if(method==="GET"&&path==="/api/v1/auth/config")configBlocked++;
    if(!readonly(method)&&!path.startsWith("/api/v1/auth/"))offlineWrites++;
    block();
   }
   if(readonly(method))return;
   const {childId,sheetId}=scope();
   const excuse=`/api/v1/children/${childId}/attendance/excuses`,sheet=`/api/v1/attendance/sheets/${sheetId}`;
   if(method==="POST"&&path===excuse){if(++post>1)throw Error("Duplicate native excuse attempt");return;}
   if(method==="PATCH"&&path===sheet+"/rows"){if(++mark>1)throw Error("Duplicate native sibling attendance edit");return;}
   if(method==="POST"&&path===sheet+"/approve"){if(++approve>1)throw Error("Duplicate native teacher approval");return;}
   if(/^\/api\/v1\/(?:children\/[^/]+\/attendance|attendance)(?:\/|$)/.test(path)){forbidden++;throw Error("Unexpected native attendance or sibling excuse mutation");}
  },
  verify(){assert.ok(configBlocked>=1,"No actual cold authentication-config transport failure");assert.ok(blocked>=1);assert.deepEqual([offlineWrites,forbidden,post,mark,approve],[0,0,1,1,1]);return {blocked,configBlocked,offlineWrites,forbidden,post,mark,approve}}
 };
}
