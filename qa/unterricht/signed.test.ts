import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {unterrichtDay,unterrichtWorkspace,unterrichtReceipt} from '../../packages/contracts/src/academics/unterricht';
import {curriculumLesson} from '../../packages/contracts/src/academics/curriculum';
import {setUpCalendar} from '../fixtures/calendar';
import {schoolClock as clock} from '../fixtures/clock';
import {schoolFixtures} from '../fixtures/school';
import {fixtureApi} from '../support/api';
// Dedicated fresh isolated fixture only; never run concurrently against the same
// fixture database as legacy class-day or other independent calendar suites.
test('signed teacher lesson plan to actual delivery reuses exact occurrence, private notes stay private',async()=>{
 const school=schoolFixtures();
 try{
  await school.seed();const admin={token:await school.bearer('admin','admin'),persona:'admin' as const};
  const {offering,year,room,apple,ids,command}=await setUpCalendar(school,admin.token);
  const teacher={token:await school.bearer('teacher','teacher'),persona:'teacher' as const};const outsider={token:await school.bearer('teacher-other','teacher'),persona:'teacher' as const};const guardian={token:await school.bearer('guardian-ar','guardian'),persona:'guardian' as const};const otherGuardian={token:await school.bearer('guardian-other','guardian'),persona:'guardian' as const};
  const scope={assignmentId:offering.id,roomId:room.id,weekday:clock.weekday,from:clock.day,untilExclusive:clock.holiday};
  const preview=(await fixtureApi(school,'/school/timetable/preview',{...admin,method:'POST',body:{yearId:year.id,slots:[{...scope,start:540,end:600},{...scope,start:610,end:670}]}})).payload.data;assert.equal(preview.canSave,true);
  const saved=await command('/school/timetable','unterricht-exact-two',{yearId:year.id,yearRevision:preview.yearRevision,slots:preview.entries.map((entry:{slot:unknown})=>entry.slot)});const [first,second]=saved.ids as string[];assert.ok(first&&second&&first!==second);
  const path=(slot:string)=>`/academics/unterricht/${slot}`;const workspace=async(slot:string)=>unterrichtWorkspace.parse((await fixtureApi(school,`${path(slot)}?date=${clock.day}`,teacher)).payload.data);
  const day=unterrichtDay.parse((await fixtureApi(school,`/academics/unterricht?date=${clock.day}`,teacher)).payload.data);assert.ok(day.occurrences.some(s=>s.slotId===first&&s.classId===apple.id&&s.offeringId===offering.offeringId&&s.start===540));assert.ok(day.occurrences.some(s=>s.slotId===second&&s.start===610));
  await fixtureApi(school,`${path(first)}?date=${clock.day}`,{...outsider,status:404});await fixtureApi(school,`${path(first)}?date=${clock.day}`,{...guardian,status:403});await fixtureApi(school,'/academics/unterricht',{...admin,status:403});
  const content={date:clock.day,revision:0,mode:'plan',sourceLanguage:'de',titleAr:'',bodyAr:'',titleDe:'Synthetic exact plan',bodyDe:'Public plan text',internalNote:'PRIVATE QA marker'};
  const key=randomUUID();const write=(slot:string,body:unknown,k=randomUUID(),status=200)=>fixtureApi(school,path(slot),{...teacher,method:'POST',key:k,body,status});
  const planned=unterrichtReceipt.parse((await write(first,content,key)).payload.data);assert.equal(planned.state,'planned');assert.equal(planned.teachingLogId,null);assert.deepEqual((await write(first,content,key)).payload.data,planned);await write(first,{...content,titleDe:'different'},key,409);
  const family=async(lesson:string,actor=guardian)=>(await fixtureApi(school,`/academics/lessons/${lesson}?childId=${ids.ahmed}`,actor)).payload.data;
  const p=await family(planned.lessonId);assert.equal(curriculumLesson.parse(p).latestDeliveryDate,null);assert.equal(p.plannedLocation.start,540);assert.ok(!JSON.stringify(p).includes('PRIVATE QA marker'));
  await fixtureApi(school,`/academics/lessons/${planned.lessonId}?childId=${ids.ahmed}`,{...otherGuardian,status:404});
  const w=await workspace(first);assert.equal(w.content?.internalNote,'PRIVATE QA marker');assert.equal(w.occurrence.revision,1);
  const delivered=unterrichtReceipt.parse((await write(first,{...content,revision:1,mode:'deliver'})).payload.data);assert.equal(delivered.lessonId,planned.lessonId);assert.equal(delivered.publicationId,planned.publicationId);assert.ok(delivered.teachingLogId);assert.equal(delivered.revision,2);
  await write(first,{...content,revision:1,mode:'deliver'},randomUUID(),409);
  const secondReceipt=unterrichtReceipt.parse((await write(second,{...content,mode:'deliver',titleDe:'Second lesson'})).payload.data);assert.notEqual(secondReceipt.lessonId,delivered.lessonId);assert.notEqual(secondReceipt.teachingLogId,delivered.teachingLogId);
  assert.equal((await family(delivered.lessonId)).deliveryLocation.start,540);assert.equal((await family(secondReceipt.lessonId)).deliveryLocation.start,610);
  const corrected=unterrichtReceipt.parse((await write(first,{...content,revision:2,mode:'deliver',titleDe:'Actual corrected'})).payload.data);assert.equal(corrected.lessonId,delivered.lessonId);assert.equal(corrected.teachingLogId,delivered.teachingLogId);assert.notEqual(corrected.publicationId,delivered.publicationId);assert.equal(corrected.revision,3);assert.equal((await family(corrected.lessonId)).titleDe,'Actual corrected');
  await fixtureApi(school,'/academics/teaching-log',{...teacher,method:'POST',key:randomUUID(),body:{offeringId:offering.offeringId,assignmentId:offering.id,actualDate:clock.day,lessonId:null,lessonVersionId:planned.publicationId,deliveredNotes:'Duplicate'},status:409});
  assert.equal((await workspace(second)).content?.titleDe,'Second lesson');
 }finally{await school.close();}
});
