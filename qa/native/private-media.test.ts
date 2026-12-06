import assert from "node:assert/strict";
import {randomUUID,createHash} from "node:crypto";
import {mkdirSync,writeFileSync} from "node:fs";
import {test} from "node:test";
import {chatMessage} from "../../packages/contracts/src/comms/messages";
import {mediaUploadGrant,mediaUploadState} from "../../packages/contracts/src/comms/chatMedia";
import {schoolFixtures} from "../fixtures/school";
import {fixtureApi} from "../support/api";

// Executed only by the existing isolated native runner, after real seeding.
// No production origin, service-role Storage writes, trust bypass, or fake media
// responses: participants use the application's signed upload/finalize API.
const webOrigin="https://127.0.0.1:4301",storageOrigin="https://127.0.0.1:55425";
const photo=Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBAUEBAYFBQUGBgYHCQ4JCQgICRINDQoOFRIWFhUSFBQXGiEcFxgfGRQUHScdHyIjJSUlFhwpLCgkKyEkJST/2wBDAQYGBgkICREJCREkGBQYJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCT/wAARCAAMABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABgf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCWAP0/f//Z","base64");

function voice(){
  const raw=Buffer.alloc(44+3200);
  raw.write("RIFF",0);raw.writeUInt32LE(raw.length-8,4);
  raw.write("WAVEfmt ",8);raw.writeUInt32LE(16,16);
  raw.writeUInt16LE(1,20);raw.writeUInt16LE(1,22);
  raw.writeUInt32LE(16000,24);raw.writeUInt32LE(32000,28);
  raw.writeUInt16LE(2,32);raw.writeUInt16LE(16,34);
  raw.write("data",36);raw.writeUInt32LE(raw.length-44,40);
  for(let i=44;i<raw.length;i+=2)raw.writeInt16LE((i%19)*200,i);
  return raw;
}
const digest=(bytes:Buffer)=>createHash("sha256").update(bytes).digest("hex");

test("private photo and voice: actual signed HTTPS upload, finalization, message persistence, ranges and authorization",async()=>{
  assert.equal(process.env.GITHUB_ACTIONS,"true");
  assert.equal(process.env.RUNNER_ENVIRONMENT,"github-hosted");
  assert.equal(process.env.RUNNER_OS,"Linux");
  assert.equal(process.env.LOCALAPPDATA,process.env.RUNNER_TEMP);
  assert.equal(process.env.QA_ORIGIN,"http://127.0.0.1:4300");
  assert.ok(process.env.NODE_EXTRA_CA_CERTS,"isolated trusted CA required");
  assert.notEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED,"0");
  const fixture=schoolFixtures();
  // Fixture credential acquisition stays on its existing restricted local
  // binding. Every tested application/media request uses the trusted HTTPS
  // listener already verified by run-authenticated.mjs.
  const school={...fixture,origin:webOrigin};
  try{
    const guardian=await school.bearer("guardian-ar","guardian");
    const teacher=await school.bearer("teacher","teacher");
    const outsider=await school.bearer("guardian-other","guardian");
    const admin=await school.bearer("admin","admin");
    const contacts=(await fixtureApi(school,"/directory",{token:guardian,persona:"guardian"})).payload.data;
    const target=contacts.find((c:{displayName:string})=>c.displayName==="يوسف عبد الرحمن محمود")?.target;
    assert.ok(target,"seeded assigned teacher must be reachable");
    const opened=await fixtureApi(school,"/threads",{token:guardian,persona:"guardian",method:"POST",key:randomUUID(),body:{target}});
    const root="/threads/"+opened.payload.data.threadId;
    const issue=async(kind:"photo"|"voice",mime:"image/jpeg"|"audio/wav",bytes:Buffer,key=randomUUID())=>{
      const response=await fixtureApi(school,root+"/uploads",{token:guardian,persona:"guardian",method:"POST",key,status:201,
        body:{mediaKind:kind,mime,bytes:bytes.length}});
      const grant=mediaUploadGrant.parse(response.payload.data);
      const url=new URL(grant.url);
      const bucket=kind==="photo"?"madrasty-chat-photo-staging":"madrasty-chat-voice-staging";
      const file=grant.uploadId+(kind==="photo"?".jpeg":".wav");
      // Check origin/path without echoing the capability token into CI logs.
      assert.ok(url.origin===storageOrigin&&!url.username&&!url.password&&!url.hash&&
        url.pathname==="/storage/v1/object/upload/sign/"+bucket+"/"+file&&Boolean(url.searchParams.get("token")),
        "signed upload must stay in the designated private fixture bucket");
      return grant;
    };
    const transfer=async(grant:ReturnType<typeof mediaUploadGrant.parse>,mime:string,bytes:Buffer)=>{
      const response=await fetch(grant.url,{method:"PUT",headers:{"content-type":mime},body:new Uint8Array(bytes),
        redirect:"error",signal:AbortSignal.timeout(20000)}).catch(()=>{throw Error("Isolated signed HTTPS upload failed");});
      assert.ok(response.ok,"private Storage PUT returned "+response.status);
      await response.body?.cancel();
    };
    const finalize=async(id:string,token=guardian,persona:"guardian"|"teacher"="guardian",status=200)=>{
      const response=await fixtureApi(school,root+"/uploads/"+id,{token,persona,method:"POST",key:id,status,body:{action:"finalize"}});
      return status===200?mediaUploadState.parse(response.payload.data):undefined;
    };
    const privateRead=async(id:string,token:string,persona:"guardian"|"teacher"|"admin",method="GET",range?:string)=>{
      const headers=new Headers({authorization:"Bearer "+token,"x-school-persona":persona});
      if(range)headers.set("range",range);
      return fetch(webOrigin+"/api/v1"+root+"/media/"+id,{method,headers,redirect:"error",signal:AbortSignal.timeout(20000)});
    };
    const results=[];
    for(const entry of [{kind:"photo",mime:"image/jpeg",bytes:photo},{kind:"voice",mime:"audio/wav",bytes:voice()}] as const){
      const key=randomUUID();
      const grant=await issue(entry.kind,entry.mime,entry.bytes,key);
      const duplicate=await issue(entry.kind,entry.mime,entry.bytes,key);
      assert.equal(duplicate.uploadId,grant.uploadId,"grant replay must retain the immutable upload identity");
      assert.deepEqual(await finalize(grant.uploadId),{state:"staged"},"finalize before PUT must not create media");
      await finalize(grant.uploadId,teacher,"teacher",403);
      await transfer(grant,entry.mime,entry.bytes);
      const ready=await finalize(grant.uploadId);
      assert.deepEqual(ready,{state:"ready",mediaId:grant.uploadId});
      assert.deepEqual(await finalize(grant.uploadId),ready,"finalization replay must not duplicate storage metadata");
      await fixtureApi(school,root+"/media/"+grant.uploadId,{token:guardian,persona:"guardian",status:404});
      const clientMessageId=randomUUID(),body="QA private "+entry.kind+" "+clientMessageId;
      const send={token:guardian,persona:"guardian",method:"POST",key:clientMessageId,status:201,body:{clientMessageId,body,attachmentIds:[grant.uploadId]}} as const;
      const first=chatMessage.parse((await fixtureApi(school,root+"/messages",send)).payload.data);
      const replay=chatMessage.parse((await fixtureApi(school,root+"/messages",send)).payload.data);
      assert.equal(replay.id,first.id);
      assert.equal(first.attachments.length,1);
      const media=first.attachments[0];
      assert.equal(media.id,grant.uploadId);assert.equal(media.kind,entry.kind);assert.equal(media.contentType,entry.mime);
      assert.equal(media.durationMs,entry.kind==="voice"?100:null);
      // Client idempotency IDs are intentionally projected only to the sender.
      // Independently read the persisted sender and recipient views, using the
      // shared server message ID for the recipient and checking concealment.
      assert.equal(first.own,true);assert.equal(first.clientMessageId,clientMessageId);
      const senderRows=chatMessage.array().parse((await fixtureApi(school,root+"/messages?mediaOnly=true&limit=100",{token:guardian,persona:"guardian"})).payload.data);
      const ownReadback=senderRows.filter(row=>row.clientMessageId===clientMessageId);
      assert.equal(ownReadback.length,1);assert.equal(ownReadback[0].id,first.id);
      assert.equal(ownReadback[0].body,body);assert.deepEqual(ownReadback[0].attachments,first.attachments);
      const rows=chatMessage.array().parse((await fixtureApi(school,root+"/messages?mediaOnly=true&limit=100",{token:teacher,persona:"teacher"})).payload.data);
      const readback=rows.filter(row=>row.id===first.id);
      assert.equal(readback.length,1);assert.equal(readback[0].own,false);assert.equal(readback[0].clientMessageId,null);
      assert.equal(readback[0].body,body);assert.deepEqual(readback[0].attachments,first.attachments);
      const full=await privateRead(media.id,teacher,"teacher");
      assert.equal(full.status,200);assert.equal(full.headers.get("content-type"),entry.mime);
      assert.equal(full.headers.get("cache-control"),"private, no-store");
      const bytes=Buffer.from(await full.arrayBuffer());
      assert.equal(bytes.length,media.bytes);
      if(entry.kind==="voice")assert.equal(digest(bytes),digest(entry.bytes));
      else {assert.equal(bytes[0],255);assert.equal(bytes[1],216);assert.equal(bytes.at(-2),255);assert.equal(bytes.at(-1),217);}
      const head=await privateRead(media.id,teacher,"teacher","HEAD");
      assert.equal(head.status,200);
      assert.equal(head.headers.get("media-content-length"),String(bytes.length));
      const headLength=head.headers.get("content-length");
      if(headLength!==null)assert.equal(headLength,String(bytes.length));
      assert.equal((await head.arrayBuffer()).byteLength,0);
      assert.equal(head.headers.get("cache-control"),"private, no-store");
      assert.equal(head.headers.get("content-type"),entry.mime);
      const rangedHead=await privateRead(media.id,teacher,"teacher","HEAD","bytes=0-15");
      assert.equal(rangedHead.status,206);
      assert.equal(rangedHead.headers.get("content-range"),"bytes 0-15/"+bytes.length);
      assert.equal(rangedHead.headers.get("media-content-length"),"16");
      assert.equal((await rangedHead.arrayBuffer()).byteLength,0);
      const deniedHead=await privateRead(media.id,outsider,"guardian","HEAD");
      assert.equal(deniedHead.status,404);
      assert.equal(deniedHead.headers.get("media-content-length"),null);
      const range=await privateRead(media.id,teacher,"teacher","GET","bytes=0-15");
      assert.equal(range.status,206);assert.equal(range.headers.get("content-range"),"bytes 0-15/"+bytes.length);
      assert.equal(range.headers.get("media-content-length"),"16");
      assert.deepEqual(Buffer.from(await range.arrayBuffer()),bytes.subarray(0,16));
      const outside=await privateRead(media.id,teacher,"teacher","GET","bytes="+bytes.length+"-");
      assert.equal(outside.status,416);await outside.body?.cancel();
      const repeated=await privateRead(media.id,guardian,"guardian");
      assert.equal(repeated.status,200);assert.equal(digest(Buffer.from(await repeated.arrayBuffer())),digest(bytes));
      await fixtureApi(school,root+"/media/"+media.id,{token:outsider,persona:"guardian",status:404});
      await fixtureApi(school,root+"/media/"+media.id,{token:admin,persona:"admin",status:404});
      await fixtureApi(school,root+"/media/"+media.id,{status:401});
      await fixtureApi(school,root+"/messages?mediaOnly=true",{token:admin,persona:"admin",status:404});
      results.push({kind:entry.kind,storedBytes:bytes.length,finalizeReplay:true,sendReplay:true,participantRead:true,privateRange:true,outsiderDenied:true,adminDenied:true,anonymousDenied:true});
    }
    const cancelled=await issue("voice","audio/wav",voice());
    const cancellation=await fixtureApi(school,root+"/uploads/"+cancelled.uploadId,{token:guardian,persona:"guardian",method:"POST",body:{action:"cancel"}});
    assert.deepEqual(mediaUploadState.parse(cancellation.payload.data),{state:"cancelled"});
    assert.deepEqual(await finalize(cancelled.uploadId),{state:"cancelled"});
    await fixtureApi(school,root+"/media/"+cancelled.uploadId,{token:guardian,persona:"guardian",status:404});
    const invalid=voice();invalid.write("FAIL",0);
    const rejected=await issue("voice","audio/wav",invalid);
    await transfer(rejected,"audio/wav",invalid);
    assert.deepEqual(await finalize(rejected.uploadId),{state:"failed"},"invalid bytes must not become ready");
    await fixtureApi(school,root+"/media/"+rejected.uploadId,{token:guardian,persona:"guardian",status:404});
    mkdirSync("qa-artifacts/native-media",{recursive:true});
    writeFileSync("qa-artifacts/native-media/acceptance.json",JSON.stringify({results,cancelledUnreadable:true,invalidRejected:true,scope:"isolated actual HTTPS API and Storage; not device media-picker coverage"},null,2));
    console.log("Verified private photo/voice HTTPS uploads, message persistence, partial reads, cancellation and authorization.");
  }finally{await fixture.close();}
});
