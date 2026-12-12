import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {getWebLane} from './web-selection.mjs';
import {browserPullLanes,currentPullWebProducer,pullHandlerDiagnosticLanes,pullWebUnverified,
  verifyPullBoundaryTimeline,verifyPullWebArtifact,verifyPullWebExecution,webPullSource} from './evidence-pull-web.mjs';

const lock=JSON.parse(readFileSync(new URL('./web-selection-lock.json',import.meta.url),'utf8'));
const candidate='a'.repeat(40),repository='owner/school',branch='candidate';
const second='2026-12-12T10:00:';
const upload='Run actions/upload-artifact@v4';
const execute='Execute required V3 scenarios on the loopback app';
const boundaries=[['raw-240',120],['raw-360-still-capped',120],['raw-144-armed',72],
  ['raw-143-after-retreat',71.5],['exact-commit-before-release',72]];
const trace=boundaries.map(([stage,offset],i)=>({stage,offset,ms:i*17+10,reads:0}));
const json=payload=>Buffer.from(JSON.stringify(payload));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const zip=files=>{
  const result=spawnSync('python3',['-c',`import io,json,sys,zipfile
from base64 import b64decode
b=io.BytesIO()
with zipfile.ZipFile(b,'w') as archive:
    for name,value in json.load(sys.stdin).items(): archive.writestr(name,b64decode(value))
sys.stdout.buffer.write(b.getvalue())
`],{input:JSON.stringify(Object.fromEntries(Object.entries(files).map(([k,v])=>[k,v.toString('base64')]))),maxBuffer:400_000});
  assert.equal(result.status,0);
  return result.stdout;
};

function evidence(lane='populated-inbox-pull-android',{extraFiles={},timeline=trace,alterManifest=()=>{}}={}){
  const source=webPullSource(lane),config=getWebLane(lane),repo={id:9,full_name:repository};
  const files={...extraFiles},png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.alloc(64)]);
  const screenshots=config.specs.flatMap(spec=>spec.requiredPngs??[]).map(path=>{
    files['worktree/'+path]=png;return {path,sha256:sha(png)};
  });
  const result={candidate,lane,engine:source.engine,project:source.project,selected:1,passed:1,
    selectionDigests:lock[lane],screenshots};
  alterManifest(result);
  files['temp/v3-web-output/'+lane+'/evidence.json']=json(result);
  if(source.sidecar&&timeline!==null)files['worktree/'+source.sidecar]=json(timeline);
  const bytes=zip(files);
  const run={id:100,run_attempt:2,path:'.github/workflows/ci-v3-final.yml',event:'workflow_dispatch',
    head_sha:candidate,head_branch:branch,repository:repo,head_repository:repo};
  const step=(name,start,end)=>({name,status:'completed',conclusion:'success',started_at:second+start+'Z',completed_at:second+end+'Z'});
  const job={id:201,name:source.job,run_id:run.id,run_attempt:run.run_attempt,head_sha:candidate,
    status:'completed',conclusion:'success',steps:[step(execute,'00','19'),step(upload,'20','29')]};
  const artifact={id:301,name:source.artifact,size_in_bytes:bytes.length,digest:'sha256:'+sha(bytes),expired:false,
    workflow_run:{id:run.id,head_sha:candidate,head_branch:branch,repository_id:9,head_repository_id:9}};
  const testLine=`[1/1] [${source.project}] › qa/web/${source.spec}:12:1 › ${source.test}`;
  const countLine=`V3 web lane ${lane}: 1 selected and passed, verified result count`;
  const uploadLine=`Artifact ${source.artifact} has been successfully uploaded! Final size is ${bytes.length} bytes. Artifact ID is 301`;
  const log=[second+'03.000Z '+testLine,second+'10.100Z 1 passed (7.1s)',second+'10.200Z '+countLine,
    second+'25.000Z '+uploadLine].join('\n');
  return {lane,candidate,repository,branch,run,job,artifact,log,bytes,finalRunId:100,finalRunAttempt:2};
}

test('maps bounded WA owner subgroups, WI handler-only, WD ordinary wheel only',()=>{
  assert.equal(browserPullLanes.length,8);
  assert.equal(pullHandlerDiagnosticLanes.length,8);
  assert.equal(webPullSource('home-pull-exclusions-web').input,'desktop-wheel-only');
  assert.equal(webPullSource('home-pull-exclusions-web').scope,'ordinary-wheel-scroll-only');
  assert.equal(webPullSource('pull-boundary-android').input,'dom-touch-handler-only');
  assert.equal(webPullSource('preferences-dirty-pull-ios').profile,'WI');
  assert.match(pullWebUnverified.join(' '),/active IME/);
  assert.throws(()=>webPullSource('contact-refresh-webkit-stable'),/unknown exact/);
  assert.throws(()=>webPullSource('keyboard-pull-web'),/unknown exact/);
});

test('same-run bounded producer verifies WA subject, pass count, PNGs, timestamp and no case closure',()=>{
  const value=evidence();
  const out=verifyPullWebArtifact(value);
  assert.deepEqual([out.lane,out.profile,out.input,out.subject],['populated-inbox-pull-android','WA','trusted-cdp-touch','guardian-inbox']);
  assert.deepEqual([out.runId,out.runAttempt,out.jobId,out.artifactId,out.selected,out.requiredPngs],[100,2,201,301,1,2]);
  assert.equal(out.execution.verifiedAt,second+'10.200Z');
  assert.equal(out.sidecar,null);
  assert.equal(out.observationOnly,true);
  assert.equal(out.completeCase,false);
  const launch=evidence('home-authorized-android-pull');
  launch.run.event='push';launch.run.head_commit={message:'V3_FULL_ACCEPTANCE'};
  assert.equal(verifyPullWebArtifact(launch).subject,'admin-home');
});

test('rejects reused older provenance, wrong job, duplicate archive, non-Full push, and unverifiable upload',()=>{
  const stale=evidence();
  assert.throws(()=>verifyPullWebArtifact({...stale,finalRunId:99}),/not current Final run/);
  assert.throws(()=>verifyPullWebArtifact({...stale,finalRunAttempt:1}),/not current Final attempt/);
  assert.throws(()=>verifyPullWebArtifact({...stale,job:{...stale.job,run_attempt:1}}),/another run attempt/);
  assert.throws(()=>verifyPullWebArtifact({...stale,candidate:'b'.repeat(40)}),/not current candidate/);
  assert.throws(()=>verifyPullWebArtifact({...stale,job:{...stale.job,name:stale.job.name.slice(6)}}),/exact same-run/);
  assert.throws(()=>verifyPullWebArtifact({...stale,run:{...stale.run,event:'push',head_commit:{message:'pilot'}}}),/not a Full launch/);
  assert.throws(()=>verifyPullWebArtifact({...stale,artifact:{...stale.artifact,id:302}}),/did not produce/);
  assert.throws(()=>verifyPullWebArtifact({...stale,artifact:{...stale.artifact,digest:'sha256:'+'1'.repeat(64)}}),/archive digest differs/);
  const input={...stale,jobs:[{...stale.job,run_attempt:1},stale.job],artifacts:[stale.artifact]};
  assert.equal(currentPullWebProducer(input).job.id,201);
  assert.throws(()=>currentPullWebProducer({...input,jobs:[stale.job,stale.job]}),/one exact current pull producer/);
  assert.throws(()=>currentPullWebProducer({...input,artifacts:[stale.artifact,stale.artifact]}),/one exact current pull archive/);
});

test('requires actual ordered and time-bounded exact Playwright subject and runner result',()=>{
  const value=evidence();
  const source=webPullSource(value.lane);
  const verify=log=>verifyPullWebExecution({source,job:value.job,log});
  assert.throws(()=>verify(value.log.replace(second+'03.000Z',second+'25.000Z')),/exact pull subject/);
  assert.throws(()=>verify(value.log.replace(source.test,'UI-T08-10 another green test')),/exact pull subject/);
  assert.throws(()=>verify(value.log.replace('1 passed (7.1s)','1 skipped')),/Playwright pass/);
  assert.throws(()=>verify(value.log.replace(second+'10.200Z',second+'01.000Z')),/out of order/);
  assert.throws(()=>verify(value.log+'\n'+value.log.split('\n')[0]),/duplicate exact pull subject/);
  assert.throws(()=>verify(value.log.replace('1 selected and passed','0 selected and passed')),/locked pull runner pass/);
});

test('synthetic DOM input is diagnostic only; exact sidecar never counts as a trusted release',()=>{
  const handler=evidence('pull-boundary-ios');
  assert.throws(()=>verifyPullWebArtifact(handler),/cannot substitute/);
  const out=verifyPullWebArtifact({...handler,mode:'handler-diagnostic'});
  assert.equal(out.input,'dom-touch-handler-only');
  assert.equal(out.sidecar.frames,5);
  assert.equal(out.sidecar.postReleaseFrames,0);
  assert.equal(out.sidecar.sha256,sha(json(trace)));
  const noSidecar=evidence('pull-boundary-ios',{timeline:null});
  assert.throws(()=>verifyPullWebArtifact({...noSidecar,mode:'handler-diagnostic'}),/archive member is missing/);
  const proxy=evidence('more-authorized-pull-ios');
  assert.throws(()=>verifyPullWebArtifact(proxy),/cannot substitute/);
  assert.equal(verifyPullWebArtifact({...proxy,mode:'handler-diagnostic'}).sidecar,null);
  assert.throws(()=>verifyPullWebArtifact({...evidence(),mode:'handler-diagnostic'}),/cannot substitute/);
});

test('rejects forged timeline order, dimensions, before-release count, extra keys and bytes',()=>{
  const alter=(index,patch)=>json(trace.map((row,i)=>i===index?{...row,...patch}:row));
  assert.throws(()=>verifyPullBoundaryTimeline(alter(1,{ms:2})),/elapsed frame timestamp/);
  assert.throws(()=>verifyPullBoundaryTimeline(alter(2,{offset:65})),/pull displacement/);
  assert.throws(()=>verifyPullBoundaryTimeline(alter(3,{reads:1})),/network count/);
  assert.throws(()=>verifyPullBoundaryTimeline(alter(3,{stage:'trusted-pointer-release'})),/unexpected pull stage/);
  assert.throws(()=>verifyPullBoundaryTimeline(alter(4,{responseStatus:200})),/Expected values to be strictly deep-equal/);
  assert.throws(()=>verifyPullBoundaryTimeline(Buffer.alloc(9000)),/invalid pull timeline/);
});

test('retains existing locked-selection and required screenshot checks',()=>{
  const wrongSpec=evidence('home-authorized-android-pull',{alterManifest:r=>{r.selectionDigests=['b'.repeat(64)];}});
  assert.throws(()=>verifyPullWebArtifact(wrongSpec),/wrong exact test identities/);
  const missingPng=evidence('home-authorized-android-pull',{alterManifest:r=>{r.screenshots=[];}});
  assert.throws(()=>verifyPullWebArtifact(missingPng),/wrong mandatory screenshots/);
});
