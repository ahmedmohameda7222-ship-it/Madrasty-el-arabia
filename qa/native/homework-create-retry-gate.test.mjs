import {test} from "node:test";
import assert from "node:assert/strict";
import {createHomeworkCreateRetryGate,homeworkRetryTitle,homeworkRetryInstructions} from "./homework-create-retry-gate.mjs";
const binding={offering:"12345678-0000-0000-0000-000000000001",day:"2026-12-30"};
const exact={method:"POST",url:"/api/v1/academics/homework"};
const body={offeringId:binding.offering,title:homeworkRetryTitle,instructions:homeworkRetryInstructions,issuedOn:binding.day,dueOn:binding.day,lessonId:null};
const id={keySha256:"a".repeat(64),bodySha256:"b".repeat(64)};
function make(events){
 return createHomeworkCreateRetryGate({binding:()=>binding,authority:()=>({
  absent:async()=>events.push("signed-absent"),confirmed:async()=>events.push("signed-confirmed"),
 }),barrier:async(ready,release,deadline)=>{
  const remaining=deadline-performance.now();
  assert.ok(remaining>0);
  assert.ok(ready==="held"?remaining>8000&&remaining<=9000:remaining<=8000,"Lease must remain bounded below socket/call timeouts");
  events.push(ready,release);
 }});
}
test("exact create rejects before real forward and requires explicit retry, independently confirmed provider and delivery",async()=>{
 const events=[],gate=make(events);
 gate.validate(body);gate.observeIdentity(id);
 await assert.rejects(gate.beforeForward(exact),/Intentional first Homework rejection/);
 gate.validate(body);gate.observeIdentity(id);
 await gate.beforeForward(exact);
 gate.observeStatus({...exact,status:201});
 await gate.beforeDelivery({...exact,status:201});
 gate.observeDelivery({...exact,status:201},"aborted");
 assert.throws(()=>gate.verify(),/Incomplete exact Homework lifecycle/);
 gate.observeDelivery({...exact,status:201},"forwarded");
 gate.verify();
 assert.deepEqual(events,["signed-absent","held","reject","signed-absent","retry-held","submit","signed-confirmed","authoritative","deliver"]);
});
test("duplicate or changed retry identity cannot count as success",async()=>{
 const gate=make([]);
 gate.validate(body);gate.observeIdentity(id);
 await assert.rejects(gate.beforeForward(exact),/Intentional/);
 assert.throws(()=>gate.observeIdentity({...id,bodySha256:"c".repeat(64)}),/changed its command identity/);
 assert.throws(()=>gate.verify(),/Incomplete/);
});
