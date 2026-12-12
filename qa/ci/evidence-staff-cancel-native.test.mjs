import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {test} from 'node:test';
import {crc32,deflateSync} from 'node:zlib';
import {staffCancelNativeSources,verifyStaffCancelNativeArtifact,verifyStaffCancelNativePayload} from './evidence-staff-cancel-native.mjs';

const candidate='a'.repeat(40),branch='candidate',repository='example/repo';
const proof={candidate,digest:'sha256:'+'b'.repeat(64),runId:1,runAttempt:2,jobId:3,artifactId:4};
const makeXml=method=>`<testsuites tests="1" failures="0" errors="0" skipped="0"><testsuite><testcase name="${method}" classname="de.madrasty.app.qa.AuthenticatedJourneyTest"/></testsuite></testsuites>`;
function png(w,h,value=0){
  const chunk=(type,bytes)=>{
    const data=Buffer.concat([Buffer.from(type),bytes]),size=Buffer.alloc(4),crc=Buffer.alloc(4);
    size.writeUInt32BE(bytes.length);crc.writeUInt32BE(crc32(data));
    return Buffer.concat([size,data,crc]);
  };
  const header=Buffer.alloc(13);
  header.writeUInt32BE(w,0);header.writeUInt32BE(h,4);header[8]=8;header[9]=2;
  const pixels=Buffer.alloc((w*3+1)*h,value);
  for(let i=0;i<h;i++)pixels[i*(w*3+1)]=0;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}
const second=png(200,96),returned=png(296,96,23);
function entries(source){
  return new Map([[source.xmlPath,Buffer.from(makeXml(source.method))],[source.screenshots[0],second],[source.screenshots[1],returned]]);
}

test('requires exact width/method/layout and both authentic-sized crop entries',()=>{
  const sources=staffCancelNativeSources();
  assert.equal(sources.length,4);
  assert.deepEqual([...new Set(sources.map(x=>x.key))],['android-320','android-390']);
  assert.equal(new Set(sources.map(x=>x.job)).size,4);
  const source=sources[0],data=entries(source);
  const verify=readEntry=>verifyStaffCancelNativePayload({key:source.key,proof,readEntry});
  const result=verify(path=>data.get(path));
  assert.equal(result.scope,'actual-staff-create-cancel-bounds-and-no-authoritative-write');
  assert.equal(result.observationOnly,true);
  assert.equal(result.completeCase,undefined);
  assert.deepEqual(result.screenshots.map(x=>[x.stage,x.widthPx,x.heightPx]),[['secondary',200,96],['returned',296,96]]);
  assert.equal(new Set(result.screenshots.map(x=>x.sha256)).size,2);
  assert.throws(()=>verify(p=>p===source.xmlPath?Buffer.from(makeXml('unrelatedMethod')):data.get(p)));
  assert.throws(()=>verify(p=>p===source.xmlPath?Buffer.from(makeXml(source.method).replace('</testsuite>','<skipped/></testsuite>')):data.get(p)),/non-passing/);
  assert.throws(()=>verify(p=>p===source.screenshots[0]?png(640,1688):data.get(p)),/bounded/);
  assert.throws(()=>verify(p=>p===source.screenshots[1]?returned.subarray(0,-1):data.get(p)),/raster/);
  assert.throws(()=>verify(p=>p===source.screenshots[1]?Buffer.alloc(0):data.get(p)),/missing/);
});

test('allows exact pilot and Final source envelopes; rejects stale attempt, wrong variant, absent guard or archive substitution',()=>{
  for(const source of staffCancelNativeSources().filter(x=>x.width===390)){
    const payload=Object.fromEntries([...entries(source)].map(([p,b])=>[p,b.toString('base64')]));
    const zip=spawnSync('python3',['-c',`import base64,io,json,sys,zipfile
b=io.BytesIO()
with zipfile.ZipFile(b,'w',zipfile.ZIP_DEFLATED) as z:
 for p,v in json.load(sys.stdin).items(): z.writestr(p,base64.b64decode(v))
sys.stdout.buffer.write(b.getvalue())`],{input:JSON.stringify(payload)});
    assert.equal(zip.status,0);
    const bytes=zip.stdout;
    const run={id:1,run_attempt:2,event:'push',path:source.workflow,head_sha:candidate,head_branch:branch,
      head_commit:{message:source.workflow.includes('android')?'V3_STAFF_CANCEL_GEOMETRY_PILOT':'V3_FULL_ACCEPTANCE'},
      repository:{id:5,full_name:repository},head_repository:{id:5,full_name:repository}};
    const step={name:source.instrumentStep,status:'completed',conclusion:'success',started_at:'2026-01-01T00:00:00Z',completed_at:'2026-01-01T00:00:05Z'};
    const upload={...step,name:source.uploadStep,started_at:'2026-01-01T00:00:06Z',completed_at:'2026-01-01T00:00:10Z'};
    const job={id:3,run_id:1,run_attempt:2,head_sha:candidate,name:source.job,status:'completed',conclusion:'success',steps:[step,upload]};
    const artifact={id:4,name:source.artifact,expired:false,size_in_bytes:bytes.length,digest:'sha256:'+createHash('sha256').update(bytes).digest('hex'),
      workflow_run:{id:1,head_sha:candidate,head_branch:branch,repository_id:5,head_repository_id:5}};
    const marker='Verified the exact isolated Staff creation Cancel dispatched no provisioning request.';
    const log=['2026-01-01T00:00:01.100Z Verified native HTTPS configuration and 390dp viewport; running real Android Auth and Compose tests',
      '2026-01-01T00:00:02.100Z Verified private native fixture; starting exact Android method '+source.method,
      '2026-01-01T00:00:03.100Z '+marker,'2026-01-01T00:00:04.100Z Verified 1/1 selected real authenticated Android journeys',
      `2026-01-01T00:00:08.100Z Artifact ${artifact.name} has been successfully uploaded! Final size is ${bytes.length} bytes. Artifact ID is 4`].join('\n');
    const verify=changes=>verifyStaffCancelNativeArtifact({key:source.key,candidate,repository,branch,
      expectedRunId:1,expectedRunAttempt:2,run,job,artifact,log,bytes,...changes});
    assert.equal(verify().archiveDigest,artifact.digest);
    assert.throws(()=>verify({expectedRunAttempt:3}),/selected.*attempt/);
    assert.throws(()=>verify({run:{...run,head_commit:{message:'unrelated'}}}),/not exact|not a selected/);
    assert.throws(()=>verify({job:{...job,name:job.name.replace(source.method,'nativeAdminStaffSearchClearResetsCommittedQuery')}}),/wrong exact/);
    assert.throws(()=>verify({log:log.replace(marker,'marker missing')}),/markers/);
    assert.throws(()=>verify({log:log.replace('00:00:03.100','00:00:12.100')}),/markers/);
    assert.throws(()=>verify({log:log.replace('Artifact ID is 4','Artifact ID is 42')}),/did not produce/);
    assert.throws(()=>verify({artifact:{...artifact,digest:'sha256:'+'c'.repeat(64)}}),/digest differs/);
  }
});

test('Staff Final reads only explicitly allowed branch and the exact joined producer run',async()=>{
  const {collectStaffCancelCase,closeCurrentStaffCancel}=await import('./case-group-staff-cancel.mjs');
  const candidate='a'.repeat(40);
  await assert.rejects(collectStaffCancelCase({candidate,branch:'arbitrary',webRunId:1,androidRunId:1,read:{}}),/invalid Staff group branch/);
  const fields={id:1,path:'.github/workflows/ci-v3-final.yml',head_sha:candidate,head_branch:'qa/native-ui-v3-acceptance-closure',
    repository:{full_name:'ahmedmohameda7222-ship-it/Madrasty-el-arabia'},run_attempt:1};
  const read={run:async()=>fields,runAttempt:async()=>fields,jobsAttempt:async()=>[],artifacts:async()=>[]};
  const result=await collectStaffCancelCase({candidate,branch:fields.head_branch,webRunId:1,androidRunId:1,read});
  assert.equal(result.verifiedCount,0);
  assert.equal(result.completeCase,false);
  await assert.rejects(closeCurrentStaffCancel({candidate,branch:fields.head_branch,runId:1,read}),/0\/5 exact producers/);
});
