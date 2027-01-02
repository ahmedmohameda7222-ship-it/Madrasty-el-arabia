import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock as clock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";

test("calendar and scoped class news are read-only for teachers under combined publication policy",async()=>{
  const school=schoolFixtures();
  try{
    await school.seed();
    const admin=await school.bearer("admin","admin"),teacher=await school.bearer("teacher","teacher"),guardian=await school.bearer("guardian-ar","guardian");
    const {apple,berry}=await setUpCalendar(school,admin);
    const month=clock.nextMonth,date=month+"-20";
    const call=(path:string,method:"POST"|"PATCH",body:unknown,token=admin,persona:"admin"|"teacher"="admin",status:number|number[]=200)=>fixtureApi(school,path,{token,persona,method,key:randomUUID(),body,status});
    const content=(classId?:string)=>({audience:classId?{kind:"class",classId}:{kind:"school"},sourceLocale:"de",copy:{de:{title:"QA teacher read-only calendar",body:"Synthetic"}},timing:{start:{date,time:null},end:null,allDay:true}});
    const insert=async(classId?:string,publish=true)=>{
      const draft=(await call("/events","POST",content(classId),admin,"admin",201)).payload.data;
      if(!publish)return draft;
      return (await call("/events/"+draft.id,"PATCH",{action:"publish",revision:draft.revision})).payload.data;
    };
    const read=(path:string,status=200)=>fixtureApi(school,path,{token:teacher,persona:"teacher",status});
    // The sequential communication suite shares its seeded run. Earlier calendar tests
    // leave published events on this day. Preserve those instead of assuming an empty day.
    const dayPath=`/events?month=${month}&day=${date}`;
    const workspacePath=`/comms/calendar?projection=workspace&month=${month}&day=${date}&view=managed`;
    const ids=(rows:{id:string}[])=>rows.map(row=>row.id);
    const baseline=(await read(dayPath)).payload;
    assert.equal(baseline.meta?.nextCursor,undefined,"fixture day must fit in one page");
    const initialWorkspace=(await read(workspacePath)).payload.data;
    assert.equal(initialWorkspace.nextCursor,undefined,"fixture workspace must fit in one page");
    assert.deepEqual(new Set(ids(initialWorkspace.items)),new Set(ids(baseline.data)));
    const initialCount=initialWorkspace.days.find((row:{date:string})=>row.date===date).events;
    assert.equal(initialCount,baseline.data.length);
    const own=await insert(apple.id),foreign=await insert(berry.id),schoolwide=await insert(),draft=await insert(apple.id,false);
    const expected=new Set([...ids(baseline.data),own.id,schoolwide.id]);
    const feed=(await read(dayPath)).payload.data;
    assert.deepEqual(new Set(ids(feed)),expected);
    assert.equal(feed.length,expected.size,"no duplicated rows");
    assert.ok(!ids(feed).includes(foreign.id)&&!ids(feed).includes(draft.id));
    assert.ok(feed.every((r:{canEdit:boolean})=>r.canEdit===false));
    await read(`/events/${foreign.id}`,404);await read(`/events/${draft.id}`,404);
    await read(`/events?month=${month}&classId=${berry.id}`,404);await read(`/events?month=${month}&view=managed`,403);
    await read(`/comms/calendar?month=${month}&view=managed`,403);
    const ws=(await read(workspacePath)).payload.data;
    assert.equal(ws.options.schoolWide,false);assert.equal(ws.options.notificationPreview,undefined);
    assert.ok(ws.options.classes.every((r:{canWrite:boolean})=>r.canWrite===false));
    assert.equal(ws.days.find((r:{date:string})=>r.date===date).events,initialCount+2);
    assert.deepEqual(new Set(ids(ws.items)),expected);
    assert.equal(ws.items.length,expected.size,"no duplicated workspace rows");
    assert.ok(ws.items.every((r:{canEdit:boolean})=>r.canEdit===false));
    assert.ok(!ids(ws.items).includes(foreign.id)&&!ids(ws.items).includes(draft.id));
    await call("/events","POST",content(apple.id),teacher,"teacher",403);
    await call(`/events/${draft.id}`,"PATCH",{action:"publish",revision:draft.revision},teacher,"teacher",403);
    await call(`/events/${draft.id}`,"PATCH",{action:"save",revision:draft.revision,...content(apple.id)},teacher,"teacher",403);
    await call(`/events/${own.id}`,"PATCH",{action:"withdraw",revision:own.revision},teacher,"teacher",403);
    await call(`/events/${draft.id}/attachment`,"POST",{revision:draft.revision,mime:"application/pdf",bytes:100},teacher,"teacher",403);
    // The later approved policy also retires Teacher mutation of class news,
    // without broadening the existing published read audience.
    const newsContent={audience:{kind:"class",classId:apple.id},sourceLocale:"de",copy:{de:{title:"QA class news",body:"Synthetic"}}};
    await call("/news","POST",newsContent,teacher,"teacher",403);
    const news=(await call("/news","POST",newsContent,admin,"admin",201)).payload.data;
    await call(`/news/${news.id}`,"PATCH",{action:"publish",revision:news.revision});
    const teacherNews=(await read(`/news/${news.id}`)).payload.data;
    assert.equal(teacherNews.id,news.id);assert.equal(teacherNews.canEdit,false);
    const guardianEvent=(await fixtureApi(school,`/events/${own.id}`,{token:guardian,persona:"guardian"})).payload.data;
    assert.equal(guardianEvent.id,own.id);assert.equal(guardianEvent.canEdit,false);
    const stillDraft=(await fixtureApi(school,`/events/${draft.id}`,{token:admin,persona:"admin"})).payload.data;
    assert.equal(stillDraft.revision,draft.revision);assert.equal(stillDraft.state,"draft");
    const withdrawn=(await call(`/events/${own.id}`,"PATCH",{action:"withdraw",revision:own.revision})).payload.data;
    assert.equal(withdrawn.state,"withdrawn");await read(`/events/${own.id}`,404);
  }finally{await school.close();}
});
