import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname,join} from 'node:path';
import {test} from 'node:test';
import {crc32,deflateSync} from 'node:zlib';
import {cohortMatrix,resolveCohort,runCohort} from './run-web-case-cohort.mjs';

const candidate='a'.repeat(40),digest='b'.repeat(64),clock='2026-12-31T23:00:00.000Z';
const pngChunk=(type,bytes)=>{
  const data=Buffer.concat([Buffer.from(type),bytes]);
  const size=Buffer.alloc(4),crc=Buffer.alloc(4);size.writeUInt32BE(bytes.length);crc.writeUInt32BE(crc32(data));
  return Buffer.concat([size,data,crc]);
};
const header=Buffer.alloc(13);header.writeUInt32BE(10,0);header.writeUInt32BE(10,4);header[8]=8;header[9]=2;
const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),pngChunk('IHDR',header),
  pngChunk('IDAT',deflateSync(Buffer.alloc(31*10))),pngChunk('IEND',Buffer.alloc(0))]);
const cal='calendar-modal-focus-loop-ios',tab='clean-tab-context-ios';
const selection=resolveCohort('run','calendar-navigation-ios');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const pngs=child=>(child===cal?['de','ar']:['kinder','attendance']).map(s=>`qa-artifacts/ui-after/${child}-${s}.png`);
function lockLane(child){
  const calendar=child===cal;
  return {project:'webkit',engine:'webkit',artifacts:true,trace:'off',specs:[{
    file:calendar?'ui-calendar-modal-focus-loop.spec.ts':'ui-clean-tab-context.spec.ts',expected:1,
    env:{[calendar?'QA_V3_CALENDAR_MODAL_FOCUS_ADAPTER':'QA_V3_CLEAN_TAB_CONTEXT_ADAPTER']:'ios'},
    requiredPngs:pngs(child),
  }]};
}
function proof(root,child,overrides={}){
  const source=join(root,'v3-web-output',child);
  mkdirSync(source,{recursive:true});
  for(const path of pngs(child)){
    const output=join(root,path);
    mkdirSync(dirname(output),{recursive:true});
    writeFileSync(output,png);
  }
  writeFileSync(join(source,'evidence.json'),JSON.stringify({
    candidate,lane:child,engine:'webkit',project:'webkit',selected:1,passed:1,
    selectionDigests:[digest],screenshots:pngs(child).map(path=>({path,sha256:hash(png)})),...overrides,
  }));
  writeFileSync(join(source,'trace.zip'),'this must never appear in the cohort artifact');
}
function fixture(t){
  const root=mkdtempSync(join(tmpdir(),'web-cohort-test-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const env={GITHUB_SHA:candidate,RUNNER_TEMP:root,QA_RUN_ID:'qa-unit-only',QA_SERVICE_KEY:'must-not-export'};
  const destination=join(root,'v3-web-cohort','calendar-navigation-ios');
  const options={root,env,locks:{[cal]:[digest],[tab]:[digest]},getLane:lockLane,now:()=>new Date(clock)};
  return {root,options,destination};
}

test('only the three fixed case cohort profiles and exact singleton retry children are allowed',()=>{
  assert.deepEqual(cohortMatrix(),{include:[
    {lane:'calendar-navigation-android',project:'chromium',engine:'chromium',artifacts:true},
    {lane:'calendar-navigation-ios',project:'webkit',engine:'webkit',artifacts:true},
    {lane:'calendar-navigation-web',project:'chromium',engine:'chromium',artifacts:true},
  ]});
  assert.deepEqual(selection.children,[cal,tab]);
  assert.deepEqual(resolveCohort('retry',tab).selected,[tab]);
  for(const input of [['run','../secret'],['retry','calendar-navigation-ios'],['run',tab],['retry','staff-cancel-geometry-ios'],['invalid',tab]]){
    assert.throws(()=>resolveCohort(...input),/approved/);
  }
});

test('second independent child still runs after first failure; preserve only bounded verified evidence',t=>{
  const {root,options,destination}=fixture(t),called=[];
  const report=runCohort(selection,{...options,childProcess:(child,{env,stdio})=>{
    called.push(child);
    assert.equal(env.QA_FIXTURE_CLOCK,clock);
    assert.equal(env.QA_RUN_ID,options.env.QA_RUN_ID);
    assert.deepEqual(stdio,['ignore','pipe','pipe']);
    proof(root,child);
    return {status:child===cal?1:0,stdout:'Error: private value\n at /workspace/qa/web/ui-calendar-modal-focus-loop.spec.ts:32:19'};
  }});
  assert.deepEqual(called,[cal,tab]);
  assert.equal(report.children[0].status,'failed');
  assert.equal(report.children[0].stage,'child-execution');
  assert.deepEqual(report.children[0].failureSites,['ui-calendar-modal-focus-loop.spec.ts:32:19']);
  assert.equal(report.children[0].diagnostics.length,2);
  assert.equal(report.children[1].status,'verified');
  assert.equal(existsSync(join(destination,'children',cal)),false);
  assert.equal(existsSync(join(destination,'children',tab,'trace.zip')),false);
  assert.equal(readFileSync(join(destination,'children',tab,pngs(tab)[0])).compare(png),0);
  assert.equal(hash(readFileSync(join(destination,report.children[1].evidence))),report.children[1].evidenceSha256);
  const bytes=readFileSync(join(destination,'cohort.json'),'utf8');
  assert.deepEqual(JSON.parse(bytes),report);
  assert.doesNotMatch(bytes,/must-not-export|qa-unit-only|private value|trace.zip/);
});

test('retry targets only one child and an exit-zero incomplete or stale proof is never verified',t=>{
  const {root,options,destination}=fixture(t),called=[];
  proof(root,tab);
  const report=runCohort(resolveCohort('retry',tab),{...options,childProcess:(child)=>{
    called.push(child);
    assert.equal(existsSync(join(root,'v3-web-output',child,'evidence.json')),false);
    assert.equal(existsSync(join(root,pngs(child)[0])),false);
    return {status:0};
  }});
  assert.deepEqual(called,[tab]);
  assert.deepEqual(report.children,[
    {lane:cal,status:'not-selected'},
    {lane:tab,status:'failed',stage:'child-evidence'},
  ]);
  assert.equal(existsSync(join(destination,'children')),false);
});

test('rejects altered locks, unsafe PNG selections, wrong-candidate manifests and bad original PNG bytes',t=>{
  const {root,options}=fixture(t),called=[];
  const report=runCohort(selection,{...options,getLane:child=>{
    const lane=lockLane(child);
    if(child===cal)lane.specs[0].requiredPngs[0]='private.env';
    return lane;
  },childProcess:child=>{called.push(child);proof(root,child,{candidate:'c'.repeat(40)});return {status:0};}});
  assert.deepEqual(called,[tab]);
  assert.deepEqual(report.children.map(({status,stage})=>[status,stage]),[['failed','locked-selection'],['failed','child-evidence']]);
  const wrongLock=runCohort(resolveCohort('retry',tab),{...options,locks:{[tab]:[]},
    childProcess:()=>assert.fail('an unlocked test must never run')});
  assert.equal(wrongLock.children[1].stage,'locked-selection');
  const corrupt=runCohort(resolveCohort('retry',tab),{...options,childProcess:child=>{
    proof(root,child); writeFileSync(join(root,pngs(child)[0]),'invalid bytes');return {status:0};
  }});
  assert.equal(corrupt.children[1].stage,'child-evidence');
});

test('finance pair reuses one synthetic setup per profile in a safe order with exact individual retries',()=>{
  const matrix=cohortMatrix('finance-recovery');
  assert.equal(matrix.include.length,3);
  assert.throws(()=>cohortMatrix('unexpected'));
  for(const {lane} of matrix.include){
    const row=resolveCohort('run',lane);
    assert.deepEqual(row.children,['finance-summary-retry-'+row.profile,'payment-held-retry-'+row.profile]);
    assert.deepEqual(resolveCohort('retry',row.children[1]).selected,[row.children[1]]);
  }
});
