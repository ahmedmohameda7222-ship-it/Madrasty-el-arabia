import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {crc32,deflateSync} from 'node:zlib';
import {androidMatrix} from './android-selection.mjs';
import {pendingNativeProducers,pendingNativeSource,verifyPendingNativePayload,verifyPendingNativeArtifact} from './evidence-pending-native.mjs';

const candidate='a'.repeat(40),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const proof={candidate,digest:'sha256:'+'1'.repeat(64),runId:101,runAttempt:2,jobId:201,artifactId:301};
const xml=method=>'<testsuites tests="1" failures="0" errors="0" skipped="0"><testsuite><testcase name="'+method+'" classname="de.madrasty.app.qa.AuthenticatedJourneyTest"/></testsuite></testsuites>';
function raster(w,h){
  const chunk=(type,bytes)=>{
    const data=Buffer.concat([Buffer.from(type),bytes]),size=Buffer.alloc(4),crc=Buffer.alloc(4);
    size.writeUInt32BE(bytes.length);
    crc.writeUInt32BE(crc32(data));
    return Buffer.concat([size,data,crc]);
  };
  const ihdr=Buffer.alloc(13);
  ihdr.writeUInt32BE(w);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(Buffer.alloc((w*3+1)*h))),chunk('IEND',Buffer.alloc(0))]);
}

test('fourteen Native pending observations match exact Full matrix rows without re-claiming ContactInfo',()=>{
  const rows=pendingNativeProducers(),matrix=androidMatrix('authenticated-full').include;
  assert.equal(rows.length,14);
  assert.equal(new Set(rows.map(row=>row.artifact)).size,rows.length);
  assert.equal(new Set(rows.map(row=>row.job)).size,rows.length);
  for(const row of rows){
    const candidates=matrix.filter(actual=>actual.width===row.width&&actual.journey===row.method&&(actual.variant??'')===row.variant);
    assert.equal(candidates.length,1,row.key);
    assert.equal(row.widthPx,row.width*2);
    assert.equal(row.heightPx,1688);
    assert.equal(row.workflow,'.github/workflows/ci-v3-final.yml');
    assert.ok(!row.screenshots.some(path=>path.includes('voice-contact')));
  }
  assert.equal(pendingNativeSource('native-320-payment-simple').job,
    'android / authenticated-emulator (320, nativeFinancePaymentPersistsAndPayerReadsReceipt)');
  assert.equal(pendingNativeSource('native-840-voice-wide').artifact,
    'v3-android-auth-840-nativeContactVoiceDeliveryAndRecipientPlayback-wide-voice');
  assert.throws(()=>pendingNativeSource('native-320-voice-discard'),/width/);
  assert.throws(()=>pendingNativeSource('native-390-voice-contact-overlay'),/unknown/);
});

test('Native pending payload accepts only the one exact method and every applicable bounded raster',()=>{
  const key='native-840-voice-wide',source=pendingNativeSource(key),image=raster(1680,1688);
  const check=(report=xml(source.method),bytes=image)=>verifyPendingNativePayload({key,proof,readEntry:(path,limit)=>{
    if(path===source.xmlPath){assert.equal(limit,128*1024);return Buffer.from(report);}
    assert.equal(limit,12*1024*1024);
    assert.ok(source.screenshots.includes(path),'only declared stages are read');
    return bytes;
  }});
  const row=check();
  assert.equal(row.observationOnly,true);
  assert.equal(row.completeCase,undefined);
  assert.equal(row.runAttempt,2);
  assert.deepEqual(row.screenshots,source.screenshots.map(path=>({path,sha256:sha(image)})));
  assert.throws(()=>check(xml('anotherMethod')),/expected|test/i);
  assert.throws(()=>check(xml(source.method).replace('skipped="0"','skipped="1"')),/skipped/);
  assert.throws(()=>check(xml(source.method).replace('</testsuite>','<testcase name="extra"/></testsuite>')),/exactly one/);
  assert.throws(()=>check(xml(source.method).replace('/></testsuite>','><failure/></testcase></testsuite>')),/failure/);
  assert.throws(()=>check(undefined,raster(780,1688)),/geometry/);
  assert.throws(()=>check(undefined,image.subarray(0,image.length-1)),/raster/);
});

test('transport binds same-attempt successful instrumentation and its exact held-provider outcome',()=>{
  const key='native-390-voice-discard',source=pendingNativeSource(key),png=raster(780,1688);
  const entries=Object.fromEntries([[source.xmlPath,Buffer.from(xml(source.method))],...source.screenshots.map(path=>[path,png])]
    .map(([path,value])=>[path,value.toString('base64')]));
  const zip=spawnSync('python3',['-c',
    'import base64, io, json, sys, zipfile\nb=io.BytesIO()\nwith zipfile.ZipFile(b,"w") as z:\n for k,v in json.load(sys.stdin).items(): z.writestr(k,base64.b64decode(v))\nsys.stdout.buffer.write(b.getvalue())'],
  {input:JSON.stringify(entries),maxBuffer:1024*1024});
  assert.equal(zip.status,0);
  const bytes=zip.stdout,repository='owner/school',branch='candidate-branch',repo={id:99,full_name:repository};
  const run={id:proof.runId,run_attempt:proof.runAttempt,path:source.workflow,event:'workflow_dispatch',
    head_sha:candidate,head_branch:branch,repository:repo,head_repository:repo};
  const instrument={name:source.step,started_at:'2026-01-01T10:00:00Z',completed_at:'2026-01-01T10:00:05Z',status:'completed',conclusion:'success'};
  const upload={...instrument,name:source.uploadStep,started_at:'2026-01-01T10:00:06Z',completed_at:'2026-01-01T10:00:10Z'};
  const job={id:proof.jobId,run_id:run.id,run_attempt:run.run_attempt,head_sha:candidate,name:source.job,status:'completed',conclusion:'success',steps:[instrument,upload]};
  const artifact={id:proof.artifactId,name:source.artifact,size_in_bytes:bytes.length,digest:'sha256:'+sha(bytes),expired:false,
    workflow_run:{id:run.id,head_sha:candidate,head_branch:branch,repository_id:repo.id,head_repository_id:repo.id}};
  const [start,outcome]=source.markers.map((line,index)=>'2026-01-01T10:00:0'+(index+1)+'.100Z '+line);
  const uploaded='2026-01-01T10:00:07.100Z Artifact '+source.artifact+' has been successfully uploaded! Final size is '+bytes.length+' bytes. Artifact ID is '+artifact.id;
  const log=[start,outcome,uploaded].join('\n');
  const input={key,candidate,repository,branch,run,job,artifact,log,bytes};
  assert.equal(verifyPendingNativeArtifact(input).scope,'voice-discard');
  assert.throws(()=>verifyPendingNativeArtifact({...input,log:[start,uploaded].join('\n')}),/operation evidence/);
  assert.throws(()=>verifyPendingNativeArtifact({...input,log:[start,outcome.replace('00:02.','00:07.'),uploaded].join('\n')}),/operation evidence/);
  assert.throws(()=>verifyPendingNativeArtifact({...input,log:[start,outcome,outcome,uploaded].join('\n')}),/ambiguous/);
  assert.throws(()=>verifyPendingNativeArtifact({...input,job:{...job,run_attempt:1}}),/another run attempt/);
  assert.throws(()=>verifyPendingNativeArtifact({...input,job:{...job,conclusion:'skipped'}}),/did not actually pass/);
  assert.throws(()=>verifyPendingNativeArtifact({...input,run:{...run,path:'.github/workflows/ci-v3-android.yml'}}),/another workflow/);
  assert.throws(()=>verifyPendingNativeArtifact({...input,job:{...job,name:pendingNativeSource('native-390-voice').job}}),/expected evidence producer/);
});
