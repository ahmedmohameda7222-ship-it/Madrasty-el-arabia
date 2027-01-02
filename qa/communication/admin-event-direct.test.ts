import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";

test("admin direct event publication atomically authorizes reviewed content, exact retry, and update; teacher cannot write",async()=>{
 const school=schoolFixtures();
 try{
  await school.seed();
  const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher");
  const {apple}=await setUpCalendar(school,admin);
  const date=clock.nextMonth+"-19";
  const content={audience:{kind:"class",classId:apple.id},sourceLocale:"de",copy:{de:{title:"QA direct event "+randomUUID(),body:"Synthetic reviewed event"}},timing:{start:{date,time:null},end:null,allDay:true,reminderEnabled:false}};
  const request={token:admin,persona:"admin" as const,method:"POST" as const,key:randomUUID(),body:{content}};
  await fixtureApi(school,"/events/publish",{...request,token:teacher,persona:"teacher",key:randomUUID(),status:403});
  const first=(await fixtureApi(school,"/events/publish",request)).payload.data;
  assert.equal(first.state,"published");
  assert.ok(first.publishedAt);
  assert.deepEqual((await fixtureApi(school,"/events/publish",request)).payload.data,first);
  const feed=(await fixtureApi(school,`/events?month=${clock.nextMonth}&day=${date}`,{token:admin,persona:"admin"})).payload.data;
  assert.equal(feed.filter((row:{id:string})=>row.id===first.id).length,1);
  const evidence=await school.notificationSourceEvidence("guardian-ar",first.id);
  assert.equal(evidence.events.filter(row=>row.type==="school.publication_changed").length,1);
  const revised={...content,copy:{de:{...content.copy.de,title:content.copy.de.title+" revised"}}};
  const update=(await fixtureApi(school,"/events/publish",{...request,key:randomUUID(),body:{content:revised,target:{id:first.id,revision:first.revision}}})).payload.data;
  assert.equal(update.id,first.id);assert.equal(update.state,"published");assert.equal(update.revision,first.revision+1);
  assert.deepEqual((await fixtureApi(school,"/events/publish",request)).payload.data,first,"late replay proves its original committed event, not another revision");
  await fixtureApi(school,"/events/publish",{...request,key:randomUUID(),body:{content,target:{id:first.id,revision:first.revision}},status:409});
  const stage=(await fixtureApi(school,"/events",{...request,key:randomUUID(),body:content,status:201})).payload.data;
  assert.equal(stage.state,"draft");
  const confirmed=(await fixtureApi(school,"/events/publish",{...request,key:randomUUID(),body:{content,target:{id:stage.id,revision:stage.revision}}})).payload.data;
  assert.equal(confirmed.id,stage.id);assert.equal(confirmed.state,"published");
  const withdrawn=(await fixtureApi(school,"/events/"+first.id,{...request,key:randomUUID(),method:"PATCH",body:{action:"withdraw",revision:update.revision}})).payload.data;
  assert.equal(withdrawn.state,"withdrawn");
 }finally{await school.close();}
});
