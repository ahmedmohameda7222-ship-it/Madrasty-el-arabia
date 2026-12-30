import assert from "node:assert/strict";
import test from "node:test";
import {attendanceLiveLease} from "../../apps/web/src/features/attendance/live-lease";
test("initial snapshot refresh retains the already-confirmed stream without authorizing a stale UI",()=>{
  const key="actor/session/teacher/class/day/sheet";
  let lease=attendanceLiveLease(null,key,true,false);
  assert.equal(lease,key);
  for(let i=0;i<20;i++){
    lease=attendanceLiveLease(lease,key,false,false);
    assert.equal(lease,key,"background read must not reconnect");
    lease=attendanceLiveLease(lease,key,true,false);
    assert.equal(lease,key);
  }
});
test("unknown scope, different scope or explicit revocation never inherits a lease",()=>{
  const key="actor/session/teacher/class/day/sheet";
  assert.equal(attendanceLiveLease(null,key,false,false),null);
  for(const changed of ["other-actor/session/teacher/class/day/sheet","actor/new-session/teacher/class/day/sheet","actor/session/teacher/new-class/day/sheet","actor/session/teacher/class/new-day/sheet","actor/session/teacher/class/day/new-sheet"]){
    assert.equal(attendanceLiveLease(key,changed,false,false),null);
  }
  assert.equal(attendanceLiveLease(key,key,true,true),null);
  assert.equal(attendanceLiveLease(key,null,true,false),null);
  assert.equal(attendanceLiveLease(null,key,false,false),null);
  assert.equal(attendanceLiveLease(null,key,true,false),key);
});
