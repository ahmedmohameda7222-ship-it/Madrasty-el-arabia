import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {fixtureApi} from "../support/api";
import type {FixtureSchool} from "./school";

// Real class-scoped publication and broadcast; no mocked feed or private author data.
export async function u12HomeUpdateSources(school:FixtureSchool,admin:string,classId:string,longBody=false){
 const suffix=randomUUID().slice(0,8),auth={token:admin,persona:"admin" as const};
 const announcement={ar:{title:`إعلان تجريبي ${suffix}`,body:"اختبار معزول"},de:{title:`QA Mitteilung ${suffix}`,body:"Isolierter Test"}};
 const news={ar:{title:`خبر تجريبي ${suffix}`,body:"اختبار معزول"},de:{title:`QA Schulnachricht ${suffix}`,body:"Isolierter Test"}};
 if(longBody){
  const body={ar:"هذه رسالة تجريبية طويلة لإثبات ظهور كل النص. نرجو قراءة الفقرة الأولى كاملة ثم متابعة الفقرة الثانية.\nهذا السطر الأخير يجب أن يبقى ظاهرًا دون اختصار أو نقاط حذف.",de:"Dies ist eine ausführliche Testmitteilung, damit Eltern den vollständigen Inhalt ohne abgeschnittene Zeilen lesen können. Bitte beachten Sie auch den zweiten Absatz.\nDieser abschließende Satz muss vollständig sichtbar bleiben."};
  announcement.ar.body=body.ar;announcement.de.body=body.de;news.ar.body=body.ar;news.de.body=body.de;
 }
 const preview=(await fixtureApi(school,"/broadcasts/preview",{...auth,method:"POST",body:{audience:{kind:"class_guardians",classId},copy:announcement},status:201})).payload.data;
 const broadcast=(await fixtureApi(school,"/broadcasts",{...auth,method:"POST",key:randomUUID(),body:{previewId:preview.previewId},status:201})).payload.data;
 const draft=(await fixtureApi(school,"/news",{...auth,method:"POST",key:randomUUID(),body:{audience:{kind:"class",classId},sourceLocale:"de",copy:news},status:201})).payload.data;
 const published=(await fixtureApi(school,`/news/${draft.id}`,{...auth,method:"PATCH",key:randomUUID(),body:{action:"publish",revision:draft.revision},status:200})).payload.data;
 assert.equal(published.state,"published");
 const reader=await school.bearer("guardian-ar","guardian"),outsider=await school.bearer("guardian-other","guardian");
 for(const locale of ["ar","de"] as const){
  const read=async(token:string)=>(await fixtureApi(school,`/comms/feed?limit=2&locale=${locale}&filter=all`,{token,persona:"guardian"})).payload.data as {id:string;kind:string;title:string}[];
  const rows=await read(reader);
  assert.ok(rows.some(row=>row.id===broadcast.publicationId&&row.kind==="announcement"&&row.title===announcement[locale].title));
  assert.ok(rows.some(row=>row.id===published.id&&row.kind==="news"&&row.title===news[locale].title));
  assert.ok(!(await read(outsider)).some(row=>[broadcast.publicationId,published.id].includes(row.id)));
 }
 return {announcement:{id:broadcast.publicationId,copy:announcement},news:{id:published.id,copy:news},reader,outsider};
}
