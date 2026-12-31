import assert from "node:assert/strict";
import {directoryEntrySchema} from "../../packages/contracts/src/account";
import {broadcastPreview,broadcastSent} from "../../packages/contracts/src/comms/broadcasts";
import {threadSummary} from "../../packages/contracts/src/comms/threads";
import {fixtureApi} from "../support/api";
import type {setUpCalendar} from "./calendar";
import type {FixtureSchool} from "./school";

export async function w21w22ContactAudience(school:FixtureSchool,calendar:Awaited<ReturnType<typeof setUpCalendar>>,requireEmpty=true){
  const {apple,berry}=calendar;
  const admin={token:await school.bearer("admin","admin"),persona:"admin" as const};
  const family={token:await school.bearer("guardian-de","guardian"),persona:"guardian" as const};
  const otherFamily={token:await school.bearer("guardian-ar","guardian"),persona:"guardian" as const};
  const stranger={token:await school.bearer("guardian-other","guardian"),persona:"guardian" as const};
  const teacher={token:await school.bearer("teacher","teacher"),persona:"teacher" as const};
  const mine=directoryEntrySchema.array().parse((await fixtureApi(school,"/directory?view=mine&limit=100",family)).payload.data);
  const outside=directoryEntrySchema.array().parse((await fixtureApi(school,"/directory?view=mine&limit=100",stranger)).payload.data);
  const target=mine.find(c=>c.role==="teacher"&&c.contexts.some(context=>context.id===apple.id));
  const denied=outside.find(c=>c.role==="teacher"&&c.contexts.some(context=>context.id===berry.id)&&!mine.some(m=>m.id===c.id));
  assert.ok(target?.displayName&&denied?.displayName);assert.ok(target.contexts.every(c=>c.id===apple.id));
  await fixtureApi(school,`/directory/${denied.id}`,{...family,status:404});
  await fixtureApi(school,`/directory/${target.id}`,{...stranger,status:404});
  const inbox=async()=>threadSummary.array().parse((await fixtureApi(school,"/threads?limit=100&archived=false",family)).payload.data);
  if(requireEmpty)assert.deepEqual(await inbox(),[]);
  const title="QA W22 Klasse A",body="QA W22 nur diese Klasse",message="QA W21 erste private Nachricht";
  const audience={kind:"class_guardians" as const,classId:apple.id};
  const copy={de:{title,body},ar:{title,body}};
  // Preview is the authoritative signed audience count; no publication is sent.
  const review=broadcastPreview.parse((await fixtureApi(school,"/broadcasts/preview",{...admin,method:"POST",body:{audience,copy},status:201})).payload.data);
  const count=review.counts.ar+review.counts.de;assert.ok(count>=2);
  const sent=()=>fixtureApi(school,"/broadcasts?limit=100",admin).then(r=>broadcastSent.array().parse(r.payload.data));
  assert.ok(!(await sent()).some(row=>row.copy.de.title===title));
  return {admin,family,otherFamily,stranger,teacher,inbox,sent,acceptance:{target,denied,appleId:apple.id,appleCode:apple.code,appleName:apple.nameDe,berryId:berry.id,berryName:berry.nameDe,title,body,message,count,counts:review.counts}};
}
