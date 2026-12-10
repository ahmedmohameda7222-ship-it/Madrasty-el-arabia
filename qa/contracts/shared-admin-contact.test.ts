import assert from "node:assert/strict";
import {test} from "node:test";
import {startThreadInput} from "../../packages/contracts/src/comms/threads";
const id="00000000-0000-4000-8000-000000000001";
const message={clientMessageId:id,body:"Synthetic message"};
test("school and personal compose modes are explicit and ordinary office first text is atomic",()=>{
 const person={kind:"person",id},office={kind:"office",id:"student_affairs"};
 assert.equal(startThreadInput.safeParse({target:office,firstMessage:message}).success,true);
 assert.equal(startThreadInput.parse({target:person,sendAs:"personal",firstMessage:message}).sendAs,"personal");
 assert.equal(startThreadInput.parse({target:person,sendAs:"school"}).sendAs,"school");
 for(const bad of [{target:office,sendAs:"personal"},{target:office,sendAs:"school"},{target:person,sendAs:"administrator"},{target:office,context:{kind:"attendance",id},firstMessage:message},{target:person,context:{kind:"homework",id},sendAs:"personal"}]){
  assert.equal(startThreadInput.safeParse(bad).success,false);
 }
});
