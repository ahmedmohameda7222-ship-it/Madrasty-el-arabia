import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {verifyWebArtifact} from './evidence-web-artifact.mjs';
import {getWebLane} from './web-selection.mjs';

const workflow='.github/workflows/ci-v3-final.yml';
const execute='Execute required V3 scenarios on the loopback app';
const prefix='UI-T08-10 ';
const idIsValid=n=>Number.isSafeInteger(n)&&n>0;
const mobile=['android','ios'];
const classified={
  'home-authorized-android-pull':['Android Web Home pulls one real work queue refresh while retaining the authorized home',
    'admin-home','one-held-work-queue-read-content-anchor-and-no-overlap','WA','trusted-cdp-touch'],
};
const mobileFamilies={
  'populated-inbox-pull':['actual populated Inbox retains the authorized row and anchor through one held pull',
    'guardian-inbox','one-held-threads-read-row-anchor-and-no-overlap'],
  'more-authorized-pull':['More pulls one authorized server menu refresh without moving the open list',
    'admin-more','one-held-server-route-refresh-menu-anchor-and-no-overlap'],
  'preferences-dirty-pull':['real Web Preferences refreshes only when clean and preserves its staged draft',
    'guardian-preferences','one-clean-read-no-overlap-dirty-no-read-or-write'],
  'task-pull-exclusion':['a real dirty Guardian task never hands touch to a root refresh',
    'guardian-attendance-excuse','dirty-task-no-route-reload-or-write'],
  'task-pending-pull':['touch cannot refresh or resubmit an actual held Guardian task',
    'guardian-attendance-excuse','pending-task-no-route-reload-one-real-submission'],
};
for(const [family,values] of Object.entries(mobileFamilies))for(const adapter of mobile){
  classified[family+'-'+adapter]=[...values,adapter==='android'?'WA':'WI',
    adapter==='android'?'trusted-cdp-touch':'dom-touch-handler-only'];
}
for(const [adapter,profile] of [['android','WA'],['ios','WI'],['web','WD']]){
  classified['home-pull-exclusions-'+adapter]=[
    'actual signed Home uses ordinary scroll off top and rejects blocked touch refresh','guardian-home',
    adapter==='web'?'ordinary-wheel-scroll-only':'ordinary-wheel-scroll-off-top-and-overlay-block-no-refresh',
    profile,adapter==='web'?'desktop-wheel-only':adapter==='android'?'trusted-cdp-touch':'dom-touch-handler-only',
  ];
}
for(const adapter of mobile){
  classified['pull-boundary-'+adapter]=[
    'inbox caps live pull, retreats just below arm and suppresses a pending duplicate','guardian-inbox',
    'handler-css-offset-cap-retreat-focus-block-and-held-read-counts',adapter==='android'?'WA':'WI','dom-touch-handler-only',
  ];
}

// The historical browser probes begin on real, fixture-scoped routes. A
// trusted wheel is only desktop scroll evidence; synthetic DOM touch never
// acquires the browser compositor or qualifies as a trusted contact.
export function webPullSource(lane){
  assert.ok(Object.hasOwn(classified,lane),'unknown exact pull observation lane');
  const [title,subject,scope,profile,input]=classified[lane];
  const config=getWebLane(lane),[spec]=config.specs;
  assert.equal(config.specs.length,1);
  assert.equal(spec.expected,1);
  assert.equal(config.artifacts,true);
  return Object.freeze({lane,profile,input,subject,scope,test:prefix+title,spec:spec.file,
    engine:config.engine,project:config.project,
    job:'web / browser ('+[lane,config.project,config.engine,'true'].join(', ')+')',
    artifact:'v3-web-'+lane,
    ...(lane.startsWith('pull-boundary-')?{sidecar:'qa-artifacts/ui-manifests/pull-boundary-'+config.project+'.json'}:{})});
}
export const browserPullLanes=Object.freeze(Object.keys(classified).filter(lane=>classified[lane][4]!=='dom-touch-handler-only'));
export const pullHandlerDiagnosticLanes=Object.freeze(Object.keys(classified).filter(lane=>classified[lane][4]==='dom-touch-handler-only'));
export const pullWebUnverified=Object.freeze([
  'WA actual low-speed raw143 release / raw144 release / raw240 visual cap / near-threshold retreat with trusted touch',
  'WA actual eligible Inbox cancellation and extra contact / wrong axis at the threshold; focused field does not prove an active IME',
  'WI trusted touch and compositor ownership; local desktop WebKit DOM-event probes are handler-only, not installed or physical iPhone',
  'WD no touch evidence from wheel or keyboard, and no inferred hardware/device fallback',
  'Per-gesture timestamp/state/request and fixture-id sidecars are absent on the trusted gesture lanes; screenshots and verified runner intervals are not movement traces',
  'G6 compatibility admission, installed or physical hardware, other eligible owners/profiles, and whole-case closure are not represented',
]);

function currentFull({run,finalRunId,finalRunAttempt,candidate}){
  assert.match(candidate,/^[a-f0-9]{40}$/,'full candidate SHA is required');
  assert.ok(idIsValid(finalRunId)&&idIsValid(finalRunAttempt),'current Final run and attempt required');
  assert.equal(run.id,finalRunId,'not current Final run');
  assert.equal(run.run_attempt,finalRunAttempt,'not current Final attempt');
  assert.equal(run.head_sha,candidate,'not current candidate');
  assert.equal(run.path,workflow,'not the Final workflow');
  assert.ok(run.event==='workflow_dispatch'||(run.event==='push'&&run.head_commit?.message==='V3_FULL_ACCEPTANCE'),
    'not a Full launch');
}

export function currentPullWebProducer({lane,mode='browser',run,finalRunId,finalRunAttempt,candidate,jobs,artifacts}){
  currentFull({run,finalRunId,finalRunAttempt,candidate});
  const source=webPullSource(lane);
  assertMode(source,mode);
  const matching=jobs.filter(job=>job.name===source.job&&job.run_id===run.id&&job.run_attempt===run.run_attempt&&job.head_sha===candidate);
  const archives=artifacts.filter(artifact=>artifact.name===source.artifact&&artifact.workflow_run?.id===run.id&&
    artifact.workflow_run?.head_sha===candidate&&artifact.expired===false);
  assert.equal(matching.length,1,'expected one exact current pull producer');
  assert.equal(archives.length,1,'expected one exact current pull archive');
  return {source,job:matching[0],artifact:archives[0]};
}

function assertMode(source,mode){
  assert.ok(mode==='browser'||mode==='handler-diagnostic','unknown pull evidence class');
  assert.equal(source.input==='dom-touch-handler-only',mode==='handler-diagnostic',
    'DOM/keyboard/proxy evidence cannot substitute a browser pull; desktop wheel remains scroll-only');
}

export function verifyPullWebExecution({source,job,log}){
  assert.ok(typeof log==='string'&&log.length<=32*1024*1024,'invalid pull runner log');
  const steps=(job.steps??[]).filter(step=>step.name===execute);
  assert.equal(steps.length,1,'expected one exact browser execution step');
  const step=steps[0];
  assert.equal(step.status,'completed');
  assert.equal(step.conclusion,'success','browser execution did not pass');
  const start=Date.parse(step.started_at),end=Date.parse(step.completed_at);
  assert.ok(Number.isFinite(start)&&Number.isFinite(end)&&start<=end,'invalid browser execution interval');
  const lines=log.split(/\r?\n/).flatMap(line=>{
    const stamp=/^(\S+)\s+(.*)$/.exec(line);
    if(!stamp)return [];
    const ms=Date.parse(stamp[1]);
    return ms>=start&&ms<end+1000?[{ms,line:stamp[2].replace(/\x1b\[[0-9;]*m/g,'').trim()}]:[];
  });
  const title='[1/1] ['+source.project+'] › qa/web/'+source.spec;
  const exact=lines.filter(x=>x.line.startsWith(title+':')&&/^[1-9]\d*:[1-9]\d*$/.test(x.line.slice(title.length+1).split(' › ')[0])&&x.line.endsWith(' › '+source.test));
  const result=lines.filter(x=>/^1 passed \([0-9.]+(?:ms|s|m)(?: [0-9.]+s)?\)$/.test(x.line));
  const count=lines.filter(x=>x.line===`V3 web lane ${source.lane}: 1 selected and passed, verified result count`);
  assert.equal(exact.length,1,'missing or duplicate exact pull subject');
  assert.equal(result.length,1,'missing or duplicate Playwright pass');
  assert.equal(count.length,1,'missing or duplicate locked pull runner pass');
  assert.ok(exact[0].ms<=result[0].ms&&result[0].ms<=count[0].ms,'pull runner markers out of order');
  return Object.freeze({stepStartedAt:step.started_at,stepCompletedAt:step.completed_at,
    testStartedAt:new Date(exact[0].ms).toISOString(),verifiedAt:new Date(count[0].ms).toISOString()});
}

const boundary=[
  ['raw-240',120],['raw-360-still-capped',120],['raw-144-armed',72],
  ['raw-143-after-retreat',71.5],['exact-commit-before-release',72],
];

export function verifyPullBoundaryTimeline(bytes){
  assert.ok(Buffer.isBuffer(bytes)&&bytes.length>0&&bytes.length<=8*1024,'invalid pull timeline member');
  const events=JSON.parse(bytes.toString('utf8'));
  assert.ok(Array.isArray(events)&&events.length===boundary.length,'wrong bounded pull timeline');
  let previous=-1;
  for(let i=0;i<boundary.length;i++){
    const [stage,offset]=boundary[i],row=events[i];
    assert.deepEqual(Object.keys(row).sort(),['ms','offset','reads','stage']);
    assert.equal(row.stage,stage,'unexpected pull stage');
    assert.ok(Number.isFinite(row.ms)&&row.ms>previous&&row.ms<=120_000,'invalid elapsed frame timestamp');
    assert.ok(Number.isFinite(row.offset)&&Math.abs(row.offset-offset)<0.05,'wrong pull displacement');
    assert.equal(row.reads,0,'unexpected network count before release');
    previous=row.ms;
  }
  // Release and one held response are checked by the actual spec/runner.
  // This sidecar only measures preview frames and never contains a release.
  return Object.freeze({frames:events.length,domain:'page-performance-clock',postReleaseFrames:0,
    sha256:createHash('sha256').update(bytes).digest('hex')});
}

export function verifyPullWebArtifact({lane,mode='browser',finalRunId,finalRunAttempt,candidate,repository,branch,run,job,artifact,log,bytes}){
  currentFull({run,finalRunId,finalRunAttempt,candidate});
  const source=webPullSource(lane);
  assertMode(source,mode);
  assert.equal(job.name,source.job,'not the exact same-run pull producer');
  const payload=verifyWebArtifact({candidate,repository,branch,lane,run,job,artifact,log,bytes});
  const execution=verifyPullWebExecution({source,job,log});
  const sidecar=source.sidecar?verifyPullBoundaryTimeline(readBoundedEvidenceEntry(bytes,source.sidecar,8*1024)):null;
  return Object.freeze({...payload,caseId:'UI-T08-10',profile:source.profile,subject:source.subject,
    input:source.input,scope:source.scope,execution,sidecar,observationOnly:true,completeCase:false});
}
