import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { broadcastEntry, broadcastPreview, broadcastReceipt } from "../../packages/contracts/src/comms/broadcasts";
import { setUpCalendar } from "../fixtures/calendar";
import { schoolFixtures } from "../fixtures/school";
import { fixtureApi } from "../support/api";

test("a class announcement uses Arabic and German copy and stays inside the targeted class", async () => {
  const school = schoolFixtures();
  try {
    const admin = await school.bearer("admin", "admin");
    const { apple } = await setUpCalendar(school, admin);
    const [arabic, german, outsider] = await Promise.all([
      school.bearer("guardian-ar", "guardian"), school.bearer("guardian-de", "guardian"), school.bearer("guardian-other", "guardian"),
    ]);
    const opened = await fixtureApi(school, "/threads", {
      token: arabic, persona: "guardian", method: "POST", key: randomUUID(),
      body: { target: { kind: "office", id: "student_affairs" } }, status: [200, 201],
    });
    const arabicThread = opened.payload.data.threadId;
    const recent=[];
    for(let i=0;i<5;i++)recent.push((await fixtureApi(school, `/threads/${arabicThread}/messages`, {
      token:arabic,persona:"guardian",method:"POST",key:randomUUID(),status:201,body:{clientMessageId:randomUUID(),body:`Synthetic timeline ${i} ${randomUUID()}`},
    })).payload.data);
    // Real archive API and inbox filters: a newly delivered publication must
    // restore the recipient's archived conversation without marking it read.
    const detailPath=`/threads/${arabicThread}`;
    const archive=async(value:boolean)=>(await fixtureApi(school,detailPath+"/state",{
      token:arabic,persona:"guardian",method:"PATCH",body:{archived:value},
    })).payload.data;
    const inInbox=async(archived:boolean)=>(await fixtureApi(school,"/threads?limit=100&archived="+archived,{
      token:arabic,persona:"guardian",
    })).payload.data.some((row:{id:string})=>row.id===arabicThread);
    const archivedBefore=await archive(true);
    assert.equal(archivedBefore.archived,true);
    assert.equal(await inInbox(true),true);
    assert.equal(await inInbox(false),false);
    const copy = {
      ar: { title: "إعلان الفصل", body: "محتوى تجريبي للفصل" },
      de: { title: "Mitteilung für Klasse A", body: "Synthetische Nachricht für diese Klasse" },
    };
    const publish = { method: "POST", token: admin, persona: "admin", status: 201 } as const;
    const preview = broadcastPreview.parse((await fixtureApi(school, "/broadcasts/preview", {
      ...publish, body: { audience: { kind: "class_guardians", classId: apple.id }, copy },
    })).payload.data);
    assert.equal(preview.counts.ar, 1);
    assert.ok(preview.counts.de >= 1);
    const operation = { ...publish, key: randomUUID(), body: { previewId: preview.previewId } };
    const receipt = broadcastReceipt.parse((await fixtureApi(school, "/broadcasts", operation)).payload.data);
    assert.equal(receipt.recipientCount, preview.counts.ar + preview.counts.de);
    assert.deepEqual((await fixtureApi(school, "/broadcasts", operation)).payload.data, receipt);
    const path = `/broadcasts/inbox/${receipt.publicationId}`;
    const first = broadcastEntry.parse((await fixtureApi(school, `${path}?locale=ar`, { token: arabic })).payload.data);
    const second = broadcastEntry.parse((await fixtureApi(school, `${path}?locale=de`, { token: german })).payload.data);
    assert.equal(first.title, copy.ar.title);
    assert.equal(second.title, copy.de.title);
    await fixtureApi(school, path, { token: outsider, status: 404 });
    for(const [token,locale,expected] of [[arabic,"ar",copy.ar.title],[german,"de",copy.de.title],[admin,"de",copy.de.title]] as const){
      const feed=(await fixtureApi(school,`/comms/feed?locale=${locale}&filter=announcement`,{token})).payload.data;
      assert.ok(feed.some((item:{id:string;title:string})=>item.id===receipt.publicationId&&item.title===expected));
    }
    const outsideFeed=(await fixtureApi(school,"/comms/feed?locale=de",{token:outsider})).payload.data;
    assert.ok(!outsideFeed.some((item:{id:string})=>item.id===receipt.publicationId));
    // Project into the disposable local inbox, never a live provider.
    const secret=process.env.SCHOOL_WORKER_SECRET;
    assert.ok(secret);
    const count=async(token:string)=>(await fixtureApi(school,"/notifications/count",{token})).payload.data.unread as number;
    const hasBroadcast=async(token:string)=>{
      const items=(await fixtureApi(school,"/notifications?limit=100&unread=true",{token})).payload.data;
      for(const item of items.filter((item:{template:string})=>item.template==="broadcast")){
        const detail=(await fixtureApi(school,`/notifications/${item.id}`,{token})).payload.data;
        if(detail.targets?.some((target:{kind:string;id:string})=>target.kind==="broadcast"&&target.id===receipt.publicationId))return true;
      }
      return false;
    };
    for(let i=0;i<24;i++){
      if(await hasBroadcast(arabic)&&await hasBroadcast(german))break;
      await fixtureApi(school,"/internal/dispatch",{method:"POST",token:secret});
    }
    assert.ok(await hasBroadcast(arabic),"Arabic recipient must receive a notice");
    assert.ok(await hasBroadcast(german),"German recipient must receive a notice");
    const delivered=(await fixtureApi(school,detailPath,{token:arabic,persona:"guardian"})).payload.data;
    assert.equal(delivered.archived,false,"A new private broadcast must restore the recipient's archived thread");
    assert.equal(delivered.readThroughSeq,archivedBefore.readThroughSeq);
    assert.ok(delivered.unread>0);
    assert.equal(await inInbox(false),true);
    assert.equal(await inInbox(true),false);
    const getThread = async (token: string) => {
      const result = await fixtureApi(school, path, { token, persona: "guardian" });
      assert.ok(result.payload.data.threadId);
      return result.payload.data.threadId as string;
    };
    assert.equal(await getThread(arabic), arabicThread);
    const germanThread = await getThread(german);
    assert.notEqual(germanThread, arabicThread);
    const messages = async (thread: string, token: string) => (await fixtureApi(school, `/threads/${thread}/messages?limit=100`, { token, persona: "guardian" })).payload.data;
    const recipients = [[arabic, arabicThread], [german, germanThread]] as const;
    for (const [token, thread] of recipients) {
      const rows = await messages(thread, token);
      assert.equal(rows.filter((item: { broadcastId?: string }) => item.broadcastId === receipt.publicationId).length, 1);
    }
    await fixtureApi(school, `/threads/${arabicThread}/messages`, { token: german, persona: "guardian", status: 404 });
    const reply = "Private reply " + randomUUID();
    const recentReply=(await fixtureApi(school, `/threads/${arabicThread}/messages`, {
      token: arabic, persona: "guardian", method: "POST", key: randomUUID(),
      body: { clientMessageId: randomUUID(), body: reply }, status: 201,
    })).payload.data;
    assert.ok(!(await messages(germanThread, german)).some((message: { body?: string }) => message.body === reply));
    const before=await count(arabic),otherBefore=await count(german);
    const marked=(await fixtureApi(school,"/notifications/read-all",{method:"POST",token:arabic,persona:"guardian"})).payload.data;
    assert.equal(marked.marked,before);
    assert.equal(await count(arabic),0);
    assert.equal(await count(german),otherBefore,"read all must not change another account");
    assert.equal((await fixtureApi(school,"/notifications/read-all",{method:"POST",token:arabic,persona:"guardian"})).payload.data.marked,0);
    // Real scoped messages with the same sequence/timestamp shape produced by
    // backfill. Verify chronological pages independently of live cursors.
    const actor=(await fixtureApi(school,"/auth/session",{token:arabic})).payload.data.accountId;
    const reader=(await fixtureApi(school,detailPath,{token:arabic})).payload.data;
    const historicalId=await school.historicalBroadcastFixture(receipt.publicationId,actor);
    const page=async(query:string)=>(await fixtureApi(school,detailPath+"/messages?"+query,{token:arabic})).payload;
    const latest=await page("limit=3&timeline=true");
    const expected=[recentReply.id,recent[4].id,recent[3].id];
    assert.deepEqual(latest.data.map((m:{id:string})=>m.id),expected);
    assert.deepEqual((await page("limit=3")).data.map((m:{id:string})=>m.id),expected);
    const seen=new Set<string>();let cursor:string|undefined;let previousTime:string|undefined;
    do{
      const p=await page("limit=3&timeline=true"+(cursor?"&before="+cursor:""));
      for(const m of p.data){
        assert.ok(!seen.has(m.id),"timeline pages must not duplicate records");seen.add(m.id);
        if(previousTime)assert.ok(m.createdAt<=previousTime,"timeline pages must descend chronologically");previousTime=m.createdAt;
      }
      cursor=p.meta?.nextCursor;
    }while(cursor);
    assert.ok(seen.has(historicalId));
    for(const m of recent)assert.ok(seen.has(m.id));
    const old=(await page("limit=100&timeline=true")).data.find((m:{id:string})=>m.id===historicalId);
    assert.ok(old.broadcastHistorical);
    assert.equal((await page("limit=3&timeline=true&at="+old.sequence)).data[0].id,historicalId);
    assert.equal((await page("limit=3&before="+String(BigInt(old.sequence)+1n))).data[0].id,historicalId);
    assert.deepEqual((await page("limit=100&after="+recent[4].sequence)).data.map((m:{id:string})=>m.id),[recentReply.id]);
    const preserved=(await fixtureApi(school,detailPath,{token:arabic})).payload.data;
    assert.equal(preserved.readThroughSeq,reader.readThroughSeq);
    assert.ok(preserved.unread<=reader.unread);
    await fixtureApi(school,detailPath+"/messages?timeline=true&at="+old.sequence,{token:german,status:404});

    // Exercise the real historical projector on a second disposable
    // publication, independently of the synthetic timeline timestamp test.
    await archive(true);
    const historicalBefore=(await fixtureApi(school,detailPath,{token:arabic})).payload.data;
    const historicalPreview=broadcastPreview.parse((await fixtureApi(school,"/broadcasts/preview",{
      ...publish,body:{audience:{kind:"class_guardians",classId:apple.id},copy},
    })).payload.data);
    const historicalReceipt=broadcastReceipt.parse((await fixtureApi(school,"/broadcasts",{
      ...publish,key:randomUUID(),body:{previewId:historicalPreview.previewId},
    })).payload.data);
    const projected=await school.projectHistoricalBroadcastFixture(historicalReceipt.publicationId,actor);
    assert.ok(projected);
    assert.equal(await school.projectHistoricalBroadcastFixture(historicalReceipt.publicationId,actor),projected);
    const historicalAfter=(await fixtureApi(school,detailPath,{token:arabic})).payload.data;
    assert.equal(historicalAfter.archived,true,"Historical projection must preserve the recipient's archive");
    assert.equal(historicalAfter.readThroughSeq,historicalBefore.readThroughSeq);
    assert.equal(historicalAfter.unread,historicalBefore.unread);
    assert.equal(await inInbox(true),true);
    assert.equal(await inInbox(false),false);
    const projectedRows=(await page("limit=100&timeline=true")).data.filter((m:{id:string})=>m.id===projected);
    assert.equal(projectedRows.length,1);
    assert.equal(projectedRows[0].broadcastHistorical,true);
    await archive(false);
  } finally {
    await school.close();
  }
});
