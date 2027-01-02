import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {fixtureApi} from "../support/api";

test("Admin shared-office message projects distinct own notifications, with exact read receipt and account-scoped mark-all",async()=>{
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),peer=await school.bearer("admin-two","admin"),parent=await school.bearer("guardian-ar","guardian");
  await setUpCalendar(school,admin);
  const worker=process.env.SCHOOL_WORKER_SECRET;
  assert.ok(worker,"designated disposable projector required");
  const firstMessage={clientMessageId:randomUUID(),body:"Isolated QA notification scope "+randomUUID()};
  const opened=(await fixtureApi(school,"/threads",{token:parent,persona:"guardian",method:"POST",key:randomUUID(),
    body:{target:{kind:"office",id:"student_affairs"},firstMessage}})).payload.data;
  const thread=opened.threadId;
  let own:string|undefined,other:string|undefined;
  for(let attempt=0;attempt<24;attempt++){
    const [a,b]=await Promise.all([school.notificationSourceEvidence("admin",thread),school.notificationSourceEvidence("admin-two",thread)]);
    const event=a.events.filter(row=>row.type==="chat.message_created").at(-1)?.id;
    own=a.notices.find(row=>row.eventId===event&&row.template==="human_message"&&row.persona==="admin"&&!row.superseded)?.id;
    other=b.notices.find(row=>row.eventId===event&&row.template==="human_message"&&row.persona==="admin"&&!row.superseded)?.id;
    if(own&&other)break;
    await fixtureApi(school,"/internal/dispatch",{method:"POST",token:worker});
  }
  assert.ok(own&&other&&own!==other,"each existing authorized admin must receive its own notice identity");
  const list=async(token:string)=>(await fixtureApi(school,"/notifications?limit=100&locale=de",{token,persona:"admin"})).payload.data as {id:string;readAt:string|null;createdAt:string}[];
  const ownRows=await list(admin),peerRows=await list(peer);
  assert.ok(ownRows.some(row=>row.id===own));assert.ok(!ownRows.some(row=>row.id===other));
  assert.ok(peerRows.some(row=>row.id===other));assert.ok(!peerRows.some(row=>row.id===own));
  assert.ok(ownRows.every((row,i)=>i===0||ownRows[i-1].createdAt>=row.createdAt),"latest authoritative rows first");
  const selected=(await fixtureApi(school,`/notifications/${own}`,{token:admin,persona:"admin"})).payload.data;
  assert.deepEqual(selected.targets,[{kind:"thread",id:thread}]);
  assert.equal((await fixtureApi(school,`/notifications/${own}`,{token:peer,persona:"admin"})).payload.data.state,"unavailable");
  await fixtureApi(school,`/notifications/${own}`,{token:peer,persona:"admin",method:"PATCH",body:{read:true},status:404});
  const read=(await fixtureApi(school,`/notifications/${own}`,{token:admin,persona:"admin",method:"PATCH",body:{read:true}})).payload.data;
  assert.equal(read.id,own);assert.ok(Date.parse(read.readAt));
  const otherBefore=(await list(peer)).find(row=>row.id===other)?.readAt;
  await fixtureApi(school,"/notifications/read-all",{token:admin,persona:"admin",method:"POST"});
  assert.equal((await list(peer)).find(row=>row.id===other)?.readAt,otherBefore,"mark-all may never mark another signed account's notice");
 }finally{await school.close();}
});
