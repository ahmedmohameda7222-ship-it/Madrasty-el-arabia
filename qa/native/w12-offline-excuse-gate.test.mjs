import assert from "node:assert/strict";
import test from "node:test";
import {createOfflineExcuseGate} from "./w12-offline-excuse-gate.mjs";
const childId="a",sheetId="s";
const req=(method,url)=>({method,url});
test("W12 marker blocks real cold auth transport before forwarding; allows only one exact selected-child write/approve after reconnect",async()=>{
 let offline=false;const gate=createOfflineExcuseGate({isOffline:async()=>offline,scope:()=>({childId,sheetId})});
 await gate.beforeApp(req("GET","/api/v1/auth/config"));gate.arm();offline=true;
 await assert.rejects(gate.beforeApp(req("GET","/api/v1/auth/config")),/transport unavailable/);
 await assert.rejects(gate.beforeAuth(),/transport unavailable/);
 await assert.rejects(gate.beforeApp(req("GET","/api/v1/children/a/attendance/excuses")),/transport unavailable/);
 offline=false;await gate.beforeApp(req("POST","/api/v1/children/a/attendance/excuses"));await gate.beforeApp(req("PATCH","/api/v1/attendance/sheets/s/rows"));await gate.beforeApp(req("POST","/api/v1/attendance/sheets/s/approve"));
 assert.deepEqual(gate.verify(),{blocked:3,configBlocked:1,offlineWrites:0,forbidden:0,post:1,mark:1,approve:1});
 await assert.rejects(gate.beforeApp(req("POST","/api/v1/children/a/attendance/excuses")),/Duplicate/);assert.throws(()=>gate.verify());
});
test("W12 an offline domain mutation or any sibling write fails final evidence, never bypasses the selected owner",async()=>{
 let offline=true;const gate=createOfflineExcuseGate({isOffline:async()=>offline,scope:()=>({childId,sheetId})});gate.arm();
 await assert.rejects(gate.beforeApp(req("GET","/api/v1/auth/config")));
 await assert.rejects(gate.beforeApp(req("POST","/api/v1/children/a/attendance/excuses")));
 offline=false;await assert.rejects(gate.beforeApp(req("POST","/api/v1/children/b/attendance/excuses")),/sibling/);
 await gate.beforeApp(req("POST","/api/v1/children/a/attendance/excuses"));await gate.beforeApp(req("PATCH","/api/v1/attendance/sheets/s/rows"));await gate.beforeApp(req("POST","/api/v1/attendance/sheets/s/approve"));assert.throws(()=>gate.verify());
});
