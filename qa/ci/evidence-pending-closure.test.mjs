import assert from 'node:assert/strict';
import {test} from 'node:test';
import {checkCandidateEvidence} from './final-evidence.mjs';
import {closeCurrentPendingExit} from './evidence-pending-closure.mjs';
import {pendingOrdinaryWebLanes} from './evidence-pending-web.mjs';
import {pendingTrustedVoice} from './evidence-pending-trusted-voice.mjs';
import {pendingCompiledWebSource} from './evidence-pending-compiled-web.mjs';
import {pendingNativeProducers} from './evidence-pending-native.mjs';
import {getWebLane} from './web-selection.mjs';

const candidate='a'.repeat(40),runId=91,runAttempt=3,caseId='UI-T04-05';
const args=()=>{
  let id=150;
  const report={candidate,mode:'current-full',completeCase:false};
  const subject={candidate,runId,runAttempt,caseId,observationOnly:true};
  const shot=path=>({path,sha256:'c'.repeat(64)});
  const proof=()=>({candidate,runId,runAttempt,jobId:++id,artifactId:++id,archiveDigest:'sha256:'+'1'.repeat(64)});
  return {candidate,runId,runAttempt,
    web:{...report,protectedCase:'UI-T06-05',
      pendingOrdinaryWeb:{...subject,completeCase:false,rows:pendingOrdinaryWebLanes.map(lane=>({
        ...proof(),lane,selected:getWebLane(lane).specs.reduce((sum,spec)=>sum+spec.expected,0),
        requiredPngs:getWebLane(lane).specs.flatMap(spec=>spec.requiredPngs??[]).length,
      }))},
      pendingTrusted:pendingTrustedVoice.map(descriptor=>({
        ...subject,...proof(),key:descriptor.key,screenshots:descriptor.screenshots.map(name=>shot('capture/'+name)),
      })),
    },
    compiled:{...report,protectedCase:'UI-T03-09',
      pendingCompiled:['profile-busy','grade-busy','grade-individual-busy'].map(pendingCompiledWebSource)
        .map(descriptor=>({...subject,...proof(),key:'web-ios-'+descriptor.batch,batch:descriptor.batch,
          engine:descriptor.engine,profile:descriptor.profile,selectionDigest:'1'.repeat(64),screenshots:[shot(descriptor.capture)]})),
    },
    native:{...report,protectedCase:'UI-T06-05',
      pendingNative:pendingNativeProducers().map(descriptor=>({...subject,...proof(),key:descriptor.key,
        method:descriptor.method,width:descriptor.width,scope:descriptor.scope,variant:descriptor.variant,
        screenshots:descriptor.screenshots.map(shot)})),
      pendingContact:[320,390].map(width=>({...subject,...proof(),width,scope:'native-contact-overlay',
        screenshots:['recording','held','delivered'].map(stage=>shot('qa-artifacts/native-account/guardian-de-dark-voice-contact-'+stage+'.png'))})),
    },
  };
};

test('51 bounded same-attempt observations qualify only T04-05 and never other acceptance or visual entries',()=>{
  const {record,hasProof}=closeCurrentPendingExit(args());
  assert.equal(record.id,caseId);
  assert.equal(record.status,'verified');
  assert.match(record.evidence[0].ref,/^actions-pending-exit:91:3:[a-f0-9]{64}$/);
  const a=record.evidence[0];
  const inventory={cases:[caseId],visual:['VR01']};
  const result=checkCandidateEvidence({candidate,inventory,records:[record],hasVerifiedProof:hasProof});
  assert.equal(result.ready,false);
  assert.deepEqual(result.gaps,[{key:'visual:VR01',reason:'unreconciled'}]);
  assert.equal(hasProof({key:'visual:VR01',candidate,ref:a.ref,assertion:a.assertion}),false);
  assert.equal(hasProof({key:'cases:'+caseId,candidate,ref:a.ref,assertion:a.assertion}),true);
  assert.equal(checkCandidateEvidence({candidate,inventory,records:[record]}).counts.cases['pending-proof'],1);
});
test('pending closure rejects missing transport groups, staged evidence, attempted full-case grant or substitutes',()=>{
  for(const corrupt of [
    a=>a.web.pendingTrusted.pop(),
    a=>a.native.pendingContact.splice(0,1),
    a=>a.compiled.pendingCompiled[0].profile='web',
    a=>a.compiled.pendingCompiled[1].screenshots[0].path='another.png',
    a=>a.native.pendingNative[0].method='wrongMethod',
    a=>a.native.pendingNative[0].runAttempt=2,
    a=>a.native.pendingNative[1].runId=101,
    a=>a.native.pendingContact[1].candidate='d'.repeat(40),
    a=>a.web.pendingOrdinaryWeb.rows[0].artifactId=a.native.pendingNative[0].artifactId,
    a=>a.web.pendingTrusted[0].completeCase=true,
    a=>a.web.mode='transport-pilot',
  ]){
    const input=args(); corrupt(input);
    assert.throws(()=>closeCurrentPendingExit(input));
  }
});
