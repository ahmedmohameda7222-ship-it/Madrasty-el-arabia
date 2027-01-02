import {test} from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
import {teacherLessonAttendanceHistory,lessonAttendanceSheet} from '../../packages/contracts/src/attendance/lessons';
import {attendanceSheetSchema} from '../../packages/contracts/src/attendance/sheets';
import {setUpCalendar} from '../fixtures/calendar';import {schoolClock as clock} from '../fixtures/clock';import {schoolFixtures} from '../fixtures/school';import {fixtureApi} from '../support/api';
// Dedicated fresh synthetic local database; do not combine this activation
// suite with another legacy calendar or lesson fixture in the same DB.
test('teacher approved lesson history is newest first, exact scoped paginated and old class-day evidence stays separate',async()=>{
 const school=schoolFixtures();try{
  await school.seed();const admin={token:await school.bearer('admin','admin'),persona:'admin' as const};const {offering,apple,year,room,command}=await setUpCalendar(school,admin.token);
  const teacher={token:await school.bearer('teacher','teacher'),persona:'teacher' as const};const outsider={token:await school.bearer('teacher-other','teacher'),persona:'teacher' as const};const guardian={token:await school.bearer('guardian-ar','guardian'),persona:'guardian' as const};
  const write=(body?:unknown)=>({...teacher,method:'POST' as const,key:randomUUID(),body});
  const history=async(query='')=>{const response=await fixtureApi(school,`/attendance/lesson-history${query}`,teacher);return {page:teacherLessonAttendanceHistory.parse(response.payload.data),cursor:response.payload.meta?.nextCursor as string|undefined};};
  const inactive=await history();assert.equal(inactive.page.active,false);assert.equal(inactive.page.legacyAvailable,false);assert.deepEqual(inactive.page.lessons,[]);
  // Deliberately create a true old class-day record before enabling the exact
  // workflow on the same local fixture date: archive stays visible, not mapped.
  const legacyPath=`/attendance/classes/${apple.id}/days/${clock.day}`;const old=attendanceSheetSchema.parse((await fixtureApi(school,`${legacyPath}/open`,write())).payload.data);
  await fixtureApi(school,`/attendance/sheets/${old.id}/mark-present`,write({rows:old.rows.map(r=>({rowId:r.id,revision:r.revision}))}));const marked=attendanceSheetSchema.parse((await fixtureApi(school,legacyPath,teacher)).payload.data);
  await fixtureApi(school,`/attendance/sheets/${old.id}/approve`,write({approvalRevision:marked.approvalRevision,expectedRows:marked.rows.map(r=>({rowId:r.id,revision:r.revision}))}));
  await school.enableLessonAttendance(clock.day);const gated=await history();assert.equal(gated.page.active,true);assert.equal(gated.page.legacyAvailable,true);assert.deepEqual(gated.page.lessons,[]);
  const archive=(await fixtureApi(school,'/attendance/history',teacher)).payload.data;assert.equal(archive.length,2);const oldDetail=(await fixtureApi(school,`/attendance/rows/${old.rows[0].id}/history`,teacher)).payload.data;assert.equal(oldDetail.canCorrect,false);assert.equal(oldDetail.canCancel,false);
  const scope={assignmentId:offering.id,roomId:room.id,weekday:clock.weekday,from:clock.day,untilExclusive:clock.holiday};
  const preview=(await fixtureApi(school,'/school/timetable/preview',{...admin,method:'POST',body:{yearId:year.id,slots:[{...scope,start:540,end:600},{...scope,start:610,end:670},{...scope,start:680,end:740}]}})).payload.data;assert.equal(preview.canSave,true);
  const saved=await command('/school/timetable','teacher-history-three',{yearId:year.id,yearRevision:preview.yearRevision,slots:preview.entries.map((entry:{slot:unknown})=>entry.slot)});const [first,second,third]=saved.ids as string[];
  const path=(slot:string)=>`/attendance/lessons/${slot}/days/${clock.day}`;
  const approve=async(slot:string)=>{const opened=lessonAttendanceSheet.parse((await fixtureApi(school,`${path(slot)}/open`,write())).payload.data);assert.ok(opened.lesson.sheetId);await fixtureApi(school,`/attendance/lesson-sheets/${opened.lesson.sheetId}/mark-present`,write({rows:opened.rows.map(r=>({rowId:r.id,revision:r.revision}))}));const marked=lessonAttendanceSheet.parse((await fixtureApi(school,path(slot),teacher)).payload.data);return lessonAttendanceSheet.parse((await fixtureApi(school,`/attendance/lesson-sheets/${opened.lesson.sheetId}/approve`,write({approvalRevision:marked.approvalRevision,expectedRows:marked.rows.map(r=>({rowId:r.id,revision:r.revision}))}))).payload.data);};
  const a=await approve(first),b=await approve(second);await fixtureApi(school,`${path(third)}/open`,write());
  const page1=await history('?limit=1');assert.equal(page1.page.lessons[0]?.sheetId,b.lesson.sheetId);assert.ok(page1.cursor);const page2=await history(`?limit=1&cursor=${encodeURIComponent(page1.cursor)}`);assert.equal(page2.page.lessons[0]?.sheetId,a.lesson.sheetId);assert.equal(page2.cursor,undefined);assert.ok(page2.page.lessons[0]?.counts.present===2);
  const all=await history();assert.deepEqual(all.page.lessons.map(r=>r.slotId),[second,first]);assert.ok(all.page.lessons.every(r=>r.state==='approved'&&!r.canMark&&!r.canApprove));await fixtureApi(school,`/attendance/lesson-history?from=${clock.day}&cursor=${encodeURIComponent(page1.cursor)}`,{...teacher,status:422});
  const foreign=teacherLessonAttendanceHistory.parse((await fixtureApi(school,'/attendance/lesson-history',outsider)).payload.data);assert.deepEqual(foreign.lessons,[]);await fixtureApi(school,'/attendance/lesson-history',{...guardian,status:403});await fixtureApi(school,'/attendance/lesson-history',{...admin,status:403});
  assert.equal(lessonAttendanceSheet.parse((await fixtureApi(school,path(first),teacher)).payload.data).lesson.sheetId,a.lesson.sheetId);
 }finally{await school.close();}
});
