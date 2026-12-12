import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {crc32,deflateSync} from 'node:zlib';
import {pendingCompiledWebSource,verifyPendingCompiledWebArtifact,verifyPendingCompiledWebPayload} from './evidence-pending-compiled-web.mjs';

const candidate='a'.repeat(40),identity='b'.repeat(64),alternate='c'.repeat(64);
const digest=/^sha256:[a-f0-9]{64}$/;
const proof={candidate,digest:'sha256:'+alternate,runId:100,runAttempt:2,jobId:200,artifactId:300};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
function raster(w=390,h=844,fill=0){
  const chunk=(type,bytes)=>{
    const data=Buffer.concat([Buffer.from(type),bytes]),size=Buffer.alloc(4),crc=Buffer.alloc(4);
    size.writeUInt32BE(bytes.length);
    crc.writeUInt32BE(crc32(data));
    return Buffer.concat([size,data,crc]);
  };
  const ihdr=Buffer.alloc(13);
  ihdr.writeUInt32BE(w);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=2;
  const pixels=Buffer.alloc((w*3+1)*h,fill);
  for(let n=0;n<h;n++)pixels[n*(w*3+1)]=0;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}
const batches=['profile-busy','grade-busy','grade-individual-busy'];
const selection={'profile-busy-ios':[identity],'grade-busy-ios':[alternate],'grade-individual-busy-ios':[alternate]};
function fixture(batch){
  const source=pendingCompiledWebSource(batch),bytes=raster();
  const row={browser:'webkit',batch,selected:1,digest:selection[source.selectionKey][0],screenshots:[{path:source.capture,sha256:sha(bytes)}]};
  return {source,bytes,row,manifest:{candidate,productionTls:true,verified:[row]}};
}

test('all three compiled pending editor observations bind distinct actual Final producer names and held captures',()=>{
  assert.throws(()=>pendingCompiledWebSource('attendance-browser-history'),/unknown/);
  for(const batch of batches){
    const {source,bytes,manifest}=fixture(batch);
    assert.equal(source.job,'Compiled role and navigation continuity (webkit, batch '+batch+')');
    assert.equal(source.artifact,'v3-compiled-reference-webkit-'+batch);
    const readEntry=(path,limit)=>{
      if(path==='verified.json'){assert.equal(limit,64*1024);return Buffer.from(JSON.stringify(manifest));}
      assert.equal(path,source.capture);assert.equal(limit,12*1024*1024);return bytes;
    };
    const result=verifyPendingCompiledWebPayload({batch,proof,selection,readEntry});
    assert.equal(result.key,'web-ios-'+batch);
    assert.equal(result.caseId,'UI-T04-05');
    assert.equal(result.observationOnly,true);
    assert.equal(result.runAttempt,2);
    assert.equal(result.completeCase,undefined);
    assert.deepEqual(result.screenshots,[{path:source.capture,sha256:sha(bytes)}]);
  }
});

test('the compiled parser fails closed on a stale/TLS-less artifact, wrong scope and absent or replaced evidence',()=>{
  const batch='grade-individual-busy',{source,bytes,row,manifest}=fixture(batch);
  const verify=(value=manifest,img=bytes,locks=selection)=>verifyPendingCompiledWebPayload({batch,proof,selection:locks,
    readEntry:path=>path===source.manifest?Buffer.from(JSON.stringify(value)):img});
  assert.throws(()=>verify({...manifest,candidate:'d'.repeat(40)}),/candidate/);
  assert.throws(()=>verify({...manifest,productionTls:false}),/TLS/);
  assert.throws(()=>verify({...manifest,verified:[row,row]}),/exactly one/);
  assert.throws(()=>verify({...manifest,verified:[{...row,browser:'chromium'}]}),/browser/);
  // Both grade subflows select the same Playwright title and digest; neither
  // can stand in for the other phase or its exact screenshot.
  assert.throws(()=>verify({...manifest,verified:[fixture('grade-busy').row]}),/batch/);
  assert.throws(()=>verify({...manifest,verified:[{...row,selected:0}]}),/count/);
  assert.throws(()=>verify({...manifest,verified:[{...row,digest:identity}]}),/identity/);
  assert.throws(()=>verify(manifest,bytes,{}),/identity lock/);
  assert.throws(()=>verify({...manifest,verified:[{...row,screenshots:[]}]}),/exactly one held/);
  assert.throws(()=>verify({...manifest,verified:[{...row,screenshots:fixture('grade-busy').row.screenshots}]}),/capture path/);
  assert.throws(()=>verify({...manifest,verified:[{...row,screenshots:[{path:source.capture}]}]}),/digest/);
  assert.throws(()=>verify(manifest,raster(393,844)),/geometry/);
  assert.throws(()=>verify(manifest,raster(390,844,37)),/bytes differ/);
});

test('the transport requires the current successful exact job and its bounded upload-log archive',()=>{
  const batch='profile-busy',{source,bytes:png,manifest}=fixture(batch);
  const encoded={'verified.json':Buffer.from(JSON.stringify(manifest)).toString('base64'),[source.capture]:png.toString('base64')};
  const archive=spawnSync('python3',['-c',
    'import base64, io, json, sys, zipfile\nb=io.BytesIO()\nwith zipfile.ZipFile(b,"w") as z:\n for k,v in json.load(sys.stdin).items(): z.writestr(k,base64.b64decode(v))\nsys.stdout.buffer.write(b.getvalue())'],
  {input:JSON.stringify(encoded),maxBuffer:1024*1024});
  assert.equal(archive.status,0);
  const bytes=archive.stdout,repository='owner/school',branch='candidate-branch',repo={id:99,full_name:repository};
  const run={id:proof.runId,run_attempt:proof.runAttempt,path:source.workflow,event:'workflow_dispatch',
    head_sha:candidate,head_branch:branch,repository:repo,head_repository:repo};
  const step={name:source.uploadStep,started_at:'2026-01-01T10:00:00Z',completed_at:'2026-01-01T10:00:05Z',status:'completed',conclusion:'success'};
  const job={id:proof.jobId,run_id:run.id,run_attempt:run.run_attempt,head_sha:candidate,name:source.job,status:'completed',conclusion:'success',steps:[step]};
  const artifact={id:proof.artifactId,name:source.artifact,size_in_bytes:bytes.length,digest:'sha256:'+sha(bytes),expired:false,
    workflow_run:{id:run.id,head_sha:candidate,head_branch:branch,repository_id:repo.id,head_repository_id:repo.id}};
  const log='2026-01-01T10:00:04.100Z Artifact '+source.artifact+' has been successfully uploaded! Final size is '+bytes.length+' bytes. Artifact ID is '+artifact.id;
  const input={batch,candidate,repository,branch,selection,run,job,artifact,log,bytes};
  const output=verifyPendingCompiledWebArtifact(input);
  assert.match(output.archiveDigest,digest);
  assert.equal(output.artifactId,artifact.id);
  assert.throws(()=>verifyPendingCompiledWebArtifact({...input,job:{...job,run_attempt:1}}),/another run attempt/);
  assert.throws(()=>verifyPendingCompiledWebArtifact({...input,job:{...job,conclusion:'skipped'}}),/did not actually pass/);
  assert.throws(()=>verifyPendingCompiledWebArtifact({...input,job:{...job,name:pendingCompiledWebSource('grade-busy').job}}),/expected evidence producer/);
  assert.throws(()=>verifyPendingCompiledWebArtifact({...input,log:log+'\n'+log}),/one matching upload record/);
  assert.throws(()=>verifyPendingCompiledWebArtifact({...input,artifact:{...artifact,id:301}}),/did not produce/);
  const changed=Buffer.from(bytes);changed[30]^=1;
  assert.throws(()=>verifyPendingCompiledWebArtifact({...input,bytes:changed}),/digest differs/);
});
