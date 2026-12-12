import assert from 'node:assert/strict';
import {test} from 'node:test';
import {getWebLane} from './web-selection.mjs';
import {dedicatedLanguageWebLanes,calendarLanguageWebLanes,recordLanguageWeb} from './evidence-language-web.mjs';
import {closeCurrentLanguage} from './evidence-language-closure.mjs';
import {checkCandidateEvidence} from './final-evidence.mjs';

const candidate='a'.repeat(40),runId=91,runAttempt=3;
function fixture(){
  let id=150;
  const report={candidate,mode:'current-full',protectedCase:'UI-T06-05',completeCase:false};
  const subject={candidate,runId,runAttempt,caseId:'UI-T04-10',observationOnly:true};
  const proof=()=>({candidate,runId,runAttempt,jobId:++id,artifactId:++id,archiveDigest:'sha256:'+'1'.repeat(64)});
  function webRow(lane){
    const specs=getWebLane(lane).specs;
    return {...proof(),lane,selected:specs.reduce((sum,spec)=>sum+spec.expected,0),
      requiredPngs:specs.flatMap(spec=>spec.requiredPngs??[]).length};
  }
  const languageWeb=recordLanguageWeb({candidate,runId,runAttempt,dedicated:dedicatedLanguageWebLanes.map(webRow),
    calendar:calendarLanguageWebLanes.map(webRow)});
  const languageNative=[320,390].map(width=>({
    ...subject,...proof(),width,method:'nativeRoleProfileGuardianGerman',variant:'scoped-draft-language',
    scope:'native-preferences-language-retained-draft-actor-separation',
    screenshots:['before','localized','returned','distinct-account'].map(stage=>({
      stage,path:'qa-artifacts/native-account/guardian-presentation-draft-'+stage+'.png',sha256:'b'.repeat(64),
    })),
  }));
  return {candidate,runId,runAttempt,web:{...report,languageWeb},native:{...report,languageNative}};
}

test('exact eleven same-candidate language authorities can prove only the language case and never a visual target',()=>{
  const {record,hasProof}=closeCurrentLanguage(fixture());
  assert.equal(record.id,'UI-T04-10');
  assert.match(record.evidence[0].ref,/^actions-language:91:3:[a-f0-9]{64}$/);
  const report=checkCandidateEvidence({candidate,inventory:{cases:['UI-T04-10'],visual:['VR01']},records:[record],hasVerifiedProof:hasProof});
  assert.equal(report.counts.cases.verified,1);
  assert.deepEqual(report.gaps,[{key:'visual:VR01',reason:'unreconciled'}]);
});
test('language closure rejects historic attempts, duplicate proofs and a missing actor separation image',()=>{
  for(const corrupt of [
    a=>a.web.mode='transport-pilot',
    a=>a.web.languageWeb.rows.pop(),
    a=>a.native.languageNative.pop(),
    a=>a.native.languageNative[0].runAttempt=2,
    a=>a.native.languageNative[0].variant='root-reselect',
    a=>a.native.languageNative[0].screenshots.pop(),
    a=>a.native.languageNative[0].artifactId=a.web.languageWeb.rows[0].artifactId,
  ]){
    const a=fixture();corrupt(a);
    assert.throws(()=>closeCurrentLanguage(a));
  }
});
