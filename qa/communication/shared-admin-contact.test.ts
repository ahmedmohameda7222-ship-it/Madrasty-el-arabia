import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import {schoolFixtures,type Persona} from "../fixtures/school";
import {fixtureApi} from "../support/api";
import {setUpCalendar} from "../fixtures/calendar";
test("shared school inbox uses one canonical thread and masks real admin authors, private mode remains isolated",async()=>{
 const school=schoolFixtures();
 try{
  const admin=await school.bearer("admin","admin"),peer=await school.bearer("admin-two","admin");
  await setUpCalendar(school,admin);
  const parent=await school.bearer("guardian-ar","guardian"),unrelated=await school.bearer("guardian-other","guardian");
  const people=(await fixtureApi(school,"/directory?role=guardian&limit=100",{token:admin})).payload.data;
  const target=people.find((x:{displayName:string})=>x.displayName==="سلمى عبد الرحمن محمد").target;
  const open=async(token:string,persona:Persona,body:object)=>(await fixtureApi(school,"/threads",{token,persona,method:"POST",key:randomUUID(),body})).payload.data;
  const first={clientMessageId:randomUUID(),body:"Shared school first message"};
  const [a,b]=await Promise.all([open(parent,"guardian",{target:{kind:"office",id:"student_affairs"},firstMessage:first}),open(admin,"admin",{target,sendAs:"school"})]);
  assert.equal(a.threadId,b.threadId);
  assert.equal((await open(peer,"admin",{target})).threadId,a.threadId);
  await open(parent,"guardian",{target:{kind:"office",id:"student_affairs"},firstMessage:first});
  const path="/threads/"+a.threadId;
  const send=async(token:string,body:string)=>(await fixtureApi(school,path+"/messages",{token,persona:"admin",method:"POST",key:randomUUID(),status:201,body:{clientMessageId:randomUUID(),body}})).payload.data;
  const body="Shared school response "+randomUUID();
  await send(admin,body);
  const inside=(await fixtureApi(school,path+"/messages",{token:peer})).payload.data;
  assert.equal(inside.filter((m:{body:string})=>m.body===first.body).length,1);
  const internal=inside.find((m:{body:string})=>m.body===body);
  assert.ok(internal?.authorName);
  const outside=(await fixtureApi(school,path+"/messages",{token:parent})).payload.data.find((m:{body:string})=>m.body===body);
  assert.ok(outside?.authorName);
  assert.notEqual(outside.authorName,internal.authorName);
  assert.ok(["إدارة المدرسة","Schulverwaltung"].includes(outside.authorName));
  const receiptPath=path+"/delivery-acks";
  const ack=(token:string,persona:Persona,messageIds:string[],status=200)=>fixtureApi(school,receiptPath,{token,persona,method:"POST",body:{messageIds},status});
  const senderMessage=async()=>(await fixtureApi(school,path+"/messages",{token:admin})).payload.data.find((m:{id:string})=>m.id===internal.id);
  assert.equal((await senderMessage()).counterpartDelivered,false);
  await ack(admin,"admin",[internal.id],422);
  await ack(unrelated,"guardian",[internal.id],404);
  await ack(peer,"admin",[internal.id]);
  assert.equal((await senderMessage()).counterpartDelivered,false,"colleague receipt cannot imply external delivery");
  await ack(parent,"guardian",[internal.id,randomUUID()],422);
  assert.equal((await senderMessage()).counterpartDelivered,false,"invalid batch must be atomic");
  assert.equal((await ack(parent,"guardian",[internal.id,internal.id])).payload.data.accepted,1);
  assert.equal((await ack(parent,"guardian",[internal.id])).payload.data.accepted,1);
  assert.equal((await senderMessage()).counterpartDelivered,true);
  await fixtureApi(school,path+"/state",{token:parent,persona:"guardian",method:"PATCH",body:{readThroughSeq:internal.sequence}});
  const read=await senderMessage();
  assert.equal(read.counterpartRead,true);
  assert.equal(read.counterpartDelivered,true,"read must preserve delivery evidence");
  const reply=(await fixtureApi(school,path+"/messages",{token:parent,persona:"guardian",method:"POST",key:randomUUID(),status:201,body:{clientMessageId:randomUUID(),body:"Quoted school response",replyToId:internal.id}})).payload.data;
  assert.equal(reply.reply?.id,internal.id);
  assert.equal(reply.reply?.authorName,outside.authorName);
  const secondBody="Second school author "+randomUUID();
  const second=await send(peer,secondBody);
  const staffMessages=(await fixtureApi(school,path+"/messages",{token:admin})).payload.data;
  const secondInternal=staffMessages.find((m:{id:string})=>m.id===second.id);
  assert.ok(secondInternal?.authorName);
  assert.notEqual(secondInternal.authorName,internal.authorName);
  const search=(await fixtureApi(school,path+"/messages?q="+encodeURIComponent(secondBody),{token:parent})).payload.data;
  assert.equal(search.length,1);
  assert.equal(search[0].authorName,outside.authorName);
  const externalMessages=(await fixtureApi(school,path+"/messages",{token:parent})).payload.data;
  for(const name of [internal.authorName,secondInternal.authorName])assert.ok(!JSON.stringify(externalMessages).includes(name),"external serialized messages and quotes must mask staff identity");

  const contact=(await fixtureApi(school,path,{token:admin})).payload.data.contact;
  assert.equal(contact.role,"guardian");assert.ok(contact.children.length>0);
  const external=(await fixtureApi(school,path,{token:parent})).payload.data.contact;
  assert.equal(external.role,"office");assert.equal(external.contactId,undefined);assert.equal(external.contactEmail,undefined);
  await fixtureApi(school,path,{token:unrelated,status:404});
  const casePath="/office-cases/"+a.caseId;
  const legacyCase=(await fixtureApi(school,casePath,{token:admin})).payload.data;
  const changeCase=(status:string,revision:number)=>fixtureApi(school,casePath,{
    token:admin,persona:"admin",method:"PATCH",key:randomUUID(),body:{status,revision},
  });
  const closed=(await changeCase("closed",legacyCase.revision)).payload.data;
  try {
    assert.equal((await fixtureApi(school,path,{token:parent})).payload.data.canReply,true);
    await fixtureApi(school,path+"/messages",{token:parent,persona:"guardian",method:"POST",key:randomUUID(),status:201,
      body:{clientMessageId:randomUUID(),body:"Contact remains available after legacy closing"}});
    await fixtureApi(school,path,{token:unrelated,status:404});
  } finally { await changeCase(legacyCase.status,closed.revision); }

  const personal=await open(admin,"admin",{target,sendAs:"personal"});
  assert.notEqual(personal.threadId,a.threadId);
  await fixtureApi(school,"/threads/"+personal.threadId,{token:parent});
  await fixtureApi(school,"/threads/"+personal.threadId,{token:peer,status:404});
 }finally{await school.close();}
});
