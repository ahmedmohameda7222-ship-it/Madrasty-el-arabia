import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {dedicatedLanguageWebLanes,calendarLanguageWebLanes,recordLanguageWeb} from './evidence-language-web.mjs';

const caseId='UI-T04-10';
const method='nativeRoleProfileGuardianGerman',selectedVariant='scoped-draft-language';
const assertion='WU-008/WU-013/AK-083/AK-064: supported language transition preserves authorized workspace and staged input without cross-account restoration';
const stages=['before','localized','returned','distinct-account'];
const validId=id=>Number.isSafeInteger(id)&&id>0;

export function closeCurrentLanguage({candidate,runId,runAttempt,web,native}){
  assert.match(candidate,/^[a-f0-9]{40}$/);
  assert.ok(validId(runId)&&validId(runAttempt));
  for(const scope of [web,native]){
    assert.equal(scope.mode,'current-full','historical proof cannot close a current case');
    assert.equal(scope.candidate,candidate);
    assert.equal(scope.completeCase,false);
    assert.equal(scope.protectedCase,'UI-T06-05');
  }
  const ordinary=web.languageWeb;
  assert.equal(ordinary.caseId,caseId);
  assert.equal(ordinary.candidate,candidate);
  assert.equal(ordinary.runId,runId);
  assert.equal(ordinary.runAttempt,runAttempt);
  assert.equal(ordinary.observationOnly,true);
  assert.equal(ordinary.completeCase,false);
  const known=new Set([...dedicatedLanguageWebLanes,...calendarLanguageWebLanes]);
  assert.ok(ordinary.rows.every(row=>known.has(row.lane)));
  recordLanguageWeb({candidate,runId,runAttempt,dedicated:ordinary.rows.filter(row=>dedicatedLanguageWebLanes.includes(row.lane)),
    calendar:ordinary.rows.filter(row=>calendarLanguageWebLanes.includes(row.lane))});
  const android=native.languageNative;
  assert.deepEqual(android.map(row=>row.width).sort((a,b)=>a-b),[320,390]);
  for(const row of android){
    assert.equal(row.caseId,caseId);
    assert.equal(row.observationOnly,true);
    assert.equal(row.scope,'native-preferences-language-retained-draft-actor-separation');
    assert.equal(row.method,method);
    assert.equal(row.variant,selectedVariant);
    assert.deepEqual(row.screenshots.map(shot=>shot.stage),stages);
    for(const shot of row.screenshots){
      assert.equal(shot.path,'qa-artifacts/native-account/guardian-presentation-draft-'+shot.stage+'.png');
      assert.match(shot.sha256,/^[a-f0-9]{64}$/);
    }
  }
  const rows=[...ordinary.rows.map(row=>({...row,identity:row.lane})),
    ...android.map(row=>({...row,identity:'native-'+row.width+'-'+row.variant}))];
  const jobs=new Set(),artifacts=new Set();
  for(const row of rows){
    assert.equal(row.candidate,candidate);
    assert.equal(row.runId,runId);
    assert.equal(row.runAttempt,runAttempt);
    assert.ok(validId(row.jobId)&&validId(row.artifactId));
    assert.ok(!jobs.has(row.jobId)&&!artifacts.has(row.artifactId),'duplicate language producer');
    jobs.add(row.jobId);artifacts.add(row.artifactId);
    assert.match(row.archiveDigest,/^sha256:[a-f0-9]{64}$/);
  }
  const sources=rows.map(row=>[row.identity,row.jobId,row.artifactId,row.archiveDigest]).sort((a,b)=>a[0].localeCompare(b[0]));
  const ref='actions-language:'+runId+':'+runAttempt+':'+createHash('sha256').update(JSON.stringify(sources)).digest('hex');
  return {
    record:{group:'cases',id:caseId,status:'verified',evidence:[{sha:candidate,ref,assertion}]},
    hasProof:item=>item.key==='cases:'+caseId&&item.candidate===candidate&&item.ref===ref&&item.assertion===assertion,
  };
}
