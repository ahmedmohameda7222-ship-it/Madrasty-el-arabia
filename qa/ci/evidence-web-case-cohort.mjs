import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash,timingSafeEqual} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {readBoundedEvidenceEntry} from './evidence-archive.mjs';
import {artifactIdFromUploadLog} from './evidence-provenance.mjs';
import {verifyWebEvidencePayload} from './evidence-web-payload.mjs';
import {cohortMatrix,resolveCohort} from './run-web-case-cohort.mjs';
import {getWebLane} from './web-selection.mjs';
import {verifyReferenceRaster} from './compiled-reference-image-evidence.mjs';

export const firstWebCaseCohort=Object.freeze({
  repository:'ahmedmohameda7222-ship-it/Madrasty-el-arabia',
  branch:'feat/native-ui-v3-implementation-2026-12-12',
  workflow:'.github/workflows/ci-v3-web.yml',
  marker:'V3_CASE_COHORT_FIRST_BATCH',
});
const lock=JSON.parse(readFileSync(new URL('./web-selection-lock.json',import.meta.url),'utf8'));
const executionStep='Execute required V3 scenarios on the loopback app';
const uploadStep='Run actions/upload-artifact@v4';
const validId=value=>Number.isSafeInteger(value)&&value>0;
const hex=/^[a-f0-9]{64}$/;
const failedStages=new Set(['locked-selection','child-execution','child-evidence']);
const suffixRules={
  'calendar-modal-focus-loop':{caseId:'UI-T07-01',scope:'web-calendar-weekdays-modal-keyboard-and-background-isolation'},
  'clean-tab-context':{caseId:'UI-T04-02',scope:'web-guardian-kinder-attendance-clean-cross-tab-context'},
  'finance-summary-retry':{caseId:'UI-T09-09',scope:'web-finance-summary-cold-and-stale-retry'},
  'payment-held-retry':{caseId:'UI-T05-02',scope:'web-payment-held-rejected-same-command-authoritative-confirmation'},
};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

export function webCaseCohortSources(family='calendar-navigation'){
  return cohortMatrix(family).include.map(({lane,engine,project})=>({
    profile:lane.slice(family.length+1),lane,engine,project,
    marker:family==='finance-recovery'?'V3_CASE_PARTIAL_BATCH':firstWebCaseCohort.marker,
    job:`browser (${lane}, ${project}, ${engine}, true)`,artifact:'v3-web-'+lane,
  }));
}
function realizedRows(log,step,expected){
  assert.ok(typeof log==='string'&&log.length<=32*1024*1024,'invalid trusted execution log');
  const start=Date.parse(step.started_at),end=Date.parse(step.completed_at);
  assert.ok(Number.isFinite(start)&&Number.isFinite(end)&&start<=end,'invalid execution time bounds');
  const result=[];
  for(const line of log.split(/\r?\n/)){
    // The first hosted generation printed its exact loopback health body without a newline.
    const mergedHealth='{"data":{"status":"ok","apiVersion":"v1"}}';
    const stampPrefix=/^\S+ /.exec(line)?.[0]??'';
    const record=line.startsWith(stampPrefix+mergedHealth)
      ?stampPrefix+line.slice(stampPrefix.length+mergedHealth.length):line;
    const match=record.match(/^(\S+) ((?:calendar-modal-focus-loop|clean-tab-context|finance-summary-retry|payment-held-retry)-(?:android|ios|web)): (verified|failed|not-selected)(?: \((locked-selection|child-execution|child-evidence)\))?(?: at (.+))?\s*$/);
    if(!match)continue;
    const [,time,lane,status,stage,sites]=match,stamp=Date.parse(time);
    if(stamp>=start&&stamp<end+1000)result.push({lane,status,
      ...(stage===undefined?{}:{stage}),...(sites===undefined?{}:{failureSites:sites.split(', ')})});
  }
  assert.deepEqual(result,expected,'exact execution child rows are missing, ambiguous or different');
}
function readVerifiedRaster(archive,path){
  const bytes=readBoundedEvidenceEntry(archive,path,5*1024*1024);
  assert.ok(bytes.length>=33&&bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')),'invalid cohort PNG signature');
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
  assert.ok(width>=1&&width<=2500&&height>=1&&height<=3000,'unsupported cohort PNG dimensions');
  verifyReferenceRaster(bytes,width,height,path);
  return bytes;
}
function requireArchiveInventory(bytes,paths){
  const script=`
import io,stat,sys,zipfile
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as archive:
    entries=archive.infolist()
    assert sorted(e.filename for e in entries)==sorted(sys.argv[1:])
    assert all(0<e.file_size<=5*1024*1024 and not e.is_dir() and not stat.S_ISLNK((e.external_attr>>16)&0xffff) for e in entries)
`;
  const result=spawnSync('python3',['-c',script,...paths],{input:bytes,timeout:6000,stdio:['pipe','ignore','ignore']});
  // Keep the archive on stdin, not on disk and not visible to shell expansion.
  // spawnSync requires a pipe for input; the caller checks only this bounded result.
  assert.equal(result.status,0,'cohort archive must contain only exact nonduplicate protected members');
}
function verifyTransport({source,candidate,repository,branch,expectedRunId,expectedRunAttempt,run,job,artifact,log,bytes}){
  assert.match(candidate,/^[a-f0-9]{40}$/,'full candidate SHA is required');
  assert.equal(repository,firstWebCaseCohort.repository,'not the approved cohort repository');
  assert.equal(branch,firstWebCaseCohort.branch,'not the approved cohort branch');
  assert.ok(validId(expectedRunId)&&validId(expectedRunAttempt),'explicit trusted run and attempt are required');
  assert.equal(run.id,expectedRunId,'wrong first cohort run');
  assert.equal(run.run_attempt,expectedRunAttempt,'wrong first cohort attempt');
  assert.equal(run.path,firstWebCaseCohort.workflow,'wrong cohort workflow');
  assert.equal(run.event,'push');
  assert.equal(run.head_commit?.message,source.marker,'wrong first cohort launch marker');
  assert.equal(run.head_sha,candidate);
  assert.equal(run.head_branch,branch);
  assert.equal(run.repository?.full_name,repository);
  assert.equal(run.head_repository?.full_name,repository,'fork cohort is not accepted');
  const repositoryId=run.repository?.id;
  assert.ok(validId(repositoryId)&&validId(run.run_attempt));
  assert.equal(run.head_repository?.id,repositoryId);
  assert.ok(validId(job.id));
  assert.equal(job.run_id,run.id);
  assert.equal(job.run_attempt,run.run_attempt);
  assert.equal(job.head_sha,candidate);
  assert.equal(job.name,source.job,'wrong dedicated cohort job');
  assert.equal(job.status,'completed');
  assert.ok(['success','failure'].includes(job.conclusion),'cohort did not complete as a test execution');
  const executions=(job.steps??[]).filter(step=>step.name===executionStep);
  assert.equal(executions.length,1,'expected one realized cohort execution step');
  const [execution]=executions;
  assert.equal(execution.status,'completed');
  assert.equal(execution.conclusion,job.conclusion,'cohort failure must be the realized test execution');
  const uploads=job.steps.filter(step=>step.name===uploadStep);
  assert.equal(uploads.length,2,'expected two configured CI02 upload steps');
  const [skipped,upload]=uploads;
  assert.ok(uploads.every(step=>step.status==='completed'));
  assert.equal(skipped.conclusion,'skipped','legacy upload must be skipped on a cohort job');
  assert.equal(upload.conclusion,'success','cohort upload must succeed');
  assert.ok([execution,skipped,upload].every(step=>validId(step.number))&&execution.number<skipped.number&&skipped.number<upload.number,'invalid cohort step order');
  assert.ok(validId(artifact.id));
  assert.equal(artifact.name,source.artifact);
  assert.equal(artifact.expired,false);
  assert.equal(artifact.workflow_run?.id,run.id);
  assert.equal(artifact.workflow_run?.head_sha,candidate);
  assert.equal(artifact.workflow_run?.head_branch,branch);
  assert.equal(artifact.workflow_run?.repository_id,repositoryId);
  assert.equal(artifact.workflow_run?.head_repository_id,repositoryId);
  assert.equal(artifact.id,artifactIdFromUploadLog({log,step:upload,artifactName:source.artifact,byteCount:artifact.size_in_bytes}),'wrong cohort upload artifact ID');
  assert.ok(Buffer.isBuffer(bytes)&&bytes.length>=4&&bytes.length<=24*1024*1024&&bytes.subarray(0,4).equals(Buffer.from('504b0304','hex')),'invalid cohort archive size or ZIP signature');
  assert.equal(bytes.length,artifact.size_in_bytes);
  assert.match(artifact.digest,/^sha256:[a-f0-9]{64}$/,'GitHub archive digest required');
  assert.ok(timingSafeEqual(Buffer.from(sha(bytes),'hex'),Buffer.from(artifact.digest.slice(7),'hex')),'cohort GitHub archive hash differs');
  return {execution,proof:{candidate,digest:artifact.digest}};
}

/** All metadata, job log and archive bytes must come from the trusted GitHub relay. */
export function verifyWebCaseCohort({family='calendar-navigation',profile,candidate,repository,branch,expectedRunId,expectedRunAttempt,run,job,artifact,log,bytes}){
  const source=webCaseCohortSources(family).find(item=>item.profile===profile);
  assert.ok(source,'unknown first cohort browser profile');
  const {execution,proof}=verifyTransport({source,candidate,repository,branch,expectedRunId,expectedRunAttempt,run,job,artifact,log,bytes});
  const declared=resolveCohort('run',source.lane).children;
  const manifest=JSON.parse(readBoundedEvidenceEntry(bytes,'cohort.json',8192).toString('utf8'));
  assert.deepEqual(Object.keys(manifest).sort(),['candidate','children','cohort','engine','profile','project','version']);
  assert.deepEqual({...manifest,children:undefined},{
    version:1,candidate,cohort:source.lane,profile,engine:source.engine,project:source.project,children:undefined,
  });
  assert.ok(Array.isArray(manifest.children));
  assert.deepEqual(manifest.children.map(row=>row.lane),declared,'expected ordered exact first-batch children');
  const members=['cohort.json'],actualRows=[];
  const observations=manifest.children.map(row=>{
    const {lane,status}=row;
    const {caseId,scope}=suffixRules[lane.slice(0,-profile.length-1)];
    if(status==='failed'){
      const hasSites=Object.hasOwn(row,'failureSites'),hasDiagnostics=Object.hasOwn(row,'diagnostics');
      assert.deepEqual(Object.keys(row).sort(),['lane','stage','status',...(hasSites?['failureSites']:[]),
        ...(hasDiagnostics?['diagnostics']:[])].sort());
      assert.ok(failedStages.has(row.stage),'unknown failed child stage');
      const [spec]=getWebLane(lane).specs;
      if(hasSites){
        assert.notEqual(row.stage,'locked-selection','locked selection did not execute a child browser');
        assert.ok(Array.isArray(row.failureSites)&&row.failureSites.length>=1&&row.failureSites.length<=6&&
          new Set(row.failureSites).size===row.failureSites.length,'invalid failed child source coordinates');
        const prefix=spec.file+':';
        for(const site of row.failureSites)assert.ok(typeof site==='string'&&site.startsWith(prefix)&&
          /^\d{1,5}:\d{1,3}$/.test(site.slice(prefix.length)),'failed child site must belong to its own exact spec');
      }
      if(hasDiagnostics){
        assert.equal(row.stage,'child-execution','unexpected diagnostics for a child outside browser execution');
        const approved=spec.requiredPngs.map(path=>'diagnostics/'+lane+'/'+path);
        assert.ok(Array.isArray(row.diagnostics)&&row.diagnostics.length>=1&&row.diagnostics.length<=approved.length&&
          new Set(row.diagnostics.map(item=>item.path)).size===row.diagnostics.length,'invalid failed child diagnoses');
        for(const entry of row.diagnostics){
          assert.deepEqual(Object.keys(entry).sort(),['path','sha256']);
          assert.ok(approved.includes(entry.path),'unexpected failed child diagnostic member');
          assert.match(entry.sha256,hex);
          assert.equal(sha(readVerifiedRaster(bytes,entry.path)),entry.sha256,'diagnostic screenshot hash differs');
          members.push(entry.path);
        }
      }
      actualRows.push({lane,status,stage:row.stage,...(hasSites?{failureSites:row.failureSites}:{})});
      return Object.freeze({lane,caseId,scope,status,stage:row.stage,
        ...(hasSites?{failureSites:Object.freeze([...row.failureSites])}:{}),
        ...(hasDiagnostics?{diagnostics:Object.freeze(row.diagnostics.map(item=>Object.freeze({...item})))}:{})});
    }
    assert.equal(status,'verified','first cohort child was not independently verified or failed');
    assert.deepEqual(Object.keys(row).sort(),['evidence','evidenceSha256','lane','status']);
    const prefix=`children/${lane}/`;
    assert.equal(row.evidence,prefix+'evidence.json');
    assert.match(row.evidenceSha256,hex);
    const child=readBoundedEvidenceEntry(bytes,row.evidence,8192);
    assert.equal(sha(child),row.evidenceSha256,'exact child manifest hash differs');
    const payload=JSON.parse(child.toString('utf8'));
    assert.deepEqual(Object.keys(payload).sort(),['candidate','engine','lane','passed','project','screenshots','selected','selectionDigests']);
    assert.ok(Array.isArray(payload.screenshots));
    for(const entry of payload.screenshots)assert.deepEqual(Object.keys(entry).sort(),['path','sha256']);
    const expected=getWebLane(lane),[spec]=expected.specs;
    assert.equal(expected.specs.length,1);
    assert.equal(spec.expected,1);
    assert.equal(expected.engine,source.engine);
    assert.equal(expected.project,source.project);
    assert.equal(expected.artifacts,true);
    assert.equal(spec.trace??expected.trace,'off');
    verifyWebEvidencePayload({payload,proof,readPng:path=>readVerifiedRaster(bytes,prefix+path),
      locked:{lane,engine:expected.engine,project:expected.project,requiredCount:1,
        requiredPngs:spec.requiredPngs,selectionDigests:lock[lane]}});
    members.push(row.evidence,...spec.requiredPngs.map(path=>prefix+path));
    actualRows.push({lane,status});
    return Object.freeze({lane,caseId,scope,status,observationOnly:true,selectionDigest:lock[lane][0],
      screenshots:Object.freeze(payload.screenshots.map(item=>Object.freeze({...item})))});
  });
  realizedRows(log,execution,actualRows);
  assert.equal(job.conclusion,actualRows.some(row=>row.status==='failed')?'failure':'success','reported cohort status and actual child results disagree');
  requireArchiveInventory(bytes,members);
  return Object.freeze({candidate,profile,cohort:source.lane,runId:run.id,runAttempt:run.run_attempt,
    jobId:job.id,jobConclusion:job.conclusion,artifactId:artifact.id,archiveDigest:artifact.digest,
    children:Object.freeze(observations),completeCase:false,finalReadinessClaim:false});
}
