import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {crc32,deflateSync} from 'node:zlib';
import {nativePullProducers,nativePullSource,verifyNativePullArtifact,verifyNativePullPayload} from './evidence-pull-native.mjs';

const candidate='a'.repeat(40),repository='example/repo',branch='candidate';
const proof={candidate,digest:'sha256:'+'b'.repeat(64),runId:1,runAttempt:2,jobId:3,artifactId:4};
const xml=method=>`<testsuites tests="1" failures="0" errors="0" skipped="0"><testsuite><testcase name="${method}" classname="de.madrasty.app.qa.AuthenticatedJourneyTest"/></testsuite></testsuites>`;
function png(width){
  const chunk=(type,bytes)=>{
    const data=Buffer.concat([Buffer.from(type),bytes]),size=Buffer.alloc(4),crc=Buffer.alloc(4);
    size.writeUInt32BE(bytes.length);
    crc.writeUInt32BE(crc32(data));
    return Buffer.concat([size,data,crc]);
  };
  const height=1688,header=Buffer.alloc(13);
  header.writeUInt32BE(width,0);
  header.writeUInt32BE(height,4);
  header[8]=8;
  header[9]=2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),
    chunk('IDAT',deflateSync(Buffer.alloc((width*3+1)*height))),chunk('IEND',Buffer.alloc(0))]);
}
const raster={320:png(640),390:png(780)};
function contents(source,path){
  if(path===source.xmlPath)return Buffer.from(xml(source.method));
  assert.ok(source.screenshots.includes(path),'test attempted unexpected evidence path');
  return raster[source.width];
}

test('all ten exact compact variants are distinct and only their actual captures count',()=>{
  const sources=nativePullProducers();
  assert.equal(sources.length,10);
  assert.equal(new Set(sources.map(x=>x.artifact)).size,10);
  for(const s of sources){
    const result=verifyNativePullPayload({key:s.key,proof,readEntry:p=>contents(s,p)});
    assert.equal(result.observationOnly,true);
    assert.equal(result.completeCase,undefined);
    assert.deepEqual(result.screenshots.map(x=>x.path),s.screenshots);
    assert.equal(s.screenshots.length,s.variant==='profile-pull-dirty'?1:2);
  }
  assert.throws(()=>nativePullSource('native-840-inbox-pull'),/unknown/);
  assert.throws(()=>nativePullSource('native-390-system-profile-back'),/unknown/);
});

test('refuses substituted/extra/nonpassing XML, corrupted geometry and missing stage',()=>{
  const s=nativePullSource('native-320-preferences-draft-pull');
  const invoke=readEntry=>verifyNativePullPayload({key:s.key,proof,readEntry});
  for(const bad of [xml('otherMethod'),xml(s.method).replace('failures="0"','failures="1"'),
    xml(s.method).replace('</testsuite>','<skipped/></testsuite>'),
    xml(s.method).replace('</testsuite>','<testcase name="extra"/></testsuite>')]){
    assert.throws(()=>invoke(p=>p===s.xmlPath?Buffer.from(bad):contents(s,p)));
  }
  assert.throws(()=>invoke(p=>p.endsWith('clean-held.png')?raster[390]:contents(s,p)),/geometry/);
  assert.throws(()=>invoke(p=>p.endsWith('dirty-touch.png')?Buffer.alloc(0):contents(s,p)),/geometry/);
});

test('Final transport pins exact upload, instrumentation interval/markers, run and attempt',()=>{
  const s=nativePullSource('native-390-inbox-pull-ime');
  const entries=Object.fromEntries([s.xmlPath,...s.screenshots].map(p=>[p,contents(s,p).toString('base64')]));
  const zip=spawnSync('python3',['-c',`import base64,io,json,sys,zipfile
b=io.BytesIO()
with zipfile.ZipFile(b,'w',zipfile.ZIP_DEFLATED) as z:
 for p,v in json.load(sys.stdin).items(): z.writestr(p,base64.b64decode(v))
sys.stdout.buffer.write(b.getvalue())`],{input:JSON.stringify(entries)});
  assert.equal(zip.status,0);
  const bytes=zip.stdout;
  const run={id:1,run_attempt:2,event:'workflow_dispatch',path:s.workflow,head_sha:candidate,head_branch:branch,
    repository:{id:5,full_name:repository},head_repository:{id:5,full_name:repository}};
  const step={name:s.instrumentStep,status:'completed',conclusion:'success',started_at:'2026-01-01T00:00:00Z',completed_at:'2026-01-01T00:00:05Z'};
  const upload={...step,name:s.uploadStep,started_at:'2026-01-01T00:00:06Z',completed_at:'2026-01-01T00:00:10Z'};
  const job={id:3,run_id:1,run_attempt:2,head_sha:candidate,name:s.job,status:'completed',conclusion:'success',steps:[step,upload]};
  const artifact={id:4,name:s.artifact,expired:false,size_in_bytes:bytes.length,digest:'sha256:'+createHash('sha256').update(bytes).digest('hex'),
    workflow_run:{id:1,head_sha:candidate,head_branch:branch,repository_id:5,head_repository_id:5}};
  const finalMarker='Verified 1/1 selected real authenticated Android journeys';
  const log=['2026-01-01T00:00:01.100Z Verified native HTTPS configuration and 390dp viewport; running real Android Auth and Compose tests',
    '2026-01-01T00:00:02.100Z Verified private native fixture; starting exact Android method '+s.method,
    '2026-01-01T00:00:04.100Z '+finalMarker,
    `2026-01-01T00:00:08.100Z Artifact ${artifact.name} has been successfully uploaded! Final size is ${bytes.length} bytes. Artifact ID is 4`].join('\n');
  const verify=changes=>verifyNativePullArtifact({key:s.key,candidate,repository,branch,finalRunId:1,finalRunAttempt:2,run,job,artifact,log,bytes,...changes});
  assert.equal(verify().scope,'active-ime-zero-inbox-reads');
  assert.equal(verify({run:{...run,event:'push',head_commit:{message:'V3_FULL_ACCEPTANCE'}}}).caseId,'UI-T08-10');
  assert.throws(()=>verify({run:{...run,event:'push',head_commit:{message:'V3_EVIDENCE_CHECKPOINT'}}}),/explicitly requested Full Final/);
  assert.throws(()=>verify({finalRunAttempt:3}),/current Final attempt/);
  assert.throws(()=>verify({job:{...job,name:job.name.replace('inbox-pull-ime','inbox-pull')}}),/wrong exact/);
  assert.throws(()=>verify({log:log.replace('00:00:04.100','00:00:11.100')}),/missing or ambiguous/);
  assert.throws(()=>verify({log:log.replace('Artifact ID is 4','Artifact ID is 42')}),/did not produce/);
});
