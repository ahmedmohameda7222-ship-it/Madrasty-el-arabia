import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {attendanceSheetSchema} from "../../packages/contracts/src/attendance/sheets";
import {curriculumLesson,lessonPublished,lessonReceipt} from "../../packages/contracts/src/academics/curriculum";
import {teachingEntry,activityEntry,activityRosterRow} from "../../packages/contracts/src/academics/teaching-activity";
import {homeworkEntry} from "../../packages/contracts/src/academics/homework";
import {setUpCalendar} from "./calendar";
import {schoolClock as clock} from "./clock";
import {fixtureApi} from "../support/api";
import type {FixtureSchool} from "./school";

/** Independent signed W11 saved parts and the actual family/private projection. */
export async function w11LessonSummary(school:FixtureSchool,calendar:Awaited<ReturnType<typeof setUpCalendar>>){
  const {offering,apple,ids}=calendar;const id=offering.offeringId;
  const teacher={token:await school.bearer("teacher","teacher"),persona:"teacher" as const};
  const family={token:await school.bearer("guardian-ar","guardian"),persona:"guardian" as const};
  const stranger={token:await school.bearer("guardian-other","guardian"),persona:"guardian" as const};
  const send=async(path:string,body:unknown,method:"POST"|"PUT"="POST",status:number|number[]=[200,201])=>(await fixtureApi(school,path,{...teacher,method,status,key:randomUUID(),body})).payload.data;
  const lessonTitle="QA W11 bestätigter Unterricht",lessonBody="QA W11 veröffentlichte Erklärung",privateNote="QA W11 vertrauliche Lehrkraftnotiz",homeworkTitle="QA W11 Hausaufgabe",instructions="QA W11 öffentlich sichtbare Aufgabe",activityTitle="QA W11 Aktivität";
  const lesson=lessonReceipt.parse(await send("/academics/lessons",{offeringId:id,unitId:null,sortOrder:10,plannedDate:clock.day,sourceLanguage:"de",titleDe:lessonTitle,bodyDe:lessonBody,titleAr:"",bodyAr:""},"POST",201));
  const lessonPath=`/academics/lessons/${lesson.id}`;
  await fixtureApi(school,`${lessonPath}?childId=${ids.ahmed}`,{...family,status:404});
  const published=lessonPublished.parse(await send(`${lessonPath}/publish`,{revision:lesson.revision}));
  const choices=(await fixtureApi(school,`/academics/teaching-log/assignments?offeringId=${id}&date=${clock.day}`,teacher)).payload.data as {id:string}[];
  assert.ok(choices.length>0);
  const log=lessonReceipt.parse(await send("/academics/teaching-log",{offeringId:id,assignmentId:choices[0].id,lessonId:lesson.id,lessonVersionId:published.publicationId,actualDate:clock.day,deliveredNotes:privateNote},"POST",201));
  const logRead=teachingEntry.parse((await fixtureApi(school,`/academics/teaching-log/${log.id}`,teacher)).payload.data);
  assert.equal(logRead.deliveredNotes,privateNote);assert.equal(logRead.planTitleDe,lessonTitle);assert.equal(logRead.lessonVersionId,published.publicationId);
  await fixtureApi(school,`/academics/teaching-log/${log.id}`,{...family,status:403});
  const publicLesson=curriculumLesson.parse((await fixtureApi(school,`${lessonPath}?childId=${ids.ahmed}`,family)).payload.data);
  assert.equal(publicLesson.titleDe,lessonTitle);assert.equal(publicLesson.bodyDe,lessonBody);assert.equal(publicLesson.latestDeliveryDate,clock.day);assert.ok(!JSON.stringify(publicLesson).includes(privateNote));
  await fixtureApi(school,`${lessonPath}?childId=${ids.other}`,{...stranger,status:404});
  const work=homeworkEntry.parse(await send("/academics/homework",{offeringId:id,title:homeworkTitle,instructions,lessonId:lesson.id,issuedOn:clock.day,dueOn:clock.homeworkDue},"POST",201));
  const publicWork=homeworkEntry.parse((await fixtureApi(school,`/academics/homework/${work.id}?childId=${ids.ahmed}`,family)).payload.data);
  assert.equal(publicWork.title,homeworkTitle);assert.equal(publicWork.instructions,instructions);assert.equal(publicWork.dueOn,clock.homeworkDue);
  await fixtureApi(school,`/academics/homework/${work.id}?childId=${ids.other}`,{...stranger,status:404});
  const activity=activityEntry.parse(await send("/academics/activities",{offeringId:id,title:activityTitle,date:clock.day,maxScore:10},"POST",201));
  const activityPath=`/academics/activities/${activity.id}`;
  await fixtureApi(school,`${activityPath}?childId=${ids.ahmed}`,{...family,status:404});
  const roster=activityRosterRow.array().parse((await fixtureApi(school,`${activityPath}/marks?limit=30`,teacher)).payload.data);
  const pupil=roster.find(r=>r.studentId===ids.ahmed);assert.ok(pupil);
  await send(`${activityPath}/marks/${ids.ahmed}`,{revision:pupil.revision,score:0},"PUT",200);
  const publicActivity=activityEntry.parse((await fixtureApi(school,`${activityPath}?childId=${ids.ahmed}`,family)).payload.data);
  assert.equal(publicActivity.score,0);assert.equal(publicActivity.maxScore,10);
  await fixtureApi(school,`${activityPath}?childId=${ids.omar}`,{...family,status:404});
  await fixtureApi(school,`${activityPath}?childId=${ids.other}`,{...stranger,status:404});
  const daily=`/attendance/classes/${apple.id}/days/${clock.day}`;
  const opened=attendanceSheetSchema.parse(await send(daily+"/open",{}));
  await send(`/attendance/sheets/${opened.id}/mark-present`,{rows:opened.rows.map(r=>({rowId:r.id,revision:r.revision}))});
  const ready=attendanceSheetSchema.parse((await fixtureApi(school,daily,teacher)).payload.data);
  await send(`/attendance/sheets/${opened.id}/approve`,{approvalRevision:ready.approvalRevision,expectedRows:ready.rows.map(r=>({rowId:r.id,revision:r.revision}))});
  const approved=attendanceSheetSchema.parse((await fixtureApi(school,daily,teacher)).payload.data);
  assert.equal(approved.state,"approved");assert.equal(approved.counts.present,2);assert.equal(approved.counts.unmarked,0);
  return {teacher,family,stranger,approved,logRead,work,activity,publicLesson,publicWork,publicActivity,
    acceptance:{day:clock.day,emptyDay:clock.holiday,offeringId:id,classId:apple.id,className:apple.nameDe,lessonId:lesson.id,publicationId:published.publicationId,logId:log.id,workId:work.id,activityId:activity.id,childId:ids.ahmed,otherChildId:ids.omar,strangerChildId:ids.other,lessonTitle,lessonBody,privateNote,homeworkTitle,instructions,activityTitle,dueOn:clock.homeworkDue}};
}
