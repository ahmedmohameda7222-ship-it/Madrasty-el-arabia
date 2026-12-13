import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {noticeCount,noticeRecord} from "../../packages/contracts/src/comms/notifications";
import {schoolPublishingReceipt} from "../../packages/contracts/src/comms/schoolPublishing";
import type {FixtureSchool} from "./school";
import {setUpCalendar} from "./calendar";
import {fixtureApi} from "../support/api";

export async function headerNoticeCountFixture(school:FixtureSchool,viewerFixture:"guardian-de"|"guardian-ar"="guardian-de"){
  const origin=new URL(school.origin);
  assert.equal(origin.hostname,"127.0.0.1");
  assert.ok(["http:","https:"].includes(origin.protocol));
  for(const key of ["RESEND_API_KEY","BREVO_API_KEY","FCM_SERVICE_ACCOUNT_B64","WEB_PUSH_PRIVATE_KEY"]){
    assert.ok(!process.env[key],"External delivery credentials must not be present in isolated header notice QA");
  }
  const worker=process.env.SCHOOL_WORKER_SECRET;
  assert.ok(worker,"Only the existing isolated worker fixture is supported");
  await school.seed();
  const writer={token:await school.bearer("admin","admin"),persona:"admin" as const};
  const viewer={token:await school.bearer(viewerFixture,"guardian"),persona:"guardian" as const};
  const outsider={token:await school.bearer("guardian-other","guardian"),persona:"guardian" as const};
  const {apple}=await setUpCalendar(school,writer.token);
  const unread=async()=>noticeCount.parse((await fixtureApi(school,"/notifications/count",viewer)).payload.data).unread;
  const out=async()=>noticeCount.parse((await fixtureApi(school,"/notifications/count",outsider)).payload.data).unread;
  const separatedChat=async()=>(await fixtureApi(school,"/threads/count",viewer)).payload.data.unread as number;
  assert.equal(await unread(),0);
  assert.equal(await separatedChat(),0);
  assert.equal(await out(),0);
  let emitted=0,dispatchCycles=0;
  const issued=new Set<string>();
  const advance=async(target:0|1|99|100)=>{
    assert.ok(target>=emitted,"This fixture only adds genuine distinct class notices");
    for(;emitted<target;emitted++){
      // One authorized create and one unambiguous publish at a time; no bulk,
      // direct DB, coalesced human-message events, concurrency or blind retries.
      const idempotencyKey=randomUUID(),n=emitted+1;
      const title="QA Header News "+n;
      const saved=schoolPublishingReceipt.parse((await fixtureApi(school,"/news",{
        ...writer,key:idempotencyKey,method:"POST",status:[200,201],body:{
          audience:{kind:"class",classId:apple.id},sourceLocale:"de",
          copy:{de:{title,body:"Synthetische isolierte Nachricht."},ar:{title,body:"خبر تجريبي معزول."}},
        },
      })).payload.data);
      const result=schoolPublishingReceipt.parse((await fixtureApi(school,"/news/"+saved.id,{
        ...writer,key:randomUUID(),method:"PATCH",body:{action:"publish",revision:saved.revision},
      })).payload.data);
      // A real authorized publish increments this exact existing revision.
      assert.equal(result.id,saved.id);
      assert.equal(result.revision,saved.revision+1);
      assert.ok(!issued.has(saved.id));
      issued.add(saved.id);
    }
    for(let i=0;await unread()<target&&i<24;i++){
      await fixtureApi(school,"/internal/dispatch",{method:"POST",token:worker});
      dispatchCycles++;
    }
    assert.equal(await unread(),target);
    assert.equal(await out(),0);
    assert.equal(await separatedChat(),0,"School News must not create Contact unread messages");
    if(target===100){
      const rows=noticeRecord.array().parse((await fixtureApi(school,"/notifications?limit=100&unread=true",viewer)).payload.data);
      assert.equal(rows.length,100);
      assert.equal(new Set(rows.map(row=>row.id)).size,100);
      assert.ok(rows.every(row=>row.template==="school_publication"&&!row.readAt));
    }
  };
  return {viewer,unread,advance,summary:()=>({emitted,dispatchCycles})};
}
