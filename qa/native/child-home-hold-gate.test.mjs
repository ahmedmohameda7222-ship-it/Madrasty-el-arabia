import assert from "node:assert/strict";
import test from "node:test";
import {createChildHomeHoldGate} from "./child-home-hold-gate.mjs";
const child="00000000-0000-4000-8000-000000000001";
const event=(id=child,status=200)=>({method:"GET",url:"/api/v1/school/timetable?view=today&childId="+id,status});
test("holds only armed exact already authorized child timetable, accepts cancellation or forwarding",async()=>{
 for(const expected of ["aborted","forwarded"]){
  let armed=false,release,held=0,recorded;
  const gate=createChildHomeHoldGate({target:async()=>armed?child:undefined,hold:async()=>{held++;await new Promise(r=>release=r)},recordOutcome:r=>recorded=r});
  await gate.beforeDelivery(event());assert.equal(held,0);
  armed=true;await gate.beforeDelivery(event("00000000-0000-4000-8000-000000000002"));assert.equal(held,0);
  await gate.beforeDelivery({method:"GET",url:"/api/v1/me/children?home=1",status:200});assert.equal(held,0);
  const old=event(),pending=gate.beforeDelivery(old);await Promise.resolve();await Promise.resolve();
  assert.equal(held,1);assert.throws(()=>gate.verifyCompleted());
  if(expected==="aborted")gate.observeDelivery(old,expected);
  release();await pending;
  if(expected==="forwarded")gate.observeDelivery(old,expected);
  assert.equal(recorded,expected);assert.equal(gate.verifyCompleted(),expected);
 }
});
test("does not hold a denied old request as if it were signed",async()=>{
 const gate=createChildHomeHoldGate({target:async()=>child,hold:async()=>assert.fail(),recordOutcome:()=>assert.fail()});
 await assert.rejects(gate.beforeDelivery(event(child,404)),/authorized/);
 assert.throws(()=>gate.verifyCompleted());
});
