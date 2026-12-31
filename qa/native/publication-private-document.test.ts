import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {test} from "node:test";
import {privateDocumentGrant,privateDocumentChunk,privateDocumentState,privateDocumentChunkSize} from "../../packages/contracts/src/privateDocuments";
import {schoolPublishingEntry} from "../../packages/contracts/src/comms/schoolPublishing";
import {schoolFixtures} from "../fixtures/school";
import {setUpCalendar} from "../fixtures/calendar";
import {schoolClock} from "../fixtures/clock";
import {fixtureApi} from "../support/api";

const webOrigin="https://127.0.0.1:4301",storageOrigin="https://127.0.0.1:55425";
function syntheticPdf(){
  let body="%PDF-1.4\n";
  const values=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Count 1 /Kids [3 0 R] >>","<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 100] /Contents 4 0 R >>","<< /Length 0 >>\nstream\n\nendstream"];
  const offsets=[0];for(let i=0;i<values.length;i++){offsets.push(Buffer.byteLength(body));body+=(i+1)+" 0 obj\n"+values[i]+"\nendobj\n";}
  const xref=Buffer.byteLength(body);
  body+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(offset=>String(offset).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
  return Buffer.from(body);
}

test("actual publication documents: signed upload, immutable draft revision, current class audience and withdrawal",async()=>{
  assert.equal(process.env.GITHUB_ACTIONS,"true");assert.equal(process.env.RUNNER_ENVIRONMENT,"github-hosted");
  assert.equal(process.env.QA_ORIGIN,"http://127.0.0.1:4300");assert.ok(process.env.NODE_EXTRA_CA_CERTS);
  assert.notEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED,"0");
  const fixture=schoolFixtures(),school={...fixture,origin:webOrigin};
  try{
    await fixture.seed();
    const admin={token:await fixture.bearer("admin","admin"),persona:"admin" as const};
    const guardian={token:await fixture.bearer("guardian-ar","guardian"),persona:"guardian" as const};
    const outsider={token:await fixture.bearer("guardian-other","guardian"),persona:"guardian" as const};
    const teacher={token:await fixture.bearer("teacher","teacher"),persona:"teacher" as const};
    const {apple}=await setUpCalendar(fixture,admin.token);
    const bytes=syntheticPdf(),mime="application/pdf";
    for(const kind of ["news","events"] as const){
      const body={audience:{kind:"class",classId:apple.id},sourceLocale:"de",copy:{de:{title:"QA private document "+kind,body:"Synthetic publication only"}},...(kind==="events"?{timing:{start:{date:schoolClock.nextMonth+"-24",time:null},end:null,allDay:true}}:{})};
      const draft=schoolPublishingEntry.parse((await fixtureApi(school,"/"+kind,{...admin,method:"POST",key:randomUUID(),status:201,body})).payload.data);
      const detail="/"+kind+"/"+draft.id,root=detail+"/attachment";
      const request={...admin,method:"POST" as const,key:randomUUID(),status:201,body:{mime,bytes:bytes.length,revision:draft.revision}};
      await fixtureApi(school,root,{...request,...guardian,status:403});
      const grant=privateDocumentGrant.parse((await fixtureApi(school,root,request)).payload.data);
      const same=privateDocumentGrant.parse((await fixtureApi(school,root,request)).payload.data);assert.equal(same.uploadId,grant.uploadId);
      const actionPath=root+"/"+grant.uploadId;
      const finalize={...admin,method:"PATCH" as const,key:randomUUID(),body:{action:"finalize",revision:draft.revision}};
      const chunkPath=actionPath+"/chunk?offset=0";
      assert.equal(privateDocumentState.parse((await fixtureApi(school,actionPath,finalize)).payload.data.transfer).state,"staged");
      await fixtureApi(school,chunkPath,{...admin,status:404});
      await fixtureApi(school,chunkPath,{...guardian,status:404});
      const signed=new URL(grant.url);
      assert.ok(signed.origin===storageOrigin&&!signed.username&&!signed.password&&!signed.hash&&signed.pathname==="/storage/v1/object/upload/sign/madrasty-publication-document-staging/"+grant.uploadId+".pdf"&&Boolean(signed.searchParams.get("token")),"grant must remain in exact private staging namespace");
      const put=await fetch(grant.url,{method:"PUT",body:new Uint8Array(bytes),headers:{"Content-Type":mime},redirect:"error",signal:AbortSignal.timeout(20000)}).catch(()=>{throw Error("Isolated signed PUT failed");});
      assert.ok(put.ok,"provider upload status "+put.status);await put.body?.cancel();
      const completed=(await fixtureApi(school,actionPath,finalize)).payload.data;
      const ready=privateDocumentState.parse(completed.transfer);assert.equal(ready.state,"ready");
      const attached=schoolPublishingEntry.parse(completed.publication);
      assert.equal(attached.revision,draft.revision+1);assert.deepEqual(attached.document,{id:grant.uploadId,mime,bytes:bytes.length});
      assert.deepEqual((await fixtureApi(school,actionPath,finalize)).payload.data.publication,attached);
      const read=async(actor:typeof admin|typeof guardian|typeof teacher)=>{
        const parts:Buffer[]=[];
        for(let offset=0;offset<bytes.length;offset+=privateDocumentChunkSize){
          const response=await fixtureApi(school,actionPath+"/chunk?offset="+offset,actor);
          const chunk=privateDocumentChunk.parse(response.payload.data);assert.equal(chunk.id,grant.uploadId);assert.equal(chunk.offset,offset);
          parts.push(Buffer.from(chunk.data,"base64"));
        }
        assert.deepEqual(Buffer.concat(parts),bytes);
      };
      await read(admin);await fixtureApi(school,chunkPath,{...guardian,status:404});
      await fixtureApi(school,chunkPath,{...outsider,status:404});await fixtureApi(school,chunkPath,{...teacher,status:404});
      await fixtureApi(school,detail,{...admin,method:"PATCH",key:randomUUID(),status:409,body:{action:"publish",revision:draft.revision}});
      const published=schoolPublishingEntry.parse((await fixtureApi(school,detail,{...admin,method:"PATCH",key:randomUUID(),body:{action:"publish",revision:attached.revision}})).payload.data);
      assert.equal(published.state,"published");assert.equal(published.document?.id,grant.uploadId);
      assert.equal((await fixtureApi(school,detail,guardian)).payload.data.document.id,grant.uploadId);
      await read(guardian);await read(teacher);await fixtureApi(school,chunkPath,{...outsider,status:404});
      await fixtureApi(school,actionPath,{...admin,method:"PATCH",key:randomUUID(),status:403,body:{action:"remove",revision:published.revision}});
      const withdrawn=schoolPublishingEntry.parse((await fixtureApi(school,detail,{...admin,method:"PATCH",key:randomUUID(),body:{action:"withdraw",revision:published.revision}})).payload.data);
      assert.equal(withdrawn.state,"withdrawn");assert.equal(withdrawn.document,null);
      for(const actor of [admin,guardian,teacher,outsider])await fixtureApi(school,chunkPath,{...actor,status:404});
      const publicRead=await fetch(storageOrigin+"/storage/v1/object/public/madrasty-publication-documents/"+grant.uploadId+".pdf",{redirect:"error",signal:AbortSignal.timeout(10000)});
      assert.ok(!publicRead.ok,"ready storage must never permit a public read");await publicRead.body?.cancel();
    }
  }finally{await fixture.close();}
});
